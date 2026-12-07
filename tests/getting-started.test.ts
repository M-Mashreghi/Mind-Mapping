// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { Editor } from '../src/editor';
import { approxMeasure } from '../src/layout/measure';
import { SAMPLE, buildMap } from '../src/model/templates';
import { MapDoc } from '../src/model/doc';
import { qrPath } from '../src/ui/QrCode';
import { isAppleMobile } from '../src/platform/platform';
import { markWelcomed, shouldWelcome } from '../src/ui/Welcome';

it('builds the sample map with co-premises, a rebuttal, notes and a sticky note', () => {
  const file = buildMap(SAMPLE);
  const doc = new MapDoc();
  doc.load(file);
  expect(doc.title).toBe(SAMPLE.title);
  const root = doc.roots().find((n) => n.kind === 'claim')!;
  expect(root.text).toContain('four-day');
  const groups = doc.children(root.id);
  expect(groups.map((g) => g.kind)).toEqual(['reason', 'reason', 'objection']);
  expect(doc.children(groups[0].id).map((n) => n.text)).toHaveLength(2);
  const objection = doc.children(groups[2].id)[0];
  expect(doc.children(objection.id).map((g) => g.kind)).toEqual(['objection']);
  expect(doc.all().filter((n) => n.note).length).toBeGreaterThanOrEqual(3);
  expect(doc.all().some((n) => n.kind === 'sticky')).toBe(true);
});

it('opens a template as a new, unsaved-free map with the main claim selected', async () => {
  const e = new Editor(approxMeasure);
  await e.newFromTemplate(SAMPLE);
  expect(e.doc.title).toBe(SAMPLE.title);
  expect(e.doc.get(e.primary)?.text).toContain('four-day');
  expect(e.file.dirty).toBe(false);
});

it('greets only the first time', () => {
  localStorage.clear();
  const e = new Editor(approxMeasure);
  expect(shouldWelcome(e)).toBe(true);
  markWelcomed();
  expect(shouldWelcome(e)).toBe(false);
});

it('draws a scannable QR code', () => {
  const q = qrPath('http://192.168.1.20:47821/?join');
  expect(q.size).toBeGreaterThanOrEqual(21);
  expect(q.d.length).toBeGreaterThan(100);
});

it('recognises iPhones and iPads', () => {
  expect(isAppleMobile({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' })).toBe(true);
  expect(isAppleMobile({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true);
  expect(isAppleMobile({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false);
});
