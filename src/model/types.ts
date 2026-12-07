export type ClaimKind = 'claim';
export type GroupKind = 'reason' | 'objection';
export type NodeKind = ClaimKind | GroupKind | 'sticky';

export type FontSize = 'xs' | 's' | 'm' | 'l' | 'xl';

/** Per-node overrides of the map theme. */
export interface NodeStyle {
  direction?: 'ltr' | 'rtl';
  /** One of the FONTS ids; unset uses the map's font (handwriting on sticky notes). */
  font?: string;
  fill?: string;
  border?: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  size?: FontSize;
  align?: 'left' | 'center' | 'right';
}

/**
 * A node in an argument map.
 *
 * Structure rules:
 *  - A claim is either a root (parent === null) or a premise inside a group.
 *  - A group (reason or objection) always hangs under a claim and holds one or
 *    more premises (claims). Several premises in one group are co-premises.
 *  - A sticky note is always free-standing (parent === null).
 */
export interface MapNode {
  connector?: ConnectorStyle;
  id: string;
  kind: NodeKind;
  parent: string | null;
  /** Sort key among siblings (fractional, so inserts never renumber). */
  order: number;
  text: string;
  /** Claim only: an unstated / hidden assumption, drawn with a dashed border. */
  implicit?: boolean;
  /**
   * Premise only: set when it argues the other way from its group, e.g. a reason that
   * sits beside the premises of an objection. Drawn in its own colour with a bar above it.
   */
  stance?: GroupKind;
  /** Claim only: hide the reasons and objections below it. */
  collapsed?: boolean;
  /** Root/sticky only: position of the top-centre of the box, in map units. */
  x?: number;
  y?: number;
  /**
   * Size in map units. A sticky note is a square paper note by default; a claim box sizes
   * itself to its text unless someone resized it (its text then wraps inside this width,
   * and h is the least height).
   */
  w?: number;
  h?: number;
  /** Claim only: a picture shown above the text (a data URL, with its display size). */
  image?: NodeImage;
  /** Manual nudge applied to this node and everything below it. */
  dx?: number;
  dy?: number;
  style?: NodeStyle;
  evidence?: { source: string; page: string; quote: string }[];
  questions?: { text: string; answer: string }[];
  review?: 'open' | 'partial' | 'resolved';
  sharedClaim?: string;
  tray?: boolean;
  passage?: string;
  excerpt?: [number, number];
  challengesInference?: string;
  /** Longer free-text note attached to the node. */
  note?: string;
  /** A web link opened from the node. */
  link?: string;
  /** Short labels such as "needs source", used to filter the map. */
  tags?: string[];
  /**
   * How strong you judge this box, from 1 (weak) to 5 (strong). On a premise it rates how
   * acceptable it is; on a reason or objection group, how well it supports or attacks its claim.
   */
  strength?: number;
}

/** A free-form arrow between any two nodes, outside the argument structure. */
export interface ConnectorStyle {
  color?: string;
  width?: number;
  opacity?: number;
  pattern?: 'solid' | 'dashed' | 'dotted';
  /** Where the line shows an arrowhead. Unset: none on argument lines, at the end of free arrows. */
  arrow?: ArrowMode;
  /** Look of the words written on the line. */
  label?: LabelStyle;
}

export type ArrowMode = 'none' | 'end' | 'start' | 'both';

export interface LabelStyle {
  /** One of the FONTS ids. */
  font?: string;
  /** Size in px. */
  size?: number;
  color?: string;
  weight?: 400 | 600 | 700;
  italic?: boolean;
}

export interface Connection {
  connector?: ConnectorStyle;
  id: string;
  from: string;
  to: string;
  label?: string;
  /** How far the middle of the line is pulled from straight, in map units. */
  bend?: { x: number; y: number };
}

/** A comment left on a node, usually by a collaborator. */
export type Proposal = { kind: 'wording'; before: string; after: string } | { kind: 'joint'; before: string | null; group: string };

export interface Comment {
  proposal?: Proposal;
  id: string;
  node: string;
  author: string;
  color?: string;
  text: string;
  at: string;
}

export interface Reaction {
  node: string;
  emoji: string;
  author: string;
}

export const REACTIONS = ['👍', '👏', '🥳', '😂', '😎', '❤️', '🤔', '❓'];

export type Numbering = 'none' | 'level' | 'hierarchical' | 'sequential';
export type LineStyle = 'curved' | 'straight' | 'elbow';

export interface ColorSet {
  fill: string;
  border: string;
  text: string;
}

export type CanvasPattern = 'dots' | 'grid' | 'graph' | 'lines' | 'plain';

export interface Theme {
  mapStyle: 'standard' | 'bold';
  density: 'compact' | 'comfortable';
  numbering: Numbering;
  lineStyle: LineStyle;
  /** Which way the map grows: down, to the right, or reasons right and objections left. */
  direction: 'down' | 'right' | 'both';
  /** Show each claim's strength, worked out from the ratings of what supports and opposes it. */
  showStrength: boolean;
  /** Write "Because" / "But" on lines that have no words of their own. */
  lineLabels: boolean;
  lineWidth: number;
  font: string;
  fontSize: FontSize;
  canvas: string;
  /** What is drawn on the empty canvas behind the map. */
  pattern: CanvasPattern;
  reason: ColorSet;
  objection: ColorSet;
  root: ColorSet;
  borderWidth: number;
  radius: number;
  shadow: boolean;
}

/** Empty strings mean "use the built-in colour for the current light/dark mode". */
export const DEFAULT_THEME: Theme = {
  mapStyle: 'standard',
  density: 'compact',
  numbering: 'level',
  lineStyle: 'elbow',
  direction: 'down',
  showStrength: true,
  lineLabels: false,
  lineWidth: 1.5,
  font: 'system',
  fontSize: 's',
  canvas: '',
  pattern: 'dots',
  reason: { fill: '', border: '', text: '' },
  objection: { fill: '', border: '', text: '' },
  root: { fill: '', border: '', text: '' },
  borderWidth: 1.5,
  radius: 8,
  shadow: true,
};

/** The words written on the line from a reason or objection to its claim. */
export const lineLabel = (group: MapNode, theme: Pick<Theme, 'lineLabels'>): string =>
  group.text.trim() || (theme.lineLabels ? (group.kind === 'objection' ? 'But' : 'Because') : '');

/** Whether a premise supports or opposes, from its own stance or else its group's kind. */
export const isConclusion = (node: MapNode): boolean =>
  node.kind === 'claim' && node.parent === null && !node.stance;

export const stanceOf = (premise: MapNode | undefined, group: MapNode | undefined): GroupKind | undefined =>
  premise?.stance ?? (group && (group.kind === 'reason' || group.kind === 'objection') ? group.kind : undefined);

export const isGroup = (n: MapNode | undefined): boolean =>
  !!n && (n.kind === 'reason' || n.kind === 'objection');

export const isClaim = (n: MapNode | undefined): boolean => !!n && n.kind === 'claim';

/** Sticky notes are square paper notes: about 3×3 inches next to the claim boxes. */
export const STICKY = { size: 240, min: 120, max: 800 };
export const stickyW = (n: MapNode): number => Math.min(STICKY.max, Math.max(STICKY.min, Math.round(n.w ?? STICKY.size)));
export const stickyH = (n: MapNode): number => Math.min(STICKY.max, Math.max(STICKY.min, Math.round(n.h ?? n.w ?? STICKY.size)));

/** Limits for a claim box resized by hand. */
export const CLAIM_SIZE = { minW: 80, maxW: 640, minH: 36, maxH: 480 };
export const claimW = (n: MapNode): number | undefined =>
  n.kind === 'claim' && n.w ? Math.min(CLAIM_SIZE.maxW, Math.max(CLAIM_SIZE.minW, Math.round(n.w))) : undefined;
export const claimH = (n: MapNode): number =>
  n.kind === 'claim' && n.h ? Math.min(CLAIM_SIZE.maxH, Math.max(CLAIM_SIZE.minH, Math.round(n.h))) : 0;

export interface NodeImage {
  src: string;
  /** Natural display size in map units; the picture shrinks to fit a narrower box. */
  w: number;
  h: number;
}

/** Space between a box's edge and its picture, and between the picture and the text. */
export const IMAGE_PAD = 8;

/** The size a box's picture is drawn at, given the box width (if known). */
export function imageSize(n: MapNode, boxW?: number): { w: number; h: number } | null {
  const im = n.kind === 'claim' ? n.image : undefined;
  if (!im || !(im.w > 0) || !(im.h > 0)) return null;
  const w = Math.max(24, Math.min(im.w, boxW ? boxW - 2 * IMAGE_PAD : im.w));
  return { w: Math.round(w), h: Math.round((im.h * w) / im.w) };
}

/** Claims and sticky notes: nodes that carry text in a box. */
export const isTextNode = (n: MapNode | undefined): boolean => !!n && (n.kind === 'claim' || n.kind === 'sticky');

export interface MapFile {
  format: 'argument-mapper';
  version: 1;
  title: string;
  nodes: MapNode[];
  connections?: Connection[];
  theme?: Partial<Theme>;
  comments?: Comment[];
  reactions?: Reaction[];
  /** Earlier saved versions, newest first. */
  history?: Snapshot[];
  settings?: Record<string, unknown>;
}

export interface Snapshot {
  savedAt: string;
  title: string;
  nodes: MapNode[];
  connections?: Connection[];
  theme?: Partial<Theme>;
}
