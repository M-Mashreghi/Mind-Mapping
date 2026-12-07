import { MapNode } from '../model/types';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The argument as nested HTML lists, with notes and tags. */
export function outlineHtml(nodes: MapNode[]): string {
  const kids = new Map<string | null, MapNode[]>();
  for (const n of nodes) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n]);
  for (const l of kids.values()) l.sort((a, b) => a.order - b.order);
  const extras = (n: MapNode) =>
    (n.tags?.length ? ` <span class="tags">${n.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</span>` : '') +
    (n.strength ? ` <span class="strength" title="Strength ${n.strength} of 5">${'●'.repeat(n.strength)}${'○'.repeat(5 - n.strength)}</span>` : '') +
    (n.note ? `<div class="note">${esc(n.note)}</div>` : '') +
    (n.link ? `<div class="link"><a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.link)}</a></div>` : '');
  const claim = (n: MapNode): string => {
    const groups = (kids.get(n.id) ?? []).map((g) => {
      const premises = kids.get(g.id) ?? [];
      const head = `${g.kind === 'reason' ? 'Reason' : 'Objection'}${premises.length > 1 ? ' (together)' : ''}${g.text.trim() ? `: “${esc(g.text.trim())}”` : ''}`;
      return `<li class="group ${g.kind}"><span class="kind">${head}</span>${extras(g)}<ul>${premises.map(claim).join('')}</ul></li>`;
    }).join('');
    return `<li class="claim${n.implicit ? ' implicit' : ''}"><span class="text" dir="auto">${esc(n.text || '(empty)')}</span>${extras(n)}${groups ? `<ul>${groups}</ul>` : ''}</li>`;
  };
  const roots = kids.get(null) ?? [];
  const stickies = roots.filter((n) => n.kind === 'sticky');
  return `<ul class="outline">${roots.filter((n) => n.kind === 'claim').map(claim).join('')}</ul>` +
    (stickies.length ? `<h3>Sticky notes</h3><ul class="outline">${stickies.map((s) => `<li dir="auto">${esc(s.text)}</li>`).join('')}</ul>` : '');
}

/**
 * A single web page anyone can open without the app: the map drawing, which can be
 * panned and zoomed, and the argument as an outline with its notes.
 */
export function toHtmlPage(title: string, svg: string, nodes: MapNode[]): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Argument Mapper">
<title>${esc(title)}</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; font: 14px/1.5 system-ui, -apple-system, "Segoe UI", Vazirmatn, sans-serif; color: #1b1f27; background: #f5f6f8; }
  header { position: fixed; inset: 0 0 auto 0; height: 48px; display: flex; align-items: center; gap: 8px; padding: 0 14px; background: #fff; border-bottom: 1px solid #d7dbe2; z-index: 2; }
  header h1 { flex: 1; font-size: 15px; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  header button { font: inherit; font-size: 13px; padding: 5px 10px; border: 1px solid #d7dbe2; border-radius: 7px; background: #fff; cursor: pointer; }
  header button.on { background: #3d5afe; border-color: #3d5afe; color: #fff; }
  #stage { position: fixed; inset: 48px 0 0 0; overflow: hidden; cursor: grab; touch-action: none; }
  #stage.grabbing { cursor: grabbing; }
  #world { transform-origin: 0 0; position: absolute; left: 0; top: 0; }
  #world > svg { display: block; }
  #outline { position: fixed; inset: 48px 0 0 auto; width: min(440px, 100%); overflow: auto; background: #fff; border-left: 1px solid #d7dbe2; padding: 12px 18px 40px; display: none; z-index: 1; }
  body.show-outline #outline { display: block; }
  .outline, .outline ul { list-style: none; margin: 0; padding-left: 16px; }
  .outline { padding-left: 0; }
  .outline li { margin: 6px 0; }
  .claim > .text { font-weight: 500; }
  .implicit > .text { font-style: italic; }
  .group > .kind { font-size: 12px; font-weight: 600; }
  .group.reason > .kind { color: #2e9d5b; }
  .group.objection > .kind { color: #d64545; }
  .note { margin: 3px 0 0; padding: 4px 8px; border-left: 3px solid #d7dbe2; color: #5b6372; white-space: pre-wrap; }
  .tag { display: inline-block; font-size: 11px; padding: 0 6px; margin-left: 3px; border-radius: 99px; background: #e8ebff; color: #3d5afe; }
  .strength { font-size: 10px; color: #3d5afe; letter-spacing: 1px; }
  footer { position: fixed; left: 12px; bottom: 10px; font-size: 11px; color: #8b93a1; }
</style>
</head>
<body>
<header>
  <h1 dir="auto">${esc(title)}</h1>
  <button id="fit" title="Show the whole map">Fit</button>
  <button id="toggle">Outline</button>
</header>
<div id="stage"><div id="world">${svg}</div></div>
<aside id="outline" aria-label="Outline">${outlineHtml(nodes)}</aside>
<footer>Made with Argument Mapper · drag to move, scroll or pinch to zoom</footer>
<script>
(() => {
  const stage = document.getElementById('stage'), world = document.getElementById('world'), svg = world.querySelector('svg');
  const size = { w: svg.width.baseVal.value || svg.getBoundingClientRect().width, h: svg.height.baseVal.value || svg.getBoundingClientRect().height };
  let v = { x: 0, y: 0, k: 1 };
  const draw = () => { world.style.transform = 'translate(' + v.x + 'px,' + v.y + 'px) scale(' + v.k + ')'; };
  const fit = () => {
    const r = stage.getBoundingClientRect(), pad = 24;
    v.k = Math.min((r.width - pad * 2) / size.w, (r.height - pad * 2) / size.h, 2);
    v.x = (r.width - size.w * v.k) / 2; v.y = Math.max(pad, (r.height - size.h * v.k) / 2); draw();
  };
  const zoom = (f, cx, cy) => { const k = Math.min(6, Math.max(0.05, v.k * f)); v.x = cx - (cx - v.x) * k / v.k; v.y = cy - (cy - v.y) * k / v.k; v.k = k; draw(); };
  stage.addEventListener('wheel', (e) => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoom(Math.exp(-e.deltaY / 400), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  const pts = new Map(); let last = null;
  stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); stage.classList.add('grabbing'); last = null; });
  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    const prev = pts.get(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { v.x += e.clientX - prev.x; v.y += e.clientY - prev.y; draw(); return; }
    const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = stage.getBoundingClientRect();
    if (last) zoom(d / last, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
    last = d;
  });
  const up = (e) => { pts.delete(e.pointerId); last = null; if (!pts.size) stage.classList.remove('grabbing'); };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  document.getElementById('fit').onclick = fit;
  const t = document.getElementById('toggle');
  t.onclick = () => t.classList.toggle('on', document.body.classList.toggle('show-outline'));
  window.addEventListener('resize', fit);
  fit();
})();
</script>
</body>
</html>
`;
}
