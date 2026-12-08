import { SAMPLE } from './model/templates';
import { attachPicture } from './ui/pickImage';
import { Editor } from './editor';
import { Numbering, LineStyle, isClaim, isGroup, isTextNode } from './model/types';
import { platform } from './platform/platform';

export interface Command {
  id: string;
  label: string;
  /** Display form, e.g. "Ctrl+Shift+Z". */
  shortcut?: string;
  run: (ed: Editor) => void;
  enabled?: (ed: Editor) => boolean;
  checked?: (ed: Editor) => boolean;
  /** Wording in the Actions menu on a box, where the verb helps (e.g. "Add reason"). */
  action?: string;
}

const hasSelection = (ed: Editor) => ed.selection.length > 0;
const primaryIsClaim = (ed: Editor) => isClaim(ed.doc.get(ed.primary));
const primaryIsClaimOrGroup = (ed: Editor) => !!ed.primary;
const selectionHasPremise = (ed: Editor) =>
  ed.selection.some((id) => {
    const n = ed.doc.get(id);
    return isClaim(n) && n!.parent !== null;
  });
const selectionHasGroup = (ed: Editor) =>
  ed.selection.some((id) => {
    const n = ed.doc.get(id);
    return isGroup(n) || isGroup(ed.doc.get(n?.parent));
  });
const hasText = (ed: Editor) => ed.selection.some((id) => isTextNode(ed.doc.get(id)));
const styleOn = (key: 'bold' | 'italic' | 'underline' | 'strike') => (ed: Editor) =>
  !!ed.doc.get(ed.primary)?.style?.[key];
const selectionHasChildren = (ed: Editor) =>
  ed.selection.some((id) => isClaim(ed.doc.get(id)) && ed.doc.children(id).length > 0);

const list: Command[] = [
  // File
  { id: 'file.new', label: 'New argument map', shortcut: 'Ctrl+N', run: (ed) => void ed.newMap() },
  { id: 'file.template', label: 'New from template…', run: () => window.dispatchEvent(new CustomEvent('argmap:templates')) },
  { id: 'file.open', label: 'Open…', shortcut: 'Ctrl+O', run: (ed) => void ed.open() },
  { id: 'file.save', label: 'Save', shortcut: 'Ctrl+S', run: (ed) => void ed.save() },
  { id: 'file.saveAs', label: 'Save as…', shortcut: 'Ctrl+Shift+S', run: (ed) => void ed.save(true) },
  { id: 'file.saveCopy', label: 'Save a copy to this device…', run: (ed) => void ed.saveCopy() },
  {
    id: 'file.drive', label: 'Google Drive…', enabled: () => !!platform.drive,
    run: () => window.dispatchEvent(new CustomEvent('argmap:drive')),
  },
  {
    id: 'file.driveSave', label: 'Save to Google Drive', enabled: () => !!platform.drive,
    run: (ed) => void ed.saveToDrive(),
  },
  { id: 'file.importOutline', label: 'Outline or mind map (text, Markdown, OPML, XMind, FreeMind)…', run: (ed) => void ed.importOutline() },
  { id: 'file.importMup', label: 'MindMup file (.mup)…', run: (ed) => void ed.importMindMupFile() },
  { id: 'file.exportPng', label: 'Image (PNG)', run: (ed) => void ed.exportAs('png') },
  { id: 'file.exportSvg', label: 'Vector image (SVG)', run: (ed) => void ed.exportAs('svg') },
  { id: 'file.exportPdf', label: 'PDF', run: (ed) => void ed.exportAs('pdf') },
  { id: 'file.exportHtml', label: 'Web page anyone can open (HTML)', run: (ed) => void ed.exportAs('html') },
  { id: 'file.exportMd', label: 'Outline (Markdown)', run: (ed) => void ed.exportAs('md') },
  { id: 'file.exportTxt', label: 'Outline (plain text)', run: (ed) => void ed.exportAs('txt') },
  { id: 'file.exportNotes', label: 'Notes', run: (ed) => void ed.exportNotes(), enabled: (ed) => ed.doc.all().some((n) => !!n.note) },
  { id: 'file.history', label: 'Version history…', run: () => window.dispatchEvent(new CustomEvent('argmap:history')) },
  {
    id: 'file.rename',
    label: 'Rename…',
    run: (ed) => {
      const t = window.prompt('Map title', ed.doc.title);
      if (t !== null) ed.rename(t);
    },
  },

  // Edit
  { id: 'edit.undo', label: 'Undo', shortcut: 'Ctrl+Z', run: (ed) => ed.undo(), enabled: (ed) => ed.doc.undo.canUndo() },
  { id: 'edit.redo', label: 'Redo', shortcut: 'Ctrl+Shift+Z', run: (ed) => ed.redo(), enabled: (ed) => ed.doc.undo.canRedo() },
  {
    id: 'edit.cut', label: 'Cut', shortcut: 'Ctrl+X', enabled: hasSelection,
    run: (ed) => {
      const t = ed.cut();
      if (t) void navigator.clipboard?.writeText(t).catch(() => {});
    },
  },
  {
    id: 'edit.copy', label: 'Copy', shortcut: 'Ctrl+C', enabled: hasSelection,
    run: (ed) => {
      const t = ed.copyText();
      if (t) void navigator.clipboard?.writeText(t).catch(() => {});
    },
  },
  { id: 'edit.paste', label: 'Paste as child', shortcut: 'Ctrl+V', run: (ed) => void ed.pasteFromMenu(false) },
  { id: 'edit.pasteRoot', label: 'Paste as root node', shortcut: 'Ctrl+Shift+V', run: (ed) => void ed.pasteFromMenu(true) },
  { id: 'edit.text', label: 'Edit text', shortcut: 'Space', run: (ed) => ed.startEditing(), enabled: primaryIsClaim },
  {
    id: 'edit.lineLabel', label: 'Write on the line', run: (ed) => ed.editLineLabel(),
    enabled: (ed) => { const n = ed.doc.get(ed.primary ?? ''); return !!n && (n.kind === 'reason' || n.kind === 'objection' || (n.kind === 'claim' && !!n.parent)); },
  },
  { id: 'edit.selectSubtree', label: 'Select subtree', action: 'Branch below it', run: (ed) => ed.selectSubtree(), enabled: hasSelection },
  { id: 'edit.selectChildren', label: 'Select children', action: 'Its children', run: (ed) => ed.selectChildren(), enabled: hasSelection },
  { id: 'edit.selectSiblings', label: 'Select siblings', action: 'Its siblings', run: (ed) => ed.selectSiblings(), enabled: hasSelection },
  { id: 'edit.selectAll', label: 'Select all', shortcut: 'Ctrl+A', run: (ed) => ed.selectAll() },
  { id: 'edit.clearSelection', label: 'Clear selection', shortcut: 'Esc', run: (ed) => ed.clearSelection(), enabled: hasSelection },
  {
    id: 'edit.implicit', label: 'Toggle implicit claim', action: 'Implicit (hidden) claim', shortcut: 'Alt+T', run: (ed) => ed.toggleImplicit(),
    enabled: (ed) => ed.selection.some((id) => isClaim(ed.doc.get(id))),
    checked: (ed) => !!ed.primary && !!ed.doc.get(ed.primary)?.implicit,
  },
  { id: 'edit.toReason', label: 'Make it a reason', run: (ed) => ed.convertGroup('reason'), enabled: selectionHasGroup },
  { id: 'edit.toObjection', label: 'Make it an objection', run: (ed) => ed.convertGroup('objection'), enabled: selectionHasGroup },
  { id: 'edit.conclusion', label: 'Make Ultimate Conclusion', run: ed => ed.makeConclusion(),
    enabled: ed => { const n = ed.doc.get(ed.primary); return !!n && !ed.readOnly && (isGroup(n) || (n.kind === 'claim' && !!(n.parent || n.stance))); } },
  { id: 'edit.detach', label: 'Detach node', shortcut: 'D', run: (ed) => ed.detach(), enabled: selectionHasPremise },
  { id: 'edit.resetSize', label: 'Fit box to its text', run: (ed) => ed.resetSize(),
    enabled: (ed) => ed.selection.some((id) => { const n = ed.doc.get(id); return n?.kind === 'claim' && !!(n.w || n.h); }) },
  { id: 'edit.resetPosition', label: 'Reset node position', run: (ed) => ed.resetPosition(), enabled: hasSelection },
  { id: 'edit.find', label: 'Find…', shortcut: 'Ctrl+F', run: (ed) => ed.openFind() },
  {
    id: 'edit.replace', label: 'Replace…', shortcut: 'Ctrl+H',
    run: (ed) => { ed.openFind(); setTimeout(() => window.dispatchEvent(new CustomEvent('argmap:focus-replace')), 0); },
  },
  { id: 'edit.note', label: 'Notes', shortcut: 'N', run: (ed) => ed.toggleNotes(true), enabled: hasSelection },
  { id: 'edit.link', label: 'Link…', shortcut: 'Ctrl+Shift+K', run: (ed) => ed.editLink(), enabled: hasSelection },
  { id: 'edit.copyStyle', label: 'Copy style', shortcut: 'Ctrl+Alt+C', run: (ed) => ed.copyStyle(), enabled: hasSelection },
  { id: 'edit.pasteStyle', label: 'Paste style', shortcut: 'Ctrl+Alt+V', run: (ed) => ed.pasteStyle(), enabled: hasSelection },
  { id: 'edit.resetStyle', label: 'Reset style', run: (ed) => ed.resetStyle(), enabled: hasSelection },
  { id: 'edit.delete', label: 'Delete', shortcut: 'Delete', run: (ed) => ed.deleteSelection(), enabled: hasSelection },

  // Insert
  { id: 'insert.reason', label: 'Reason', action: 'Add reason', shortcut: 'Alt+S', run: (ed) => ed.addReason(), enabled: primaryIsClaimOrGroup },
  { id: 'insert.objection', label: 'Objection', action: 'Add objection', shortcut: 'Alt+O', run: (ed) => ed.addObjection(), enabled: primaryIsClaimOrGroup },
  { id: 'insert.child', label: 'Child claim', action: 'Add child claim', shortcut: 'Enter', run: (ed) => ed.addChild(), enabled: primaryIsClaimOrGroup },
  { id: 'insert.sibling', label: 'Sibling claim (co-premise)', action: 'Add co-premise', shortcut: 'Tab', run: (ed) => ed.addSibling(), enabled: primaryIsClaimOrGroup },
  { id: 'insert.parent', label: 'Parent claim', action: 'Add parent claim', shortcut: 'Shift+Enter', run: (ed) => ed.addParent(), enabled: primaryIsClaim },
  { id: 'insert.root', label: 'Root node', shortcut: 'Ctrl+D', run: (ed) => ed.addRoot() },
  { id: 'insert.sticky', label: 'Sticky note', shortcut: 'Alt+N', run: (ed) => ed.addSticky() },
  { id: 'insert.stickyOn', label: 'Sticky note on this box', shortcut: 'Alt+N', run: (ed) => ed.addSticky(), enabled: primaryIsClaimOrGroup },
  { id: 'insert.image', label: 'Attach picture…', run: (ed) => { if (ed.primary) void attachPicture(ed, ed.primary); }, enabled: primaryIsClaim },
  { id: 'edit.removeImage', label: 'Remove picture', run: (ed) => { if (ed.primary) ed.setImage(ed.primary, null); }, enabled: (ed) => !!ed.doc.get(ed.primary)?.image },
  {
    id: 'insert.connection', label: 'Connection to another node', shortcut: 'Alt+Click', enabled: hasSelection,
    run: (ed) => ed.flash('Hold Alt and click the box to connect to.'),
  },

  // Text
  { id: 'text.bold', label: 'Bold', shortcut: 'Ctrl+B', run: (ed) => ed.toggleStyle('bold'), enabled: hasText, checked: styleOn('bold') },
  { id: 'text.italic', label: 'Italic', shortcut: 'Ctrl+I', run: (ed) => ed.toggleStyle('italic'), enabled: hasText, checked: styleOn('italic') },
  { id: 'text.underline', label: 'Underline', shortcut: 'Ctrl+U', run: (ed) => ed.toggleStyle('underline'), enabled: hasText, checked: styleOn('underline') },
  { id: 'text.strike', label: 'Strikethrough', shortcut: 'Ctrl+Shift+X', run: (ed) => ed.toggleStyle('strike'), enabled: hasText, checked: styleOn('strike') },
  { id: 'text.larger', label: 'Make larger', shortcut: 'T', run: (ed) => ed.stepSize(1), enabled: hasText },
  { id: 'text.smaller', label: 'Make smaller', shortcut: 'Shift+T', run: (ed) => ed.stepSize(-1), enabled: hasText },
  { id: 'text.resetSize', label: 'Reset size', run: (ed) => ed.setStyle({ size: undefined }), enabled: hasText },
  { id: 'text.bullets', label: 'Bulleted list', shortcut: 'Ctrl+Shift+8', run: (ed) => ed.toggleList('bullet'), enabled: hasText },
  { id: 'text.numbers', label: 'Numbered list', shortcut: 'Ctrl+Shift+7', run: (ed) => ed.toggleList('number'), enabled: hasText },
  ...(['left', 'center', 'right'] as const).map((a): Command => ({
    id: `text.align.${a}`,
    label: { left: 'Align left', center: 'Align centre', right: 'Align right' }[a],
    run: (ed) => ed.setStyle({ align: a === 'center' ? undefined : a }),
    enabled: hasText,
    checked: (ed) => (ed.doc.get(ed.primary)?.style?.align ?? 'center') === a,
  })),

  // View
  { id: 'view.fold', label: 'Fold / unfold', shortcut: 'F', run: (ed) => ed.toggleFold(), enabled: selectionHasChildren },
  { id: 'view.foldLevel', label: 'Fold one level', shortcut: 'Alt+F', run: (ed) => ed.foldOneLevel() },
  { id: 'view.unfoldLevel', label: 'Unfold one level', shortcut: 'Shift+F', run: (ed) => ed.unfoldOneLevel() },
  { id: 'view.foldAll', label: 'Fold all', run: (ed) => ed.foldAll(true) },
  { id: 'view.unfoldAll', label: 'Unfold all', run: (ed) => ed.foldAll(false) },
  { id: 'view.minimap', label: 'Map overview', shortcut: 'M', run: (ed) => ed.toggleMinimap(), checked: (ed) => ed.showMinimap },
  { id: 'view.grid', label: 'Show grid', run: (ed) => ed.toggleGrid(), checked: (ed) => ed.showGrid },
  {
    id: 'view.comfortable', label: 'Comfortable spacing',
    run: (ed) => ed.setDensity(ed.doc.theme.density === 'compact' ? 'comfortable' : 'compact'),
    checked: (ed) => ed.doc.theme.density === 'comfortable',
  },
  ...(['none', 'level', 'hierarchical', 'sequential'] as Numbering[]).map((mode): Command => ({
    id: `view.labels.${mode}`,
    label: { none: 'None', level: 'Sequence by level', hierarchical: 'Hierarchical numbers', sequential: 'Sequential numbers' }[mode],
    run: (ed) => ed.setTheme({ numbering: mode }),
    checked: (ed) => ed.doc.theme.numbering === mode,
  })),
  ...(['curved', 'straight', 'elbow'] as LineStyle[]).map((style): Command => ({
    id: `view.lines.${style}`,
    label: { curved: 'Curved', straight: 'Straight', elbow: 'Right angles' }[style],
    run: (ed) => ed.setTheme({ lineStyle: style }),
    checked: (ed) => ed.doc.theme.lineStyle === style,
  })),
  ...(['down', 'right', 'both'] as const).map((d): Command => ({
    id: `view.direction.${d}`,
    label: { down: 'Top down', right: 'Left to right', both: 'Both sides (mind map)' }[d],
    action: { down: 'Layout: top down', right: 'Layout: left to right', both: 'Layout: both sides (mind map)' }[d],
    run: (ed) => ed.setTheme({ direction: d }),
    checked: (ed) => ed.doc.theme.direction === d,
  })),
  ...(['system', 'light', 'dark'] as const).map((a): Command => ({
    id: `view.appearance.${a}`,
    label: { system: 'Match system', light: 'Light', dark: 'Dark' }[a],
    run: (ed) => ed.setAppearance(a),
    checked: (ed) => ed.appearance === a,
  })),
  ...[1, 2, 3, 4, 5].map((r): Command => ({
    id: `edit.rate.${r}`, label: `Rate ${r} of 5 (${['weak', 'doubtful', 'unsure', 'likely', 'strong'][r - 1]})`, shortcut: `Alt+${r}`,
    run: (ed) => ed.rate(r), enabled: primaryIsClaim, checked: (ed) => ed.doc.get(ed.primary)?.strength === r,
  })),
  { id: 'edit.rate.clear', label: 'Clear rating', run: (ed) => ed.rate(null), enabled: (ed) => !!ed.doc.get(ed.primary)?.strength },
  { id: 'view.strength', label: 'Show argument strength', run: (ed) => ed.setTheme({ showStrength: !ed.doc.theme.showStrength }), checked: (ed) => ed.doc.theme.showStrength },
  { id: 'view.notes', label: 'Notes panel', shortcut: 'Shift+N', run: (ed) => ed.toggleNotes(), checked: (ed) => ed.notesOpen },
  { id: 'view.theme', label: 'Customize layout & style…', run: () => window.dispatchEvent(new CustomEvent('argmap:theme')) },
  { id: 'view.resetStyling', label: 'Reset all styling', run: (ed) => ed.resetAllStyling() },
  { id: 'view.zoomIn', label: 'Zoom in', shortcut: 'Ctrl++', run: (ed) => ed.zoomAt(1.2) },
  { id: 'view.zoomOut', label: 'Zoom out', shortcut: 'Ctrl+-', run: (ed) => ed.zoomAt(1 / 1.2) },
  { id: 'view.fit', label: 'Zoom to fit', shortcut: 'Ctrl+1', run: (ed) => ed.zoomToFit() },
  { id: 'view.recenter', label: 'Recenter', shortcut: 'Ctrl+0', run: (ed) => ed.recenter() },
  { id: 'view.present', label: 'Present', shortcut: 'F5', run: (ed) => ed.startPresentation() },
  { id: 'view.fullscreen', label: 'Full screen', shortcut: 'F11', run: () => platform.toggleFullScreen() },

  // Help
  { id: 'help.palette', label: 'Find a command…', shortcut: 'Ctrl+K', run: () => window.dispatchEvent(new CustomEvent('argmap:palette')) },
  { id: 'help.shortcuts', label: 'Keyboard shortcuts', shortcut: 'Ctrl+/', run: () => window.dispatchEvent(new CustomEvent('argmap:shortcuts')) },
  { id: 'help.welcome', label: 'Getting started', run: () => window.dispatchEvent(new CustomEvent('argmap:welcome')) },
  { id: 'file.sample', label: 'Open the sample map', run: (ed) => void ed.newFromTemplate(SAMPLE) },
  { id: 'help.about', label: 'About Argument Mapper', run: () => window.dispatchEvent(new CustomEvent('argmap:about')) },
  {
    id: 'help.source', label: 'Source code on GitHub',
    run: () => platform.openExternal('https://github.com/M-Mashreghi/Mind-Mapping'),
  },
];

list.push(
  {
    id: 'file.share', label: 'Share on local network…',
    run: () => window.dispatchEvent(new CustomEvent('argmap:share')),
  },
  { id: 'tool.select', label: 'Select tool', shortcut: 'V', run: (ed) => ed.setTool('select') },
  { id: 'tool.pan', label: 'Hand tool (move around)', shortcut: 'H', run: (ed) => ed.setTool('pan') },
  { id: 'view.comments', label: 'Show comments and reactions', shortcut: 'Shift+C', run: (ed) => ed.toggleComments(), checked: (ed) => ed.showComments },
);

/** Commands a view-only guest may still use: they don't change the shared map. */
const READ_ONLY_SAFE = /^(file\.(new|template|sample|open|saveAs|saveCopy|export\w*|share|drive)|edit\.(copy|select\w*|clearSelection|find|note)|tool\.|view\.(?!fold|unfold|resetStyling|theme|labels|lines|comfortable|direction|strength)|help\.)/;
for (const c of list) {
  if (READ_ONLY_SAFE.test(c.id)) continue;
  const enabled = c.enabled;
  c.enabled = (ed) => !ed.readOnly && (enabled ? enabled(ed) : true);
}

export const commands = new Map(list.map((c) => [c.id, c]));

export function cmd(id: string): Command {
  const c = commands.get(id);
  if (!c) throw new Error(`Unknown command ${id}`);
  return c;
}

export type MenuItem = string | '-' | { label: string; items: MenuItem[] };

export const menus: { label: string; items: MenuItem[] }[] = [
  {
    label: 'File',
    items: [
      'file.new', 'file.template', 'file.open', { label: 'Open recent', items: [] }, '-', 'file.save', 'file.saveAs', 'file.saveCopy', '-', 'file.drive', 'file.driveSave', '-',
      { label: 'Import', items: ['file.importOutline', 'file.importMup'] },
      { label: 'Export', items: ['file.exportPng', 'file.exportSvg', 'file.exportPdf', 'file.exportHtml', '-', 'file.exportMd', 'file.exportTxt', 'file.exportNotes'] },
      '-', 'file.share', '-', 'file.history', 'file.rename',
    ],
  },
  {
    label: 'Edit',
    items: [
      'edit.undo', 'edit.redo', '-', 'edit.cut', 'edit.copy', 'edit.paste', 'edit.pasteRoot', '-', 'edit.text',
      { label: 'Select', items: ['edit.selectSubtree', 'edit.selectChildren', 'edit.selectSiblings', 'edit.selectAll', 'edit.clearSelection'] },
      { label: 'Node style', items: ['edit.copyStyle', 'edit.pasteStyle', 'edit.resetStyle'] },
      'edit.note', 'edit.link', 'edit.find', 'edit.replace',
      '-', 'edit.implicit', 'edit.toReason', 'edit.toObjection', 'edit.detach', 'edit.resetPosition', '-', 'edit.delete',
    ],
  },
  {
    label: 'View',
    items: [
      { label: 'Fold / unfold', items: ['view.fold', 'view.foldLevel', 'view.unfoldLevel', 'view.foldAll', 'view.unfoldAll'] },
      'view.minimap', 'view.grid', 'view.comfortable', 'view.strength', 'view.notes', 'view.comments',
      { label: 'Labels', items: ['view.labels.none', 'view.labels.level', 'view.labels.hierarchical', 'view.labels.sequential'] },
      { label: 'Layout', items: ['view.direction.down', 'view.direction.right', 'view.direction.both'] },
      { label: 'Lines', items: ['view.lines.curved', 'view.lines.straight', 'view.lines.elbow'] },
      { label: 'Appearance', items: ['view.appearance.system', 'view.appearance.light', 'view.appearance.dark'] },
      '-', 'view.zoomIn', 'view.zoomOut', 'view.fit', 'view.recenter', '-', 'view.present', 'view.fullscreen', '-', 'view.theme', 'view.resetStyling',
    ],
  },
  { label: 'Insert', items: ['insert.reason', 'insert.objection', '-', 'insert.child', 'insert.sibling', 'insert.parent', '-', 'insert.root', 'insert.sticky', 'insert.connection'] },
  {
    label: 'Text',
    items: [
      'text.bold', 'text.italic', 'text.underline', 'text.strike', '-', 'text.larger', 'text.smaller', 'text.resetSize', '-',
      'text.bullets', 'text.numbers', { label: 'Alignment', items: ['text.align.left', 'text.align.center', 'text.align.right'] },
    ],
  },
  { label: 'Help', items: ['help.welcome', 'file.sample', '-', 'help.palette', 'help.shortcuts', 'help.about', 'help.source'] },
];

/** The Actions menu of a box: adding first, then selecting, clipboard, style, structure. */
export const nodeContextMenu: MenuItem[] = [
  'insert.reason', 'insert.objection', 'insert.child', 'insert.sibling', 'insert.parent', '-',
  'insert.stickyOn', 'insert.image', 'edit.removeImage', '-',
  { label: 'Select…', items: ['edit.selectSubtree', 'edit.selectChildren', 'edit.selectSiblings', '-', 'edit.selectAll'] },
  { label: 'Fold / unfold', items: ['view.fold', 'view.foldLevel', 'view.unfoldLevel', '-', 'view.foldAll', 'view.unfoldAll'] }, '-',
  'edit.cut', 'edit.copy', 'edit.paste', '-',
  'edit.copyStyle', 'edit.pasteStyle', 'edit.resetStyle', '-',
  { label: 'Strength', items: ['edit.rate.5', 'edit.rate.4', 'edit.rate.3', 'edit.rate.2', 'edit.rate.1', '-', 'edit.rate.clear'] },
  'edit.lineLabel', 'edit.implicit', 'edit.toReason', 'edit.toObjection', 'edit.conclusion', '-',
  'edit.detach', 'edit.resetPosition', 'edit.resetSize', '-',
  'edit.delete',
];

/** The Actions menu of a sticky note. */
export const stickyContextMenu: MenuItem[] = [
  'edit.text', 'edit.note', '-',
  'edit.cut', 'edit.copy', '-',
  'edit.copyStyle', 'edit.pasteStyle', 'edit.resetStyle', '-',
  'edit.delete',
];

export const canvasContextMenu: MenuItem[] = [
  'edit.pasteRoot', 'insert.root', 'insert.sticky', '-', 'view.grid', 'view.foldAll', 'view.unfoldAll', '-', 'edit.selectAll', 'view.fit', '-', 'view.theme', 'view.resetStyling',
];

/** Map a keyboard event to a command id (when no text is being edited). */
export function commandForKey(e: KeyboardEvent): string | null {
  const mod = e.ctrlKey || e.metaKey;
  const { shiftKey: shift, altKey: alt, code, key } = e;
  if (mod && alt) {
    if (code === 'KeyC') return 'edit.copyStyle';
    if (code === 'KeyV') return 'edit.pasteStyle';
    return null;
  }
  if (mod && !alt) {
    if (code === 'KeyB') return 'text.bold';
    if (code === 'KeyI') return 'text.italic';
    if (code === 'KeyU') return 'text.underline';
    if (code === 'KeyX' && shift) return 'text.strike';
    if (code === 'Digit8' && shift) return 'text.bullets';
    if (code === 'Digit7' && shift) return 'text.numbers';
    if (code === 'KeyF') return 'edit.find';
    if (code === 'KeyK') return shift ? 'edit.link' : 'help.palette';
    if (code === 'KeyP' && shift) return 'help.palette';
    if (code === 'KeyH' && !shift) return 'edit.replace';
    if (code === 'KeyZ') return shift ? 'edit.redo' : 'edit.undo';
    if (code === 'KeyY') return 'edit.redo';
    if (code === 'KeyN') return 'file.new';
    if (code === 'KeyO') return 'file.open';
    if (code === 'KeyS') return shift ? 'file.saveAs' : 'file.save';
    if (code === 'KeyA') return 'edit.selectAll';
    if (code === 'KeyD') return 'insert.root';
    if (code === 'Equal' || code === 'NumpadAdd' || key === '+') return 'view.zoomIn';
    if (code === 'Minus' || code === 'NumpadSubtract') return 'view.zoomOut';
    if (code === 'Digit1') return 'view.fit';
    if (code === 'Digit0') return 'view.recenter';
    if (code === 'Slash') return 'help.shortcuts';
    return null;
  }
  if (alt && !mod) {
    if (code === 'KeyS') return 'insert.reason';
    if (code === 'KeyO') return 'insert.objection';
    if (code === 'KeyT') return 'edit.implicit';
    if (code === 'KeyF') return 'view.foldLevel';
    if (code === 'KeyN') return 'insert.sticky';
    if (/^Digit[1-5]$/.test(code)) return `edit.rate.${code.slice(5)}`;
    if (code === 'Digit0') return 'edit.rate.clear';
    return null;
  }
  if (mod) return null;
  if (key === 'Enter') return shift ? 'insert.parent' : 'insert.child';
  if (key === 'Tab' && !shift) return 'insert.sibling';
  if (key === 'Delete' || key === 'Backspace') return 'edit.delete';
  if (key === 'Escape') return 'edit.clearSelection';
  if (key === ' ' || key === 'F2') return 'edit.text';
  if (key === 'F11') return 'view.fullscreen';
  if (key === 'F5') return 'view.present';
  if (code === 'KeyF') return shift ? 'view.unfoldLevel' : 'view.fold';
  if (code === 'KeyD' && !shift) return 'edit.detach';
  if (code === 'KeyN') return shift ? 'view.notes' : 'edit.note';
  if (code === 'KeyC' && shift) return 'view.comments';
  if (code === 'KeyV' && !shift) return 'tool.select';
  if (code === 'KeyH' && !shift) return 'tool.pan';
  if (code === 'KeyM' && !shift) return 'view.minimap';
  if (code === 'KeyT') return shift ? 'text.smaller' : 'text.larger';
  return null;
}
