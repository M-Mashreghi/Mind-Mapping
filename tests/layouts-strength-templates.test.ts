// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { Editor } from '../src/editor';
import { approxMeasure } from '../src/layout/measure';
import { MapDoc } from '../src/model/doc';
import { SAMPLE, TEMPLATES, buildMap } from '../src/model/templates';
import { computeStrengths } from '../src/model/strength';
import { arrangeMap } from '../src/layout/directions';
import { commandForKey } from '../src/commands';
import { Box } from '../src/layout/layout';

const overlap = (a: Box, b: Box) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const claimsOverlap = (boxes: Box[]) => {
  const c = boxes.filter((b) => b.kind === 'claim');
  return c.some((a, i) => c.slice(i + 1).some((b) => overlap(a, b)));
};

function sampleDoc() {
  const doc = new MapDoc();
  doc.load(buildMap(SAMPLE));
  return doc;
}

it('lays the map out left to right without overlaps, lines running across', () => {
  const doc = sampleDoc();
  const m = approxMeasure;
  const out = arrangeMap(doc.all(), m, 'compact', false, 'right');
  const root = doc.roots().find((n) => n.kind === 'claim')!;
  const rb = out.boxes.get(root.id)!;
  for (const g of doc.children(root.id)) {
    const gb = out.boxes.get(g.id)!;
    expect(gb.x).toBeGreaterThan(rb.x + rb.w);
    expect(gb.side).toBe('left');
  }
  expect(out.edges.every((e) => e.dir === 'h' && e.x1 > e.x2)).toBe(true);
  expect(claimsOverlap([...out.boxes.values()])).toBe(false);
});

it('puts reasons on the right and objections on the left in the mind-map layout', () => {
  const doc = sampleDoc();
  const m = approxMeasure;
  const out = arrangeMap(doc.all(), m, 'compact', false, 'both');
  const root = doc.roots().find((n) => n.kind === 'claim')!;
  const rb = out.boxes.get(root.id)!;
  for (const g of doc.children(root.id)) {
    const gb = out.boxes.get(g.id)!;
    if (g.kind === 'reason') expect(gb.x).toBeGreaterThan(rb.x + rb.w);
    else { expect(gb.x + gb.w).toBeLessThan(rb.x); expect(gb.side).toBe('right'); }
  }
  expect(claimsOverlap([...out.boxes.values()])).toBe(false);
  // Every reason and objection still has its line.
  expect(out.edges.length).toBe(doc.all().filter((n) => n.kind === 'reason' || n.kind === 'objection').length);
});

it('switches direction from the theme and keeps drags going the way they were dragged', async () => {
  localStorage.clear();
  const e = new Editor(approxMeasure);
  await e.newFromTemplate(SAMPLE);
  e.setTheme({ direction: 'both' });
  const root = e.doc.roots().find((n) => n.kind === 'claim')!;
  const obj = e.doc.children(root.id).find((g) => g.kind === 'objection')!;
  const premise = e.doc.children(obj.id)[0];
  const before = e.layout.boxes.get(premise.id)!.x;
  e.drop([premise.id], null, -40, 0, false);
  expect(e.layout.boxes.get(premise.id)!.x).toBeCloseTo(before - 40, 0);
});

it('works out strength from ratings', () => {
  const doc = new MapDoc();
  doc.load(buildMap({ title: 't', roots: [{ text: 'C', reasons: [[ 'P1', 'P2' ]], objections: ['O'] }] }));
  expect(computeStrengths(doc.all()).size).toBe(0);
  const c = doc.roots()[0];
  const [r, o] = doc.children(c.id);
  const [p1, p2] = doc.children(r.id);
  const ob = doc.children(o.id)[0];
  doc.setStrength([p1.id], 5);
  doc.setStrength([p2.id], 4);
  doc.setStrength([ob.id], 1);
  // Joint reason = weakest premise (0.75); objection 0 → 0.5 + 0.5 * 0.75
  expect(computeStrengths(doc.all()).get(c.id)!.value).toBeCloseTo(0.875);
  doc.setStrength([ob.id], 5);
  expect(computeStrengths(doc.all()).get(c.id)!.value).toBeCloseTo(0.375);
  doc.setStrength([c.id], 1);
  expect(computeStrengths(doc.all()).get(c.id)!.value).toBeCloseTo(0.1875);
});

it('rates with Alt+1…5 and Alt+0 clears', () => {
  const k = (code: string) => ({ code, key: '', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false }) as KeyboardEvent;
  expect(commandForKey(k('Digit4'))).toBe('edit.rate.4');
  expect(commandForKey(k('Digit0'))).toBe('edit.rate.clear');
});

it('builds every template', () => {
  for (const t of TEMPLATES) {
    const f = buildMap(t.map);
    expect(f.nodes.filter((n) => n.kind === 'claim').length).toBeGreaterThan(3);
  }
});
