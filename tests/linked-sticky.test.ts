// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { Editor } from '../src/editor';
import { MapDoc } from '../src/model/doc';
import { approxMeasure } from '../src/layout/measure';
import { bentPath } from '../src/model/connector';

describe('sticky notes on a box', () => {
  it('adds a note beside the selected box, tied to it with a line', () => {
    const e = new Editor(approxMeasure), doc = e.doc;
    const root = doc.addRoot('Claim', 0, 0);
    e.select([root]);
    e.addSticky();
    const sticky = doc.all().find(n => n.kind === 'sticky')!;
    expect(sticky).toBeTruthy();
    expect(doc.allConnections().some(c => c.from === root && c.to === sticky.id)).toBe(true);
    expect(sticky.x!).toBeGreaterThan(0);
    // A second note does not land on top of the first.
    e.select([root]);
    e.addSticky();
    const notes = doc.all().filter(n => n.kind === 'sticky');
    expect(notes).toHaveLength(2);
    expect(notes[0].y).not.toBe(notes[1].y);
  });

  it('bends a line and straightens it again, and the bend syncs', () => {
    const doc = new MapDoc();
    const a = doc.addRoot('A', 0, 0), b = doc.addRoot('B', 400, 0);
    const id = doc.addConnection(a, b)!;
    doc.setConnectionBend(id, { x: 0, y: 40 });
    expect(doc.connections.get(id)?.bend).toEqual({ x: 0, y: 40 });
    const { d, mid } = bentPath({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 40 });
    expect(d).toContain('Q');
    expect(mid).toEqual({ x: 50, y: 40 });
    doc.setConnectionBend(id, null);
    expect(doc.connections.get(id)?.bend).toBeUndefined();
  });
});

describe('pictures in boxes', () => {
  it('makes room for a picture, keeps it through copy and paste, and removes it', () => {
    const e = new Editor(approxMeasure), doc = e.doc;
    const root = doc.addRoot('Claim', 0, 0);
    const before = e.layout.boxes.get(root)!;
    e.setImage(root, { src: 'data:image/png;base64,AA==', w: 200, h: 100 });
    const after = e.layout.boxes.get(root)!;
    expect(after.h).toBeGreaterThanOrEqual(before.h + 100);
    expect(after.w).toBeGreaterThanOrEqual(216);
    const [copy] = doc.paste(doc.copy([root]), null, 500, 0);
    expect(doc.get(copy)?.image?.w).toBe(200);
    e.setImage(root, null);
    expect(doc.get(root)?.image).toBeUndefined();
    expect(e.layout.boxes.get(root)!.h).toBe(before.h);
  });
});
