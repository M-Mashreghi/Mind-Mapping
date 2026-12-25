import { useCallback, useLayoutEffect, useState } from 'react';
import { useView } from './useView';
import type { ReactNode } from 'react';
import { Editor } from '../editor';
import { arrowOf, connectorStroke, DEFAULT_LABEL_SIZE, LABEL_SIZES, labelLook } from '../model/connector';
import { lineLabel } from '../model/types';
import type { ArrowMode, Connection, ConnectorStyle, LabelStyle, MapNode } from '../model/types';
import { FONTS, PALETTE } from '../theme';
import { useDismiss } from './Menu';

/** Which part of a relationship was clicked: the line itself or the words on it. */
export type LinePart = 'line' | 'label';
export type LineAnchor = { id: string; part: LinePart; bracket: boolean; x: number; y: number };

type Props = {
  editor: Editor;
  relation: MapNode | Connection;
  canvas: HTMLDivElement | null;
  anchor: LineAnchor | null;
  onMore: (x: number, y: number) => void;
  onPart: (part: LinePart) => void;
};

const WIDTHS = [1, 1.5, 2.5, 4, 6];

/** Drop unset keys so a fully reset style disappears from the saved map. */
function tidy<T extends object>(value: T | undefined): T | undefined {
  if (!value) return undefined;
  const out = Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
  return Object.keys(out).length ? out : undefined;
}

/**
 * Floating toolbar for a connecting line. Clicking the line shows line settings
 * (arrowheads, thickness, colour, pattern, adding reasons or objections, switching
 * sides, writing on it). Clicking the words on the line shows text settings.
 */
export function LineToolbar({ editor, relation, canvas, anchor, onMore, onPart }: Props) {
  const free = 'from' in relation;
  const at = anchor?.id === relation.id ? anchor : null;
  const labelText = free ? relation.label ?? '' : relation.text;
  const [writing, setWriting] = useState(false);
  const [pop, setPop] = useState<string | null>(null);
  const close = useCallback(() => setPop(null), []);
  const panel = useDismiss(pop !== null, close);
  const custom = relation.connector;
  const { layout } = editor;
  const view = useView(editor);

  // The words toolbar only makes sense while there are words to style.
  const labelSelector = free ? `.connection[data-connection-id="${CSS.escape(relation.id)}"] .connection-label`
    : `.edge-label[data-node-id="${CSS.escape(relation.id)}"]`;
  const hasLabel = !!(free ? labelText.trim() : lineLabel(relation, editor.doc.theme));
  const part: LinePart = at?.part === 'label' && hasLabel && !writing ? 'label' : 'line';

  useLayoutEffect(() => {
    const el = panel.current;
    if (!canvas || !el) return;
    const id = CSS.escape(relation.id);
    const selector = part === 'label' ? labelSelector
      : free ? `.connection[data-connection-id="${id}"] .connection-hit`
      : at?.bracket ? `.group[data-node-id="${id}"]` : `.edge-hit[data-node-id="${id}"]`;
    const target = canvas.querySelector(selector);
    if (!target) { el.style.visibility = 'hidden'; return; }
    function place() {
      if (!canvas || !el || !target) return;
      const area = canvas.getBoundingClientRect(), box = target.getBoundingClientRect();
      const w = el.offsetWidth, h = el.offsetHeight;
      let x: number, above: number, below: number;
      if (part === 'label') {
        x = box.left - area.left + box.width / 2;
        above = box.top - area.top - h - 10;
        below = box.bottom - area.top + 10;
      } else {
        x = box.left - area.left + box.width * (at?.x ?? 0.5);
        const y = box.top - area.top + (at?.bracket ? Math.min(box.height, 5 * view.zoom) : box.height * (at?.y ?? 0.5));
        above = y - h - 16;
        below = y + 16;
      }
      const top = above >= 6 ? above : below;
      el.style.left = Math.max(6, Math.min(x - w / 2, area.width - w - 6)) + 'px';
      el.style.top = Math.max(6, Math.min(top, area.height - h - 6)) + 'px';
      el.style.visibility = x >= 0 && x <= area.width && top <= area.height ? 'visible' : 'hidden';
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(canvas);
    observer.observe(el);
    return () => observer.disconnect();
  }, [canvas, relation.id, free, at, part, view.x, view.y, view.zoom, layout, labelText]);

  const setConnector = (next: ConnectorStyle | undefined) => {
    if (editor.readOnly) return;
    const connector = tidy(next);
    if (free) {
      const current = editor.doc.connections.get(relation.id);
      if (!current) return;
      const {connector: _previous, ...base} = current;
      editor.doc.transact(() => editor.doc.connections.set(current.id, connector ? {...base, connector} : base));
    } else editor.doc.update(relation.id, {connector});
  };
  const change = (patch: Partial<ConnectorStyle>) => setConnector({...custom, ...patch});
  const changeLabel = (patch: Partial<LabelStyle>) => change({label: tidy({...custom?.label, ...patch})});

  const writeLabel = (value: string) => {
    if (editor.readOnly) return;
    if (!free) { editor.doc.setText(relation.id, value); return; }
    const current = editor.doc.connections.get(relation.id);
    if (current) editor.doc.transact(() => editor.doc.connections.set(current.id, {...current, label: value}));
  };
  const startWriting = () => {
    close();
    // Argument lines are written on in place; free arrows get a box in the toolbar.
    if (free) setWriting(true);
    else editor.editLineLabel(relation.id);
  };

  const stop = {
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
    onPointerUp: (e: React.PointerEvent) => e.stopPropagation(),
    onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
    onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
    onContextMenu: (e: React.MouseEvent) => e.stopPropagation(),
  };
  const toggle = (name: string) => setPop(pop === name ? null : name);

  if (writing) {
    const finish = () => setWriting(false);
    return <div ref={panel} className="line-toolbar" role="toolbar" aria-label="Line text" {...stop}>
      <form className="line-writing" onSubmit={e => { e.preventDefault(); finish(); }}>
        <input autoFocus dir="auto" aria-label="Line text" placeholder="Write on this line…" value={labelText}
          onChange={e => writeLabel(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') finish(); }} />
        <button type="submit" className="lt-text-btn">Done</button>
      </form>
    </div>;
  }

  if (part === 'label') {
    const look = labelLook(custom);
    const l = custom?.label ?? {};
    const preset = LABEL_SIZES.find(s => s.px === look.fontSize);
    const fontLabel = FONTS.find(f => f.id === (l.font ?? 'system'))?.label ?? 'Inter';
    return <div ref={panel} className="line-toolbar" role="toolbar" aria-label="Text on the line" {...stop}>
      <Item open={pop === 'font'} button={<button type="button" className="lt-drop" title={`Font: ${fontLabel}`} aria-label="Font" aria-expanded={pop === 'font'} onClick={() => toggle('font')}>
        <span style={{fontFamily: look.fontFamily}}>Aa</span><Caret />
      </button>}>
        <div className="popover lt-menu" role="listbox" aria-label="Font">
          {FONTS.map(f => <button type="button" key={f.id} role="option" aria-selected={(l.font ?? 'system') === f.id}
            className={(l.font ?? 'system') === f.id ? 'on' : ''} style={{fontFamily: f.css}}
            onClick={() => { changeLabel({font: f.id === 'system' ? undefined : f.id}); close(); }}>{f.label}</button>)}
        </div>
      </Item>
      <Sep />
      <div className="lt-segment" role="radiogroup" aria-label="Text size">
        {LABEL_SIZES.map(s => <button type="button" key={s.id} role="radio" aria-checked={preset?.id === s.id}
          className={preset?.id === s.id ? 'on' : ''} title={`${s.px}px`}
          onClick={() => changeLabel({size: s.px === DEFAULT_LABEL_SIZE ? undefined : s.px})}>{s.id}</button>)}
        <Item open={pop === 'size'} button={<button type="button" role="radio" aria-checked={!preset} className={!preset ? 'on' : ''}
          aria-expanded={pop === 'size'} onClick={() => toggle('size')}>{preset ? 'Custom' : `${look.fontSize}px`}</button>}>
          <div className="popover lt-range">
            <label>Size
              <input type="range" min="8" max="48" step="0.5" value={look.fontSize} onChange={e => changeLabel({size: Number(e.target.value)})} />
              <input type="number" min="8" max="48" step="0.5" value={look.fontSize} aria-label="Size in pixels"
                onChange={e => { const v = Number(e.target.value); if (v >= 8 && v <= 48) changeLabel({size: v}); }} /> px
            </label>
          </div>
        </Item>
      </div>
      <Sep />
      <Item open={pop === 'color'} button={<button type="button" className="lt-drop" title="Text colour" aria-label="Text colour" aria-expanded={pop === 'color'} onClick={() => toggle('color')}>
        <span className="lt-chip square" style={{background: look.color ?? 'var(--ink)'}} /><Caret />
      </button>}>
        <Swatches value={look.color} onPick={color => { changeLabel({color}); }} onDone={close} />
      </Item>
      <Item open={pop === 'weight'} button={<button type="button" className="lt-drop" title="Weight and style" aria-label="Weight and style" aria-expanded={pop === 'weight'} onClick={() => toggle('weight')}>
        <span style={{fontWeight: look.fontWeight === 400 ? 500 : look.fontWeight, fontStyle: look.fontStyle, fontSize: 16}}>B</span><Caret />
      </button>}>
        <div className="popover lt-menu" role="menu" aria-label="Weight and style">
          {([[400, 'Regular'], [600, 'Semibold'], [700, 'Bold']] as const).map(([w, name]) =>
            <button type="button" role="menuitemradio" aria-checked={look.fontWeight === w} key={w} className={look.fontWeight === w ? 'on' : ''}
              style={{fontWeight: w}} onClick={() => { changeLabel({weight: w === 400 ? undefined : w}); close(); }}>{name}</button>)}
          <hr />
          <button type="button" role="menuitemcheckbox" aria-checked={!!l.italic} className={l.italic ? 'on' : ''} style={{fontStyle: 'italic'}}
            onClick={() => changeLabel({italic: l.italic ? undefined : true})}>Italic</button>
        </div>
      </Item>
      <Sep />
      <Item open={pop === 'more'} button={<button type="button" title="More" aria-label="More text options" aria-expanded={pop === 'more'} onClick={() => toggle('more')}><Dots /></button>}>
        <div className="popover lt-menu" role="menu">
          <button type="button" role="menuitem" onClick={startWriting}>Edit text</button>
          <button type="button" role="menuitem" onClick={() => { close(); onPart('line'); }}>Line settings</button>
          <button type="button" role="menuitem" disabled={!custom?.label} onClick={() => { change({label: undefined}); close(); }}>Reset text style</button>
          <button type="button" role="menuitem" disabled={!labelText.trim()} onClick={() => { writeLabel(''); close(); }}>Remove text</button>
        </div>
      </Item>
    </div>;
  }

  const stroke = connectorStroke(custom);
  const variable = free ? '--ink-3' : relation.kind === 'reason' ? '--reason-line' : '--objection-line';
  const themeColor = canvas && getComputedStyle(canvas).getPropertyValue(variable).trim();
  const lineColor = stroke.stroke ?? themeColor?.replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, '#$1$1$2$2$3$3') ?? '#000000';
  const theme = editor.doc.theme;
  const width = stroke.strokeWidth ?? (free ? 1.5 : theme.lineWidth * (theme.mapStyle === 'bold' ? 1.6 : 1));
  const preset = WIDTHS.find(w => Math.abs(w - width) < 0.05);
  const annotation = free && [relation.from, relation.to].some(id => editor.doc.get(id)?.kind === 'sticky');
  const arrow = arrowOf(custom, free && !annotation ? 'end' : 'none');
  const pattern = custom?.pattern ?? (free ? 'dashed' : 'solid');
  const group = !free ? relation : undefined;
  const lineStyled = !!(custom && (custom.color || custom.width || custom.opacity || custom.pattern || custom.arrow));
  const arrowNames: Record<ArrowMode, string> = free
    ? {none: 'No arrowhead', end: 'Arrow at the end', start: 'Arrow at the start', both: 'Arrows at both ends'}
    : {none: 'No arrowhead', end: 'Arrow toward the claim', start: 'Arrow toward the premise', both: 'Arrows at both ends'};

  return <div ref={panel} className="line-toolbar" role="toolbar" aria-label="Line settings" {...stop}>
    <Item open={pop === 'arrow'} button={<button type="button" className="lt-drop" title={arrowNames[arrow]} aria-label="Arrowheads" aria-expanded={pop === 'arrow'} onClick={() => toggle('arrow')}>
      <ArrowIcon mode={arrow} /><Caret />
    </button>}>
      <div className="popover lt-menu" role="listbox" aria-label="Arrowheads">
        {(['none', 'end', 'start', 'both'] as const).map(m => <button type="button" key={m} role="option" aria-selected={arrow === m}
          className={arrow === m ? 'on' : ''} onClick={() => { change({arrow: m}); close(); }}>
          <ArrowIcon mode={m} /> {arrowNames[m]}
        </button>)}
      </div>
    </Item>
    <Sep />
    <div className="lt-segment" role="radiogroup" aria-label="Line thickness">
      {WIDTHS.map(w => <button type="button" key={w} role="radio" aria-checked={preset === w} aria-label={`${w} px`} title={`${w} px`}
        className={preset === w ? 'on' : ''} onClick={() => change({width: w})}>
        <span className="lt-dot" style={{width: 2 + w * 1.6, height: 2 + w * 1.6}} />
      </button>)}
      <Item open={pop === 'width'} button={<button type="button" role="radio" aria-checked={preset === undefined} className={preset === undefined ? 'on' : ''}
        aria-expanded={pop === 'width'} onClick={() => toggle('width')}>{preset === undefined ? `${Number(width.toFixed(1))}px` : 'Custom'}</button>}>
        <div className="popover lt-range">
          <label>Thickness
            <input type="range" min="0.5" max="12" step="0.1" value={width} onChange={e => change({width: Number(e.target.value)})} />
            <span className="lt-value">{Number(width.toFixed(1))} px</span>
          </label>
        </div>
      </Item>
    </div>
    <Item open={pop === 'color'} button={<button type="button" className="lt-drop" title="Line colour" aria-label="Line colour" aria-expanded={pop === 'color'} onClick={() => toggle('color')}>
      <span className="lt-chip" style={{background: lineColor}} /><Caret />
    </button>}>
      <Swatches value={custom?.color} onPick={color => change({color})} onDone={close} />
    </Item>
    <Item open={pop === 'pattern'} button={<button type="button" className="lt-drop" title={`Pattern: ${pattern}`} aria-label="Line pattern" aria-expanded={pop === 'pattern'} onClick={() => toggle('pattern')}>
      <PatternsIcon /><Caret />
    </button>}>
      <div className="popover lt-menu" role="listbox" aria-label="Line pattern">
        {(['solid', 'dashed', 'dotted'] as const).map(p => <button type="button" key={p} role="option" aria-selected={pattern === p}
          className={pattern === p ? 'on' : ''} onClick={() => { change({pattern: p}); close(); }}>
          <PatternIcon pattern={p} /> {p[0].toUpperCase() + p.slice(1)}
        </button>)}
      </div>
    </Item>
    {group && <>
      <Sep />
      <button type="button" className="lt-add lt-add-reason" title="Add another reason to this claim" aria-label="Add reason to this claim"
        onClick={() => { editor.select([group.id]); editor.addReason(); }}><CirclePlus /></button>
      <button type="button" className="lt-add lt-add-objection" title="Add an objection to this claim" aria-label="Add objection to this claim"
        onClick={() => { editor.select([group.id]); editor.addObjection(); }}><CirclePlus /></button>
    </>}
    <Sep />
    {group ? <button type="button" className="lt-swap" title={group.kind === 'reason' ? 'Turn into an objection' : 'Turn into a reason'}
      aria-label={group.kind === 'reason' ? 'Turn into an objection' : 'Turn into a reason'}
      onClick={() => editor.doc.setGroupKind(group.id, group.kind === 'reason' ? 'objection' : 'reason')}><SwapIcon /></button>
      : <button type="button" className="lt-swap" title="Reverse direction" aria-label="Reverse direction" onClick={() => {
        const c = editor.doc.connections.get(relation.id);
        if (c && !editor.readOnly) editor.doc.transact(() => editor.doc.connections.set(c.id, {...c, from: c.to, to: c.from}));
      }}><ReverseIcon /></button>}
    <button type="button" className="lt-write" title={labelText.trim() ? 'Edit the text on the line' : 'Write on the line'} aria-label="Write on the line" onClick={startWriting}><TextIcon /></button>
    <Sep />
    <Item open={pop === 'more'} button={<button type="button" title="More" aria-label="More line options" aria-expanded={pop === 'more'} onClick={() => toggle('more')}><Dots /></button>}>
      <div className="popover lt-menu lt-more" role="menu">
        <label className="lt-slider">Opacity
          <input type="range" min="10" max="100" value={Math.round((stroke.opacity ?? 1) * 100)} onChange={e => change({opacity: Number(e.target.value) / 100})} />
          <span className="lt-value">{Math.round((stroke.opacity ?? 1) * 100)}%</span>
        </label>
        {group && (['fill', 'border'] as const).map(key => <label className="lt-slider" key={key}>
          {key === 'fill' ? 'Group fill' : 'Group border'}
          <input type="color" value={group.style?.[key] || '#ffffff'} onChange={e => editor.setStyle({[key]: e.target.value})} />
          <button type="button" className="lt-clear" disabled={!group.style?.[key]} onClick={() => editor.setStyle({[key]: undefined})}>Clear</button>
        </label>)}
        {hasLabel && <button type="button" role="menuitem" onClick={() => { close(); onPart('label'); }}>Text style…</button>}
        <button type="button" role="menuitem" disabled={!lineStyled}
          onClick={() => { setConnector(custom?.label ? {label: custom.label} : undefined); close(); }}>Reset line style</button>
        {free ? <button type="button" role="menuitem" className="danger" onClick={() => { close(); editor.deleteSelection(); }}>Delete arrow</button>
          : <button type="button" role="menuitem" onClick={e => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            close();
            onMore(r.left, r.bottom + 4);
          }}>More actions…</button>}
      </div>
    </Item>
  </div>;
}

function Item({open, button, children}: {open: boolean; button: ReactNode; children: ReactNode}) {
  return <div className="tb-item">{button}{open ? children : null}</div>;
}

function Swatches({value, onPick, onDone}: {value?: string; onPick: (c: string | undefined) => void; onDone: () => void}) {
  return <div className="popover swatches lt-swatches" role="listbox" aria-label="Colours">
    {PALETTE.map(c => <button type="button" key={c} className={`swatch-btn${value === c ? ' on' : ''}`} style={{background: c}} title={c} aria-label={c}
      onClick={() => { onPick(c); onDone(); }} />)}
    <label className="swatch-custom" title="Custom colour">
      <input type="color" value={value || '#888888'} onChange={e => onPick(e.target.value)} />
      Custom
    </label>
    <button type="button" className="swatch-reset" onClick={() => { onPick(undefined); onDone(); }}>Default</button>
  </div>;
}

const Sep = () => <span className="tb-sep" aria-hidden="true" />;

function Caret() {
  return <svg className="lt-caret" width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function Dots() {
  return <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">{[4, 9, 14].map(x => <circle key={x} cx={x} cy="9" r="1.6" fill="currentColor" />)}</svg>;
}

function ArrowIcon({mode}: {mode: ArrowMode}) {
  const head = (x: number, dir: 1 | -1) => <path d={`M${x - 5 * dir} 5L${x} 9L${x - 5 * dir} 13`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />;
  return <svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true">
    <path d="M3 9H19" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    {(mode === 'end' || mode === 'both') && head(19, 1)}
    {(mode === 'start' || mode === 'both') && head(3, -1)}
  </svg>;
}

function PatternIcon({pattern}: {pattern: string}) {
  return <svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true">
    <path d="M3 9H19" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      strokeDasharray={pattern === 'dashed' ? '4 3' : pattern === 'dotted' ? '0.1 4' : undefined} />
  </svg>;
}

function PatternsIcon() {
  return <svg width="20" height="18" viewBox="0 0 20 18" aria-hidden="true" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
    <path d="M3 4H17" /><path d="M3 9H17" strokeDasharray="3.5 3" /><path d="M3 14H17" strokeDasharray="0.1 3.5" strokeWidth="2" />
  </svg>;
}

function CirclePlus() {
  return <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <path d="M10 6v8M6 10h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>;
}

function SwapIcon() {
  return <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 8a6 6 0 0 1 10.5-3.5L16 6" stroke="#2f9e44" />
    <path d="M16 2.5V6h-3.5" stroke="#2f9e44" />
    <path d="M16 12a6 6 0 0 1-10.5 3.5L4 14" stroke="#e03131" />
    <path d="M4 17.5V14h3.5" stroke="#e03131" />
  </svg>;
}

function ReverseIcon() {
  return <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 7h13M13 4l3 3-3 3" /><path d="M17 13H4M7 10l-3 3 3 3" />
  </svg>;
}

function TextIcon() {
  return <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
    <path d="M4 5V3.5h12V5M10 3.5v13M7.5 16.5h5" />
  </svg>;
}
