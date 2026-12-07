import { arrowOf, bentPath, connectorStroke, labelFont, labelLook } from '../model/connector';
import type { ConnectorStyle } from '../model/types';
import { LayoutResult, placeLineLabels } from '../layout/layout';
import { Connection, IMAGE_PAD, MapNode, Theme, imageSize, isConclusion, stanceOf } from '../model/types';
import { boxStyle, textStyle } from '../theme';

import interRegular from '@fontsource/inter/files/inter-latin-400-normal.woff2?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff2?url';
import vazirArabic from '@fontsource/vazirmatn/files/vazirmatn-arabic-400-normal.woff2?url';
import vazirArabicBold from '@fontsource/vazirmatn/files/vazirmatn-arabic-700-normal.woff2?url';
import merriRegular from '@fontsource/merriweather/files/merriweather-latin-400-normal.woff2?url';
import merriBold from '@fontsource/merriweather/files/merriweather-latin-700-normal.woff2?url';
import caveatRegular from '@fontsource/caveat/files/caveat-latin-400-normal.woff2?url';
import caveatBold from '@fontsource/caveat/files/caveat-latin-700-normal.woff2?url';
import nunito from '@fontsource/nunito/files/nunito-latin-400-normal.woff2?url';
import nunitoBold from '@fontsource/nunito/files/nunito-latin-700-normal.woff2?url';
import lora from '@fontsource/lora/files/lora-latin-400-normal.woff2?url';
import loraBold from '@fontsource/lora/files/lora-latin-700-normal.woff2?url';
import slab from '@fontsource/roboto-slab/files/roboto-slab-latin-400-normal.woff2?url';
import slabBold from '@fontsource/roboto-slab/files/roboto-slab-latin-700-normal.woff2?url';
import playfair from '@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff2?url';
import playfairBold from '@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff2?url';
import comic from '@fontsource/comic-neue/files/comic-neue-latin-400-normal.woff2?url';
import comicBold from '@fontsource/comic-neue/files/comic-neue-latin-700-normal.woff2?url';
import architect from '@fontsource/architects-daughter/files/architects-daughter-latin-400-normal.woff2?url';
import patrick from '@fontsource/patrick-hand/files/patrick-hand-latin-400-normal.woff2?url';
import dancing from '@fontsource/dancing-script/files/dancing-script-latin-400-normal.woff2?url';
import dancingBold from '@fontsource/dancing-script/files/dancing-script-latin-700-normal.woff2?url';

/** Font files to embed in an exported image, by FONTS id. */
const FONT_FILES: Record<string, [string, string, number][]> = {
  serif: [['Merriweather', merriRegular, 400], ['Merriweather', merriBold, 700]],
  hand: [['Caveat', caveatRegular, 400], ['Caveat', caveatBold, 700]],
  nunito: [['Nunito', nunito, 400], ['Nunito', nunitoBold, 700]],
  lora: [['Lora', lora, 400], ['Lora', loraBold, 700]],
  slab: [['Roboto Slab', slab, 400], ['Roboto Slab', slabBold, 700]],
  playfair: [['Playfair Display', playfair, 400], ['Playfair Display', playfairBold, 700]],
  comic: [['Comic Neue', comic, 400], ['Comic Neue', comicBold, 700]],
  architect: [['Architects Daughter', architect, 400]],
  patrick: [['Patrick Hand', patrick, 400]],
  dancing: [['Dancing Script', dancing, 400], ['Dancing Script', dancingBold, 700]],
};

/** Colours resolved from the live CSS variables, so exports match light or dark mode. */
export interface Colors {
  bg: string;
  surface: string;
  surface2: string;
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  reason: string;
  reasonSoft: string;
  reasonText: string;
  objection: string;
  objectionSoft: string;
  objectionText: string;
  /** The argument-map look: premise boxes, brackets and the main claim pill. */
  reasonFill: string;
  reasonLine: string;
  reasonInk: string;
  objectionFill: string;
  objectionLine: string;
  objectionInk: string;
  rootFill: string;
  rootLine: string;
  rootInk: string;
  badgeBg: string;
  badgeInk: string;
}

export function readColors(el: Element): Colors {
  const cs = getComputedStyle(el);
  const v = (name: string, fallback = '') => cs.getPropertyValue(name).trim() || fallback;
  const reason = v('--reason', '#1e9e5a');
  const objection = v('--objection', '#d9433f');
  return {
    bg: v('--bg', '#ffffff'),
    surface: v('--surface', '#ffffff'),
    surface2: v('--surface-2', '#f0f2f5'),
    ink: v('--ink', '#1b1f27'),
    ink2: v('--ink-2', '#5b6372'),
    ink3: v('--ink-3', '#8b93a1'),
    line: v('--line', '#d7dbe2'),
    reason,
    reasonSoft: v('--reason-soft', 'rgba(30,158,90,0.09)'),
    reasonText: v('--reason-text', reason),
    objection,
    objectionSoft: v('--objection-soft', 'rgba(217,67,63,0.08)'),
    objectionText: v('--objection-text', objection),
    reasonFill: v('--reason-fill', '#e3f4df'),
    reasonLine: v('--reason-line', '#8ccc84'),
    reasonInk: v('--reason-ink', '#1d4a1c'),
    objectionFill: v('--objection-fill', '#fcdcd6'),
    objectionLine: v('--objection-line', '#ea8a7e'),
    objectionInk: v('--objection-ink', '#6b1c13'),
    rootFill: v('--root-fill', '#1f2126'),
    rootLine: v('--root-line', '#1f2126'),
    rootInk: v('--root-ink', '#ffffff'),
    badgeBg: v('--badge-bg', '#ffffff'),
    badgeInk: v('--badge-ink', '#3b4150'),
  };
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const LTR = /[A-Za-zÀ-ɏЀ-ӿ]/;
function isRtl(line: string): boolean {
  for (const ch of line) {
    if (RTL.test(ch)) return true;
    if (LTR.test(ch)) return false;
  }
  return false;
}

let ctx: CanvasRenderingContext2D | null = null;
function wrap(text: string, font: string, maxWidth: number): string[] {
  ctx = ctx ?? document.createElement('canvas').getContext('2d');
  if (!ctx) return text.split('\n');
  ctx.font = font;
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/(\s+)/).filter((w) => w.length);
    let line = '';
    for (const w of words) {
      const test = line + w;
      if (ctx.measureText(test).width <= maxWidth || !line.trim()) {
        line = test;
        // A single word wider than the box is broken by characters.
        while (ctx.measureText(line).width > maxWidth && line.length > 1) {
          let cut = line.length - 1;
          while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > maxWidth) cut--;
          out.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      } else {
        out.push(line.trimEnd());
        line = w.trimStart();
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

function edgePath(x1: number, y1: number, x2: number, y2: number, style: Theme['lineStyle'], dir?: 'h'): string {
  if (dir === 'h') {
    const mx = (x1 + x2) / 2;
    if (style === 'straight') return `M${x1} ${y1} L${x2} ${y2}`;
    if (style === 'elbow') return `M${x1} ${y1} H${mx} V${y2} H${x2}`;
    return `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`;
  }
  const my = (y1 + y2) / 2;
  if (style === 'straight') return `M${x1} ${y1} L${x2} ${y2}`;
  if (style === 'elbow') return `M${x1} ${y1} V${my} H${x2} V${y2}`;
  return `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}`;
}

async function toDataUrl(url: string): Promise<string> {
  const buf = await (await fetch(url)).arrayBuffer();
  let bin = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:font/woff2;base64,${btoa(bin)}`;
}

async function fontFaces(theme: Theme, used: Set<string>): Promise<string> {
  const faces: [string, string, number][] = [
    ['Inter', interRegular, 400],
    ['Inter', interBold, 700],
    ['Vazirmatn', vazirArabic, 400],
    ['Vazirmatn', vazirArabicBold, 700],
  ];
  for (const id of new Set([theme.font, ...used])) faces.push(...(FONT_FILES[id] ?? []));
  try {
    const rules = await Promise.all(
      faces.map(async ([family, url, weight]) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(${await toDataUrl(url)}) format('woff2');}`),
    );
    return rules.join('');
  } catch {
    return '';
  }
}

export interface SvgInput {
  nodes: MapNode[];
  layout: LayoutResult;
  theme: Theme;
  labels: Map<string, string>;
  connections: Connection[];
  colors: Colors;
  title: string;
  /** Embed fonts so the file renders the same everywhere (needed for PNG). */
  embedFonts?: boolean;
  background?: boolean;
}

/** Render the map as a standalone SVG document. */
export async function buildSvg(input: SvgInput): Promise<{ svg: string; width: number; height: number }> {
  const { nodes, layout, theme, labels, connections, colors: c } = input;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const pad = 32;
  const b = layout.bounds;
  const ox = pad - b.x;
  const oy = pad - b.y + 10; // room for labels above the top boxes
  const width = Math.ceil(b.w + pad * 2);
  const height = Math.ceil(b.h + pad * 2 + 10);
  const bold = theme.mapStyle === 'bold';
  const edgeW = theme.lineWidth * (bold ? 1.6 : 1);
  const radius = Math.min(theme.radius, 30);
  const parts: string[] = [];

  const used = new Set(nodes.flatMap((n) => n.kind === 'sticky' ? [n.style?.font ?? 'hand'] : n.kind === 'claim' && n.style?.font ? [n.style.font] : []));
  const fonts = input.embedFonts ? await fontFaces(theme, used) : '';
  // Measure with the real fonts, or the text wraps differently from the screen.
  try {
    const families = new Set(nodes.filter((n) => n.kind === 'claim' || n.kind === 'sticky').map((n) => String(textStyle(n, theme).fontFamily)));
    await Promise.all([...families].flatMap((f) => [document.fonts.load(`400 16px ${f}`), document.fonts.load(`700 16px ${f}`)]));
  } catch {
    /* measuring falls back to whatever is loaded */
  }
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(input.title)}">`,
    `<title>${esc(input.title)}</title>`,
    `<defs>${fonts ? `<style>${fonts}</style>` : ''}`,
    `<marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${c.reason}"/></marker>`,
    `<marker id="ao" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${c.objection}"/></marker>`,
    `<marker id="al" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker>`,
    `<filter id="sh" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-opacity="0.12"/></filter>`,
    `<filter id="paper" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#3c2d00" flood-opacity="0.3"/></filter>`,
    `<linearGradient id="sticky" x1="0" y1="0" x2="0.08" y2="1"><stop offset="0" stop-color="#fff7b8"/><stop offset="0.55" stop-color="#fff19a"/><stop offset="1" stop-color="#fbe77e"/></linearGradient>`,
    `</defs>`,
  );
  if (input.background !== false) parts.push(`<rect width="100%" height="100%" fill="${c.bg}"/>`);
  parts.push(`<g transform="translate(${ox} ${oy})">`);

  function lineAttributes(style: ConnectorStyle | undefined, color: string, width: number, dash = 'none') {
    const st = connectorStroke(style);
    return `stroke="${esc(st.stroke ?? color)}" stroke-width="${st.strokeWidth ?? width}" opacity="${st.opacity ?? 1}" stroke-dasharray="${st.strokeDasharray ?? dash}" stroke-linecap="${st.strokeLinecap ?? 'butt'}"`;
  }

  // Reasons and objections: a bracket over their co-premises
  for (const box of layout.boxes.values()) {
    if (box.kind !== 'reason' && box.kind !== 'objection') continue;
    const n = byId.get(box.id);
    const r = box.kind === 'reason';
    const stroke = n?.style?.border || (r ? c.reasonLine : c.objectionLine);
    const left = box.x + 2, right = box.x + box.w - 2, top = box.y + 4, bottom = box.y + 13, rr = 9;
    if (box.side) {
      // Sideways map: the bracket stands upright beside its premises.
      const s = box.side === 'left' ? 1 : -1;
      const edge = box.side === 'left' ? box.x + 4 : box.x + box.w - 4, inner = edge + s * 9;
      const y0 = box.y + 2, y1 = box.y + box.h - 2;
      parts.push(`<path d="M${inner} ${y0} A${rr} ${rr} 0 0 ${s > 0 ? 0 : 1} ${edge} ${y0 + rr} V${y1 - rr} A${rr} ${rr} 0 0 ${s > 0 ? 0 : 1} ${inner} ${y1}" fill="none" ${lineAttributes(n?.connector, stroke, edgeW)}/>`);
      continue;
    }
    parts.push(
      `<path d="M${left} ${bottom} A${rr} ${rr} 0 0 1 ${left + rr} ${top} H${right - rr} A${rr} ${rr} 0 0 1 ${right} ${bottom}" fill="none" ${lineAttributes(n?.connector, stroke, edgeW)}/>`,
    );
  }

  /** Arrowheads chosen for one line, as a marker of its own colour and size. */
  function arrowAttributes(id: string, style: ConnectorStyle | undefined, color: string, width: number, fallback: 'none' | 'end') {
    const arrow = arrowOf(style, fallback);
    if (arrow === 'none') return '';
    const st = connectorStroke(style);
    const size = 7 + (st.strokeWidth ?? width) * 2.2;
    parts.push(`<defs><marker id="${esc(id)}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="${size}" markerHeight="${size}" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${esc(st.stroke ?? color)}"/></marker></defs>`);
    return (arrow === 'end' || arrow === 'both' ? ` marker-end="url(#${esc(id)})"` : '') + (arrow === 'start' || arrow === 'both' ? ` marker-start="url(#${esc(id)})"` : '');
  }
  function textAttributes(style: ConnectorStyle | undefined, color: string) {
    const t = labelLook(style);
    return `font-family="${esc(t.fontFamily.replace(/'/g, ''))}" font-size="${t.fontSize}" font-weight="${t.fontWeight}" font-style="${t.fontStyle}" fill="${esc(t.color ?? color)}"`;
  }

  // Lines from each claim down to its reasons and objections
  layout.edges.forEach((e, i) => {
    const color = e.kind === 'reason' ? c.reasonLine : c.objectionLine;
    const style = byId.get(e.from)?.connector;
    const arrows = arrowAttributes(`ae${i}`, style, color, edgeW, 'none');
    parts.push(`<path d="${edgePath(e.x1, e.y1, e.x2, e.y2, theme.lineStyle, e.dir)}" fill="none" ${lineAttributes(style,color,edgeW)}${arrows}/>`);
  });

  // Words on the lines, on a patch of background so the line stops behind them
  const ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  const labelWidth = (t: string, id: string) => {
    const style = byId.get(id)?.connector;
    if (ctx) ctx.font = labelFont(style);
    return (ctx ? ctx.measureText(t).width : t.length * labelLook(style).fontSize * 0.54) + 14;
  };
  for (const l of placeLineLabels(layout, byId, theme, labelWidth)) {
    const style = byId.get(l.id)?.connector;
    const w = Math.min(260, labelWidth(l.text, l.id));
    const h = Math.round(labelLook(style).fontSize * 1.35) + 2;
    parts.push(
      `<rect x="${l.x - w / 2}" y="${l.y - h / 2}" width="${w}" height="${h}" rx="6" fill="${c.bg}"/>`,
      `<text x="${l.x}" y="${l.y}" text-anchor="middle" dominant-baseline="central" ${textAttributes(style, l.own ? c.ink : c.ink2)}>${esc(l.text)}</text>`,
    );
  }

  // Claims and sticky notes
  for (const box of layout.boxes.values()) {
    if (box.kind !== 'claim' && box.kind !== 'sticky') continue;
    const n = byId.get(box.id);
    if (!n) continue;
    const ts = textStyle(n, theme);
    const bs = boxStyle(n, theme);
    const sticky = n.kind === 'sticky';
    const isRoot = isConclusion(n);
    const groupNode = n.parent ? byId.get(n.parent) : undefined;
    const group = stanceOf(n, groupNode);
    const inReason = group === 'reason', inObjection = group === 'objection';
    const fill = (bs.background as string)
      || (sticky ? 'url(#sticky)' : isRoot ? c.rootFill : inReason ? c.reasonFill : inObjection ? c.objectionFill : n.implicit ? c.surface2 : c.surface);
    const stroke = (bs.borderColor as string)
      || (isRoot ? c.rootLine : inReason ? c.reasonLine : inObjection ? c.objectionLine : n.implicit ? c.ink3 : c.line);
    const sw = isRoot && bold ? 3 : theme.borderWidth;
    const color = (bs.color as string) || (sticky ? '#3b3200' : isRoot ? c.rootInk : inReason ? c.reasonInk : inObjection ? c.objectionInk : c.ink);
    const rx = isRoot ? box.h / 2 : Math.min(radius, 12, box.h / 2);
    // Sticky notes lean a little, like paper stuck on a wall.
    const tilt = sticky ? ` transform="rotate(-1 ${box.x + box.w / 2} ${box.y + box.h / 2})"` : '';
    if (sticky) parts.push(`<g${tilt}>`);
    parts.push(
      sticky
        ? `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="2" fill="${fill}" filter="url(#paper)"/>` +
          `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${Math.round(box.h * 0.14)}" fill="rgba(150,120,0,0.06)"/>`
        : `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${n.implicit ? ' stroke-dasharray="6 4"' : ''}${theme.shadow && isRoot ? ' filter="url(#sh)"' : ''}/>`,
    );
    // A premise arguing the other way from its group gets a bar of its own colour above it.
    if (n.stance && groupNode && n.stance !== groupNode.kind) {
      parts.push(`<path d="M${box.x + 4} ${box.y - 11} H${box.x + box.w - 4}" stroke="${inReason ? c.reasonLine : c.objectionLine}" stroke-width="${edgeW + 1}" stroke-linecap="round"/>`);
    }
    const px = Number(ts.fontSize);
    const lh = Math.round(px * 1.43);
    const [, padX] = String(ts.padding).split(' ').map((p) => parseFloat(p));
    const family = String(ts.fontFamily).replace(/"/g, "'");
    const font = `${ts.fontStyle === 'italic' ? 'italic ' : ''}${ts.fontWeight} ${px}px ${family}`;
    const text = n.text || (sticky ? 'Note' : '');
    const lines = text ? wrap(text, font, box.w - 2 * padX - 4) : [];
    const pic = imageSize(n, box.w);
    if (pic) parts.push(`<image href="${esc(n.image!.src)}" x="${box.x + (box.w - pic.w) / 2}" y="${box.y + IMAGE_PAD}" width="${pic.w}" height="${pic.h}" preserveAspectRatio="xMidYMid meet"/>`);
    const top = pic ? pic.h + IMAGE_PAD : 0;
    const y0 = box.y + top + (box.h - top - lines.length * lh) / 2 + lh * 0.72;
    const align = (ts.textAlign as string) || 'center';
    lines.forEach((line, i) => {
      const rtl = n.style?.direction ? n.style.direction==='rtl' : isRtl(line);
      let anchor = 'middle';
      let x = box.x + box.w / 2;
      if (align === 'left') {
        x = box.x + padX + 2;
        anchor = rtl ? 'end' : 'start';
      } else if (align === 'right') {
        x = box.x + box.w - padX - 2;
        anchor = rtl ? 'start' : 'end';
      }
      parts.push(
        `<text x="${x}" y="${y0 + i * lh}" text-anchor="${anchor}"${n.style?.direction ? ' direction="'+n.style.direction+'" unicode-bidi="embed"' : rtl ? ' direction="rtl" unicode-bidi="plaintext"' : ''} font-family="${esc(family)}" font-size="${px}" font-weight="${ts.fontWeight}"${ts.fontStyle === 'italic' ? ' font-style="italic"' : ''}${ts.textDecoration !== 'none' ? ` text-decoration="${ts.textDecoration}"` : ''} fill="${color}">${esc(line)}</text>`,
      );
    });
    if (sticky) parts.push('</g>');
    // Level numbers sit on the top-right corner, like a tab.
    const label = labels.get(n.id);
    if (label) {
      const lw = Math.max(24, label.length * 6 + 12);
      const lx = box.x + box.w - (isRoot ? 22 : 10) - lw;
      parts.push(
        `<rect x="${lx}" y="${box.y - 10}" width="${lw}" height="18" rx="9" fill="${c.badgeBg}" stroke="${c.line}"/>`,
        `<text x="${lx + lw / 2}" y="${box.y + 3}" text-anchor="middle" font-family="Inter, sans-serif" font-size="10" font-weight="600" fill="${c.badgeInk}">${esc(label)}</text>`,
      );
    }
  }

  // Free-form connections
  for (const conn of connections) {
    const a = layout.boxes.get(conn.from);
    const bb = layout.boxes.get(conn.to);
    if (!a || !bb) continue;
    const exit = (box: typeof a, tx: number, ty: number) => {
      const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
      const dx = tx - cx, dy = ty - cy;
      const k = Math.min(dx ? box.w / 2 / Math.abs(dx) : Infinity, dy ? box.h / 2 / Math.abs(dy) : Infinity);
      return { x: cx + dx * k, y: cy + dy * k };
    };
    const p1 = exit(a, bb.x + bb.w / 2, bb.y + bb.h / 2);
    const p2 = exit(bb, a.x + a.w / 2, a.y + a.h / 2);
    const sticky = a.kind === 'sticky' || bb.kind === 'sticky';
    const arrows = conn.connector?.arrow || conn.connector?.width
      ? arrowAttributes(`ac${conn.id}`, conn.connector, c.ink3, 1.5, sticky ? 'none' : 'end')
      : sticky ? '' : ' marker-end="url(#al)"';
    const bent = bentPath(p1, p2, conn.bend);
    parts.push(`<path d="${bent.d}" fill="none" ${lineAttributes(conn.connector,c.ink3,1.5,'6 5')}${arrows}/>`);
    if (conn.label) parts.push(`<text x="${bent.mid.x}" y="${bent.mid.y-5}" text-anchor="middle" direction="${isRtl(conn.label) ? 'rtl' : 'ltr'}" ${conn.connector?.label ? textAttributes(conn.connector, c.ink) : `font-family="sans-serif" font-size="13" fill="${c.ink}"`} stroke="${c.bg}" stroke-width="4" paint-order="stroke">${esc(conn.label)}</text>`);
  }

  parts.push('</g></svg>');
  return { svg: parts.join('\n'), width, height };
}

/** Rasterise an SVG string to PNG bytes at the given scale. */
export async function svgToPng(svg: string, width: number, height: number, scale = 2): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'sync';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not render the map image.'));
      img.src = url;
    });
    const maxSide = 16000;
    const s = Math.min(scale, maxSide / width, maxSide / height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * s));
    canvas.height = Math.max(1, Math.round(height * s));
    const g = canvas.getContext('2d')!;
    g.scale(s, s);
    g.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('Could not create the PNG.');
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}
