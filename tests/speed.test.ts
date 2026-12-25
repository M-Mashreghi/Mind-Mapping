// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { Editor } from '../src/editor';
import { approxMeasure } from '../src/layout/measure';
import { MapDoc } from '../src/model/doc';
import type { MapNode } from '../src/model/types';

/** What the document really holds, read without any of MapDoc's caches. */
const fresh = (d: MapDoc) => {
  const out: MapNode[] = [];
  d.nodes.forEach((y) => out.push(y.toJSON() as MapNode));
  return out;
};
const agrees = (d: MapDoc) => {
  const real = fresh(d);
  expect(d.all()).toEqual(real);
  for (const n of real) {
    expect(d.get(n.id)).toEqual(n);
    expect(d.children(n.id)).toEqual(real.filter((c) => c.parent === n.id).sort((a, b) => a.order - b.order));
  }
};

afterEach(() => { vi.useRealTimers(); localStorage.clear(); });

describe('reading boxes from the document', () => {
  it('always matches the document through edits, undo, redo and a collaborator', () => {
    const a = new MapDoc(), b = new MapDoc();
    a.ydoc.on('update', (u: Uint8Array, o: unknown) => { if (o !== 'peer') Y.applyUpdate(b.ydoc, u, 'peer'); });
    b.ydoc.on('update', (u: Uint8Array, o: unknown) => { if (o !== 'peer') Y.applyUpdate(a.ydoc, u, 'peer'); });
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const root = a.addRoot('Root');
    for (let i = 0; i < 250; i++) {
      const d = rnd(3) ? a : b;
      const all = d.all();
      const pick = () => all[rnd(all.length)]?.id ?? root;
      const id = pick();
      switch (rnd(9)) {
        case 0: case 1: d.addGroup(id, rnd(2) ? 'reason' : 'objection', `Box ${i}`); break;
        case 2: d.addPremise(id, undefined, `Premise ${i}`); break;
        case 3: d.setText(id, `Text ${i}`); break;
        case 4: d.move(id, pick()); break;
        case 5: d.nudge(id, rnd(50), rnd(50)); break;
        case 6: d.undo.undo(); break;
        case 7: d.undo.redo(); break;
        default: if (all.length > 12) d.remove([id]); else d.addRoot(`Root ${i}`);
      }
      agrees(a);
      agrees(b);
    }
  });

  it('sees its own writes inside a transaction', () => {
    const d = new MapDoc();
    const root = d.addRoot('Root');
    d.transact(() => {
      const g = d.addGroup(root, 'reason', 'Why')!;
      expect(d.children(g.groupId).map((n) => n.text)).toEqual(['Why']);
      d.setText(g.premiseId, 'Because');
      expect(d.get(g.premiseId)!.text).toBe('Because');
      d.remove([g.premiseId]);
      expect(d.children(root)).toEqual([]);
    });
  });

  it('keeps the same object for boxes that did not change', () => {
    const d = new MapDoc();
    const a = d.addRoot('A'), b = d.addRoot('B');
    const before = d.get(a), other = d.get(b);
    d.setText(b, 'C');
    expect(d.get(a)).toBe(before);
    expect(d.get(b)).not.toBe(other);
  });
});

describe('editor updates', () => {
  const open = () => {
    const e = new Editor(approxMeasure);
    e.loadFile({ format: 'argument-mapper', version: 1, title: 'T', nodes: [] });
    return e;
  };

  it('moving the view does not announce a change to the whole editor', () => {
    const e = open();
    const all = vi.fn(), view = vi.fn();
    e.subscribe(all);
    e.subscribeView(view);
    e.setView({ x: 5, y: 6, zoom: 1.5 });
    e.setView({ x: 5 });
    expect(view).toHaveBeenCalledTimes(1);
    expect(all).not.toHaveBeenCalled();
  });

  it('stepping through a presentation still announces the new step', () => {
    const e = open();
    const root = e.doc.addRoot('Root');
    e.doc.addGroup(root, 'reason', 'Why');
    e.startPresentation();
    const all = vi.fn();
    e.subscribe(all);
    e.presentNext();
    expect(e.presentation!.index).toBe(1);
    expect(all).toHaveBeenCalled();
  });

  it('reuses the place of boxes that stay where they were', () => {
    const e = open();
    const a = e.doc.addRoot('A', 0, 0), b = e.doc.addRoot('B', 600, 0);
    const [boxA, boxB] = [e.layout.boxes.get(a), e.layout.boxes.get(b)];
    e.doc.nudge(b, 40, 0);
    expect(e.layout.boxes.get(a)).toBe(boxA);
    expect(e.layout.boxes.get(b)!.x).toBe(boxB!.x + 40);
  });

  it('writes the browser copy once for a run of changes, and at once when the page goes away', () => {
    const e = open();
    const root = e.doc.addRoot('First');
    vi.useFakeTimers();
    const write = vi.spyOn(Storage.prototype, 'setItem');
    const draft = () => localStorage.getItem('argument-mapper:draft') ?? '';
    window.dispatchEvent(new Event('pagehide'));
    write.mockClear();
    for (let i = 0; i < 20; i++) e.doc.setText(root, `Text ${i}`);
    expect(write).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(write).toHaveBeenCalledTimes(1);
    expect(draft()).toContain('Text 19');
    e.doc.setText(root, 'Just before closing');
    window.dispatchEvent(new Event('pagehide'));
    expect(draft()).toContain('Just before closing');
    write.mockRestore();
  });
});
