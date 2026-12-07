/** A rectangle on the map. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A guide line drawn while snapping: vertical at x, or horizontal at y, between from and to. */
export interface Guide {
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
}

export interface Snap {
  dx: number;
  dy: number;
  guides: Guide[];
}

const xs = (r: Rect) => [r.x, r.x + r.w / 2, r.x + r.w];
const ys = (r: Rect) => [r.y, r.y + r.h / 2, r.y + r.h];

/**
 * Nudge a dragged box so that its left, centre or right edge (and its top, middle or
 * bottom) lines up with another box when it comes within `threshold` map units.
 * Returns the adjusted offset and the guide lines to draw.
 */
export function snapMove(moving: Rect, others: Rect[], dx: number, dy: number, threshold: number): Snap {
  const moved = { ...moving, x: moving.x + dx, y: moving.y + dy };
  let bestX: { d: number; at: number } | null = null;
  let bestY: { d: number; at: number } | null = null;
  for (const o of others) {
    for (const a of xs(moved)) for (const b of xs(o)) {
      const d = b - a;
      if (Math.abs(d) <= threshold && (!bestX || Math.abs(d) < Math.abs(bestX.d))) bestX = { d, at: b };
    }
    for (const a of ys(moved)) for (const b of ys(o)) {
      const d = b - a;
      if (Math.abs(d) <= threshold && (!bestY || Math.abs(d) < Math.abs(bestY.d))) bestY = { d, at: b };
    }
  }
  const out = { x: moved.x + (bestX?.d ?? 0), y: moved.y + (bestY?.d ?? 0), w: moved.w, h: moved.h };
  const guides: Guide[] = [];
  const near = (v: number, w: number) => Math.abs(v - w) < 0.5;
  if (bestX) {
    const lined = others.filter((o) => xs(o).some((v) => near(v, bestX!.at)));
    const top = Math.min(out.y, ...lined.map((o) => o.y));
    const bottom = Math.max(out.y + out.h, ...lined.map((o) => o.y + o.h));
    guides.push({ axis: 'x', at: bestX.at, from: top, to: bottom });
  }
  if (bestY) {
    const lined = others.filter((o) => ys(o).some((v) => near(v, bestY!.at)));
    const left = Math.min(out.x, ...lined.map((o) => o.x));
    const right = Math.max(out.x + out.w, ...lined.map((o) => o.x + o.w));
    guides.push({ axis: 'y', at: bestY.at, from: left, to: right });
  }
  return { dx: dx + (bestX?.d ?? 0), dy: dy + (bestY?.d ?? 0), guides };
}
