import { useState } from 'react';
import { Editor } from '../editor';
import { useDismiss } from './Menu';

const COLORS = ['#3d5afe', '#00897b', '#8e24aa', '#ef6c00', '#c2185b', '#2e7d32', '#5d4037', '#0277bd'];

/** A steady colour for each tag, from its name. */
export function tagColor(tag: string): string {
  let h = 0;
  for (const ch of tag.toLocaleLowerCase()) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return COLORS[h % COLORS.length];
}

/** The tag chips under a box. Clicking one shows only boxes with that tag. */
export function TagChips({ editor, tags, filter }: { editor: Editor; tags: string[]; filter: string | null }) {
  return (
    <span className="node-tags">
      {tags.map((t) => (
        <button key={t} className={`tag-chip${filter?.toLocaleLowerCase() === t.toLocaleLowerCase() ? ' on' : ''}`}
          style={{ '--tag': tagColor(t) } as React.CSSProperties} dir="auto"
          title={`Show only boxes tagged “${t}”`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); editor.setTagFilter(t); }}>
          {t}
        </button>
      ))}
    </span>
  );
}

/** The list of tags in the toolbar popover: tick the ones the selected box has, or type a new one. */
export function TagPicker({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const [text, setText] = useState('');
  const node = editor.doc.get(editor.primary);
  const mine = new Set((node?.tags ?? []).map((t) => t.toLocaleLowerCase()));
  const all = editor.doc.allTags();
  const suggestions = ['needs source', 'check', 'key point', 'weak', 'agreed'].filter((t) => !all.some((a) => a.toLocaleLowerCase() === t));
  const add = () => {
    if (!text.trim()) return;
    editor.toggleTag(text);
    setText('');
  };
  return (
    <div className="popover tag-picker" role="group" aria-label="Tags">
      <form onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input autoFocus dir="auto" placeholder="New tag" aria-label="New tag" value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onDone(); }} />
      </form>
      <div className="tag-list">
        {all.map((t) => (
          <button key={t} className={`tag-chip${mine.has(t.toLocaleLowerCase()) ? ' on' : ''}`} style={{ '--tag': tagColor(t) } as React.CSSProperties}
            aria-pressed={mine.has(t.toLocaleLowerCase())} dir="auto" onClick={() => editor.toggleTag(t)}>
            {mine.has(t.toLocaleLowerCase()) ? '✓ ' : ''}{t}
          </button>
        ))}
        {suggestions.map((t) => (
          <button key={t} className="tag-chip suggested" style={{ '--tag': tagColor(t) } as React.CSSProperties} onClick={() => editor.toggleTag(t)}>+ {t}</button>
        ))}
      </div>
    </div>
  );
}

/** Top-left of the map: pick a tag to show only those boxes. */
export function TagFilterBar({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const tags = editor.doc.allTags();
  if (!tags.length && !editor.tagFilter) return null;
  const f = editor.tagFilter;
  const count = f ? editor.doc.all().filter((n) => n.tags?.some((t) => t.toLocaleLowerCase() === f.toLocaleLowerCase())).length : 0;
  return (
    <div ref={ref} className="tag-filter" onPointerDown={(e) => e.stopPropagation()}>
      <button className={`tag-filter-btn${f ? ' on' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}
        style={f ? ({ '--tag': tagColor(f) } as React.CSSProperties) : undefined}>
        {f ? <>Showing <b dir="auto">{f}</b> · {count}</> : <># Filter by tag</>}
      </button>
      {f ? <button className="tag-filter-clear" onClick={() => editor.setTagFilter(null)} aria-label="Show everything" title="Show everything">×</button> : null}
      {open ? (
        <div className="popover tag-filter-list" role="listbox" aria-label="Tags">
          {tags.map((t) => (
            <button key={t} role="option" aria-selected={f === t} className={`tag-chip${f === t ? ' on' : ''}`} style={{ '--tag': tagColor(t) } as React.CSSProperties}
              dir="auto" onClick={() => { editor.setTagFilter(t); setOpen(false); }}>{t}</button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
