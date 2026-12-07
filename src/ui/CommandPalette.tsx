import { useEffect, useMemo, useRef, useState } from 'react';
import { Editor } from '../editor';
import { Command, MenuItem, commands, menus } from '../commands';
import { isTextNode } from '../model/types';

interface Entry {
  key: string;
  label: string;
  path?: string;
  shortcut?: string;
  enabled: boolean;
  checked?: boolean;
  run: () => void;
}

/** "View › Labels" for each command id, from the menu bar. */
function menuPaths(): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (items: MenuItem[], path: string) => {
    for (const it of items) {
      if (typeof it === 'string') { if (it !== '-' && !out.has(it)) out.set(it, path); }
      else walk(it.items, `${path} › ${it.label}`);
    }
  };
  for (const m of menus) walk(m.items, m.label);
  return out;
}

/** Score how well `q` matches `text`: whole-word starts beat substrings, which beat scattered letters. */
export function matchScore(text: string, q: string): number {
  const t = text.toLocaleLowerCase();
  q = q.trim().toLocaleLowerCase();
  if (!q) return 1;
  if (t.startsWith(q)) return 100;
  if (t.includes(` ${q}`)) return 80;
  if (t.includes(q)) return 60;
  const words = q.split(/\s+/);
  if (words.length > 1 && words.every((w) => t.includes(w))) return 50;
  // Initials, such as "ztf" for "Zoom to fit".
  const initials = t.split(/[\s›(./-]+/).filter(Boolean).map((w) => w[0]).join('');
  return q.length > 1 && !q.includes(' ') && initials.includes(q) ? 30 : 0;
}

/** Ctrl+K: type a few letters to run any command or jump to a box. */
export function CommandPalette({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const paths = useMemo(menuPaths, []);
  useEffect(() => input.current?.focus(), []);

  const entries = useMemo(() => {
    const cmdEntries: (Entry & { score: number })[] = [];
    for (const c of commands.values() as Iterable<Command>) {
      if (c.id === 'edit.clearSelection') continue;
      const path = paths.get(c.id);
      const label = c.action ?? c.label;
      const score = Math.max(matchScore(label, query), matchScore(c.label, query), path ? matchScore(path.split(' › ').pop()!, query) - 30 : 0);
      if (!score) continue;
      cmdEntries.push({
        key: c.id, label, path, shortcut: c.shortcut, score,
        enabled: !c.enabled || c.enabled(editor),
        checked: c.checked?.(editor),
        run: () => c.run(editor),
      });
    }
    cmdEntries.sort((a, b) => Number(b.enabled) - Number(a.enabled) || b.score - a.score);
    const boxes: Entry[] = query.trim().length < 2 ? [] : editor.doc.all()
      .filter((n) => isTextNode(n) && n.text.trim() && matchScore(n.text, query) >= 50)
      .slice(0, 8)
      .map((n) => ({
        key: `box:${n.id}`, label: n.text.split('\n')[0].slice(0, 80), path: n.kind === 'sticky' ? 'Go to note' : 'Go to box',
        enabled: true, run: () => { editor.select([n.id]); editor.scrollIntoView(n.id); },
      }));
    const tags: Entry[] = editor.doc.allTags()
      .filter((t) => matchScore(`tag ${t}`, query) >= 50 || matchScore(t, query) >= 60)
      .map((t) => ({ key: `tag:${t}`, label: `Show only “${t}”`, path: 'Filter by tag', enabled: true, run: () => editor.setTagFilter(t) }));
    return [...cmdEntries.slice(0, 40), ...tags, ...boxes];
  }, [query, editor, paths]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (e: Entry | undefined) => {
    if (!e || !e.enabled) return;
    onClose();
    // Let the palette close before the command opens its own dialog or prompt.
    setTimeout(e.run, 0);
  };

  return (
    <div className="palette-backdrop" onPointerDown={onClose}>
      <div className="palette" role="dialog" aria-label="Command palette" onPointerDown={(e) => e.stopPropagation()}>
        <input
          ref={input}
          dir="auto"
          placeholder="Type a command or the text of a box…"
          aria-label="Command"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') { e.preventDefault(); onClose(); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(entries.length - 1, a + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
            else if (e.key === 'Enter') { e.preventDefault(); run(entries[active]); }
          }}
        />
        <ul ref={list} role="listbox" aria-label="Results">
          {entries.length ? entries.map((en, i) => (
            <li
              key={en.key}
              data-index={i}
              role="option"
              aria-selected={i === active}
              aria-disabled={!en.enabled}
              className={`${i === active ? 'active' : ''}${en.enabled ? '' : ' disabled'}`}
              onPointerMove={() => setActive(i)}
              onClick={() => run(en)}
            >
              <span className="palette-check">{en.checked ? '✓' : ''}</span>
              <span className="palette-label" dir="auto">{en.label}</span>
              {en.path ? <span className="palette-path">{en.path}</span> : null}
              {en.shortcut ? <kbd>{en.shortcut}</kbd> : null}
            </li>
          )) : <li className="palette-empty">No matching command</li>}
        </ul>
      </div>
    </div>
  );
}
