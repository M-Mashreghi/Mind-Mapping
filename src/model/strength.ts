import { MapNode } from './types';

export interface Strength {
  /** 0 (fails) to 1 (holds). */
  value: number;
  /** Worked out from reasons and objections below it, rather than only its own rating. */
  computed: boolean;
}

/** A 1–5 rating as 0–1. */
export const fromRating = (r: number) => (Math.min(5, Math.max(1, r)) - 1) / 4;

/**
 * How strong each claim is, from the ratings people gave.
 *
 * A box without reasons or objections is as strong as its rating (unrated counts as 0.5).
 * Co-premises work together, so a reason is only as strong as its weakest premise.
 * Several reasons add up (each one closes part of the gap to 1), as do several objections;
 * a claim then sits at 0.5 moved up by its support and down by its attack. A rating given to
 * a claim that has reasons or objections counts for half.
 *
 * Returns nothing when no box in the map is rated.
 */
export function computeStrengths(nodes: MapNode[]): Map<string, Strength> {
  const out = new Map<string, Strength>();
  if (!nodes.some((n) => n.strength)) return out;
  const kids = new Map<string | null, MapNode[]>();
  for (const n of nodes) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n]);
  const visiting = new Set<string>();
  const value = (c: MapNode): number => {
    const known = out.get(c.id);
    if (known) return known.value;
    if (visiting.has(c.id)) return 0.5;
    visiting.add(c.id);
    const own = c.strength ? fromRating(c.strength) : null;
    let support = 0, attack = 0, any = false;
    for (const g of kids.get(c.id) ?? []) {
      if (g.kind !== 'reason' && g.kind !== 'objection') continue;
      const premises = (kids.get(g.id) ?? []).filter((p) => p.kind === 'claim');
      if (!premises.length) continue;
      any = true;
      const v = Math.min(...premises.map(value));
      if (g.kind === 'reason') support = 1 - (1 - support) * (1 - v);
      else attack = 1 - (1 - attack) * (1 - v);
    }
    visiting.delete(c.id);
    let v: number;
    if (!any) v = own ?? 0.5;
    else {
      const worked = Math.min(1, Math.max(0, 0.5 + 0.5 * (support - attack)));
      v = own === null ? worked : (own + worked) / 2;
    }
    out.set(c.id, { value: v, computed: any });
    return v;
  };
  for (const n of nodes) if (n.kind === 'claim') value(n);
  return out;
}

/** Red for weak, amber in the middle, green for strong. */
export function strengthColor(v: number): string {
  return `hsl(${Math.round(v * 120)} 62% 42%)`;
}
