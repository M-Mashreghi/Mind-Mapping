import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Editor } from '../editor';
import { hitTest, placeLineLabels, Box, Edge } from '../layout/layout';
import { Guide, snapMove } from '../layout/snap';

let labelCtx: CanvasRenderingContext2D | null | undefined;
/** Width of the words on a line, in the label's own font. */
function labelWidth(text: string, style?: ConnectorStyle): number {
  if (labelCtx === undefined) labelCtx = document.createElement('canvas').getContext('2d');
  const size = labelLook(style).fontSize;
  if (labelCtx) labelCtx.font = labelFont(style);
  return (labelCtx ? labelCtx.measureText(text).width : text.length * size * 0.54) + 14;
}
import { arrowOf, bentPath, connectorStroke, labelFont, labelLook } from '../model/connector';
import type { Peer } from '../collab/session';
import { ArrowMode, ConnectorStyle, Connection, LineStyle, MapNode, STICKY, CLAIM_SIZE, Theme, imageSize, isConclusion, stanceOf } from '../model/types';
import { LineAnchor, LineToolbar } from './LineToolbar';
import { boxStyle, textStyle, themeVars } from '../theme';
import { attach, dropLabel } from '../model/workspace';
import { NodeEditor } from './NodeEditor';
import { useZoom } from './useView';
import { Emoji } from './Emoji';
import { TagChips } from './Tags';
import { Strength, strengthColor } from '../model/strength';


interface Props {
  editor: Editor;
  onContextMenu: (kind: 'node' | 'canvas', x: number, y: number) => void;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  ids: string[];
  moving: Set<string>;
  active: boolean;
  dx: number;
  dy: number;
  target: string | null;
  /** Dropping on the left or right edge of a premise puts the boxes beside it as co-premises. */
  side?: 'before' | 'after';
  detachHint?: boolean;
  /** Alignment guides shown while the boxes snap into line with others. */
  guides?: Guide[];
  /** Touch: a tap on the box that was already selected starts typing in it. */
  tapEdit?: string;
}

interface Marquee {
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  base: string[];
  boxes: {id: string; rect: DOMRect}[];
}

function rectangleHits(m: Marquee): string[] {
  const left = Math.min(m.startX,m.x), right = Math.max(m.startX,m.x);
  const top = Math.min(m.startY,m.y), bottom = Math.max(m.startY,m.y);
  const ids = new Set(m.base);
  if (right-left > 3 || bottom-top > 3) {
    for (const {id,rect} of m.boxes) {
      if (rect.left <= right && rect.right >= left && rect.top <= bottom && rect.bottom >= top) ids.add(id);
    }
  }
  return [...ids];
}

interface PanState {
  pointerId: number;
  startX: number;
  startY: number;
  viewX: number;
  viewY: number;
  moved: boolean;
}

export function Canvas({ editor, onContextMenu }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [lineAnchor,setLineAnchor] = useState<LineAnchor | null>(null);
  /** A free line's middle being dragged to bend it. */
  const [bendDrag, setBendDrag] = useState<{ id: string; pointerId: number; startX: number; startY: number; base: { x: number; y: number }; bend: { x: number; y: number } } | null>(null);
  const [wire,setWire]=useState<{source:string;x:number;y:number;target?:string}|null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<PanState | null>(null);

  const worldRef = useRef<HTMLDivElement>(null);
  const { layout, selection, editing, doc } = editor;
  const marqueeRef = useRef<Marquee | null>(null);
  const [marquee,setMarquee] = useState<Marquee | null>(null);
  const selected = new Set(marquee ? rectangleHits(marquee) : selection);
  const cancelMarquee = () => { marqueeRef.current = null; setMarquee(null); };
  // Fingers on the canvas (phones and tablets): two of them pinch to zoom and pan.
  const touchesRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number; mx: number; my: number; zoom: number; mapX: number; mapY: number } | null>(null);
  const startPinch = () => {
    const [a, b] = [...touchesRef.current.values()];
    const r = ref.current!.getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    const m = editor.screenToMap(mx, my);
    pinchRef.current = { dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx, my, zoom: editor.view.zoom, mapX: m.x, mapY: m.y };
  };
  const movePinch = () => {
    const pinch = pinchRef.current;
    if (!pinch || touchesRef.current.size < 2) return;
    const [a, b] = [...touchesRef.current.values()];
    const r = ref.current!.getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    const zoom = Math.min(4, Math.max(0.1, pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.dist));
    // Keep the map point that started under the fingers' midpoint under it.
    editor.setView({ zoom, x: mx - pinch.mapX * zoom, y: my - pinch.mapY * zoom });
  };
  // Hide the toolbar and add buttons of the selected box while it is dragged elsewhere.
  useEffect(() => { editor.setDragging(!!drag?.active); }, [editor, drag?.active]);
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && editor.connecting) {
        event.preventDefault();
        editor.stopConnecting();
      }
      if (event.key === 'Escape' && marqueeRef.current) {
        event.preventDefault();
        cancelMarquee();
      }
    };
    window.addEventListener('keydown',cancel,true);
    return () => window.removeEventListener('keydown',cancel,true);
  }, []);

  // Keep the editor informed of the viewport size.
  useLayoutEffect(() => {
    const el = ref.current!;
    let first = true;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const grew = r.height > editor.viewport.h;
      editor.setViewport(r.width, r.height);
      if (editor.presentation) editor.presentFocus();
      // The map was fitted before the canvas had its real size (on a phone it ended up off screen).
      else if (first) editor.zoomToFit(true);
      // The on-screen keyboard took space: keep the box being typed in visible.
      else if (!grew && editor.editing) editor.scrollIntoView(editor.editing.id);
      first = false;
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [editor]);

  // Wheel: pan, or zoom with Ctrl/Cmd (and trackpad pinch).
  useEffect(() => {
    const el = ref.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        editor.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
      } else {
        editor.setView({ x: editor.view.x - e.deltaX, y: editor.view.y - e.deltaY });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [editor]);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      touchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchesRef.current.size === 2) {
        // A second finger: drop whatever the first one started and pinch instead.
        cancelMarquee(); setWire(null); setDrag(null); dragRef.current = null; panRef.current = null;
        ref.current!.setPointerCapture(e.pointerId);
        startPinch();
        return;
      }
      if (touchesRef.current.size > 2) return;
    }
    if (e.button !== 0) return;
    const hit = (e.target as Element).closest<HTMLElement | SVGElement>('.connection, .edge-hit, .group, .edge-label');
    if (hit) {
      const id = hit.dataset.connectionId ?? hit.dataset.nodeId;
      const bounds = hit.getBoundingClientRect();
      if (id) setLineAnchor({
        id, bracket: hit.classList.contains('group'),
        part: (e.target as Element).closest('.edge-label, .connection-label') ? 'label' : 'line',
        x: bounds.width ? (e.clientX - bounds.left) / bounds.width : 0.5,
        y: bounds.height ? (e.clientY - bounds.top) / bounds.height : 0.5,
      });
    }
    const bendAt = (e.target as Element).closest<SVGElement>('[data-bend]');
    if (bendAt && !editor.readOnly) {
      e.preventDefault();
      const id = bendAt.dataset.bend!, base = doc.connections.get(id)?.bend ?? { x: 0, y: 0 };
      setBendDrag({ id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, base, bend: base });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    const handle=(e.target as Element).closest<HTMLElement>('[data-wire]');
    if(handle && !editor.readOnly && !editor.presentation){
      const p=local(e),source=handle.dataset.wire!;
      e.preventDefault();editor.select([source]);setWire({source,...editor.screenToMap(p.x,p.y)});
      e.currentTarget.setPointerCapture(e.pointerId);return;
    }
    const conn = (e.target as Element).closest<SVGElement>('[data-connection-id]');
    if (conn) {
      e.preventDefault();
      editor.selectConnection(conn.dataset.connectionId!);
      return;
    }
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-node-id]');
    const id = target?.dataset.nodeId;
    if (editor.presentation && id) {
      // Presenting: a click on a claim goes to it; nothing is moved or edited.
      if (doc.get(id)?.kind === 'claim') editor.presentAt(id);
      return;
    }
    if (id && editing?.id === id) return; // clicks inside the text editor
    if ((e.target as HTMLElement).closest('.node-badge')) return;
    ref.current!.focus({ preventScroll: true });
    if (editor.connecting) {
      e.preventDefault();
      editor.stopConnecting();
      if (id && id !== editor.primary) editor.connectTo(id);
      return;
    }
    if (id && e.altKey) {
      e.preventDefault();
      editor.connectTo(id);
      return;
    }
    // One finger on empty canvas pans (a mouse drag there draws a selection box).
    if (!id && editor.tool === 'select' && !editor.presentation && e.pointerType !== 'touch') {
      editor.commitEditing();
      const boxes = Array.from(ref.current!.querySelectorAll<HTMLElement>('.claim[data-node-id], .sticky[data-node-id]'))
        .filter(el => getComputedStyle(el).visibility !== 'hidden')
        .map(el => ({id:el.dataset.nodeId!,rect:el.getBoundingClientRect()}));
      const m: Marquee = {pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,
        base:e.shiftKey || e.ctrlKey || e.metaKey ? [...selection] : [],boxes};
      marqueeRef.current = m;
      setMarquee(m);
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    if (!id || editor.tool === 'pan') {
      editor.commitEditing();
      panRef.current = {
        pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
        viewX: editor.view.x, viewY: editor.view.y, moved: false,
      };
      ref.current!.setPointerCapture(e.pointerId);
      return;
    }
    e.preventDefault();
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (additive) {
      editor.select([id], true);
    } else if (!selected.has(id)) {
      editor.select([id]);
    }
    if (editor.readOnly) return;
    const ids = additive ? editor.selection : selected.has(id) ? selection : [id];
    const moving = new Set<string>();
    for (const sid of ids) for (const d of doc.subtreeIds(sid)) moving.add(d);
    const k = doc.get(id)?.kind;
    const tapEdit = e.pointerType === 'touch' && !additive && selection.length === 1 && selection[0] === id && (k === 'claim' || k === 'sticky') ? id : undefined;
    dragRef.current = {
      pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
      ids, moving, active: false, dx: 0, dy: 0, target: null, tapEdit,
    };
    ref.current!.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && touchesRef.current.has(e.pointerId)) {
      touchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinchRef.current) { movePinch(); return; }
    }
    const area = marqueeRef.current;
    if (area && area.pointerId === e.pointerId) {
      const next = {...area,x:e.clientX,y:e.clientY};
      marqueeRef.current = next;
      setMarquee(next);
      return;
    }
    if (bendDrag && bendDrag.pointerId === e.pointerId) {
      const z = editor.view.zoom;
      setBendDrag({ ...bendDrag, bend: { x: bendDrag.base.x + (e.clientX - bendDrag.startX) / z, y: bendDrag.base.y + (e.clientY - bendDrag.startY) / z } });
      return;
    }
    if(wire){
      const p=local(e),m=editor.screenToMap(p.x,p.y);
      const target=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
      setWire({...wire,...m,target:target!==wire.source?target:undefined});return;
    }
    if (editor.collab) {
      const p = local(e);
      editor.setCursor(editor.screenToMap(p.x, p.y));
    }
    const pan = panRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      const dx = e.clientX - pan.startX;
      const dy = e.clientY - pan.startY;
      if (Math.abs(dx) + Math.abs(dy) > 3) pan.moved = true;
      editor.setView({ x: pan.viewX + dx, y: pan.viewY + dy });
      return;
    }
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const sdx = e.clientX - d.startX;
    const sdy = e.clientY - d.startY;
    if (!d.active && Math.abs(sdx) + Math.abs(sdy) < 5) return;
    d.active = true;
    d.dx = sdx / editor.view.zoom;
    d.dy = sdy / editor.view.zoom;
    const p = local(e);
    const m = editor.screenToMap(p.x, p.y);
    const hit = hitTest(layout, m.x, m.y, d.moving, true);
    d.target = hit && d.ids.some((id) => doc.canMove(id, hit.id)) ? hit.id : null;
    const beside = editor.besideTarget(d.ids, m.x, m.y, d.moving);
    d.side = beside?.side;
    if (beside) d.target = beside.id;
    d.detachHint = !hit && !beside && !e.shiftKey && d.ids.some(id => { const n = doc.get(id); return n?.kind === 'claim' && n.parent; });
    d.guides = undefined;
    // Line the boxes up with their neighbours; hold Alt to place them freely.
    if (!d.target && !e.altKey) {
      const own = d.ids.map((id) => layout.boxes.get(id)).filter((b): b is Box => !!b);
      if (own.length) {
        const x = Math.min(...own.map((b) => b.x)), y = Math.min(...own.map((b) => b.y));
        const lead = { x, y, w: Math.max(...own.map((b) => b.x + b.w)) - x, h: Math.max(...own.map((b) => b.y + b.h)) - y };
        const others = [...layout.boxes.values()].filter((b) => !d.moving.has(b.id) && (b.kind === 'claim' || b.kind === 'sticky'));
        const snap = snapMove(lead, others, d.dx, d.dy, 6 / editor.view.zoom);
        d.dx = snap.dx; d.dy = snap.dy; d.guides = snap.guides.length ? snap.guides : undefined;
      }
    }
    setDrag({ ...d });
  };

  const endTouch = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return false;
    touchesRef.current.delete(e.pointerId);
    if (!pinchRef.current) return false;
    if (touchesRef.current.size < 2) pinchRef.current = null;
    return true;
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (endTouch(e)) return;
    const m = marqueeRef.current;
    if (m && m.pointerId === e.pointerId) {
      editor.select(rectangleHits({...m,x:e.clientX,y:e.clientY}));
      cancelMarquee();
      return;
    }
    if (bendDrag && bendDrag.pointerId === e.pointerId) {
      setBendDrag(null);
      doc.setConnectionBend(bendDrag.id, bendDrag.bend);
      return;
    }
    if(wire){
      const id=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
      if(!editor.readOnly && id && id!==wire.source)doc.addConnection(wire.source,id);
      setWire(null);return;
    }
    const pan = panRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      panRef.current = null;
      if (!pan.moved && !e.shiftKey) editor.clearSelection();
      return;
    }
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (d && !d.active && d.tapEdit && d.pointerId === e.pointerId) { editor.startEditing(d.tapEdit); return; }
    if (!d || !d.active) return;
    const point = local(e);
    const mapPoint = editor.screenToMap(point.x, point.y);
    const hit = hitTest(layout, mapPoint.x, mapPoint.y, d.moving, true);
    const beside = editor.besideTarget(d.ids, mapPoint.x, mapPoint.y, d.moving);
    if (beside) { editor.placeBeside(d.ids, beside.id, beside.side); return; }
    const target = hit && d.ids.some(id => doc.canMove(id, hit.id)) ? hit.id : null;
    const snapped = !target && d.guides;
    editor.drop(d.ids, target, snapped ? d.dx : (e.clientX - d.startX) / editor.view.zoom, snapped ? d.dy : (e.clientY - d.startY) / editor.view.zoom, !hit && !e.shiftKey);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (editor.presentation) return;
    const bendAt = (e.target as Element).closest<SVGElement>('[data-bend]');
    if (bendAt) { if (!editor.readOnly) doc.setConnectionBend(bendAt.dataset.bend!, null); return; }
    // The canvas captures the pointer while a box is pressed, so the double-click can be
    // reported on the canvas itself: look up what is really under the pointer too.
    const p0 = local(e), m0 = editor.screenToMap(p0.x, p0.y);
    const under = (e.target as HTMLElement).closest<HTMLElement>('[data-node-id]')
      ?? document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-node-id]');
    const boxHit = hitTest(layout, m0.x, m0.y);
    const id = under?.dataset.nodeId ?? (boxHit && (boxHit.kind === 'claim' || boxHit.kind === 'sticky') ? boxHit.id : undefined);
    if (id) {
      const k = doc.get(id)?.kind;
      if ((k === 'claim' || k === 'sticky') && !editor.readOnly) { editor.select([id]); editor.startEditing(id); }
      else if ((k === 'reason' || k === 'objection') && !editor.readOnly) editor.editLineLabel(id);
      return;
    }
    if (editor.readOnly) return;
    const p = local(e);
    editor.addRoot(editor.screenToMap(p.x, p.y));
  };

  const onContext = (e: React.MouseEvent) => {
    e.preventDefault();
    if (editor.presentation) return;
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-node-id]');
    const id = target?.dataset.nodeId;
    if (id) {
      if (!selected.has(id)) editor.select([id]);
      else if (editor.primary !== id) editor.select([...selection.filter(key => key !== id), id]);
      onContextMenu('node', e.clientX, e.clientY);
    } else {
      onContextMenu('canvas', e.clientX, e.clientY);
    }
  };

  // One object for all boxes that stay and one for all that move, so only those are redrawn.
  const moved: Off = drag?.active ? { dx: drag.dx, dy: drag.dy } : STILL;
  const offsetFor = (id: string) => (drag?.active && drag.moving.has(id) ? moved : STILL);

  const nodes = new Map<string, MapNode>(doc.all().map((n) => [n.id, n]));
  const boxes = [...layout.boxes.values()].filter(b=>!nodes.get(b.id)?.tray);
  const groups = boxes.filter((b) => b.kind === 'reason' || b.kind === 'objection');
  const claims = boxes.filter((b) => b.kind === 'claim' || b.kind === 'sticky');
  const theme = doc.theme;
  const labels = editor.labels;
  const strengths = editor.strengths;
  const matches = new Set(editor.find?.matches ?? []);
  const current = editor.find?.matches[editor.find.index];
  const connections = doc.allConnections();
  const group = selection.length === 1 ? doc.get(editor.primary) : undefined;
  const link = editor.selectedConnection ? doc.connections.get(editor.selectedConnection) : undefined;
  const relation = link ?? (group?.kind === 'reason' || group?.kind === 'objection' ? group : undefined);
  const peers = editor.peers;
  const commentCounts = editor.showComments ? doc.commentCounts() : new Map<string, number>();
  const reactions = editor.showComments ? doc.reactionsByNode() : new Map<string, Map<string, string[]>>();
  const me = editor.user?.name ?? 'Me';

  const readOnly = editor.readOnly, presenting = !!editor.presentation;
  const canSwitch = !readOnly && !presenting && !editing;
  const focusLabel = useCallback((id: string) => setLineAnchor({ id, part: 'label', bracket: false, x: 0.5, y: 0.5 }), []);

  // Pan and zoom move the map directly, without drawing the boxes again.
  const pattern = editor.showGrid ? theme.pattern : 'plain';
  useLayoutEffect(() => {
    const place = () => {
      worldRef.current!.style.transform = worldTransform(editor.view);
      Object.assign(ref.current!.style, canvasPattern(pattern, editor.view));
    };
    place();
    return editor.subscribeView(place);
  }, [editor, pattern]);

  const style: React.CSSProperties = { ...themeVars(theme), ...canvasPattern(pattern, editor.view) };

  return (
    <div
      ref={ref}
      className={`canvas${editor.presentation ? ' presenting' : ''}${drag?.active ? ' dragging' : ''}${editor.tool === 'pan' ? ' panning' : ''}${editor.connecting ? ' connecting' : ''} map-${theme.mapStyle}`}
      style={style}
      tabIndex={0}
      role="application"
      aria-label="Argument map"
      onPointerDown={onPointerDown}
      onDragOver={ev=>{if(!editor.readOnly&&ev.dataTransfer.types.includes('application/x-argument-idea'))ev.preventDefault();}}
      onDrop={ev=>{
        if(editor.readOnly)return;
        const idea=doc.get(ev.dataTransfer.getData('application/x-argument-idea'));
        const target=(ev.target as Element).closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
        if(!idea?.tray||!target||doc.get(target)?.kind!=='claim')return;
        ev.preventDefault();
        const choice=window.prompt('Place idea as reason or objection?', 'reason')?.trim().toLowerCase();
        if(choice==='reason'||choice==='objection')doc.ydoc.transact(()=>{if(attach(doc,target,choice,idea.text))doc.remove([idea.id]);},doc);
      }}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(e)=>{endTouch(e);cancelMarquee();setWire(null);setDrag(null);dragRef.current=null;panRef.current=null;}}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContext}
      onPointerLeave={() => editor.setCursor(null)}
    >
      {editor.presentation ? <style>{presentCss(editor)}</style> : null}
      {relation && !editor.readOnly && !editor.presentation && !editing && !editor.labelEditing && !drag?.active && (
        <LineToolbar key={relation.id} editor={editor} relation={relation} canvas={ref.current} anchor={lineAnchor}
          onMore={(x, y) => onContextMenu('node', x, y)}
          onPart={part => setLineAnchor(a => a?.id === relation.id ? {...a, part} : {id: relation.id, part, bracket: false, x: 0.5, y: 0.5})} />
      )}
      {marquee && <div className="selection-marquee" style={{
        left:Math.min(marquee.x,marquee.startX),top:Math.min(marquee.y,marquee.startY),
        width:Math.abs(marquee.x-marquee.startX),height:Math.abs(marquee.y-marquee.startY)
      }}/>}
      <div ref={worldRef} className="world" style={{ transform: worldTransform(editor.view) }}>
        <svg className="edges" width="1" height="1" overflow="visible" aria-hidden="true">
          <defs>
            <marker id="arrow-reason" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0L10 5L0 10z" className="arrow-reason" />
            </marker>
            <marker id="arrow-objection" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0L10 5L0 10z" className="arrow-objection" />
            </marker>
          </defs>
          <marker id="arrow-link" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" fill="context-stroke" />
          </marker>
          {layout.edges.map((edge) => {
            const c = nodes.get(edge.from)?.connector;
            return arrowOf(c, 'none') !== 'none' ? <ArrowMarker key={`m-${edge.from}`} id={`arrow-${edge.from}`} style={c} /> : null;
          })}
          {layout.edges.map((edge) => (
            <EdgePath connector={nodes.get(edge.from)?.connector} key={edge.from} edge={edge} lineStyle={theme.lineStyle} from={offsetFor(edge.from)} to={offsetFor(edge.to)} selected={selected.has(edge.from)} />
          ))}
          {layout.edges.map((edge) => (
            <EdgePath key={`hit-${edge.from}`} hit edge={edge} lineStyle={theme.lineStyle} from={offsetFor(edge.from)} to={offsetFor(edge.to)} />
          ))}
        </svg>
        {drag?.active && drag.guides && (
          <svg className="snap-guides" width="1" height="1" overflow="visible" aria-hidden="true">
            {drag.guides.map((g, i) => g.axis === 'x'
              ? <line key={i} x1={g.at} x2={g.at} y1={g.from - 12} y2={g.to + 12} />
              : <line key={i} x1={g.from - 12} x2={g.to + 12} y1={g.at} y2={g.at} />)}
          </svg>
        )}
        {drag?.active && drag.detachHint && (() => {
          const b = layout.boxes.get(drag.ids[0]);
          return b && <span className="idea-drop-preview detach-hint" style={{left:b.x+drag.dx,top:b.y+drag.dy-28}}>Unlink premise · Shift to keep linked</span>;
        })()}
        {drag?.active && drag.target && (() => {
          const to=layout.boxes.get(drag.target), from=layout.boxes.get(drag.ids[0]), target=doc.get(drag.target);
          if(!to||!from||!target)return null;
          if(drag.side){
            const x=drag.side==='before'?to.x-12:to.x+to.w+8;
            return <><span className="beside-bar" style={{left:x,top:to.y-4,height:to.h+8}}/><span className="idea-drop-preview beside-hint" style={{left:to.x,top:to.y-27}}>{drag.side==='before'?'⟵ ':''}Co-premise beside it{drag.side==='after'?' ⟶':''}</span></>;
          }
          return <><svg className="edges" width="1" height="1" overflow="visible"><line x1={from.x+drag.dx+from.w/2} y1={from.y+drag.dy+from.h/2} x2={to.x+to.w/2} y2={to.y+to.h/2} stroke="var(--brand)" strokeDasharray="5 4"/></svg><span className="idea-drop-preview" style={{left:to.x,top:to.y-27}}>{dropLabel(target,doc.get(drag.ids[0]))}</span></>;
        })()}
        {wire && layout.boxes.has(wire.source) && <svg className="edges wire-preview" width="1" height="1" overflow="visible"><line x1={layout.boxes.get(wire.source)!.x+layout.boxes.get(wire.source)!.w} y1={layout.boxes.get(wire.source)!.y} x2={wire.x} y2={wire.y} stroke="var(--brand)" strokeWidth="2" strokeDasharray="6 5"/></svg>}
        {groups.map((b) => (
          <GroupView editor={editor} canSwitch={canSwitch} filtered={editor.filteredOut(b.id)} key={b.id} box={b} node={nodes.get(b.id)!} offset={offsetFor(b.id)} selected={selected.has(b.id)} dropTarget={drag?.target === b.id || wire?.target===b.id} />
        ))}
        {claims.map((b) => (
          <ClaimView
            key={b.id}
            box={b}
            node={nodes.get(b.id)!}
            theme={theme}
            label={labels.get(b.id)}
            match={matches.has(b.id) ? (current === b.id ? 'current' : 'match') : undefined}
            offset={offsetFor(b.id)}
            selected={selected.has(b.id)}
            dropTarget={drag?.target === b.id}
            editor={editor}
            editing={editing?.id === b.id ? editing : null}
            groupKind={stanceOf(nodes.get(b.id), nodes.get(nodes.get(b.id)!.parent ?? ''))}
            offStance={!!nodes.get(b.id)!.parent && !!nodes.get(b.id)!.stance && nodes.get(b.id)!.stance !== nodes.get(nodes.get(b.id)!.parent ?? '')?.kind}
            comments={commentCounts.get(b.id) ?? 0}
            reactions={reactions.get(b.id)}
            me={me}
            readOnly={readOnly}
            presenting={presenting}
            canSwitch={canSwitch}
            alone={selection.length === 1}
            filtered={editor.filteredOut(b.id)}
            tagFilter={editor.tagFilter}
            strength={b.kind === 'claim' ? strengths.get(b.id) : undefined}
          />
        ))}
        {placeLineLabels(layout, nodes, theme, (t, id) => labelWidth(t, nodes.get(id)?.connector), offsetFor, editor.labelEditing ?? undefined).map((l) => (
          <EdgeLabel
            key={`label-${l.id}`}
            id={l.id}
            kind={l.kind}
            x={l.x}
            y={l.y}
            text={l.text}
            own={l.own}
            editing={editor.labelEditing === l.id}
            selected={selected.has(l.id)}
            focused={selected.has(l.id) && lineAnchor?.id === l.id && lineAnchor.part === 'label'}
            style={nodes.get(l.id)?.connector}
            onFocusLabel={focusLabel}
            editor={editor}
          />
        ))}
        {peers.flatMap((p) =>
          p.selection.map((id) => {
            const b = layout.boxes.get(id);
            if (!b) return null;
            return (
              <div key={`${p.clientId}-${id}`} className="peer-selection" style={{ left: b.x - 4, top: b.y - 4, width: b.w + 8, height: b.h + 8, borderColor: p.user.color }}>
                <span className="peer-tag" style={{ background: p.user.color }}>{p.editing === id ? `${p.user.name} is typing…` : p.user.name}</span>
              </div>
            );
          }),
        )}
        {peers.map((p) =>
          p.cursor ? (
            <PeerCursor key={p.clientId} editor={editor} user={p.user} x={p.cursor.x} y={p.cursor.y} />
          ) : null,
        )}
        <svg className="connections" width="1" height="1" overflow="visible">
          {connections.map((c) => (
            <ConnectionPath
              key={c.id}
              conn={c}
              annotation={nodes.get(c.from)?.kind==='sticky'||nodes.get(c.to)?.kind==='sticky'}
              a={layout.boxes.get(c.from)}
              b={layout.boxes.get(c.to)}
              oa={offsetFor(c.from)}
              ob={offsetFor(c.to)}
              selected={editor.selectedConnection === c.id}
              canBend={!editor.readOnly && !editor.presentation}
              bend={bendDrag?.id === c.id ? bendDrag.bend : undefined}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}

type Off = { dx: number; dy: number };
const STILL: Off = { dx: 0, dy: 0 };

const worldTransform = (v: { x: number; y: number; zoom: number }) => `translate(${v.x}px, ${v.y}px) scale(${v.zoom})`;

/** Someone else's pointer: moves with the map but keeps its size on screen. */
function PeerCursor({ editor, user, x, y }: { editor: Editor; user: Peer['user']; x: number; y: number }) {
  const zoom = useZoom(editor);
  return (
    <div className="peer-cursor" style={{ left: x, top: y, transform: `scale(${1 / zoom})` }} aria-hidden="true">
      <svg width="16" height="20" viewBox="0 0 16 20"><path d="M1 1l13 9-6 1.2L5 18z" fill={user.color} stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" /></svg>
      <span style={{ background: user.color }}>{user.name}</span>
    </div>
  );
}

/** Presenting: claims not reached yet are faint, the current one is ringed. */
function presentCss(editor: Editor): string {
  const p = editor.presentation!;
  const ids = [...editor.presentFuture()].filter((id) => /^[\w-]+$/.test(id));
  const cur = p.steps[p.index] ?? '';
  const faint = ids.flatMap((id) => [`.canvas.presenting [data-node-id="${id}"]`, `.canvas.presenting [data-edge="${id}"]`]).join(',');
  return [
    faint ? `${faint}{opacity:.1}` : '',
    /^[\w-]+$/.test(cur) ? `.canvas.presenting .claim[data-node-id="${cur}"]{box-shadow:0 0 0 3px var(--brand),0 8px 28px rgba(0,0,0,.18)}` : '',
  ].join('');
}

/** Point where the line from a box's centre towards (tx, ty) leaves the box. */
function exitPoint(b: Box, o: Off, tx: number, ty: number) {
  const cx = b.x + o.dx + b.w / 2;
  const cy = b.y + o.dy + b.h / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const sx = dx ? b.w / 2 / Math.abs(dx) : Infinity;
  const sy = dy ? b.h / 2 / Math.abs(dy) : Infinity;
  const k = Math.min(sx, sy);
  return { x: cx + dx * k, y: cy + dy * k };
}

const ConnectionPath = memo(function ConnectionPath({ conn, a, b, oa, ob, selected, annotation, bend, canBend }: { annotation:boolean; conn: Connection; a?: Box; b?: Box; oa: Off; ob: Off; selected: boolean; bend?: { x: number; y: number }; canBend?: boolean }) {
  if (!a || !b) return null;
  const ca = { x: a.x + oa.dx + a.w / 2, y: a.y + oa.dy + a.h / 2 };
  const cb = { x: b.x + ob.dx + b.w / 2, y: b.y + ob.dy + b.h / 2 };
  const p1 = exitPoint(a, oa, cb.x, cb.y);
  const p2 = exitPoint(b, ob, ca.x, ca.y);
  const { d, mid } = bentPath(p1, p2, bend ?? conn.bend);
  const arrow = arrowOf(conn.connector, annotation ? 'none' : 'end');
  const marker = conn.connector?.arrow || conn.connector?.width ? `url(#arrow-c-${conn.id})` : 'url(#arrow-link)';
  const look = labelLook(conn.connector);
  return (
    <g data-from={conn.from} data-to={conn.to} data-connection-id={conn.id} className={`connection${selected ? ' selected' : ''}`}>
      {marker !== 'url(#arrow-link)' && arrow !== 'none' && <ArrowMarker id={`arrow-c-${conn.id}`} style={conn.connector} />}
      <path className="connection-hit" d={d} />
      <path className="connection-line" style={connectorStroke(conn.connector)} d={d} strokeDasharray={annotation ? "6 5" : undefined}
        markerEnd={arrow === 'end' || arrow === 'both' ? marker : undefined} markerStart={arrow === 'start' || arrow === 'both' ? marker : undefined} />
      {selected && canBend && <circle className="bend-handle" data-bend={conn.id} cx={mid.x} cy={mid.y} r={7}>
        <title>Drag to bend the line · double-click to straighten it</title>
      </circle>}
      {conn.label && <text className="connection-label" x={mid.x} y={mid.y-5}
        style={{fontFamily: look.fontFamily, fontSize: look.fontSize, fontWeight: look.fontWeight, fontStyle: look.fontStyle, fill: look.color}}
        textAnchor="middle" direction={/^[\s]*[\u0590-\u08ff]/.test(conn.label) ? 'rtl' : 'ltr'}>{conn.label}</text>}
    </g>
  );
});

/** An arrowhead sized to its line, in the line's own colour. */
function ArrowMarker({ id, style }: { id: string; style?: ConnectorStyle }) {
  const width = connectorStroke(style).strokeWidth ?? 1.5;
  const size = 7 + width * 2.2;
  return (
    <marker id={id} viewBox="0 0 10 10" refX="8" refY="5" markerWidth={size} markerHeight={size} markerUnits="userSpaceOnUse" orient="auto-start-reverse">
      <path d="M0 0L10 5L0 10z" fill="context-stroke" />
    </marker>
  );
}

export function edgePath(x1: number, y1: number, x2: number, y2: number, style: LineStyle, dir?: 'h'): string {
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

const EdgePath = memo(function EdgePath({ edge, from, to, lineStyle, hit, connector, selected }: { connector?: ConnectorStyle; edge: Edge; from: Off; to: Off; lineStyle: LineStyle; hit?: boolean; selected?: boolean }) {
  const x1 = edge.x1 + from.dx, y1 = edge.y1 + from.dy;
  const x2 = edge.x2 + to.dx, y2 = edge.y2 + to.dy;
  const d = edgePath(x1, y1, x2, y2, lineStyle, edge.dir);
  // A wide, invisible copy of the line: click it to pick the group, double-click to write on it.
  if (hit) return <path className="edge-hit" data-node-id={edge.from} d={d} />;
  const arrow: ArrowMode = arrowOf(connector, 'none');
  const marker = `url(#arrow-${edge.from})`;
  const line = <path className={`edge edge-${edge.kind}`} style={connectorStroke(connector)} data-edge={edge.from} d={d}
    markerEnd={arrow === 'end' || arrow === 'both' ? marker : undefined} markerStart={arrow === 'start' || arrow === 'both' ? marker : undefined} />;
  // A selected line glows in its own colour, so it is plain which line was picked.
  return selected ? <g><path className={`edge-halo edge-halo-${edge.kind}`} d={d} />{line}</g> : line;
});

const EdgeLabel = memo(function EdgeLabel({ id, kind, x, y, text, own, editing, selected, focused, style, onFocusLabel, editor }: {
  id: string; kind: Edge['kind']; x: number; y: number; text: string; own: boolean; editing: boolean; selected: boolean;
  focused: boolean; style?: ConnectorStyle; onFocusLabel: (id: string) => void; editor: Editor;
}) {
  const done = useRef(false);
  const look = labelLook(style);
  const font = { fontFamily: look.fontFamily, fontSize: look.fontSize, fontWeight: look.fontWeight, fontStyle: look.fontStyle };
  if (editing) {
    done.current = false;
    const finish = (value: string | null) => {
      if (done.current) return;
      done.current = true;
      editor.finishLineLabel(value);
    };
    return (
      <div className={`edge-label edge-label-${kind} editing`} style={{ left: x, top: y, ...font }}>
        <input
          autoFocus
          defaultValue={own ? text : ''}
          placeholder={kind === 'objection' ? 'But' : 'Because'}
          maxLength={60}
          size={Math.max(8, (own ? text.length : 7) + 2)}
          aria-label="Words on the line"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onInput={(e) => ((e.target as HTMLInputElement).size = Math.max(8, (e.target as HTMLInputElement).value.length + 2))}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') finish((e.target as HTMLInputElement).value);
            else if (e.key === 'Escape') finish(null);
          }}
          onBlur={(e) => finish(e.target.value)}
        />
      </div>
    );
  }
  return (
    <div
      data-node-id={id}
      className={`edge-label edge-label-${kind}${own ? '' : ' auto'}${selected ? ' selected' : ''}${focused ? ' focused' : ''}`}
      style={{ left: x, top: y, ...font, ...(look.color ? { color: look.color } : {}) }}
      title={focused ? 'Click to edit the text' : 'Click for text settings, double-click to edit'}
      // First click shows the text toolbar; clicking the chosen words again edits them.
      onPointerDown={(e) => {
        if (e.button !== 0 || editor.readOnly) return;
        e.stopPropagation();
        e.preventDefault();
        if (focused) { editor.editLineLabel(id); return; }
        editor.select([id]);
        onFocusLabel(id);
      }}
    >
      {text}
    </div>
  );
});

function StanceSwitch({ editor, node, current }: { editor: Editor; node: MapNode; current?: string }) {
  if (!current) return null;
  const next = current === 'reason' ? 'objection' : 'reason';
  const label = 'Change ' + (node.kind === 'claim' ? 'premise' : 'group') + ' to ' + next;
  return <button type="button" className={'stance-switch switch-' + current} title={label} aria-label={label}
    onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
    onClick={event => {
      event.stopPropagation();
      if (node.kind === 'claim') editor.doc.setPremiseStance(node.id, next);
      else editor.doc.setGroupKind(node.id, next);
    }}>{current === 'reason' ? '+' : '−'}<span aria-hidden="true">⇄</span></button>;
}

const GroupView = memo(function GroupView({ editor, box, node, offset, selected, dropTarget, canSwitch, filtered }: { canSwitch: boolean; filtered: boolean; editor: Editor; box: Box; node: MapNode; offset: Off; selected: boolean; dropTarget: boolean }) {
  const st = node.style ?? {};
  return (
    <div
      data-node-id={box.id}
      className={`group group-${box.kind}${node.connector ? ' custom-bracket' : ''}${selected ? ' selected' : ''}${dropTarget ? ' drop-target' : ''}${offset.dx || offset.dy ? ' moving' : ''}${filtered ? ' filtered-out' : ''}${box.side ? ` side-${box.side}` : ''}`}
      style={{
        left: box.x + offset.dx, top: box.y + offset.dy, width: box.w, height: box.h,
        ...(st.fill ? { background: st.fill } : {}), ...(st.border ? { borderColor: st.border } : {}),
      }}
      role="group"
      aria-label={box.kind === 'reason' ? 'Reason' : 'Objection'}
    >
      {canSwitch && <StanceSwitch editor={editor} node={node} current={box.kind} />}
      {node.connector && <svg className="styled-bracket" width={box.w} height={18} aria-hidden="true">
        <path d={`M2 13 Q2 4 11 4 H${box.w-11} Q${box.w-2} 4 ${box.w-2} 13`} className={`edge edge-${box.kind}`} style={connectorStroke(node.connector)} />
      </svg>}
      <span className="group-label">{box.kind === 'reason' ? 'Reason' : 'Objection'}</span>
    </div>
  );
});

interface ClaimProps {
  box: Box;
  node: MapNode;
  theme: Theme;
  label?: string;
  match?: 'match' | 'current';
  offset: Off;
  selected: boolean;
  dropTarget: boolean;
  editor: Editor;
  editing: { id: string; initial?: string } | null;
  groupKind?: string;
  /** Argues the other way from its group: gets a bar of its own colour above it. */
  offStance?: boolean;
  comments: number;
  reactions?: Map<string, string[]>;
  me: string;
  readOnly: boolean;
  presenting: boolean;
  /** Show the button that turns a reason into an objection and back. */
  canSwitch: boolean;
  /** It is the only selected box, if it is selected. */
  alone: boolean;
  filtered: boolean;
  tagFilter: string | null;
  strength?: Strength;
}

/** Drawn again only when something it shows changes, so everything that varies comes in as a prop. */
const ClaimView = memo(function ClaimView({ box, node, theme, label, match, offset, selected, dropTarget, editor, editing, groupKind, offStance, comments, reactions, me, readOnly, presenting, canSwitch, alone, filtered, tagFilter, strength }: ClaimProps) {
  const cls = [
    node.kind === 'sticky' ? 'sticky' : 'claim',
    isConclusion(node) ? 'root' : '',
    groupKind === 'reason' ? 'in-reason' : groupKind === 'objection' ? 'in-objection' : '',
    node.implicit ? 'implicit' : '',
    selected ? 'selected' : '',
    dropTarget ? 'drop-target' : '',
    editing ? 'editing' : '',
    match ? `find-${match}` : '',
    offset.dx || offset.dy ? 'moving' : '',
    node.image && node.kind === 'claim' ? 'has-image' : '',
    filtered ? 'filtered-out' : '',
  ].filter(Boolean).join(' ');
  const { maxWidth: _max, ...text } = textStyle(node, theme);
  const placeholder = node.kind === 'sticky' ? 'Note' : 'Type a claim';
  const [resize, setResize] = useState<{ w: number; h: number } | null>(null);
  const claim = node.kind === 'claim';
  const canResize = (node.kind === 'sticky' || (claim && alone)) && selected && !readOnly && !editing && !presenting;
  const startResize = (e: import('react').PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY, w0 = box.w, h0 = box.h, zoom = editor.view.zoom;
    // A claim stays centred over its branch, so its width grows on both sides.
    const k = claim ? 2 : 1;
    const lim = claim ? { minW: CLAIM_SIZE.minW, maxW: CLAIM_SIZE.maxW, minH: CLAIM_SIZE.minH, maxH: CLAIM_SIZE.maxH } : { minW: STICKY.min, maxW: STICKY.max, minH: STICKY.min, maxH: STICKY.max };
    const size = (ev: PointerEvent) => ({
      w: Math.min(lim.maxW, Math.max(lim.minW, w0 + k * (ev.clientX - x0) / zoom)),
      h: Math.min(lim.maxH, Math.max(lim.minH, h0 + (ev.clientY - y0) / zoom)),
    });
    const move = (ev: PointerEvent) => { const s = size(ev); setResize(s); if (claim) editor.setResizePreview({ id: node.id, ...s }); };
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      const s = size(ev);
      setResize(null);
      if (claim) editor.setResizePreview(null);
      if (Math.abs(s.w - w0) <= 1 && Math.abs(s.h - h0) <= 1) return;
      if (claim) editor.resizeClaim(node.id, s);
      else editor.resizeSticky(node.id, s.w, s.h);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  return (
    <div
      data-node-id={box.id}
      className={cls}
      style={{
        left: box.x + offset.dx - (resize && claim ? (resize.w - box.w) / 2 : 0),
        top: box.y + offset.dy,
        width: resize?.w ?? box.w,
        minHeight: resize?.h ?? box.h,
        ...(node.kind === 'sticky' ? { height: resize?.h ?? box.h } : {}),
        ...boxStyle(node, theme),
      }}
      role="treeitem"
      aria-selected={selected}
    >
      {(() => {
        const pic = imageSize(node, resize?.w ?? box.w);
        return pic ? <img className="node-image" src={node.image!.src} alt="" draggable={false} style={{ width: pic.w, height: pic.h }} /> : null;
      })()}
      {editing ? (
        <NodeEditor editor={editor} text={node.text} initial={editing.initial} style={text} />
      ) : (
        <div className={`claim-text${node.text ? '' : ' placeholder'}`} dir={node.style?.direction??"auto"} style={text}>
          {node.text || placeholder}
        </div>
      )}
      {node.evidence?.length ? <button className="node-badge" title={node.evidence.map(v=>[v.source,v.page,v.quote].filter(Boolean).join(' · ')).join('\n')} onClick={()=>window.alert(node.evidence!.map(v=>[v.source,v.page,v.quote].filter(Boolean).join(' · ')).join('\n'))}>Sources ({node.evidence.length})</button>:null}
      {node.questions?.some(q=>!q.answer) && <span title={node.questions.map(q=>q.text).join('\n')}>?</span>}
      {canSwitch && node.kind === 'claim' && (node.parent || node.stance) && <StanceSwitch editor={editor} node={node} current={groupKind} />}
      {offStance ? <span className={`stance-bar stance-${groupKind}`} aria-hidden="true" /> : null}
      {label ? <span className="node-label">{label}</span> : null}
      {node.tags?.length && !editing ? <TagChips editor={editor} tags={node.tags} filter={tagFilter} /> : null}
      {(() => {
        const s = strength;
        if (!s || (!s.computed && !node.strength)) return null;
        const pct = Math.round(s.value * 100);
        return (
          <span className="strength-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
            title={s.computed ? `Strength ${pct}%, worked out from the ratings below it${node.strength ? ` and your rating (${node.strength} of 5)` : ''}` : `Your rating: ${node.strength} of 5`}>
            <span style={{ width: `${pct}%`, background: strengthColor(s.value) }} />
          </span>
        );
      })()}
      {node.kind==='sticky'&&!readOnly&&!presenting&&!editing&&<span className="wire-handle" data-wire={node.id} title="Drag to connect this note to a box">↗</span>}
      {canResize ? (
        <span className={claim ? 'sticky-resize box-resize' : 'sticky-resize'} title="Drag to resize" aria-label={claim ? 'Resize box' : 'Resize note'} onPointerDown={startResize} onDoubleClick={claim ? (e) => { e.stopPropagation(); editor.resizeClaim(node.id, null); } : undefined} />
      ) : null}
      {node.note || node.link ? (
        <span className="node-badges">
          {node.note ? (
            <button className="node-badge" title={node.note.slice(0, 200)} aria-label="Show note"
              onClick={() => { editor.select([node.id]); editor.toggleNotes(true); }}>
              <NoteIcon />
            </button>
          ) : null}
          {node.link ? (
            <a className="node-badge" href={node.link} target="_blank" rel="noreferrer noopener" title={node.link} aria-label="Open link">
              <LinkIcon />
            </a>
          ) : null}
        </span>
      ) : null}
      {comments || reactions?.size ? (
        <span className="node-social" onPointerDown={(e) => e.stopPropagation()}>
          {[...(reactions ?? new Map<string, string[]>())].map(([emoji, authors]) => (
            <button key={emoji} className={`reaction-chip${authors.includes(me) ? ' mine' : ''}`} title={authors.join(', ')}
              aria-label={`${emoji} ${authors.length}`} disabled={readOnly}
              onClick={() => editor.toggleReaction(node.id, emoji)}>
              <Emoji e={emoji} size={15} />{authors.length > 1 ? <small>{authors.length}</small> : null}
            </button>
          ))}
          {comments ? (
            <button className="comment-chip" title={`${comments} comment${comments > 1 ? 's' : ''}`} aria-label={`${comments} comments`}
              onClick={() => { editor.select([node.id]); editor.toggleNotes(true); }}>
              <CommentIcon /> {comments}
            </button>
          ) : null}
        </span>
      ) : null}
      {box.hidden ? (
        <button
          className="fold-badge"
          title={`Show ${box.hidden} hidden boxes`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => editor.doc.setCollapsed([box.id], false)}
        >
          +{box.hidden}
        </button>
      ) : null}
    </div>
  );
});

function CommentIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.5 3h11v8h-6l-3.5 3v-3h-1.5z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function NoteIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 2h7l3 3v9H3z M10 2v3h3 M5.5 8h5 M5.5 11h5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6.5 9.5l3-3 M7 4.5l1.2-1.2a2.8 2.8 0 014 4L11 8.5 M9 11.5l-1.2 1.2a2.8 2.8 0 01-4-4L5 7.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** The background drawn behind the map, moving and scaling with it. */
export function canvasPattern(pattern: string | undefined, view: { x: number; y: number; zoom: number }): React.CSSProperties {
  const g = 24 * view.zoom, at = `${view.x}px ${view.y}px`;
  const line = (deg: number, w = 1) => `linear-gradient(${deg}deg, var(--grid) ${w}px, transparent ${w}px)`;
  switch (pattern) {
    case 'plain':
      return { backgroundImage: 'none' };
    case 'grid':
      return { backgroundImage: `${line(0)}, ${line(90)}`, backgroundSize: `${g}px ${g}px`, backgroundPosition: at };
    case 'graph':
      // Fine squares with a stronger line every fifth square, like graph paper.
      return {
        backgroundImage: `${line(0)}, ${line(90)}, ${line(0)}, ${line(90)}`,
        backgroundSize: `${g}px ${g}px, ${g}px ${g}px, ${g * 5}px ${g * 5}px, ${g * 5}px ${g * 5}px`,
        backgroundPosition: at,
      };
    case 'lines':
      return { backgroundImage: line(0), backgroundSize: `${g}px ${g * 1.25}px`, backgroundPosition: at };
    default:
      return { backgroundSize: `${g}px ${g}px`, backgroundPosition: at };
  }
}
