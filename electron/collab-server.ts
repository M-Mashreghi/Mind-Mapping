/**
 * LAN collaboration server. Runs inside the host's desktop app.
 *
 * - Serves the web build over HTTP so people can join from any browser.
 * - Relays Yjs document updates and presence (awareness) over WebSocket using the
 *   y-websocket wire protocol, so the stock y-websocket client works.
 * - Nobody gets in without the host's say-so. A guest asks over HTTP with their name
 *   and whether they want to edit or only view; the host allows them for this
 *   sharing session or for good, or turns them away. An allowed guest gets a ticket
 *   for the WebSocket. View-only connections can read the map and show presence,
 *   but their edits are ignored, and the host can change roles or remove people.
 * - It listens on two addresses (ports). The main one is for people who may edit. The
 *   second is view only: whoever comes in through it can only look, whatever they ask
 *   for and whatever the host picks, so the host can hand it out without worry.
 */
import http from 'node:http';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { WebSocketServer, WebSocket } from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { localInterfaces } from './net';

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const MESSAGE_QUERY_AWARENESS = 3;

export type Role = 'edit' | 'view';

export interface ServerOptions {
  port?: number;
  /** Directory with the built web app (index.html). Optional. */
  staticDir?: string;
  host?: string;
  /** Remembers people the host chose to "always allow". In memory when left out. */
  trust?: TrustStore;
  /** How long a join request waits for the host before it expires. */
  requestTimeoutMs?: number;
  /** The map's title, shown to people looking for shared maps. */
  title?: string;
}

export interface ServerInfo {
  /** The main address: guests may ask to edit. */
  port: number;
  /** The view-only address: guests who come in through it can only look. */
  viewPort: number;
  addresses: string[];
  /** The host's own pass to its server. Never shown to guests. */
  hostTicket: string;
}

/** Someone the host allowed for good: they get in next time without asking. */
export interface TrustedPerson {
  deviceId: string;
  name: string;
  role: Role;
  keyHash: string;
  since: string;
}

export interface TrustStore {
  load(): Promise<TrustedPerson[]>;
  save(list: TrustedPerson[]): Promise<void>;
}

export interface JoinRequest {
  id: string;
  deviceId: string;
  name: string;
  color: string;
  want: Role;
  at: number;
  /** Came in through the view-only address, so they can only look. */
  viewLink: boolean;
}

export interface Guest {
  id: string;
  deviceId: string;
  name: string;
  color: string;
  role: Role;
  online: boolean;
  trusted: boolean;
  /** Came in through the view-only address, so they can only look. */
  viewLink: boolean;
}

/** What the host's window shows: who is asking, who is in, who is always allowed. */
export interface HostState {
  requests: JoinRequest[];
  guests: Guest[];
  /** People the host invited who haven't come in yet. */
  invited: Array<{ deviceId: string; name: string; role: Role }>;
  trusted: Array<Omit<TrustedPerson, 'keyHash'>>;
  /** For each address, whether people get in without the host being asked. */
  autoAdmit: AutoAdmit;
}

/** Per address: let everyone in at once (true), or ask the host each time (false). */
export interface AutoAdmit {
  edit: boolean;
  view: boolean;
}

export type JoinAnswer =
  | { status: 'approved'; ticket: string; role: Role; color: string }
  | { status: 'pending'; requestId: string; secret: string }
  | { status: 'denied' | 'expired' | 'cancelled' };

interface Ticket {
  id: string;
  token: string;
  role: Role;
  name: string;
  color: string;
  deviceId: string;
  isHost: boolean;
  /** Issued through the view-only address: never allowed to edit. */
  viewOnly: boolean;
}

interface Pending extends JoinRequest {
  secret: string;
  keyHash: string;
  answer: JoinAnswer | null;
  waiters: Set<(a: JoinAnswer) => void>;
  timer: ReturnType<typeof setTimeout>;
}

interface Conn {
  ticket: Ticket;
  clients: Set<number>;
}

/** Server-to-client control messages ride on their own y-websocket message type. */
export const MESSAGE_CONTROL = 100;
export type ControlMessage = { type: 'role'; role: Role } | { type: 'removed' };

const PALETTE = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0ca678', '#d6336c', '#5f3dc4', '#1098ad', '#c92a2a'];
const MAX_PENDING = 20;

const token = () => randomBytes(24).toString('base64url');
const sha = (s: string) => createHash('sha256').update(s).digest('base64url');
const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);

export function memoryTrust(initial: TrustedPerson[] = []): TrustStore {
  let list = initial;
  return { load: async () => list, save: async (l) => void (list = l) };
}

/** Addresses others on the network can use to reach this computer, the real Wi-Fi/Ethernet ones first. */
export function lanAddresses(): string[] {
  return localInterfaces().map((i) => i.address);
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};

export class CollabServer extends EventEmitter {
  readonly doc = new Y.Doc();
  readonly awareness = new awarenessProtocol.Awareness(this.doc);
  private conns = new Map<WebSocket, Conn>();
  private tickets = new Map<string, Ticket>();
  private pending = new Map<string, Pending>();
  private trusted: TrustedPerson[] = [];
  /** Default: the host is asked about everyone, on both addresses. */
  private autoAdmit: AutoAdmit = { edit: false, view: false };
  /** Devices the host removed: they must ask again, even where everyone else gets in at once. */
  private removed = new Set<string>();
  private invites = new Map<string, { token: string; deviceId: string; name: string; role: Role }>();
  title = '';
  private trust: TrustStore = memoryTrust();
  private requestTimeoutMs = 5 * 60 * 1000;
  private http: http.Server | null = null;
  private viewHttp: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  info: ServerInfo | null = null;

  constructor() {
    super();
    // The server itself is not a participant.
    this.awareness.setLocalState(null);
    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MESSAGE_SYNC);
      syncProtocol.writeUpdate(enc, update);
      const msg = encoding.toUint8Array(enc);
      for (const ws of this.conns.keys()) if (ws !== origin) this.send(ws, msg);
    });
    this.awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      const changed = added.concat(updated, removed);
      const conn = origin instanceof WebSocket ? this.conns.get(origin) : undefined;
      if (conn) {
        for (const id of added) conn.clients.add(id);
        for (const id of removed) conn.clients.delete(id);
      }
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed));
      const msg = encoding.toUint8Array(enc);
      for (const ws of this.conns.keys()) this.send(ws, msg);
    });
  }

  get peerCount(): number {
    return this.conns.size;
  }

  // ------------------------------------------------------------ host state

  state(): HostState {
    const online = new Set([...this.conns.values()].map((c) => c.ticket.id));
    const trustedIds = new Set(this.trusted.map((t) => t.deviceId));
    return {
      requests: [...this.pending.values()]
        .filter((p) => !p.answer)
        .map(({ id, deviceId, name, color, want, at, viewLink }) => ({ id, deviceId, name, color, want, at, viewLink })),
      guests: [...this.tickets.values()]
        .filter((t) => !t.isHost)
        .map((t) => ({ id: t.id, deviceId: t.deviceId, name: t.name, color: t.color, role: t.role, online: online.has(t.id), trusted: trustedIds.has(t.deviceId), viewLink: t.viewOnly })),
      trusted: this.trusted.map(({ keyHash: _k, ...rest }) => rest),
      invited: [...this.invites.values()]
        .filter((i) => ![...this.tickets.values()].some((t) => t.deviceId === i.deviceId && online.has(t.id)))
        .map(({ deviceId, name, role }) => ({ deviceId, name, role })),
      autoAdmit: { ...this.autoAdmit },
    };
  }

  private changed() {
    this.emit('change', this.state());
  }

  /** A colour nobody in the room is using yet, preferring the one they picked. */
  private pickColor(wanted: string): string {
    const used = new Set([...this.tickets.values()].map((t) => t.color.toLowerCase()));
    if (/^#[0-9a-f]{6}$/i.test(wanted) && !used.has(wanted.toLowerCase())) return wanted;
    return PALETTE.find((c) => !used.has(c)) ?? PALETTE[used.size % PALETTE.length];
  }

  private issue(deviceId: string, name: string, color: string, role: Role, isHost = false, viewOnly = false): Ticket {
    if (viewOnly) role = 'view';
    // One ticket per device, so reconnecting or asking again doesn't duplicate people.
    const existing = [...this.tickets.values()].find((t) => !isHost && !t.isHost && t.deviceId === deviceId);
    if (existing) {
      existing.name = name;
      existing.role = role;
      existing.viewOnly = viewOnly;
      this.pushRole(existing);
      return existing;
    }
    const t: Ticket = { id: token().slice(0, 12), token: token(), role, name, color: isHost ? color : this.pickColor(color), deviceId, isHost, viewOnly };
    this.tickets.set(t.token, t);
    return t;
  }

  /** People in the map right now, the host included. */
  get peopleHere(): number {
    return new Set([...this.conns.values()].map((c) => c.ticket.id)).size;
  }

  /** Invite someone in: when they ask with this token from that device, they get in at once. */
  createInvite(deviceId: string, name: string, role: Role): string {
    const t = token();
    this.invites.set(deviceId, { token: t, deviceId, name: clean(name, 40), role });
    this.changed();
    return t;
  }

  /**
   * Someone on the network asks to come in. `viewOnly` is set when they came through the
   * view-only address: then they can only ever look, however they got in.
   */
  async requestJoin(
    body: { deviceId?: unknown; key?: unknown; name?: unknown; color?: unknown; want?: unknown; invite?: unknown },
    viewOnly = false,
  ): Promise<JoinAnswer> {
    const deviceId = clean(body.deviceId, 64);
    const key = clean(body.key, 128);
    const name = clean(body.name, 40) || 'Guest';
    const color = clean(body.color, 7);
    const want: Role = viewOnly || body.want === 'view' ? 'view' : 'edit';
    if (deviceId.length < 8 || key.length < 16) throw new Error('bad request');
    const keyHash = sha(key);

    const inv = this.invites.get(deviceId);
    if (inv && body.invite && inv.token === body.invite) {
      this.removed.delete(deviceId);
      // Invited: in at once, never with more than the host offered.
      const role: Role = inv.role === 'edit' && want === 'edit' ? 'edit' : 'view';
      const t = this.issue(deviceId, name, color, role, false, viewOnly);
      this.changed();
      return { status: 'approved', ticket: t.token, role: t.role, color: t.color };
    }

    const trusted = this.trusted.find((t) => t.deviceId === deviceId && t.keyHash === keyHash);
    if (trusted && (want === 'view' || trusted.role === 'edit')) {
      if (trusted.name !== name) {
        trusted.name = name;
        void this.trust.save(this.trusted);
      }
      const t = this.issue(deviceId, name, color, want, false, viewOnly);
      this.changed();
      return { status: 'approved', ticket: t.token, role: t.role, color: t.color };
    }

    // The host lets everyone in through this address without being asked.
    if (this.autoAdmit[viewOnly ? 'view' : 'edit'] && !this.removed.has(deviceId)) {
      for (const p of this.pending.values()) if (p.deviceId === deviceId && !p.answer) this.settle(p, { status: 'cancelled' });
      const t = this.issue(deviceId, name, color, want, false, viewOnly);
      this.changed();
      return { status: 'approved', ticket: t.token, role: t.role, color: t.color };
    }

    // A new request from the same device replaces the old one.
    for (const p of this.pending.values()) if (p.deviceId === deviceId && !p.answer) this.settle(p, { status: 'cancelled' });
    if ([...this.pending.values()].filter((p) => !p.answer).length >= MAX_PENDING) throw new Error('busy');

    const p: Pending = {
      id: token().slice(0, 12), deviceId, name, color, want, at: Date.now(), viewLink: viewOnly,
      secret: token(), keyHash, answer: null, waiters: new Set(),
      timer: setTimeout(() => this.settle(p, { status: 'expired' }), this.requestTimeoutMs),
    };
    this.pending.set(p.id, p);
    this.changed();
    this.emit('request', p.name, p.want);
    return { status: 'pending', requestId: p.id, secret: p.secret };
  }

  private settle(p: Pending, answer: JoinAnswer) {
    if (p.answer) return;
    clearTimeout(p.timer);
    p.answer = answer;
    for (const w of p.waiters) w(answer);
    p.waiters.clear();
    // Keep the answer briefly so a guest polling right now still gets it.
    setTimeout(() => this.pending.delete(p.id), 60000).unref?.();
    this.changed();
  }

  /** Wait (up to `waitMs`) for the host to answer a request. */
  async waitForAnswer(id: string, secret: string, waitMs = 25000): Promise<JoinAnswer | { status: 'pending' }> {
    const p = this.pending.get(id);
    if (!p || p.secret !== secret) return { status: 'expired' };
    if (p.answer) return p.answer;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        p.waiters.delete(done);
        resolve({ status: 'pending' });
      }, waitMs);
      const done = (a: JoinAnswer) => {
        clearTimeout(timer);
        resolve(a);
      };
      p.waiters.add(done);
    });
  }

  cancelRequest(id: string, secret: string): void {
    const p = this.pending.get(id);
    if (p && p.secret === secret) this.settle(p, { status: 'cancelled' });
  }

  /** The host lets someone in, for this sharing session or for good. */
  async approve(id: string, role: Role, always = false): Promise<void> {
    const p = this.pending.get(id);
    if (!p || p.answer) return;
    if (p.viewLink) role = 'view';
    if (always) {
      this.trusted = this.trusted.filter((t) => t.deviceId !== p.deviceId);
      this.trusted.push({ deviceId: p.deviceId, name: p.name, role, keyHash: p.keyHash, since: new Date().toISOString() });
      await this.trust.save(this.trusted);
    }
    this.removed.delete(p.deviceId);
    const t = this.issue(p.deviceId, p.name, p.color, role, false, p.viewLink);
    this.settle(p, { status: 'approved', ticket: t.token, role: t.role, color: t.color });
  }

  /**
   * Choose, for one address, whether everyone gets in at once or the host is asked each time.
   * Turning it on lets in whoever is already waiting at that address.
   */
  async setAutoAdmit(kind: Role, on: boolean): Promise<void> {
    if (this.autoAdmit[kind] === on) return;
    this.autoAdmit[kind] = on;
    if (on) {
      for (const p of [...this.pending.values()]) {
        if (!p.answer && (kind === 'view') === p.viewLink && !this.removed.has(p.deviceId)) await this.approve(p.id, p.want);
      }
    }
    this.changed();
  }

  deny(id: string): void {
    const p = this.pending.get(id);
    if (p) this.settle(p, { status: 'denied' });
  }

  private ticketById(id: string): Ticket | undefined {
    return [...this.tickets.values()].find((t) => t.id === id && !t.isHost);
  }

  private control(ticket: Ticket, msg: ControlMessage) {
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MESSAGE_CONTROL);
    encoding.writeVarString(enc, JSON.stringify(msg));
    const data = encoding.toUint8Array(enc);
    for (const [ws, c] of this.conns) if (c.ticket === ticket) this.send(ws, data);
  }

  private pushRole(t: Ticket) {
    this.control(t, { type: 'role', role: t.role });
  }

  /** Switch someone between "can edit" and "view only" while they are in. */
  async setRole(guestId: string, role: Role): Promise<void> {
    const t = this.ticketById(guestId);
    if (!t || t.role === role) return;
    // Whoever came through the view-only address stays view only.
    if (t.viewOnly && role === 'edit') return;
    t.role = role;
    this.pushRole(t);
    const tr = this.trusted.find((x) => x.deviceId === t.deviceId);
    if (tr && tr.role !== role) {
      tr.role = role;
      await this.trust.save(this.trusted);
    }
    this.changed();
  }

  /** Send someone out. They need to ask again to come back (unless always allowed and `forget` is false). */
  async remove(guestId: string, forget = true): Promise<void> {
    const t = this.ticketById(guestId);
    if (!t) return;
    this.control(t, { type: 'removed' });
    this.tickets.delete(t.token);
    this.invites.delete(t.deviceId);
    this.removed.add(t.deviceId);
    for (const [ws, c] of this.conns) if (c.ticket === t) setTimeout(() => this.close(ws), 50);
    if (forget) await this.forget(t.deviceId, false);
    this.changed();
  }

  /** Stop always allowing someone. */
  async forget(deviceId: string, notify = true): Promise<void> {
    const before = this.trusted.length;
    this.trusted = this.trusted.filter((t) => t.deviceId !== deviceId);
    if (this.trusted.length !== before) await this.trust.save(this.trusted);
    if (notify) this.changed();
  }

  // ------------------------------------------------------------ network

  async start(opts: ServerOptions = {}): Promise<ServerInfo> {
    const staticDir = opts.staticDir;
    if (opts.trust) this.trust = opts.trust;
    if (opts.requestTimeoutMs) this.requestTimeoutMs = opts.requestTimeoutMs;
    this.title = opts.title ?? '';
    try {
      this.trusted = (await this.trust.load()).filter((t) => t && t.deviceId && t.keyHash);
    } catch {
      this.trusted = [];
    }

    const json = (res: http.ServerResponse, status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify(body));
    };

    const handle = async (req: http.IncomingMessage, res: http.ServerResponse, viewOnly: boolean) => {
      const reqUrl = new URL(req.url ?? '/', 'http://x');
      if (reqUrl.pathname.startsWith('/api/')) {
        if (req.method === 'OPTIONS') {
          res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, DELETE',
            'Access-Control-Allow-Headers': 'Content-Type',
          }).end();
          return;
        }
        try {
          if (reqUrl.pathname === '/api/info') {
            return json(res, 200, { app: 'argument-mapper', title: this.title, people: this.peopleHere, viewOnly });
          }
          if (reqUrl.pathname === '/api/join' && req.method === 'POST') {
            const raw = await readBody(req, 4096);
            return json(res, 200, await this.requestJoin(JSON.parse(raw), viewOnly));
          }
          const m = /^\/api\/join\/([\w-]+)$/.exec(reqUrl.pathname);
          if (m) {
            const secret = reqUrl.searchParams.get('secret') ?? '';
            if (req.method === 'DELETE') {
              this.cancelRequest(m[1], secret);
              return json(res, 200, { status: 'cancelled' });
            }
            const wait = Math.min(Number(reqUrl.searchParams.get('wait') ?? 25000) || 0, 25000);
            return json(res, 200, await this.waitForAnswer(m[1], secret, wait));
          }
          return json(res, 404, { error: 'not found' });
        } catch (e) {
          return json(res, (e as Error).message === 'busy' ? 429 : 400, { error: (e as Error).message });
        }
      }
      if (!staticDir) {
        res.writeHead(404).end();
        return;
      }
      try {
        const urlPath = decodeURIComponent(reqUrl.pathname);
        const rel = path.normalize(urlPath === '/' ? '/index.html' : urlPath).replace(/^([/\\])+/, '');
        const file = path.resolve(staticDir, rel);
        if (!file.startsWith(path.resolve(staticDir))) throw new Error('outside');
        const body = await fs.readFile(file);
        res.writeHead(200, {
          'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
          'Cache-Control': 'no-cache',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(body);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      }
    };

    this.wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024 });
    const upgrade = (viewOnly: boolean) => (req: http.IncomingMessage, socket: import('node:stream').Duplex, head: Buffer) => {
      const url = new URL(req.url ?? '/', 'http://x');
      const ticket = this.tickets.get(url.searchParams.get('ticket') ?? '');
      // The view-only address only ever carries view-only people.
      if (!ticket || (viewOnly && (ticket.isHost || !ticket.viewOnly))) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      this.wss!.handleUpgrade(req, socket, head, (ws) => this.onConnection(ws, ticket));
    };

    const listen = (server: http.Server, first: number, avoid?: number) =>
      new Promise<number>((resolve, reject) => {
        const tryPort = (p: number, attemptsLeft: number) => {
          if (p !== 0 && p === avoid) return tryPort(p + 1, attemptsLeft);
          const onError = (err: NodeJS.ErrnoException) => {
            server.off('listening', onListening);
            if (err.code === 'EADDRINUSE' && attemptsLeft > 0) tryPort(p === 0 ? 0 : p + 1, attemptsLeft - 1);
            else reject(err);
          };
          const onListening = () => {
            server.off('error', onError);
            resolve((server.address() as { port: number }).port);
          };
          server.once('error', onError);
          server.once('listening', onListening);
          server.listen(p, opts.host ?? '0.0.0.0');
        };
        tryPort(first, 10);
      });

    this.http = http.createServer((req, res) => void handle(req, res, false));
    this.http.on('upgrade', upgrade(false));
    this.viewHttp = http.createServer((req, res) => void handle(req, res, true));
    this.viewHttp.on('upgrade', upgrade(true));
    const port = await listen(this.http, opts.port ?? 47821);
    let viewPort: number;
    try {
      viewPort = await listen(this.viewHttp, opts.port === 0 ? 0 : port + 1, port);
    } catch (e) {
      await new Promise<void>((r) => this.http!.close(() => r()));
      throw e;
    }

    const host = this.issue('host', 'Host', '#1b1f27', 'edit', true);
    this.info = { port, viewPort, addresses: lanAddresses(), hostTicket: host.token };
    this.changed();
    return this.info;
  }

  private send(ws: WebSocket, msg: Uint8Array) {
    if (ws.readyState === WebSocket.OPEN) ws.send(msg, (err) => err && this.close(ws));
  }

  private onConnection(ws: WebSocket, ticket: Ticket) {
    ws.binaryType = 'arraybuffer';
    this.conns.set(ws, { ticket, clients: new Set() });
    ws.on('message', (data: ArrayBuffer | Buffer) => this.onMessage(ws, new Uint8Array(data as ArrayBuffer)));
    ws.on('close', () => this.close(ws));
    ws.on('error', () => this.close(ws));
    if (!ticket.isHost) this.changed();

    // Keep-alive so dropped laptops are noticed.
    let alive = true;
    ws.on('pong', () => (alive = true));
    const ping = setInterval(() => {
      if (!alive) return this.close(ws);
      alive = false;
      try {
        ws.ping();
      } catch {
        this.close(ws);
      }
    }, 30000);
    ws.once('close', () => clearInterval(ping));

    // Tell them what they may do, then start syncing and share everyone's presence.
    if (!ticket.isHost) this.control(ticket, { type: 'role', role: ticket.role });
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(enc, this.doc);
    this.send(ws, encoding.toUint8Array(enc));
    const states = this.awareness.getStates();
    if (states.size) {
      const a = encoding.createEncoder();
      encoding.writeVarUint(a, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(a, awarenessProtocol.encodeAwarenessUpdate(this.awareness, [...states.keys()]));
      this.send(ws, encoding.toUint8Array(a));
    }
  }

  private onMessage(ws: WebSocket, data: Uint8Array) {
    const conn = this.conns.get(ws);
    if (!conn) return;
    try {
      const dec = decoding.createDecoder(data);
      const type = decoding.readVarUint(dec);
      if (type === MESSAGE_SYNC) {
        const syncType = decoding.peekVarUint(dec);
        // View-only guests may ask for the document but never change it.
        if (conn.ticket.role === 'view' && syncType !== syncProtocol.messageYjsSyncStep1) return;
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, MESSAGE_SYNC);
        syncProtocol.readSyncMessage(dec, enc, this.doc, ws);
        if (encoding.length(enc) > 1) this.send(ws, encoding.toUint8Array(enc));
      } else if (type === MESSAGE_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(this.awareness, decoding.readVarUint8Array(dec), ws);
      } else if (type === MESSAGE_QUERY_AWARENESS) {
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(this.awareness, [...this.awareness.getStates().keys()]));
        this.send(ws, encoding.toUint8Array(enc));
      }
    } catch {
      // Ignore malformed messages from a misbehaving client.
    }
  }

  private close(ws: WebSocket) {
    const conn = this.conns.get(ws);
    if (!conn) return;
    this.conns.delete(ws);
    awarenessProtocol.removeAwarenessStates(this.awareness, [...conn.clients], null);
    try {
      ws.close();
    } catch {
      /* already closed */
    }
    if (!conn.ticket.isHost) this.changed();
  }

  async stop(): Promise<void> {
    for (const p of this.pending.values()) this.settle(p, { status: 'expired' });
    for (const ws of [...this.conns.keys()]) this.close(ws);
    this.wss?.close();
    await Promise.all([this.http, this.viewHttp].map((h) => new Promise<void>((r) => (h ? h.close(() => r()) : r()))));
    this.http = null;
    this.viewHttp = null;
    this.wss = null;
    this.info = null;
    this.tickets.clear();
    this.pending.clear();
    this.invites.clear();
    this.removed.clear();
    this.removeAllListeners();
    this.doc.destroy();
  }
}

function readBody(req: http.IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
