// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { Editor, replaceAll } from '../src/editor';
import { approxMeasure } from '../src/layout/measure';
import { snapMove } from '../src/layout/snap';
import { commandForKey } from '../src/commands';
import { matchScore } from '../src/ui/CommandPalette';

const key = (code: string, mods: Partial<KeyboardEvent> = {}) =>
  ({ code, key: code.replace(/^Key/, '').toLowerCase(), ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods }) as KeyboardEvent;

it('lines a dragged box up with a nearby box and reports the guide', () => {
  const other = { x: 0, y: 0, w: 100, h: 40 };
  const moving = { x: 200, y: 103, w: 100, h: 40 };
  // Dragging 197 to the left puts its left edge 3 units from the other's left edge.
  const s = snapMove(moving, [other], -197, 0, 6);
  expect(s.dx).toBe(-200);
  expect(s.dy).toBe(0);
  expect(s.guides).toEqual([{ axis: 'x', at: 0, from: 0, to: 143 }]);
  // Too far away: nothing changes.
  expect(snapMove(moving, [other], -180, 0, 6)).toEqual({ dx: -180, dy: 0, guides: [] });
  // Middles line up vertically.
  expect(snapMove({ x: 300, y: 0, w: 80, h: 60 }, [other], 0, -8, 6).dy).toBe(-10);
});

it('replaces text without caring about case', () => {
  expect(replaceAll('Cats like cats', 'cats', 'dogs')).toBe('dogs like dogs');
  expect(replaceAll('abc', '', 'x')).toBeNull();
  expect(replaceAll('نه نه', 'نه', 'بله')).toBe('بله بله');
});

it('replaces one match at a time or all of them', () => {
  const e = new Editor(approxMeasure);
  const a = e.doc.addRoot('Tea is good');
  const b = e.doc.addRoot('More tea', 300, 0);
  const c = e.doc.addRoot('Coffee', 600, 0);
  e.openFind();
  e.runFind('tea');
  expect(e.find!.matches).toHaveLength(2);
  e.replaceCurrent('Milk');
  expect(e.doc.get(a)!.text).toBe('Milk is good');
  expect(e.find!.matches).toEqual([b]);
  e.runFind('o');
  expect(e.replaceEverywhere('0')).toBe(3);
  expect(e.doc.get(c)!.text).toBe('C0ffee');
  expect(e.doc.get(b)!.text).toBe('M0re tea');
});

it('opens the palette with Ctrl+K and keeps the link on Ctrl+Shift+K', () => {
  expect(commandForKey(key('KeyK', { ctrlKey: true }))).toBe('help.palette');
  expect(commandForKey(key('KeyK', { ctrlKey: true, shiftKey: true }))).toBe('edit.link');
  expect(commandForKey(key('KeyH', { ctrlKey: true }))).toBe('edit.replace');
  expect(commandForKey(key('KeyM'))).toBe('view.minimap');
});

it('ranks palette matches', () => {
  expect(matchScore('Add reason', 'add')).toBeGreaterThan(matchScore('Paste as child', 'add'));
  expect(matchScore('Zoom to fit', 'fit')).toBeGreaterThan(0);
  expect(matchScore('Zoom to fit', 'ztf')).toBeGreaterThan(0);
  expect(matchScore('Zoom to fit', 'xyz')).toBe(0);
});

it('remembers whether the overview is shown', () => {
  const e = new Editor(approxMeasure);
  e.toggleMinimap(false);
  expect(new Editor(approxMeasure).showMinimap).toBe(false);
  e.toggleMinimap(true);
  expect(new Editor(approxMeasure).showMinimap).toBe(true);
});
