import { QrCode } from './QrCode';
import { useEffect, useState } from 'react';
import { Editor, parseAddress } from '../editor';
import { FirewallStatus, platform, Role } from '../platform/platform';
import { randomColor } from '../collab/session';
import { Dialog } from './Dialogs';

const COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0ca678', '#d6336c', '#5f3dc4'];

/** Host a map on the local network, or join one, and see who is connected. */
export function ShareDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [name, setName] = useState(editor.user?.name ?? '');
  const [color, setColor] = useState(editor.user?.color ?? randomColor());
  const [address, setAddress] = useState(editor.pendingJoin?.address ?? '');
  const [want, setWant] = useState<Role>('edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const collab = editor.collab;
  // Whether the address typed (or opened) is a host's view-only address.
  const viewOnlyAddress = useViewOnlyAddress(collab || editor.joining ? '' : address || (platform.kind === 'web' ? location.host : ''));
  const wantNow: Role = viewOnlyAddress ? 'view' : want;

  const saveUser = (): boolean => {
    if (!name.trim()) {
      setError('Enter your name so others can see who you are.');
      return false;
    }
    editor.setUser({ name, color });
    return true;
  };

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    if (!saveUser()) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copy = (text: string, what: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    });
  };

  const you = (
    <section className="share-you">
      <label>
        Your name
        <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && editor.setUser({ name, color })} placeholder="e.g. Sara" autoFocus={!editor.user} />
      </label>
      <div className="share-colors" role="radiogroup" aria-label="Your colour">
        {COLORS.map((c) => (
          <button key={c} role="radio" aria-checked={c === color} className={`share-color${c === color ? ' on' : ''}`} style={{ background: c }}
            aria-label={c} onClick={() => { setColor(c); if (name.trim()) editor.setUser({ name, color: c }); }} />
        ))}
      </div>
      {platform.lan && platform.lan.invitable !== false ? (
        <label className="share-visible">
          <input type="checkbox" checked={editor.lanVisible} onChange={(e) => editor.setLanVisible(e.target.checked)} />
          Let people on this network see me and invite me
        </label>
      ) : null}
    </section>
  );

  if (collab) {
    const peers = editor.peers;
    const host = collab.host;
    const addrs = host ? (host.addresses.length ? host.addresses : ['127.0.0.1']) : [];
    const editLinks = host ? addrs.map((a) => `http://${a}:${host.port}`) : [];
    const viewLinks = host ? addrs.map((a) => `http://${a}:${host.viewPort}`) : [];
    const hs = editor.hostState;
    const h = platform.host;
    return (
      <Dialog title={collab.role === 'host' ? 'Sharing on your network' : 'Shared map'} onClose={onClose}>
        <div className="share">
          {you}
          {host ? (
            <section>
              <p className="muted">
                Give the edit link to people who should change the map with you, and the view-only link to people who should only look.
                They open it in any browser on the same network, scan the code with a phone, or type the address in the app under <b>Join</b>.
                Under each link, choose whether everyone gets in at once or you are asked about each person. Everyone who joins can save a copy to their own device.
              </p>
              <div className="share-links">
                <ShareLink
                  title="Can edit"
                  hint="People can change the map with you."
                  base={editLinks[0]}
                  copied={copied === 'edit'}
                  onCopy={() => copy(`${editLinks[0]}/?join`, 'edit')}
                  auto={hs?.autoAdmit?.edit}
                  onAuto={h ? (on) => void h.setAutoAdmit('edit', on) : undefined}
                />
                <ShareLink
                  title="View only"
                  hint="People can look and follow along, but not change anything."
                  base={viewLinks[0]}
                  copied={copied === 'view'}
                  onCopy={() => copy(`${viewLinks[0]}/?join`, 'view')}
                  auto={hs?.autoAdmit?.view}
                  onAuto={h ? (on) => void h.setAutoAdmit('view', on) : undefined}
                />
              </div>
              {addrs.length > 1 ? (
                <p className="share-address">
                  Also reachable at:{' '}
                  {addrs.slice(1).map((a) => <code key={a}>{a}:{host.port} (edit), {a}:{host.viewPort} (view only)</code>)}
                </p>
              ) : null}
              <FirewallNote />
            </section>
          ) : (
            <section>
              <p>
                Connected to <code>{collab.httpBase.replace(/^https?:\/\//, '')}</code>
                {collab.readOnly ? ' as view only.' : ' with edit access.'}{' '}
                <span className={`share-status ${collab.session.status}`}>{collab.session.status === 'connected' ? 'Live' : 'Reconnecting…'}</span>
              </p>
              <div className="share-copy">
                <button onClick={() => void editor.saveCopy()}>Save a copy to this device</button>
                <span className="muted">Keeps the map as it is now in a file of your own. You stay connected.</span>
              </div>
              <p className="muted">When you leave, you also keep a copy of the map that you can save.</p>
            </section>
          )}
          {host && hs?.requests.length ? (
            <section>
              <h3>Asking to join ({hs.requests.length})</h3>
              <ul className="share-people">
                {hs.requests.map((r) => <RequestRow key={r.id} editor={editor} request={r} />)}
              </ul>
            </section>
          ) : null}
          <section>
            {host && hs && h ? (
              <>
                <h3>People ({hs.guests.filter((g) => g.online).length + 1} here)</h3>
                <ul className="share-people">
                  <li>
                    <span className="avatar" style={{ background: editor.user?.color }}>{initial(editor.user?.name)}</span>
                    <span className="who">{editor.user?.name} (you, host)</span>
                  </li>
                  {hs.guests.map((g) => (
                    <li key={g.id} className={g.online ? '' : 'away'}>
                      <span className="avatar" style={{ background: g.color }}>{initial(g.name)}</span>
                      <span className="who">
                        <span dir="auto">{g.name}</span>
                        <small>{g.online ? 'Here now' : 'Not connected'}{g.trusted ? ' · Always allowed' : ''}</small>
                      </span>
                      <select aria-label={`What ${g.name} can do`} value={g.role} onChange={(e) => void h.setRole(g.id, e.target.value as Role)}
                        title={g.viewLink ? 'Came in through the view-only address, so they can only look.' : undefined}>
                        <option value="edit" disabled={g.viewLink}>Can edit</option>
                        <option value="view">View only</option>
                      </select>
                      <button className="link-button danger-text" onClick={() => void h.remove(g.id)} title="Send them out. They have to ask again to come back.">Remove</button>
                    </li>
                  ))}
                </ul>
                {!hs.guests.length ? <p className="muted">No one has joined yet.</p> : null}
              </>
            ) : (
              <>
                <h3>People here ({peers.length + 1})</h3>
                <ul className="share-people">
                  <li><span className="avatar" style={{ background: editor.user?.color }}>{initial(editor.user?.name)}</span><span className="who">{editor.user?.name} (you)</span></li>
                  {peers.map((p) => (
                    <li key={p.clientId}><span className="avatar" style={{ background: p.user.color }}>{initial(p.user.name)}</span><span className="who" dir="auto">{p.user.name}</span></li>
                  ))}
                </ul>
              </>
            )}
          </section>
          {host && hs && platform.lan ? <InviteNearby editor={editor} /> : null}
          {host && hs && h && hs.trusted.length ? (
            <section>
              <h3>Always allowed</h3>
              <p className="muted">These people get in without asking, whenever you share a map.</p>
              <ul className="share-people">
                {hs.trusted.map((t) => (
                  <li key={t.deviceId}>
                    <span className="who"><span dir="auto">{t.name}</span><small>{t.role === 'edit' ? 'Can edit' : 'View only'}</small></span>
                    <button className="link-button" onClick={() => void h.forget(t.deviceId)}>Stop allowing</button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {error ? <p className="share-error" role="alert">{error}</p> : null}
          <div className="dialog-actions">
            <button className="danger" onClick={() => void editor.leave().then(onClose)}>
              {collab.role === 'host' ? 'Stop sharing' : 'Leave'}
            </button>
            <button className="primary" onClick={onClose}>Done</button>
          </div>
        </div>
      </Dialog>
    );
  }

  const joining = editor.joining;
  return (
    <Dialog title="Work together on your network" onClose={() => { editor.cancelJoin(); onClose(); }}>
      <div className="share">
        {you}
        {platform.canHost && !joining ? (
          <section>
            <h3>Share this map</h3>
            <p className="muted">Others on the same Wi-Fi or office network can ask to join. You decide who gets in and whether they can edit. Your file stays on this computer and keeps saving here.</p>
            <button className="primary" disabled={busy} onClick={() => void run(() => editor.startHosting())}>Start sharing</button>
            <FirewallNote />
          </section>
        ) : null}
        <section>
          <h3>Join a shared map</h3>
          {joining ? (
            <div className="share-waiting" role="status">
              <span className="spinner" aria-hidden="true" />
              <div>
                <strong>{joining.waiting ? 'Waiting for the host to let you in…' : 'Contacting the host…'}</strong>
                <p className="muted">You asked to {joining.want === 'edit' ? 'edit' : 'view'} the map at <code>{joining.address}</code>.</p>
              </div>
              <button onClick={() => editor.cancelJoin()}>Cancel</button>
            </div>
          ) : (
            <>
              {platform.lan ? (
                editor.nearby.hosts.length ? (
                  <ul className="share-found">
                    {editor.nearby.hosts.map((h) => (
                      <li key={`${h.address}:${h.port}`}>
                        <button className={address === `${h.address}:${h.port}` ? 'on' : ''} onClick={() => setAddress(`${h.address}:${h.port}`)}>
                          <strong dir="auto">{h.title || 'Untitled map'}</strong>
                          <span>
                            {h.hostName ? <>Shared by <b dir="auto">{h.hostName}</b> · </> : null}
                            {h.people != null ? `${h.people} ${h.people === 1 ? 'person' : 'people'} here` : h.address}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted share-looking"><span className="spinner small" aria-hidden="true" /> Looking for shared maps on this network… You can also type an address.</p>
                )
              ) : null}
              <form
                className="share-join"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    if (await editor.join(address || location.host, wantNow)) onClose();
                  });
                }}
              >
                <label>
                  Address
                  <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="192.168.1.20:47821" />
                </label>
                <div className="share-want" role="radiogroup" aria-label="What you want to do">
                  <button type="button" role="radio" aria-checked={wantNow === 'edit'} className={wantNow === 'edit' ? 'on' : ''} disabled={viewOnlyAddress}
                    onClick={() => setWant('edit')}>Edit</button>
                  <button type="button" role="radio" aria-checked={wantNow === 'view'} className={wantNow === 'view' ? 'on' : ''} onClick={() => setWant('view')}>Only view</button>
                </div>
                {viewOnlyAddress ? <p className="muted share-viewonly-note">This is a view-only address: you can look at the map and save a copy, but not change it.</p> : null}
                <button type="submit" className="primary" disabled={busy || !(address.trim() || platform.kind === 'web')}>Ask to join</button>
              </form>
            </>
          )}
        </section>
        {error ? <p className="share-error" role="alert">{error}</p> : null}
      </div>
    </Dialog>
  );
}

/**
 * On Windows, the firewall often keeps the other laptop out: the Wi-Fi is marked public, or
 * someone pressed Cancel on Windows' question. Offer to let the app in on every network.
 */
function FirewallNote() {
  const fw = platform.firewall;
  const [status, setStatus] = useState<FirewallStatus | 'working' | 'done' | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    void fw?.status().then((s) => live && setStatus(s)).catch(() => {});
    return () => {
      live = false;
    };
  }, [fw]);
  if (!fw || !status || status === 'ok' || status === 'unsupported') return null;
  if (status === 'done') return <p className="share-firewall ok" role="status">Argument Mapper is allowed through Windows Firewall on every network.</p>;
  return (
    <div className="share-firewall" role="note">
      <p>
        Windows Firewall can stop other computers from reaching Argument Mapper, especially on a Wi-Fi network marked as public.
        Allow it on every network so others can find you and join. Windows will ask for permission.
      </p>
      {status === 'failed' ? <p className="share-error">Windows did not allow it. Press Allow again and choose Yes when Windows asks.</p> : null}
      <button
        disabled={status === 'working'}
        onClick={() => {
          setStatus('working');
          void fw.allow().then((ok) => setStatus(ok ? 'done' : 'failed')).catch(() => setStatus('failed'));
        }}
      >
        {status === 'working' ? 'Waiting for Windows…' : 'Allow through firewall'}
      </button>
    </div>
  );
}

/** People on the network who have the app open: the host can invite them in. */
function InviteNearby({ editor }: { editor: Editor }) {
  const hs = editor.hostState!;
  const inside = new Set(hs.guests.filter((g) => g.online).map((g) => g.deviceId));
  const people = editor.nearby.people.filter((p) => !inside.has(p.deviceId));
  return (
    <section>
      <h3>On your network</h3>
      {people.length ? (
        <ul className="share-people">
          {people.map((p) => <InviteRow key={p.deviceId} editor={editor} person={p} invited={hs.invited.find((i) => i.deviceId === p.deviceId)?.role} />)}
        </ul>
      ) : (
        <p className="muted">Nobody else with the app open was found on this network. People appear here when they open Argument Mapper.</p>
      )}
    </section>
  );
}

function InviteRow({ editor, person: p, invited }: { editor: Editor; person: import('../platform/platform').NearbyPerson; invited?: Role }) {
  const [role, setRole] = useState<Role>('edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <li>
      <span className="avatar" style={{ background: p.color || '#868e96' }}>{initial(p.name)}</span>
      <span className="who">
        <span dir="auto">{p.name}</span>
        <small className={error ? 'danger-text' : ''}>{error ?? (invited ? `Invited to ${invited === 'edit' ? 'edit' : 'view'} · waiting for them` : 'Has the app open')}</small>
      </span>
      <select aria-label={`Invite ${p.name} to`} value={role} onChange={(e) => setRole(e.target.value as Role)}>
        <option value="edit">To edit</option>
        <option value="view">To view</option>
      </select>
      <button className="invite-button" disabled={busy} onClick={() => {
        setBusy(true);
        setError(null);
        void editor.inviteNearby(p.deviceId, role).catch((e) => setError((e as Error).message)).finally(() => setBusy(false));
      }}>{invited ? 'Invite again' : 'Invite'}</button>
    </li>
  );
}

/** One of the host's two addresses: the link to copy and a QR code for phones. */
function ShareLink({ title, hint, base, copied, onCopy, auto, onAuto }: {
  title: string; hint: string; base: string; copied: boolean; onCopy: () => void;
  /** Whether people with this link get in without asking. */
  auto?: boolean;
  onAuto?: (on: boolean) => void;
}) {
  return (
    <div className="share-link-card">
      <h4>{title}</h4>
      <p className="muted">{hint}</p>
      <div className="share-link">
        <code>{base.replace('http://', '')}</code>
        <button onClick={onCopy}>{copied ? 'Copied' : 'Copy link'}</button>
      </div>
      <QrCode text={`${base}/?join`} size={140} label={`QR code to join this map: ${title.toLowerCase()}`} />
      {onAuto ? (
        <div className="share-want small share-auto" role="radiogroup" aria-label={`Who gets in with the ${title.toLowerCase()} link`}>
          <button type="button" role="radio" aria-checked={!auto} className={!auto ? 'on' : ''} onClick={() => onAuto(false)}
            title="You are asked about each person before they get in">Ask me each time</button>
          <button type="button" role="radio" aria-checked={!!auto} className={auto ? 'on' : ''} onClick={() => onAuto(true)}
            title="Anyone with this link gets in at once. People you remove still have to ask.">Let everyone in</button>
        </div>
      ) : null}
    </div>
  );
}

/** Ask the host at `address` whether it is its view-only address. False while unknown. */
function useViewOnlyAddress(address: string): boolean {
  const [viewOnly, setViewOnly] = useState<{ address: string; value: boolean } | null>(null);
  useEffect(() => {
    if (!address.trim()) return;
    let base: string;
    try {
      base = parseAddress(address).httpBase;
    } catch {
      return;
    }
    const abort = new AbortController();
    const timer = setTimeout(() => {
      void fetch(`${base}/api/info`, { cache: 'no-store', signal: abort.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((info) => setViewOnly({ address, value: !!info?.viewOnly }))
        .catch(() => {});
    }, 300);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [address]);
  return !!address.trim() && viewOnly?.address === address && viewOnly.value;
}

/** One person asking to join: let them in this time, always, or not at all. */
export function RequestRow({ editor, request: r }: { editor: Editor; request: import('../platform/platform').JoinRequest }) {
  const [role, setRole] = useState<Role>(r.viewLink ? 'view' : r.want);
  const [busy, setBusy] = useState(false);
  const answer = (a: 'once' | 'always' | 'deny') => {
    setBusy(true);
    void editor.answerRequest(r.id, a, role).finally(() => setBusy(false));
  };
  return (
    <li className="join-request">
      <span className="avatar" style={{ background: r.color || '#868e96' }}>{initial(r.name)}</span>
      <div className="who">
        {r.viewLink ? (
          <span><strong dir="auto">{r.name}</strong> wants to view this map <small className="muted">(view-only address)</small></span>
        ) : (
          <>
            <span><strong dir="auto">{r.name}</strong> wants to {r.want === 'edit' ? 'edit' : 'view'} this map</span>
            <div className="share-want small" role="radiogroup" aria-label={`What ${r.name} can do`}>
              <button type="button" role="radio" aria-checked={role === 'edit'} className={role === 'edit' ? 'on' : ''} onClick={() => setRole('edit')}>Can edit</button>
              <button type="button" role="radio" aria-checked={role === 'view'} className={role === 'view' ? 'on' : ''} onClick={() => setRole('view')}>View only</button>
            </div>
          </>
        )}
        <div className="join-actions">
          <button className="primary" disabled={busy} onClick={() => answer('once')} title="Let them in while you share this map">Allow this time</button>
          <button disabled={busy} onClick={() => answer('always')} title="Let them in now and whenever you share in future">Always allow</button>
          <button className="link-button danger-text" disabled={busy} onClick={() => answer('deny')}>Don’t allow</button>
        </div>
      </div>
    </li>
  );
}

export function initial(name?: string): string {
  return (name?.trim()[0] ?? '?').toLocaleUpperCase();
}
