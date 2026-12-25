import { attachPicture } from './pickImage';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Editor } from '../editor';
import { useView } from './useView';
import { FontSize, REACTIONS } from '../model/types';
import { FONTS, FONT_SIZES, PALETTE, fontCss } from '../theme';
import { useDismiss } from './Menu';
import { Emoji } from './Emoji';
import { TagPicker } from './Tags';
import { fromRating, strengthColor } from '../model/strength';

type Pop = 'strength' | 'tags' | 'image' | 'font' | 'fill' | 'color' | 'size' | 'format' | 'align' | 'list' | 'react' | null;

/**
 * Floating toolbar above the selected box or sticky note. Each group of related settings
 * sits behind one button with a small arrow, so the bar stays short and calm:
 * fill and border · size · text colour · text style · alignment · list · link, note,
 * reaction · connect · Actions (everything else, with its shortcut).
 */
export function NodeToolbar({ editor, onMore, inline }: { editor: Editor; onMore: (x: number, y: number) => void; /** Laid out in a panel (phones) instead of floating over the box. */ inline?: boolean }) {
  const { zoom, x, y } = useView(editor);
  const [pop, setPop] = useState<Pop>(null);
  const close = useCallback(() => setPop(null), []);
  const ref = useDismiss(pop !== null, close);
  const [width, setWidth] = useState(0);
  const measured = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const w = measured.current?.offsetWidth ?? 0;
    if (w && w !== width) setWidth(w);
  });
  const id = editor.primary;
  const box = id ? editor.layout.boxes.get(id) : undefined;
  const node = editor.doc.get(id);
  if (!box || !node || editor.editing || editor.readOnly || editor.selection.length > 1 || editor.resizePreview || editor.dragging) return null;
  // Reasons and objections are styled from their line's own toolbar on the canvas.
  if (node.kind === 'reason' || node.kind === 'objection') return null;

  const half = width / 2 + 8;
  const left = Math.max(half, Math.min((box.x + box.w / 2) * zoom + x, editor.viewport.w - half));
  const top = box.y * zoom + y - 12;
  const below = top < 56;
  const style = node.style ?? {};
  const sticky = node.kind === 'sticky';
  const toggle = (p: Exclude<Pop, null>) => setPop(pop === p ? null : p);
  const size = style.size ?? editor.doc.theme.fontSize;
  const defaultFont = sticky ? 'hand' : editor.doc.theme.font;
  const currentFont = style.font ?? defaultFont;
  const align = style.align ?? 'center';

  const attachImage = () => attachPicture(editor, node.id);

  const swatches = (key: 'fill' | 'border' | 'color', label: string) => (
    <div className="tb-swatch-group">
      <span className="tb-pop-title">{label}</span>
      <div className="swatches" role="listbox" aria-label={label}>
        {PALETTE.map((c) => (
          <button key={c} className={`swatch-btn${style[key] === c ? ' on' : ''}`} style={{ background: c }} title={c} aria-label={`${label} ${c}`}
            onClick={() => editor.setStyle({ [key]: c })} />
        ))}
        <label className="swatch-custom" title="Custom colour">
          <input type="color" value={style[key] || '#888888'} onChange={(e) => editor.setStyle({ [key]: e.target.value })} />
          Custom
        </label>
        <button className="swatch-reset" onClick={() => editor.setStyle({ [key]: undefined })}>Default</button>
      </div>
    </div>
  );

  return (
    <div
      ref={(el) => {
        ref.current = el;
        measured.current = el;
      }}
      className={inline ? 'node-toolbar inline' : `node-toolbar${below ? ' below' : ''}`}
      style={inline ? undefined : below ? { left, top: (box.y + box.h) * zoom + y + 12 } : { left, top }}
      role="toolbar"
      aria-label={sticky ? 'Sticky note style' : 'Box style'}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="tb-item">
        <button className="tb-drop" title={sticky ? 'Note colour' : 'Fill and border'} aria-label="Fill colour" aria-expanded={pop === 'fill'} onClick={() => toggle('fill')}>
          <BucketIcon color={style.fill} /><Caret />
        </button>
        {pop === 'fill' ? (
          <div className="popover tb-colors">
            {swatches('fill', sticky ? 'Note colour' : 'Fill')}
            {sticky ? null : swatches('border', 'Border')}
          </div>
        ) : null}
      </div>
      <span className="tb-sep" />
      <div className="tb-item">
        <button className="tb-drop" title="Font" aria-label="Font" aria-expanded={pop === 'font'} onClick={() => toggle('font')}>
          <span className="tb-glyph" style={{ fontFamily: fontCss(currentFont) }}>Aa</span><Caret />
        </button>
        {pop === 'font' ? (
          <div className="popover tb-list tb-fonts" role="listbox" aria-label="Font">
            <button className={!style.font ? 'on' : ''} role="option" aria-selected={!style.font} onClick={() => { editor.setStyle({ font: undefined }); close(); }}>
              <span className="tb-check">{!style.font ? '✓' : ''}</span>Default ({FONTS.find((f) => f.id === defaultFont)?.label})
            </button>
            {FONTS.filter((f) => f.id !== 'vazir').map((f) => (
              <button key={f.id} className={style.font === f.id ? 'on' : ''} role="option" aria-selected={style.font === f.id}
                onClick={() => { editor.setStyle({ font: f.id }); close(); }}>
                <span className="tb-check">{style.font === f.id ? '✓' : ''}</span><span style={{ fontFamily: f.css, fontSize: 16 }}>{f.label.replace(/ \(.*\)$/, '')}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="tb-item">
        <button className="tb-drop tb-size" title="Text size (T / Shift+T)" aria-label="Font size" aria-expanded={pop === 'size'} onClick={() => toggle('size')}>
          {FONT_SIZES[size].label}<Caret />
        </button>
        {pop === 'size' ? (
          <div className="popover tb-list" role="listbox" aria-label="Text size">
            {(Object.keys(FONT_SIZES) as FontSize[]).map((s) => (
              <button key={s} className={size === s ? 'on' : ''} role="option" aria-selected={size === s}
                onClick={() => { editor.setStyle({ size: s }); close(); }}>
                <span style={{ fontSize: Math.min(18, FONT_SIZES[s].px) }}>{FONT_SIZES[s].label}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <span className="tb-sep" />
      <div className="tb-item">
        <button className="tb-drop" title="Text colour" aria-label="Text colour" aria-expanded={pop === 'color'} onClick={() => toggle('color')}>
          <span className="tb-color-chip" style={{ background: style.color || (sticky ? '#3b3200' : inline ? 'var(--ink)' : 'var(--dock-ink)') }} /><Caret />
        </button>
        {pop === 'color' ? <div className="popover tb-colors">{swatches('color', 'Text colour')}</div> : null}
      </div>
      <span className="tb-sep" />
      <div className="tb-item">
        <button className={`tb-drop${style.bold || style.italic || style.underline || style.strike ? ' on' : ''}`} title="Text style" aria-label="Text style" aria-expanded={pop === 'format'} onClick={() => toggle('format')}>
          <b className="tb-glyph">B</b><Caret />
        </button>
        {pop === 'format' ? (
          <div className="popover tb-row" role="group" aria-label="Text style">
            <button className={style.bold ? 'on' : ''} title="Bold (Ctrl+B)" aria-label="Bold" aria-pressed={!!style.bold} onClick={() => editor.toggleStyle('bold')}><b>B</b></button>
            <button className={style.italic ? 'on' : ''} title="Italic (Ctrl+I)" aria-label="Italic" aria-pressed={!!style.italic} onClick={() => editor.toggleStyle('italic')}><i>I</i></button>
            <button className={style.underline ? 'on' : ''} title="Underline (Ctrl+U)" aria-label="Underline" aria-pressed={!!style.underline} onClick={() => editor.toggleStyle('underline')}><u>U</u></button>
            <button className={style.strike ? 'on' : ''} title="Strikethrough (Ctrl+Shift+X)" aria-label="Strikethrough" aria-pressed={!!style.strike} onClick={() => editor.toggleStyle('strike')}><s>S</s></button>
          </div>
        ) : null}
      </div>
      <div className="tb-item">
        <button className="tb-drop" title="Alignment" aria-label="Text alignment" aria-expanded={pop === 'align'} onClick={() => toggle('align')}>
          <AlignIcon align={align} /><Caret />
        </button>
        {pop === 'align' ? (
          <div className="popover tb-row" role="group" aria-label="Alignment">
            {(['left', 'center', 'right'] as const).map((a) => (
              <button key={a} className={align === a ? 'on' : ''} aria-pressed={align === a} title={{ left: 'Align left', center: 'Align centre', right: 'Align right' }[a]} aria-label={{ left: 'Align left', center: 'Align centre', right: 'Align right' }[a]}
                onClick={() => { editor.setStyle({ align: a === 'center' ? undefined : a }); close(); }}>
                <AlignIcon align={a} />
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {sticky ? null : (
        <div className="tb-item">
          <button className="tb-drop" title="List" aria-label="List" aria-expanded={pop === 'list'} onClick={() => toggle('list')}>
            <ListIcon /><Caret />
          </button>
          {pop === 'list' ? (
            <div className="popover tb-list" role="group" aria-label="List">
              <button onClick={() => { editor.toggleList('bullet'); close(); }}><ListIcon /> Bulleted list <kbd>Ctrl+Shift+8</kbd></button>
              <button onClick={() => { editor.toggleList('number'); close(); }}><NumberIcon /> Numbered list <kbd>Ctrl+Shift+7</kbd></button>
            </div>
          ) : null}
        </div>
      )}
      <span className="tb-sep" />
      {sticky ? null : (
        <>
          <button className={node.link ? 'on' : ''} title="Link (Ctrl+Shift+K)" aria-label="Link" onClick={() => editor.editLink()}><LinkIcon /></button>
          <button className={node.note ? 'on' : ''} title="Notes (N)" aria-label="Notes" onClick={() => editor.toggleNotes(true)}><NoteIcon /></button>
          <div className="tb-item">
            <button className={`tb-tag${node.tags?.length ? ' on' : ''}`} title="Tags" aria-label="Tags" aria-expanded={pop === 'tags'} onClick={() => toggle('tags')}>#</button>
            {pop === 'tags' ? <TagPicker editor={editor} onDone={close} /> : null}
          </div>
          <div className="tb-item">
            <button className={node.strength ? 'on' : ''} title="How strong is it? (Alt+1 to Alt+5)" aria-label="Strength" aria-expanded={pop === 'strength'} onClick={() => toggle('strength')}>
              <StrengthIcon />
            </button>
            {pop === 'strength' ? (
              <div className="popover tb-strength" role="group" aria-label="Strength">
                <span className="tb-pop-title">How much do you accept this?</span>
                <div className="strength-dots">
                  {[1, 2, 3, 4, 5].map((r) => (
                    <button key={r} className={node.strength === r ? 'on' : ''} aria-pressed={node.strength === r} title={`${r} of 5 · ${['weak', 'doubtful', 'unsure', 'likely', 'strong'][r - 1]} (Alt+${r})`}
                      style={{ '--dot': strengthColor(fromRating(r)) } as React.CSSProperties}
                      onClick={() => { editor.rate(node.strength === r ? null : r); }}>{r}</button>
                  ))}
                </div>
                <span className="tb-pop-hint">Weak ← → strong. Claims above it get their strength from these ratings.</span>
                {node.strength ? <button className="link-button" onClick={() => { editor.rate(null); close(); }}>Clear rating</button> : null}
              </div>
            ) : null}
          </div>
          <div className="tb-item">
            <button title="React" aria-label="React" aria-expanded={pop === 'react'} onClick={() => toggle('react')}><Emoji e="😊" size={16} /></button>
            {pop === 'react' ? (
              <div className="popover reactions" role="listbox" aria-label="Reactions">
                {REACTIONS.map((r) => (
                  <button key={r} title={r} aria-label={r} onClick={() => { editor.toggleReaction(node.id, r); close(); }}><Emoji e={r} size={22} /></button>
                ))}
                <button className="reaction-comment" onClick={() => { editor.toggleNotes(true); close(); }}>Comment…</button>
              </div>
            ) : null}
          </div>
          <span className="tb-sep" />
        </>
      )}
      {inline || sticky ? null : (
        <div className="tb-item">
          <button className={node.image ? 'on' : ''} title={node.image ? 'Picture' : 'Attach a picture to this box'} aria-label="Picture" aria-expanded={pop === 'image'}
            onClick={() => node.image ? toggle('image') : attachImage()}><ImageIcon /></button>
          {pop === 'image' ? (
            <div className="popover tb-list" role="menu" aria-label="Picture">
              <button role="menuitem" onClick={() => { close(); attachImage(); }}>Replace picture…</button>
              <button role="menuitem" onClick={() => { close(); editor.setImage(node.id, null); }}>Remove picture</button>
            </div>
          ) : null}
        </div>
      )}
      {inline || sticky ? null : <button title="Add a sticky note on this box (Alt+N)" aria-label="Add sticky note" onClick={() => { close(); editor.addSticky(); }}><StickyIcon /></button>}
      {inline ? null : <button className={editor.connecting ? 'on' : ''} title="Draw an arrow to another box (or Alt+Click it)" aria-label="Connect to another box" onClick={() => editor.startConnecting()}><ConnectIcon /></button>}
      {inline ? null : <span className="tb-sep" />}
      {inline ? null : <button className="tb-more" title="Actions" aria-label="More actions" onClick={(e) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        close();
        onMore(r.left, r.bottom + 8);
      }}><MoreIcon /></button>}
    </div>
  );
}

const svg = { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

function Caret() {
  return <svg className="tb-caret" width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d="M1.5 3l2.5 2.5L6.5 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function BucketIcon({ color }: { color?: string }) {
  return (
    <svg {...svg}>
      <path d="M3.5 8.5l5-5 5.5 5.5-5 5a1.4 1.4 0 0 1-2 0L3.5 10.5a1.4 1.4 0 0 1 0-2z" />
      <path d="M3.5 9.5h10.2" />
      <path d="M15.3 11.5s1.2 1.5 1.2 2.3a1.2 1.2 0 0 1-2.4 0c0-.8 1.2-2.3 1.2-2.3z" fill={color || 'currentColor'} stroke={color ? 'currentColor' : 'none'} strokeWidth="0.8" />
    </svg>
  );
}

function ListIcon() {
  return <svg {...svg}><path d="M7 5h8M7 9h8M7 13h8" /><circle cx="3.5" cy="5" r=".9" fill="currentColor" /><circle cx="3.5" cy="9" r=".9" fill="currentColor" /><circle cx="3.5" cy="13" r=".9" fill="currentColor" /></svg>;
}

function NumberIcon() {
  return <svg {...svg}><path d="M7 5h8M7 9h8M7 13h8" /><path d="M2.5 3.8l1-.6v3.3M2.6 10.6c.2-.6 1.7-.7 1.7.2 0 .7-1.8 1.4-1.8 2h1.9" strokeWidth="1.1" /></svg>;
}

function LinkIcon() {
  return <svg {...svg}><path d="M7.6 10.4a3 3 0 0 0 4.2 0l2.4-2.4a3 3 0 0 0-4.2-4.2L9 4.8" /><path d="M10.4 7.6a3 3 0 0 0-4.2 0L3.8 10a3 3 0 0 0 4.2 4.2l1-1" /></svg>;
}

function NoteIcon() {
  return <svg {...svg}><path d="M4 3h10v8l-4 4H4z" /><path d="M10 15v-4h4" /><path d="M6.5 6.5h5M6.5 9h3" /></svg>;
}

function ImageIcon() {
  return <svg {...svg}><rect x="2.5" y="3.5" width="13" height="11" rx="1.5" /><circle cx="6.5" cy="7.5" r="1.3" /><path d="M3 13l4-4 3 3 2-2 3.5 3.5" /></svg>;
}

function StickyIcon() {
  return <svg {...svg}><path d="M3.5 3.5h11v7l-4 4h-7z" /><path d="M10.5 14.5v-4h4" /><path d="M6.5 7h5M6.5 9.5h3" /></svg>;
}

function ConnectIcon() {
  return <svg {...svg}><circle cx="4" cy="14" r="1.6" /><path d="M5.3 12.8C7 7 10 5 14.5 4.5" /><path d="M12 3l2.6 1.5L13.3 7" /></svg>;
}

function MoreIcon() {
  return <svg {...svg}><circle cx="4" cy="9" r="1.2" fill="currentColor" stroke="none" /><circle cx="9" cy="9" r="1.2" fill="currentColor" stroke="none" /><circle cx="14" cy="9" r="1.2" fill="currentColor" stroke="none" /></svg>;
}

function AlignIcon({ align }: { align: 'left' | 'center' | 'right' }) {
  const lines = [[2, 14], [4, 12], [2, 14], [5, 11]];
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      {lines.map(([a, b], i) => {
        const w = b - a;
        const x1 = align === 'left' ? 2 : align === 'right' ? 14 - w : a;
        return <line key={i} x1={x1} x2={x1 + w} y1={3 + i * 3.3} y2={3 + i * 3.3} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />;
      })}
    </svg>
  );
}

/** Quick-add buttons around the selected box: co-premise to the right, reason and objection below. */
export function AddHandles({ editor }: { editor: Editor }) {
  const { zoom, x, y } = useView(editor);
  const [choice,setChoice]=useState<string|null>(null);
  const id = editor.primary;
  const laid = id ? editor.layout.boxes.get(id) : undefined;
  // Follow the box while its corner handle is dragged: it grows on both sides and downwards.
  const preview = editor.resizePreview?.id === id ? editor.resizePreview : null;
  const box = laid && preview ? { ...laid, x: laid.x - (preview.w - laid.w) / 2, w: preview.w, h: Math.max(laid.h, preview.h) } : laid;
  const node = editor.doc.get(id);
  if (!box || !node || node.kind !== 'claim' || editor.editing || editor.readOnly || editor.selection.length !== 1 || editor.dragging) return null;
  const left = box.x * zoom + x;
  const top = box.y * zoom + y;
  const w = box.w * zoom;
  const h = box.h * zoom;
  const reply = (node.stance ?? editor.doc.get(node.parent)?.kind) === 'objection';
  const stop = (e: React.PointerEvent) => e.stopPropagation();
  return (
    <>
      {node.parent ? (
        <button className="add-handle add-sibling" style={{ left: left + w + 10, top: top + h / 2 }}
          title="Add a co-premise beside it (Tab)" aria-label="Add co-premise" onPointerDown={stop}
          onClick={() => editor.addSibling()}>
          <PlusIcon />
        </button>
      ) : null}
      <div className="add-below" style={{ left: left + w / 2, top: top + h + 12 }} onPointerDown={stop}>
        <button className="add-handle add-reason" title="Add a reason (Alt+S)" aria-label="Add reason" onClick={() => {if(editor.doc.children(node.id).some(v=>v.kind==='reason'))setChoice(node.id);else editor.addReason();}}>
          Reason
        </button>
        <button className="add-handle add-objection" title="Add an objection (Alt+O)" aria-label={reply ? "Reply to objection" : "Add objection"} onClick={() => editor.addObjection()}>
          {reply ? 'Reply' : 'Objection'}
        </button>
      </div>
      {choice===node.id && <div className="premise-choice" role="dialog" aria-label="How does this reason support the claim?" style={{left:left+w/2,top:top+h+48}}>
        <b>How does this reason support the claim?</b>
        <button onClick={()=>{setChoice(null);editor.addReason();}}>It stands on its own</button>
        {editor.doc.children(node.id).filter(v=>v.kind==='reason').map(g=><button key={g.id} onClick={()=>{setChoice(null);const id=editor.doc.addPremise(g.id);if(id){editor.select([id]);editor.startEditing(id);}}}>Only together with {editor.doc.children(g.id).map(v=>v.text||'untitled premise').join(' + ')}</button>)}
        <button onClick={()=>setChoice(null)}>Cancel</button>
      </div>}
    </>
  );
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}


function StrengthIcon() {
  return (
    <svg {...svg}>
      <path d="M3 13a6 6 0 0112 0" />
      <path d="M9 13l3-4" />
      <circle cx="9" cy="13" r="0.8" fill="currentColor" />
    </svg>
  );
}
