import { MapNode, isConclusion } from '../model/types';
import { Box, Edge, LayoutResult, Measure, layoutMap } from './layout';

/** Which way a map grows: down from the claim, to its right, or reasons right and objections left. */
export type MapDirection = 'down' | 'right' | 'both';

type Density = 'compact' | 'comfortable';

/** Lay the map out the same way, but on its side: the tree grows to the right. */
function sideways(nodes: MapNode[], measure: Measure, density: Density, lineLabels: boolean): LayoutResult {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // Swap the axes, lay out top-down, swap back. Positions and nudges are swapped too, so
  // dragging a box still moves it the way the pointer went.
  const swapped = nodes.map((n) => ({ ...n, x: n.y, y: n.x, dx: n.dy, dy: n.dx }));
  const turned = layoutMap(swapped, (n) => { const s = measure(byId.get(n.id)!); return { w: s.h, h: s.w }; }, density, lineLabels);
  const boxes = new Map<string, Box>();
  for (const b of turned.boxes.values()) {
    const group = b.kind === 'reason' || b.kind === 'objection';
    boxes.set(b.id, { ...b, x: b.y, y: b.x, w: b.h, h: b.w, ...(group ? { side: 'left' as const } : {}) });
  }
  const edges: Edge[] = turned.edges.map((e) => ({ ...e, x1: e.y1, y1: e.x1, x2: e.y2, y2: e.x2, dir: 'h' as const }));
  return { boxes, edges, bounds: { x: turned.bounds.y, y: turned.bounds.x, w: turned.bounds.h, h: turned.bounds.w } };
}

function boundsOf(boxes: Map<string, Box>): LayoutResult['bounds'] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const b of boxes.values()) {
    minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
  }
  return boxes.size ? { x: minX, y: minY, w: maxX - minX, h: maxY - minY } : { x: 0, y: 0, w: 0, h: 0 };
}

/**
 * Mind-map style: each main claim in the middle, its reasons growing to the right and its
 * objections to the left, both on their side.
 */
function bothSides(nodes: MapNode[], measure: Measure, density: Density, lineLabels: boolean): LayoutResult {
  const kids = new Map<string | null, MapNode[]>();
  for (const n of nodes) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n]);
  const below = (id: string, out = new Set<string>()) => {
    out.add(id);
    for (const c of kids.get(id) ?? []) below(c.id, out);
    return out;
  };
  const left = new Set<string>();
  const right = new Set<string>();
  const centre = new Map<string, string>();
  for (const r of kids.get(null) ?? []) {
    if (!isConclusion(r)) continue;
    for (const g of kids.get(r.id) ?? []) {
      const side = g.kind === 'objection' ? left : right;
      for (const id of below(g.id)) { side.add(id); centre.set(id, r.id); }
    }
  }
  const a = sideways(nodes.filter((n) => !left.has(n.id)), measure, density, lineLabels);
  if (!left.size) return a;
  // The left side is laid out like the right one, then mirrored around its claim. Sideways
  // nudges are flipped first so the mirror puts them back the way they were dragged.
  const b = sideways(nodes.filter((n) => !right.has(n.id)).map((n) => (left.has(n.id) ? { ...n, dx: n.dx ? -n.dx : n.dx } : n)), measure, density, lineLabels);
  const boxes = new Map(a.boxes);
  const axis = (id: string) => { const r = b.boxes.get(centre.get(id)!)!; return r.x + r.w / 2; };
  for (const box of b.boxes.values()) {
    if (!left.has(box.id)) continue;
    const cx = axis(box.id);
    const group = box.kind === 'reason' || box.kind === 'objection';
    boxes.set(box.id, { ...box, x: 2 * cx - box.x - box.w, ...(group ? { side: 'right' as const } : {}) });
  }
  const edges = [...a.edges];
  for (const e of b.edges) {
    if (!left.has(e.from)) continue;
    const cx = axis(e.from);
    edges.push({ ...e, x1: 2 * cx - e.x1, x2: 2 * cx - e.x2 });
  }
  return { boxes, edges, bounds: boundsOf(boxes) };
}

/** Lay out the map in the chosen direction. Sticky notes stay where they were put. */
export function arrangeMap(nodes: MapNode[], measure: Measure, density: Density = 'compact', lineLabels = false, direction: MapDirection = 'down'): LayoutResult {
  if (direction === 'down') return layoutMap(nodes, measure, density, lineLabels);
  const notes = nodes.filter((n) => n.kind === 'sticky' && !n.parent);
  const rest = nodes.filter((n) => !(n.kind === 'sticky' && !n.parent));
  const out = direction === 'both' ? bothSides(rest, measure, density, lineLabels) : sideways(rest, measure, density, lineLabels);
  if (!notes.length) return out;
  const placed = layoutMap(notes, measure, density, lineLabels);
  const boxes = new Map([...out.boxes, ...placed.boxes]);
  return { boxes, edges: out.edges, bounds: boundsOf(boxes) };
}
