import { strFromU8, unzipSync } from 'fflate';
import { ClipNode } from './doc';
import { ClaimSpec, MapSpec } from './templates';

/** One line of an outline or one topic of a mind map. */
export interface OutlineItem {
  text: string;
  note?: string;
  /** Set when the text said so ("Objection: …", "+ …"). Otherwise it is a reason. */
  kind?: 'reason' | 'objection';
  /** A "✔ Reason (co-premises):" line from our own Markdown: its children are co-premises. */
  group?: boolean;
  children: OutlineItem[];
}

const OBJECTION = /^(?:objection|con|against|but|however|اعتراض|مخالف|اما)\s*[:：]\s*/i;
const REASON = /^(?:reason|pro|because|for|دلیل|موافق|چون)\s*[:：]\s*/i;

/** Read "Objection: …" or "+ …" markers off the front of a topic. */
function classify(item: OutlineItem): OutlineItem {
  let t = item.text.trim();
  let kind = item.kind;
  if (OBJECTION.test(t)) { kind = 'objection'; t = t.replace(OBJECTION, ''); }
  else if (REASON.test(t)) { kind = 'reason'; t = t.replace(REASON, ''); }
  return { ...item, text: t, kind, children: item.children.map(classify) };
}

/**
 * Indented text or Markdown: each deeper line answers the line above it. "+ " marks a
 * reason and "- " a plain bullet; "Objection:" or "But:" in front of a line makes it an
 * objection. Our own Markdown export ("✔ Reason:", "✘ Objection:", "> note") reads back.
 */
export function parseIndented(text: string): { title?: string; items: OutlineItem[] } {
  let title: string | undefined;
  const root: OutlineItem = { text: '', children: [] };
  const stack: { indent: number; item: OutlineItem }[] = [{ indent: -1, item: root }];
  let last: OutlineItem | null = null;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    if (!raw.trim()) continue;
    const expanded = raw.replace(/\t/g, '    ');
    const indent = expanded.length - expanded.trimStart().length;
    let line = expanded.trim();
    if (/^#{1,6}\s/.test(line)) {
      const h = line.replace(/^#+\s*/, '');
      if (!title && /^#\s/.test(line)) title = h;
      // "## Sticky notes" and other sub-headings from our own export carry no claim.
      continue;
    }
    if (line.startsWith('>')) {
      if (last) last.note = [last.note, line.replace(/^>\s?/, '')].filter(Boolean).join('\n');
      continue;
    }
    let kind: OutlineItem['kind'];
    let group = false;
    const own = /^[-*+]\s+[✔✘]\s*(Reason|Objection)\b[^:]*:\s*(.*)$/i.exec(line);
    if (own) {
      kind = own[1].toLowerCase() === 'reason' ? 'reason' : 'objection';
      group = true;
      line = own[2].replace(/^"|"$/g, '');
    } else {
      if (/^\+\s/.test(line)) kind = 'reason';
      line = line.replace(/^(?:[-*+•]|\d+[.)])\s+/, '');
    }
    line = line.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\s_\((implicit|reason|objection)\)_$/g, '').trim();
    const item: OutlineItem = { text: line, kind, group, children: [] };
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    stack[stack.length - 1].item.children.push(item);
    stack.push({ indent, item });
    last = item;
  }
  return { title, items: root.children.map(classify) };
}

/** Whether pasted text looks like an outline (some lines indented under others). */
export function looksIndented(text: string): boolean {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  return lines.length > 1 && lines.some((l) => /^\s+\S/.test(l)) && !/^\s/.test(lines[0]);
}

function attr(el: Element, name: string): string | undefined {
  return el.getAttribute(name) ?? undefined;
}

/** OPML (from outliners and mind-mapping apps). */
export function parseOpml(xml: string): { title?: string; items: OutlineItem[] } {
  const dom = new DOMParser().parseFromString(xml, 'text/xml');
  if (dom.querySelector('parsererror')) throw new Error('This OPML file could not be read.');
  const walk = (el: Element): OutlineItem => ({
    text: attr(el, 'text') ?? attr(el, 'title') ?? '',
    note: attr(el, '_note'),
    children: [...el.children].filter((c) => c.tagName === 'outline').map(walk),
  });
  const body = dom.querySelector('body');
  if (!body) throw new Error('This OPML file has no outline.');
  return {
    title: dom.querySelector('head > title')?.textContent ?? undefined,
    items: [...body.children].filter((c) => c.tagName === 'outline').map(walk).map(classify),
  };
}

/** FreeMind and Freeplane (.mm). */
export function parseFreeMind(xml: string): { title?: string; items: OutlineItem[] } {
  const dom = new DOMParser().parseFromString(xml, 'text/xml');
  const top = dom.querySelector('map > node');
  if (!top) throw new Error('This mind map file has no topics.');
  const walk = (el: Element): OutlineItem => {
    const rich = [...el.children].find((c) => c.tagName === 'richcontent' && attr(c, 'TYPE') === 'NOTE');
    return {
      text: attr(el, 'TEXT') ?? el.querySelector(':scope > richcontent[TYPE="NODE"]')?.textContent?.trim() ?? '',
      note: rich?.textContent?.trim() || undefined,
      children: [...el.children].filter((c) => c.tagName === 'node').map(walk),
    };
  };
  const root = walk(top);
  return { title: root.text, items: [classify(root)] };
}

interface XTopic {
  title?: string;
  notes?: { plain?: { content?: string } };
  children?: { attached?: XTopic[]; detached?: XTopic[] };
}

/** XMind (.xmind): a zip with content.json (XMind 8 Pro and later) or content.xml (older). */
export function parseXMind(data: Uint8Array): { title?: string; items: OutlineItem[] } {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, { filter: (f) => f.name === 'content.json' || f.name === 'content.xml' });
  } catch {
    throw new Error('This XMind file could not be opened.');
  }
  if (files['content.json']) {
    const sheets = JSON.parse(strFromU8(files['content.json'])) as { title?: string; rootTopic: XTopic }[];
    const walk = (t: XTopic): OutlineItem => ({
      text: t.title ?? '',
      note: t.notes?.plain?.content || undefined,
      children: (t.children?.attached ?? []).map(walk),
    });
    const sheet = sheets[0];
    if (!sheet?.rootTopic) throw new Error('This XMind file has no topics.');
    const floating = (sheet.rootTopic.children?.detached ?? []).map(walk);
    return { title: sheet.rootTopic.title ?? sheet.title, items: [walk(sheet.rootTopic), ...floating].map(classify) };
  }
  if (files['content.xml']) {
    const dom = new DOMParser().parseFromString(strFromU8(files['content.xml']), 'text/xml');
    const top = dom.querySelector('sheet > topic');
    if (!top) throw new Error('This XMind file has no topics.');
    const walk = (el: Element): OutlineItem => {
      const kids = [...el.children].find((c) => c.tagName === 'children');
      const attached = kids ? [...kids.children].find((c) => c.tagName === 'topics' && attr(c, 'type') === 'attached') : undefined;
      return {
        text: [...el.children].find((c) => c.tagName === 'title')?.textContent ?? '',
        note: [...el.children].find((c) => c.tagName === 'notes')?.querySelector('plain')?.textContent?.trim() || undefined,
        children: attached ? [...attached.children].filter((c) => c.tagName === 'topic').map(walk) : [],
      };
    };
    const root = walk(top);
    return { title: root.text, items: [classify(root)] };
  }
  throw new Error('This does not look like an XMind file.');
}

/** Turn an outline into claims: each child supports its parent, unless marked as an objection. */
export function outlineToSpec(title: string, items: OutlineItem[]): MapSpec {
  const claim = (it: OutlineItem): ClaimSpec => {
    const spec: ClaimSpec = { text: it.text, note: it.note };
    for (const ch of it.children) {
      const kind = ch.kind ?? 'reason';
      const list = kind === 'objection' ? (spec.objections ??= []) : (spec.reasons ??= []);
      if (ch.group && ch.children.length > 1) list.push(ch.children.map(claim));
      else if (ch.group) list.push(...ch.children.map(claim));
      else list.push(claim(ch));
    }
    return spec;
  };
  return { title, roots: items.filter((i) => i.text || i.children.length).map(claim) };
}

/** The same outline as clipboard nodes, for pasting indented text under a box. */
export function outlineToClip(items: OutlineItem[]): ClipNode[] {
  const claim = (it: OutlineItem): ClipNode => {
    const groups: ClipNode[] = [];
    for (const ch of it.children) {
      const kind = ch.kind ?? 'reason';
      if (ch.group) groups.push({ kind, text: '', children: ch.children.map(claim) });
      else groups.push({ kind, text: '', children: [claim(ch)] });
    }
    return { kind: 'claim', text: it.text, note: it.note, children: groups };
  };
  return items.map((it) => ({ ...claim(it), ...(it.kind ? { stance: it.kind } : {}) }));
}

/** Read any supported outline or mind-map file into a map description. */
export function importOutlineFile(name: string, data: Uint8Array): MapSpec {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  const base = name.replace(/\.[^.]+$/, '');
  const text = () => strFromU8(data);
  const parsed =
    ext === 'xmind' ? parseXMind(data)
    : ext === 'opml' ? parseOpml(text())
    : ext === 'mm' ? parseFreeMind(text())
    : parseIndented(text());
  if (!parsed.items.length) throw new Error(`Nothing to import in ${name}.`);
  return outlineToSpec(parsed.title?.trim() || base, parsed.items);
}
