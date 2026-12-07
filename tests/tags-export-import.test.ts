// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { Editor } from '../src/editor';
import { approxMeasure } from '../src/layout/measure';
import { MapDoc } from '../src/model/doc';
import { buildMap } from '../src/model/templates';
import { importOutlineFile, looksIndented, parseIndented, parseOpml, parseFreeMind, parseXMind, outlineToSpec } from '../src/model/importers';
import { outlineHtml, toHtmlPage } from '../src/export/html';
import { toMarkdown } from '../src/export/outline';

it('tags boxes, lists the map tags and dims the rest when filtering', () => {
  const e = new Editor(approxMeasure);
  const root = e.doc.roots()[0].id;
  const { premiseId } = e.doc.addGroup(root, 'reason', 'A')!;
  const other = e.doc.addRoot('B', 400, 0);
  e.select([premiseId]);
  e.toggleTag('#needs source');
  e.select([premiseId, other]);
  e.toggleTag('Key');
  expect(e.doc.get(premiseId)!.tags).toEqual(['needs source', 'Key']);
  expect(e.doc.allTags()).toEqual(['Key', 'needs source']);
  e.select([premiseId, other]);
  e.toggleTag('key');
  expect(e.doc.get(other)!.tags).toBeUndefined();
  e.setTagFilter('NEEDS SOURCE');
  expect(e.filteredOut(premiseId)).toBe(false);
  expect(e.filteredOut(e.doc.get(premiseId)!.parent!)).toBe(false);
  expect(e.filteredOut(root)).toBe(true);
  e.setTagFilter('needs source');
  expect(e.tagFilter).toBeNull();
  e.runFind('needs');
  expect(e.find!.matches).toEqual([premiseId]);
});

it('keeps tags and strength when copying', () => {
  const doc = new MapDoc();
  const a = doc.addRoot('A');
  doc.setTags(a, ['x']);
  doc.setStrength([a], 4);
  const [b] = doc.paste(doc.copy([a]), null, 300, 0);
  expect(doc.get(b)).toMatchObject({ tags: ['x'], strength: 4 });
});

it('writes a web page with the drawing and an escaped outline', () => {
  const file = buildMap({ title: 'T <1>', roots: [{ text: 'Claim & co', note: 'why', reasons: ['R1'], objections: [['O1', 'O2']] }] });
  const html = outlineHtml(file.nodes);
  expect(html).toContain('Claim &amp; co');
  expect(html).toContain('Objection (together)');
  expect(html).toContain('<div class="note">why</div>');
  const page = toHtmlPage('T <1>', '<svg width="10" height="10"></svg>', file.nodes);
  expect(page).toContain('<title>T &lt;1&gt;</title>');
  expect(page).toContain('<svg width="10" height="10"></svg>');
});

it('reads indented text with reasons, objections and notes', () => {
  const p = parseIndented(`# Plan
Plant trees
  + They cool the city
    > Shade lowers street temperature
  Objection: They cost money
    - A grant can pay`);
  expect(p.title).toBe('Plan');
  const spec = outlineToSpec(p.title!, p.items);
  expect(spec.roots[0]).toMatchObject({
    text: 'Plant trees',
    reasons: [{ text: 'They cool the city', note: 'Shade lowers street temperature' }],
    objections: [{ text: 'They cost money', reasons: [{ text: 'A grant can pay' }] }],
  });
  expect(looksIndented('a\n  b')).toBe(true);
  expect(looksIndented('a\nb')).toBe(false);
});

it('reads back its own Markdown export, co-premises included', () => {
  const file = buildMap({ title: 'Round trip', roots: [{ text: 'C', reasons: [['P1', 'P2']], objections: ['O'] }] });
  const md = toMarkdown('Round trip', file.nodes);
  const spec = outlineToSpec('x', parseIndented(md).items);
  expect(spec.roots[0]).toMatchObject({ text: 'C', reasons: [[{ text: 'P1' }, { text: 'P2' }]], objections: [{ text: 'O' }] });
});

it('reads OPML, FreeMind and XMind', () => {
  const opml = parseOpml(`<?xml version="1.0"?><opml version="2.0"><head><title>O</title></head><body>
    <outline text="Root" _note="n"><outline text="Con: Bad"/><outline text="Good"/></outline></body></opml>`);
  expect(opml.title).toBe('O');
  expect(outlineToSpec('O', opml.items).roots[0]).toMatchObject({ text: 'Root', note: 'n', reasons: [{ text: 'Good' }], objections: [{ text: 'Bad' }] });

  const mm = parseFreeMind(`<map version="1.0.1"><node TEXT="Top"><node TEXT="Child"/></node></map>`);
  expect(mm.items[0]).toMatchObject({ text: 'Top', children: [{ text: 'Child' }] });

  const zip = zipSync({ 'content.json': strToU8(JSON.stringify([{ title: 'Sheet', rootTopic: { title: 'Center', children: { attached: [{ title: 'Idea', notes: { plain: { content: 'note' } } }] } } }])) });
  const x = parseXMind(zip);
  expect(x.items[0]).toMatchObject({ text: 'Center', children: [{ text: 'Idea', note: 'note' }] });
  const spec = importOutlineFile('brain.xmind', zip);
  expect(spec.title).toBe('Center');
  expect(() => importOutlineFile('bad.xmind', strToU8('nope'))).toThrow();
});

it('pastes an indented outline as a branch under the selected box', () => {
  localStorage.clear();
  const e = new Editor(approxMeasure);
  const root = e.doc.roots()[0].id;
  e.select([root]);
  e.pasteText('Reason one\n  Its support\nObjection: A problem');
  const groups = e.doc.children(root);
  expect(groups.map((g) => g.kind)).toEqual(['reason', 'objection']);
  const first = e.doc.children(groups[0].id)[0];
  expect(first.text).toBe('Reason one');
  expect(e.doc.children(e.doc.children(first.id)[0].id)[0].text).toBe('Its support');
});
