import { MapDoc } from './doc';
import { MapFile } from './types';

/** A claim with what supports and opposes it. An array in `reasons` or `objections` is a set of co-premises. */
export interface ClaimSpec {
  text: string;
  note?: string;
  implicit?: boolean;
  reasons?: (ClaimSpec | (ClaimSpec | string)[] | string)[];
  objections?: (ClaimSpec | (ClaimSpec | string)[] | string)[];
}

export interface MapSpec {
  title: string;
  roots: ClaimSpec[];
  stickies?: { text: string; x: number; y: number }[];
}

const asSpec = (s: ClaimSpec | string): ClaimSpec => (typeof s === 'string' ? { text: s } : s);

function fill(doc: MapDoc, id: string, spec: ClaimSpec): void {
  if (spec.note) doc.setNote(id, spec.note);
  if (spec.implicit) doc.toggleImplicit([id]);
  for (const kind of ['reasons', 'objections'] as const) {
    for (const item of spec[kind] ?? []) {
      const premises = (Array.isArray(item) ? item : [item]).map(asSpec);
      if (!premises.length) continue;
      const g = doc.addGroup(id, kind === 'reasons' ? 'reason' : 'objection', premises[0].text);
      if (!g) continue;
      fill(doc, g.premiseId, premises[0]);
      let after = g.premiseId;
      for (const p of premises.slice(1)) {
        const pid = doc.addPremise(g.groupId, after, p.text);
        if (!pid) continue;
        fill(doc, pid, p);
        after = pid;
      }
    }
  }
}

function leaves(spec: ClaimSpec): number {
  const kids = [...(spec.reasons ?? []), ...(spec.objections ?? [])].flatMap((k) => (Array.isArray(k) ? k : [k])).map(asSpec);
  return kids.length ? kids.reduce((sum, k) => sum + leaves(k), 0) : 1;
}

/** Build a map file from a short description. */
export function buildMap(spec: MapSpec): MapFile {
  const doc = new MapDoc();
  doc.transact(() => {
    doc.title = spec.title;
    // Side by side, each as wide as its widest row of premises.
    let x = 0;
    spec.roots.forEach((root, i) => {
      const w = Math.max(1, leaves(root)) * 230;
      if (i) x += w / 2;
      fill(doc, doc.addRoot(root.text, x, 0), root);
      x += w / 2 + 120;
    });
    for (const s of spec.stickies ?? []) doc.addSticky(s.text, s.x, s.y);
  });
  return doc.toFile();
}

/** The map shown to people trying the app for the first time. */
export const SAMPLE: MapSpec = {
  title: 'Sample: a four-day week',
  roots: [{
    text: 'Our team should try a four-day work week',
    note: 'This is the main claim. Double-click any box to change its text.',
    reasons: [
      [
        { text: 'Rested people make fewer mistakes' },
        { text: 'A four-day week leaves people more rested', note: 'Two boxes side by side are co-premises: they only support the claim together.' },
      ],
      {
        text: 'It helps us hire',
        reasons: ['Candidates often ask about flexible hours'],
      },
    ],
    objections: [{
      text: 'Customers expect replies on Fridays',
      objections: [{ text: 'A small rota can cover Fridays', note: 'An objection to an objection is a rebuttal.' }],
    }],
  }],
  stickies: [{ text: 'Tip: select a box and press Alt+S for a reason, Alt+O for an objection. Ctrl+K finds any command.', x: 420, y: -190 }],
};
