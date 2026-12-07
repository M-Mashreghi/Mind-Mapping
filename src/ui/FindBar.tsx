import { useEffect, useRef, useState } from 'react';
import { Editor } from '../editor';

export function FindBar({ editor }: { editor: Editor }) {
  const ref = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState(false);
  const [replacement, setReplacement] = useState('');
  useEffect(() => {
    const focus = () => {
      ref.current?.focus();
      ref.current?.select();
    };
    const focusReplace = () => {
      setReplacing(true);
      requestAnimationFrame(() => (editor.find?.query ? replaceRef.current : ref.current)?.focus());
    };
    focus();
    window.addEventListener('argmap:focus-find', focus);
    window.addEventListener('argmap:focus-replace', focusReplace);
    return () => {
      window.removeEventListener('argmap:focus-find', focus);
      window.removeEventListener('argmap:focus-replace', focusReplace);
    };
  }, [editor]);
  const f = editor.find!;
  const canReplace = !editor.readOnly && f.matches.length > 0;
  return (
    <div className={`find-bar${replacing ? ' with-replace' : ''}`} role="search">
      <div className="find-row">
        {!editor.readOnly && (
          <button className="find-toggle" onClick={() => setReplacing(!replacing)} aria-expanded={replacing}
            title={replacing ? 'Hide replace' : 'Replace (Ctrl+H)'} aria-label="Show replace">{replacing ? '▾' : '▸'}</button>
        )}
        <input
          ref={ref}
          type="search"
          dir="auto"
          placeholder="Find in map"
          aria-label="Find in map"
          value={f.query}
          onChange={(e) => editor.runFind(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') editor.findStep(e.shiftKey ? -1 : 1);
            if (e.key === 'Escape') editor.closeFind();
          }}
        />
        <span className="find-count">{f.query ? (f.matches.length ? `${f.index + 1} of ${f.matches.length}` : 'No matches') : ''}</span>
        <button onClick={() => editor.findStep(-1)} disabled={!f.matches.length} aria-label="Previous match">↑</button>
        <button onClick={() => editor.findStep(1)} disabled={!f.matches.length} aria-label="Next match">↓</button>
        <button onClick={() => editor.closeFind()} aria-label="Close find">×</button>
      </div>
      {replacing && (
        <div className="find-row">
          <span className="find-toggle-space" />
          <input
            ref={replaceRef}
            type="text"
            dir="auto"
            placeholder="Replace with"
            aria-label="Replace with"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                if (e.ctrlKey || e.metaKey) editor.replaceEverywhere(replacement);
                else editor.replaceCurrent(replacement);
              }
              if (e.key === 'Escape') editor.closeFind();
            }}
          />
          <button className="find-text-btn" onClick={() => editor.replaceCurrent(replacement)} disabled={!canReplace} title="Replace this match (Enter)">Replace</button>
          <button className="find-text-btn" onClick={() => editor.replaceEverywhere(replacement)} disabled={!canReplace} title="Replace in every box (Ctrl+Enter)">All</button>
        </div>
      )}
    </div>
  );
}
