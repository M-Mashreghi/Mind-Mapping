import { ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { Editor } from '../editor';
import { commands, menus, MenuItem } from '../commands';
import { platform } from '../platform/platform';
import { isTextNode } from '../model/types';
import { Logo } from './Logo';
import './mobile.css';

// ------------------------------------------------------------ when to use the phone layout

const QUERY = '(max-width: 700px), (pointer: coarse) and (max-width: 1100px)';

function mobileNow(): boolean {
  if (platform.kind === 'mobile') return true;
  return typeof window !== 'undefined' && !!window.matchMedia?.(QUERY).matches;
}

function subscribe(onChange: () => void): () => void {
  const mq = typeof window !== 'undefined' ? window.matchMedia?.(QUERY) : undefined;
  mq?.addEventListener('change', onChange);
  return () => mq?.removeEventListener('change', onChange);
}

/** True on the Android app, and in a browser on a phone-sized or touch screen. */
export function useIsMobile(): boolean {
  return useSyncExternalStore(subscribe, mobileNow, () => false);
}

/** Commands that do nothing useful on a phone. */
const HIDDEN = new Set(['file.drive', 'file.driveSave', 'view.fullscreen', 'help.shortcuts', 'Open recent', ...(platform.kind === 'mobile' ? ['file.exportPdf'] : [])]);

// ------------------------------------------------------------ bottom sheet

/** A panel that slides up from the bottom of the screen, over a dimmed map. */
export function Sheet({ title, onClose, children, className }: { title?: string; onClose: () => void; children: ReactNode; className?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`sheet${className ? ` ${className}` : ''}`} role="dialog" aria-label={title}>
        <div className="sheet-grip" aria-hidden="true" onClick={onClose} />
        {title ? (
          <div className="sheet-head">
            <h2 dir="auto">{title}</h2>
            <button className="sheet-close" onClick={onClose} aria-label="Close">×</button>
          </div>
        ) : null}
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

/** A menu as a list of large rows; submenus open in place. */
export function SheetMenu({ editor, items, onDone }: { editor: Editor; items: MenuItem[]; onDone: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const rows: ReactNode[] = [];
  let sepPending = false;
  items.forEach((item, i) => {
    if (item === '-') { sepPending = rows.length > 0; return; }
    if (typeof item === 'object') {
      if (HIDDEN.has(item.label) || !item.items.length) return;
      if (sepPending) { rows.push(<div key={`s${i}`} className="sheet-sep" />); sepPending = false; }
      const expanded = open === item.label;
      rows.push(
        <div key={item.label} className={`sheet-group${expanded ? ' open' : ''}`}>
          <button className="sheet-row" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : item.label)}>
            <span className="sheet-label">{item.label}</span>
            <span className="sheet-chevron" aria-hidden="true">›</span>
          </button>
          {expanded ? <div className="sheet-sub"><SheetMenu editor={editor} items={item.items} onDone={onDone} /></div> : null}
        </div>,
      );
      return;
    }
    if (HIDDEN.has(item)) return;
    const c = commands.get(item);
    if (!c) return;
    const enabled = c.enabled ? c.enabled(editor) : true;
    const checked = c.checked?.(editor);
    if (sepPending) { rows.push(<div key={`s${i}`} className="sheet-sep" />); sepPending = false; }
    rows.push(
      <button key={c.id} className="sheet-row" disabled={!enabled}
        role={c.checked ? 'menuitemcheckbox' : 'menuitem'} aria-checked={c.checked ? !!checked : undefined}
        onClick={() => { onDone(); c.run(editor); }}>
        <span className="sheet-label">{(c.action ?? c.label).replace(/…$/, '')}</span>
        {c.checked ? <span className={`sheet-check${checked ? ' on' : ''}`} aria-hidden="true">{checked ? '✓' : ''}</span> : null}
      </button>,
    );
  });
  return <div className="sheet-menu" role="menu">{rows}</div>;
}

/** Every menu of the desktop menu bar, one tab each. */
export function MenuSheet({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [tab, setTab] = useState(menus[0].label);
  const menu = menus.find((m) => m.label === tab) ?? menus[0];
  return (
    <Sheet onClose={onClose} className="menu-sheet">
      <div className="sheet-tabs" role="tablist">
        {menus.map((m) => (
          <button key={m.label} role="tab" aria-selected={m.label === tab} className={m.label === tab ? 'on' : ''} onClick={() => setTab(m.label)}>{m.label}</button>
        ))}
      </div>
      <SheetMenu key={tab} editor={editor} items={menu.items} onDone={onClose} />
    </Sheet>
  );
}

// ------------------------------------------------------------ top bar

const icon = {
  menu: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M3 6h16M3 11h16M3 16h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
  undo: <svg width="22" height="22" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4L2.5 7l3 3M3 7h6.5a4 4 0 010 8H7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  redo: <svg width="22" height="22" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 4l3 3-3 3M13 7H6.5a4 4 0 000 8H9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  share: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle cx="6" cy="11" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.7" /><circle cx="16" cy="5.5" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.7" /><circle cx="16" cy="16.5" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.7" /><path d="M8.2 9.8l5.6-3M8.2 12.2l5.6 3" stroke="currentColor" strokeWidth="1.7" /></svg>,
  plus: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M11 4v14M4 11h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>,
  note: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M5 4h12v9l-5 5H5z M12 18v-5h5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>,
  fit: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M4 8V4h4M14 4h4v4M18 14v4h-4M8 18H4v-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  search: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle cx="9.5" cy="9.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M14 14l4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  outline: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M4 5h3M4 11h3M4 17h3M10 5h8M10 11h8M10 17h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  edit: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M4 18l1-4 9.5-9.5 3 3L8 17z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>,
  style: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M11 3a8 8 0 100 16c1.2 0 1.6-1 1.1-1.9-.6-1 .1-2.1 1.2-2.1H16a3 3 0 003-3c0-5-3.6-9-8-9z" fill="none" stroke="currentColor" strokeWidth="1.6" /><circle cx="7" cy="10" r="1.3" fill="currentColor" /><circle cx="10" cy="6.5" r="1.3" fill="currentColor" /><circle cx="14" cy="7.5" r="1.3" fill="currentColor" /></svg>,
  more: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle cx="5" cy="11" r="1.8" fill="currentColor" /><circle cx="11" cy="11" r="1.8" fill="currentColor" /><circle cx="17" cy="11" r="1.8" fill="currentColor" /></svg>,
  trash: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M4 6h14M9 6V4h4v2M6 6l1 12h8l1-12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" /></svg>,
  done: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M4.5 11.5l4 4 9-9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>,
};

export function MobileTopBar({ editor, onMenu }: { editor: Editor; onMenu: () => void }) {
  const [title, setTitle] = useState<string | null>(null);
  const state = editor.collab?.role === 'guest'
    ? editor.collab.readOnly ? 'View only' : 'Shared'
    : editor.file.dirty ? 'Not saved' : editor.file.path ? 'Saved' : '';
  return (
    <header className="m-topbar">
      <button className="m-icon" onClick={onMenu} aria-label="Menu">{icon.menu}</button>
      <div className="m-title">
        <input
          dir="auto"
          aria-label="Map title"
          value={title ?? editor.doc.title}
          readOnly={editor.readOnly}
          onFocus={() => setTitle(editor.doc.title)}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => { if (title !== null) editor.rename(title); setTitle(null); }}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        />
        {state ? <span className={`m-state${editor.file.dirty ? ' dirty' : ''}`}>{state}</span> : <Logo />}
      </div>
      <button className="m-icon" onClick={() => editor.undo()} disabled={!editor.doc.undo.canUndo() || editor.readOnly} aria-label="Undo">{icon.undo}</button>
      <button className="m-icon" onClick={() => editor.redo()} disabled={!editor.doc.undo.canRedo() || editor.readOnly} aria-label="Redo">{icon.redo}</button>
      <button className={`m-icon${editor.collab ? ' live' : ''}`} onClick={() => window.dispatchEvent(new CustomEvent('argmap:share'))} aria-label="Work together">
        {icon.share}
        {editor.collab ? <span className="m-badge">{editor.peers.length + 1}</span> : null}
      </button>
    </header>
  );
}

// ------------------------------------------------------------ bottom action bar

function Action({ label, onClick, children, tone, disabled }: { label: string; onClick: () => void; children: ReactNode; tone?: string; disabled?: boolean }) {
  return (
    <button className={`m-action${tone ? ` m-${tone}` : ''}`} onClick={onClick} disabled={disabled} onPointerDown={(e) => e.stopPropagation()}>
      <span className="m-action-icon">{children}</span>
      <span className="m-action-label">{label}</span>
    </button>
  );
}

/**
 * The bar at the bottom of the screen. With nothing selected it adds things and finds your way
 * around; with a box selected it offers what you can do with that box.
 */
export function MobileActionBar({ editor, onMore, onStyle, onOutline }: { editor: Editor; onMore: () => void; onStyle: () => void; onOutline: () => void }) {
  const node = editor.selection.length === 1 ? editor.doc.get(editor.primary) : undefined;
  const ro = editor.readOnly;

  if (editor.editing) {
    return (
      <nav className="m-actions" aria-label="Typing">
        <Action label="Done" tone="primary" onClick={() => editor.commitEditing()}>{icon.done}</Action>
      </nav>
    );
  }

  if (editor.selection.length > 1) {
    return (
      <nav className="m-actions" aria-label="Selected boxes">
        <span className="m-count">{editor.selection.length} selected</span>
        {!ro ? <Action label="Delete" tone="danger" onClick={() => editor.deleteSelection()}>{icon.trash}</Action> : null}
        <Action label="More" onClick={onMore}>{icon.more}</Action>
        <Action label="Done" onClick={() => editor.clearSelection()}>{icon.done}</Action>
      </nav>
    );
  }

  if (node) {
    const claim = node.kind === 'claim';
    const line = node.kind === 'reason' || node.kind === 'objection';
    const reply = claim && (node.stance ?? editor.doc.get(node.parent)?.kind) === 'objection';
    return (
      <nav className="m-actions" aria-label="Selected box">
        {!ro && isTextNode(node) ? <Action label="Edit" onClick={() => editor.startEditing(node.id)}>{icon.edit}</Action> : null}
        {!ro && line ? <Action label="Label" onClick={() => editor.editLineLabel(node.id)}>{icon.edit}</Action> : null}
        {!ro && claim ? (
          <>
            <Action label="Reason" tone="reason" onClick={() => editor.addReason()}>{icon.plus}</Action>
            <Action label={reply ? 'Reply' : 'Objection'} tone="objection" onClick={() => editor.addObjection()}>{icon.plus}</Action>
            {node.parent ? <Action label="Co-premise" onClick={() => editor.addSibling()}>{icon.plus}</Action> : null}
          </>
        ) : null}
        {!ro && !line ? <Action label="Style" onClick={onStyle}>{icon.style}</Action> : null}
        <Action label="More" onClick={onMore}>{icon.more}</Action>
      </nav>
    );
  }

  return (
    <nav className="m-actions" aria-label="Map">
      {!ro ? <Action label="Claim" tone="primary" onClick={() => editor.addRoot()}>{icon.plus}</Action> : null}
      {!ro ? <Action label="Note" onClick={() => editor.addSticky()}>{icon.note}</Action> : null}
      <Action label="Fit" onClick={() => editor.zoomToFit()}>{icon.fit}</Action>
      <Action label="Find" onClick={() => editor.openFind()}>{icon.search}</Action>
      <Action label="Outline" onClick={onOutline}>{icon.outline}</Action>
    </nav>
  );
}
