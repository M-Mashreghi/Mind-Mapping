import { Editor } from '../editor';
import { SAMPLE } from '../model/templates';
import { Logo } from './Logo';

const KEY = 'argument-mapper:welcomed';

/** Whether to greet someone opening the app for the first time. */
export function shouldWelcome(editor: Editor): boolean {
  if (editor.pendingJoin || editor.file.dirty) return false;
  try {
    return !localStorage.getItem(KEY);
  } catch {
    return false;
  }
}

export function markWelcomed(): void {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    /* ignore */
  }
}

const TOUCH_TIPS: [string, string][] = [
  ['Write your claim', 'Tap the box at the top to select it, then tap Edit.'],
  ['Add reasons and objections', 'With a box selected, tap Reason (green), Objection (red) or Co-premise in the bar at the bottom.'],
  ['Move things around', 'Drag a box onto another to attach it. Pinch to zoom, drag empty space to pan, long-press a box for its menu.'],
  ['Find anything', 'Find and Outline in the bottom bar search the map or show it as a list.'],
  ['Share it', 'Join a map someone shares on the same Wi-Fi with the share button at the top, or by scanning their QR code.'],
];

const TIPS: [string, string][] = [
  ['Write your claim', 'Double-click the box at the top, or just start typing when it is selected.'],
  ['Add reasons and objections', 'Alt+S adds a green reason, Alt+O a red objection. Tab adds a co-premise beside a box.'],
  ['Move things around', 'Drag a box onto another to attach it, or onto empty space to unlink it. Boxes line up as you drag.'],
  ['Find anything', 'Ctrl+K runs any command or jumps to a box. The overview in the corner shows the whole map.'],
  ['Share it', 'Share lets people on the same Wi-Fi join from the app, a browser or by scanning a QR code.'],
];

/** The first-run card: a few tips and a way into a sample map. */
export function Welcome({ editor, onClose, touch }: { editor: Editor; onClose: () => void; touch?: boolean }) {
  const done = (then?: () => void) => {
    markWelcomed();
    onClose();
    then?.();
  };
  return (
    <div className="dialog-backdrop">
      <div className="dialog welcome" role="dialog" aria-modal="true" aria-label="Welcome">
        <div className="welcome-head">
          <Logo />
          <h2>Welcome to Argument Mapper</h2>
          <button className="icon-button" onClick={() => done()} aria-label="Close">×</button>
        </div>
        <p className="muted">Lay out a claim, the reasons for it and the objections against it. Five things to know:</p>
        <ol className="welcome-tips">
          {(touch ? TOUCH_TIPS : TIPS).map(([title, text]) => (
            <li key={title}><strong>{title}</strong><span>{text}</span></li>
          ))}
        </ol>
        <div className="welcome-actions">
          <button className="primary" onClick={() => done(() => void editor.newFromTemplate(SAMPLE))}>Explore a sample map</button>
          <button onClick={() => done(() => window.dispatchEvent(new CustomEvent('argmap:templates')))}>Start from a template</button>
          <button onClick={() => done()}>Empty map</button>
          <button className="link-button" onClick={() => done(() => void editor.open())}>Open a file…</button>
        </div>
      </div>
    </div>
  );
}
