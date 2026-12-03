import type { ArrowMode, ConnectorStyle } from './types';

export function connectorStroke(style?: ConnectorStyle) {
  const width = style?.width;
  const opacity = style?.opacity;
  return {
    stroke: typeof style?.color === 'string' && /^#[0-9a-f]{6}$/i.test(style.color) ? style.color : undefined,
    strokeWidth: typeof width === 'number' && Number.isFinite(width) ? Math.min(12, Math.max(0.5, width)) : undefined,
    opacity: typeof opacity === 'number' && Number.isFinite(opacity) ? Math.min(1, Math.max(0.1, opacity)) : undefined,
    strokeDasharray: style?.pattern === 'dotted' ? `0.1 ${Math.max(3, (typeof width === 'number' && Number.isFinite(width) ? Math.min(12,width) : 2) * 2)}` : style?.pattern === 'dashed' ? '7 5' : style?.pattern === 'solid' ? 'none' : undefined,
    strokeLinecap: style?.pattern === 'dotted' ? 'round' as const : undefined,
  };
}

export const LABEL_SIZES = [
  { id: 'XS', px: 11 },
  { id: 'S', px: 12.5 },
  { id: 'M', px: 14 },
  { id: 'L', px: 17 },
  { id: 'XL', px: 21 },
] as const;
export const DEFAULT_LABEL_SIZE = 14;

const LABEL_FONTS: Record<string, string> = {
  system: "'Inter', 'Vazirmatn', sans-serif",
  vazir: "'Vazirmatn', 'Inter', sans-serif",
  serif: "'Merriweather', 'Vazirmatn', Georgia, serif",
  hand: "'Caveat', 'Vazirmatn', cursive",
  mono: "ui-monospace, 'Cascadia Mono', 'DejaVu Sans Mono', monospace",
};

/** Where to draw arrowheads, falling back to the kind of line's own default. */
export function arrowOf(style: ConnectorStyle | undefined, fallback: ArrowMode): ArrowMode {
  const a = style?.arrow;
  return a === 'none' || a === 'end' || a === 'start' || a === 'both' ? a : fallback;
}

/** Text settings for the words on a line, bounded so imported maps can't break the layout. */
export function labelLook(style?: ConnectorStyle) {
  const l = style?.label;
  const size = typeof l?.size === 'number' && Number.isFinite(l.size) ? Math.min(48, Math.max(8, l.size)) : DEFAULT_LABEL_SIZE;
  const weight = l?.weight === 600 || l?.weight === 700 ? l.weight : 400;
  return {
    fontFamily: LABEL_FONTS[l?.font ?? ''] ?? LABEL_FONTS.system,
    fontSize: size,
    fontWeight: weight,
    fontStyle: l?.italic ? 'italic' as const : 'normal' as const,
    color: typeof l?.color === 'string' && /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : undefined,
  };
}

/** CSS font shorthand for measuring a label. */
export const labelFont = (style?: ConnectorStyle) => {
  const t = labelLook(style);
  return `${t.fontStyle} ${t.fontWeight} ${t.fontSize}px ${t.fontFamily}`;
};

/**
 * The path of a free connection from p1 to p2, bent so that its middle passes through
 * the straight midpoint moved by `bend`. Also returns that middle point.
 */
export function bentPath(p1: { x: number; y: number }, p2: { x: number; y: number }, bend?: { x: number; y: number }): { d: string; mid: { x: number; y: number } } {
  const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
  const bx = Number.isFinite(bend?.x) ? bend!.x : 0, by = Number.isFinite(bend?.y) ? bend!.y : 0;
  if (!bx && !by) return { d: `M${p1.x} ${p1.y} L${p2.x} ${p2.y}`, mid: { x: mx, y: my } };
  // A quadratic curve passes through the midpoint of its control polygon halfway along.
  return { d: `M${p1.x} ${p1.y} Q${mx + 2 * bx} ${my + 2 * by} ${p2.x} ${p2.y}`, mid: { x: mx + bx, y: my + by } };
}
