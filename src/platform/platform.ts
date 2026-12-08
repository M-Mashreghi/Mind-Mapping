import { Capacitor, registerPlugin } from '@capacitor/core';

export interface OpenedFile {
  name: string;
  path?: string;
  content: string;
}

export interface SavedFile {
  name: string;
  path?: string;
}

/** Bridge exposed by the Electron preload script as window.argmapDesktop. */
export interface DesktopBridge {
  openFile(): Promise<OpenedFile | null>;
  openPath(path: string): Promise<OpenedFile | null>;
  saveFile(path: string, content: string): Promise<SavedFile>;
  saveFileAs(suggestedName: string, content: string): Promise<SavedFile | null>;
  recentFiles(): Promise<string[]>;
  setDirty(dirty: boolean): void;
  setTitle(title: string): void;
  toggleFullScreen(): void;
  /** Go full screen or leave it (the window on desktop, the page on the web). */
  setFullScreen(on: boolean): void;
  onCloseRequest(handler: () => void): void;
  onOpenPath(handler: (path: string) => void): void;
  onMenuEdit?(handler: (action: string) => void): void;
  hostStart(title: string, hostName?: string): Promise<HostInfo>;
  hostStop(): Promise<void>;
  /** Windows Firewall: whether the app is let in on every network, and a way to allow it. */
  firewallStatus?(): Promise<FirewallStatus>;
  allowFirewall?(): Promise<boolean>;
  lanSetMe(me: LanMe): Promise<void>;
  lanNearby(): Promise<Nearby>;
  lanInvite(deviceId: string, role: Role, from: { name: string; color: string }): Promise<void>;
  onNearby(handler: (n: Nearby) => void): void;
  onInvitation(handler: (inv: Invitation) => void): void;
  hostStatus(): Promise<(HostInfo & { peers: number }) | null>;
  discoverHosts(): Promise<FoundHost[]>;
  hostAction(method: string, ...args: unknown[]): Promise<void>;
  onHostState(handler: (s: HostState) => void): void;
  drive(method: string, ...args: unknown[]): Promise<{ ok: boolean; value?: unknown; error?: string }>;
  confirmClose(): void;
  openExternal(url: string): void;
  exportFile(suggestedName: string, data: Uint8Array | string, filter: FileFilter): Promise<SavedFile | null>;
  exportPdf(svg: string, width: number, height: number, suggestedName: string): Promise<SavedFile | null>;
}

export type FirewallStatus = 'ok' | 'needed' | 'unsupported';

export interface FirewallApi {
  status(): Promise<FirewallStatus>;
  /** Shows the Windows administrator prompt. True when the app is now allowed. */
  allow(): Promise<boolean>;
}

export interface HostInfo {
  /** The main address: guests may ask to edit. */
  port: number;
  /** The view-only address: whoever comes in through it can only look. */
  viewPort: number;
  addresses: string[];
  /** The host's own pass to its server. */
  hostTicket: string;
}

export type Role = 'edit' | 'view';

/** Someone asking to join the map the host is sharing. */
export interface JoinRequest {
  id: string;
  deviceId: string;
  name: string;
  color: string;
  want: Role;
  at: number;
  /** Came through the view-only address, so they can only look. */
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
  /** Came through the view-only address, so they can only look. */
  viewLink: boolean;
}

export interface HostState {
  requests: JoinRequest[];
  guests: Guest[];
  invited: Array<{ deviceId: string; name: string; role: Role }>;
  trusted: Array<{ deviceId: string; name: string; role: Role; since: string }>;
  /** For each address, whether people get in without the host being asked. */
  autoAdmit: { edit: boolean; view: boolean };
}

/** What the host can do about the people asking to join or already in. */
export interface HostControls {
  approve(requestId: string, role: Role, always: boolean): Promise<void>;
  deny(requestId: string): Promise<void>;
  setRole(guestId: string, role: Role): Promise<void>;
  remove(guestId: string): Promise<void>;
  forget(deviceId: string): Promise<void>;
  /** For one address: let everyone in at once, or ask the host each time. */
  setAutoAdmit(kind: Role, on: boolean): Promise<void>;
  onState(handler: (s: HostState) => void): void;
}

export interface DriveFile {
  id: string;
  name: string;
  modifiedTime: string;
}

export interface DriveStatus {
  configured: boolean;
  signedIn: boolean;
  email?: string;
  name?: string;
}

/** Google Drive, through the desktop app (web builds don't have it). */
export interface DriveApi {
  status(): Promise<DriveStatus>;
  signIn(): Promise<DriveStatus>;
  cancelSignIn(): Promise<void>;
  signOut(): Promise<void>;
  list(): Promise<DriveFile[]>;
  open(id: string): Promise<{ file: DriveFile; content: string }>;
  save(opts: { id?: string; name: string; content: string; expectedModified?: string; force?: boolean }): Promise<{ file: DriveFile } | { conflict: DriveFile }>;
}

function driveApi(bridge: DesktopBridge): DriveApi {
  const call = async <T,>(method: string, ...args: unknown[]): Promise<T> => {
    const r = await bridge.drive(method, ...args);
    if (!r.ok) throw new Error(r.error ?? 'Google Drive request failed.');
    return r.value as T;
  };
  return {
    status: () => call('status'),
    signIn: () => call('signIn'),
    cancelSignIn: () => call('cancelSignIn'),
    signOut: () => call('signOut'),
    list: () => call('list'),
    open: (id) => call('open', id),
    save: (opts) => call('save', opts),
  };
}

export interface FoundHost {
  name: string;
  title: string;
  address: string;
  port: number;
  /** Who is sharing it. */
  hostName?: string;
  /** People in it right now, the host included; null when unknown. */
  people?: number | null;
}

export interface NearbyPerson {
  deviceId: string;
  name: string;
  color: string;
  address: string;
  port: number;
}

export interface Nearby {
  hosts: FoundHost[];
  people: NearbyPerson[];
}

export interface Invitation {
  id: string;
  from: string;
  fromColor: string;
  title: string;
  address: string;
  port: number;
  role: Role;
  invite: string;
  at: number;
}

export interface LanMe {
  name: string;
  color: string;
  deviceId: string;
  visible: boolean;
}

/** Seeing who is around on the local network, and inviting them. */
export interface LanApi {
  /** False where others can't see or invite this device (the Android app only finds shared maps). */
  invitable?: boolean;
  setMe(me: LanMe): Promise<void>;
  nearby(): Promise<Nearby>;
  invite(deviceId: string, role: Role, from: { name: string; color: string }): Promise<void>;
  onNearby(handler: (n: Nearby) => void): void;
  onInvitation(handler: (inv: Invitation) => void): void;
}

export interface FileFilter {
  name: string;
  extensions: string[];
}

declare global {
  interface Window {
    argmapDesktop?: DesktopBridge;
  }
}

export interface Platform {
  /** desktop = the Electron app, mobile = the Android app, web = a browser tab. */
  kind: 'desktop' | 'web' | 'mobile';
  openFile(): Promise<OpenedFile | null>;
  openPath?(path: string): Promise<OpenedFile | null>;
  /** Save to the known location; returns null if the user cancelled a Save As. */
  save(content: string, name: string, path?: string): Promise<SavedFile | null>;
  saveAs(content: string, name: string): Promise<SavedFile | null>;
  recentFiles(): Promise<string[]>;
  setDirty(dirty: boolean): void;
  setTitle(title: string): void;
  toggleFullScreen(): void;
  /** Go full screen or leave it (the window on desktop, the page on the web). */
  setFullScreen(on: boolean): void;
  openExternal(url: string): void;
  /** Save an exported file (image, text…) where the user chooses. */
  exportFile(suggestedName: string, data: Uint8Array | string, filter: FileFilter): Promise<SavedFile | null>;
  exportPdf(svg: string, width: number, height: number, suggestedName: string): Promise<SavedFile | null>;
  /** LAN sharing. Only the desktop app can host. */
  canHost: boolean;
  hostStart(title: string, hostName?: string): Promise<HostInfo>;
  hostStop(): Promise<void>;
  discoverHosts(): Promise<FoundHost[]>;
  host?: HostControls;
  lan?: LanApi;
  firewall?: FirewallApi;
  drive?: DriveApi;
}

function desktopPlatform(bridge: DesktopBridge): Platform {
  return {
    kind: 'desktop',
    openFile: () => bridge.openFile(),
    openPath: (p) => bridge.openPath(p),
    save: (content, name, path) => (path ? bridge.saveFile(path, content) : bridge.saveFileAs(name, content)),
    saveAs: (content, name) => bridge.saveFileAs(name, content),
    recentFiles: () => bridge.recentFiles(),
    setDirty: (d) => bridge.setDirty(d),
    setTitle: (t) => bridge.setTitle(t),
    toggleFullScreen: () => bridge.toggleFullScreen(),
    setFullScreen: (on) => bridge.setFullScreen(on),
    openExternal: (url) => bridge.openExternal(url),
    exportFile: (name, data, filter) => bridge.exportFile(name, data, filter),
    exportPdf: (svg, w, h, name) => bridge.exportPdf(svg, w, h, name),
    canHost: true,
    hostStart: (title, hostName) => bridge.hostStart(title, hostName),
    hostStop: () => bridge.hostStop(),
    discoverHosts: () => bridge.discoverHosts(),
    lan: {
      setMe: (me) => bridge.lanSetMe(me),
      nearby: () => bridge.lanNearby(),
      invite: (id, role, from) => bridge.lanInvite(id, role, from),
      onNearby: (h) => bridge.onNearby(h),
      onInvitation: (h) => bridge.onInvitation(h),
    },
    host: {
      approve: (id, role, always) => bridge.hostAction('approve', id, role, always),
      deny: (id) => bridge.hostAction('deny', id),
      setRole: (id, role) => bridge.hostAction('setRole', id, role),
      remove: (id) => bridge.hostAction('remove', id),
      forget: (deviceId) => bridge.hostAction('forget', deviceId),
      setAutoAdmit: (kind, on) => bridge.hostAction('setAutoAdmit', kind, on),
      onState: (h) => bridge.onHostState(h),
    },
    firewall:
      bridge.firewallStatus && bridge.allowFirewall
        ? { status: () => bridge.firewallStatus!(), allow: () => bridge.allowFirewall!() }
        : undefined,
    drive: driveApi(bridge),
  };
}

/** iPhone and iPad, including iPads that report themselves as a Mac. */
export function isAppleMobile(nav: { userAgent: string; platform?: string; maxTouchPoints?: number } = navigator): boolean {
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1);
}

function webPlatform(): Platform {
  const ios = typeof navigator !== 'undefined' && isAppleMobile();
  const download = async (content: string | Uint8Array, name: string, type = 'application/json'): Promise<SavedFile | null> => {
    const blob = new Blob([content as BlobPart], { type });
    // iPhone: the share sheet offers "Save to Files", which a plain download does not do well.
    if (ios && typeof File !== 'undefined' && navigator.canShare) {
      const file = new File([blob], name, { type });
      if (navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          return { name };
        } catch (e) {
          if ((e as Error).name === 'AbortError') return null;
        }
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { name };
  };
  return {
    kind: 'web',
    openFile: () =>
      new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        // iPhone greys out files whose type it does not know, such as .amap.
        if (!ios) input.accept = '.amap,application/json';
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return resolve(null);
          resolve({ name: file.name, content: await file.text() });
        };
        input.click();
      }),
    save: async (content, name) => download(content, name),
    saveAs: async (content, name) => download(content, name),
    recentFiles: async () => [],
    setDirty: () => {},
    setTitle: (t) => {
      document.title = t;
    },
    setFullScreen: (on) => {
      if (on && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
      else if (!on && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    },
    toggleFullScreen: () => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.();
    },
    openExternal: (url) => window.open(url, '_blank', 'noopener'),
    exportFile: async (name, data, filter) => {
      const ext = filter.extensions[0];
      const type = ext === 'png' ? 'image/png' : ext === 'svg' ? 'image/svg+xml' : ext === 'html' ? 'text/html' : 'text/plain';
      return download(data, name, type);
    },
    exportPdf: async (svg, _w, _h, name) => {
      // Browsers: print the drawing; the print dialog offers "Save as PDF".
      const win = window.open('', '_blank');
      if (!win) throw new Error('Allow pop-ups to export a PDF.');
      win.document.write(`<!doctype html><title>${name}</title><style>@page{margin:10mm}body{margin:0}svg{max-width:100%;height:auto}</style>${svg}`);
      win.document.close();
      win.onload = () => win.print();
      setTimeout(() => win.print(), 500);
      return { name };
    },
    canHost: false,
    hostStart: async () => {
      throw new Error('Hosting needs the desktop app. You can still join a map someone else is sharing.');
    },
    hostStop: async () => {},
    discoverHosts: async () => [],
  };
}

const MOBILE_FOLDER = 'Argument Mapper';

interface NativeHost { name: string; title: string; hostName: string; address: string; port: number }
interface LanDiscoveryPlugin {
  start(): Promise<{ hosts: NativeHost[] }>;
  stop(): Promise<void>;
  addListener(event: 'hosts', cb: (r: { hosts: NativeHost[] }) => void): Promise<{ remove(): Promise<void> }>;
}

/**
 * The Android app finds maps shared from the desktop app on the same Wi-Fi with Android's own
 * mDNS (a small native plugin in android/). It can't be invited itself, so it has no inbox.
 */
function mobileLan(): LanApi {
  const plugin = registerPlugin<LanDiscoveryPlugin>('LanDiscovery');
  const toNearby = (hosts: NativeHost[]): Nearby => ({
    hosts: hosts.map((h) => ({ name: h.name, title: h.title, hostName: h.hostName || undefined, address: h.address, port: h.port, people: null })),
    people: [],
  });
  let started: Promise<Nearby> | null = null;
  const start = () => (started ??= plugin.start().then((r) => toNearby(r.hosts)).catch(() => { started = null; return { hosts: [], people: [] }; }));
  return {
    invitable: false,
    setMe: async () => {},
    nearby: () => start(),
    invite: async () => {
      throw new Error('Inviting people needs the desktop app.');
    },
    onNearby: (h) => {
      void plugin.addListener('hosts', (r) => h(toNearby(r.hosts))).catch(() => {});
    },
    onInvitation: () => {},
  };
}

/** Base64 of a file's bytes, for the native file plugins. */
function toBase64(data: Uint8Array | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * The Android app: the web app inside a WebView, with files kept in Documents/Argument Mapper
 * and exports handed to the Android share sheet (save to Drive, send in a chat…).
 */
function mobilePlatform(): Platform {
  const web = webPlatform();
  const fs = () => import('@capacitor/filesystem');
  const writeDoc = async (content: string, name: string): Promise<SavedFile> => {
    const { Filesystem, Directory, Encoding } = await fs();
    const safe = name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Untitled.amap';
    const r = await Filesystem.writeFile({
      path: `${MOBILE_FOLDER}/${safe}`,
      data: content,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    return { name: safe, path: r.uri };
  };
  const share = async (name: string, data: Uint8Array | string): Promise<SavedFile> => {
    const { Filesystem, Directory } = await fs();
    const { Share } = await import('@capacitor/share');
    const r = await Filesystem.writeFile({ path: `exports/${name}`, data: toBase64(data), directory: Directory.Cache, recursive: true });
    try {
      await Share.share({ title: name, files: [r.uri] });
    } catch (e) {
      // Closing the share sheet without picking anything is not an error.
      if (/cancel/i.test((e as Error).message ?? '')) return { name };
      throw e;
    }
    return { name };
  };
  return {
    ...web,
    kind: 'mobile',
    lan: mobileLan(),
    openFile: () =>
      new Promise((resolve) => {
        // Android's picker doesn't know the .amap type, so don't filter by it.
        const input = document.createElement('input');
        input.type = 'file';
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return resolve(null);
          resolve({ name: file.name, content: await file.text() });
        };
        input.click();
      }),
    save: (content, name) => writeDoc(content, name),
    saveAs: (content, name) => writeDoc(content, name),
    setFullScreen: () => {},
    toggleFullScreen: () => {},
    exportFile: (name, data) => share(name, data),
    exportPdf: async () => {
      throw new Error('PDF export is not available on Android yet. Export an image (PNG or SVG) instead.');
    },
  };
}

export const platform: Platform =
  typeof window !== 'undefined' && window.argmapDesktop
    ? desktopPlatform(window.argmapDesktop)
    : Capacitor.isNativePlatform()
      ? mobilePlatform()
      : webPlatform();
