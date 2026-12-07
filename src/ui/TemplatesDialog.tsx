import { Editor } from '../editor';
import { TEMPLATES, Template } from '../model/templates';
import { Dialog } from './Dialogs';

/** A small drawing of a template's shape: the claim and how many reasons and objections it has. */
function Thumb({ t }: { t: Template }) {
  const roots = t.map.roots;
  const w = 120, h = 64;
  const slot = w / roots.length;
  return (
    <svg className="template-thumb" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {roots.map((r, i) => {
        const kids = [...(r.reasons ?? []).map(() => 'r'), ...(r.objections ?? []).map(() => 'o')];
        const cx = slot * i + slot / 2;
        const cw = Math.min(slot - 8, 50);
        return (
          <g key={i}>
            <rect x={cx - cw / 2} y={6} width={cw} height={14} rx={4} className="tt-claim" />
            {kids.map((k, j) => {
              const kw = Math.min(22, (slot - 6) / kids.length - 3);
              const kx = slot * i + 3 + j * (kw + 3) + ((slot - 6) - kids.length * (kw + 3)) / 2;
              return (
                <g key={j}>
                  <path d={`M${kx + kw / 2} 38 V30 H${cx} V20`} className={k === 'r' ? 'tt-r-line' : 'tt-o-line'} fill="none" />
                  <rect x={kx} y={38} width={kw} height={12} rx={3} className={k === 'r' ? 'tt-r' : 'tt-o'} />
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

export function TemplatesDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  return (
    <Dialog title="Start from a template" onClose={onClose}>
      <div className="templates">
        {TEMPLATES.map((t) => (
          <button key={t.id} className="template-card" onClick={() => { onClose(); void editor.newFromTemplate(t.map); }}>
            <Thumb t={t} />
            <strong>{t.name}</strong>
            <span>{t.blurb}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
