import { useRef } from 'react';
import { Editor } from '../editor';

const W = 200;
const H = 130;
const PAD = 6;

/** A small overview of the whole map in the corner. Click or drag in it to move there. */
export function Minimap({ editor }: { editor: Editor }) {
  const ref = useRef<SVGSVGElement>(null);
  const dragging = useRef<number | null>(null);
  const { layout, view, viewport } = editor;
  const b = layout.bounds;
  const seen = { x: -view.x / view.zoom, y: -view.y / view.zoom, w: viewport.w / view.zoom, h: viewport.h / view.zoom };
  const x0 = Math.min(b.x, seen.x), y0 = Math.min(b.y, seen.y);
  const x1 = Math.max(b.x + b.w, seen.x + seen.w), y1 = Math.max(b.y + b.h, seen.y + seen.h);
  const scale = Math.min((W - PAD * 2) / Math.max(1, x1 - x0), (H - PAD * 2) / Math.max(1, y1 - y0));
  const ox = PAD + ((W - PAD * 2) - (x1 - x0) * scale) / 2;
  const oy = PAD + ((H - PAD * 2) - (y1 - y0) * scale) / 2;
  const sx = (x: number) => ox + (x - x0) * scale;
  const sy = (y: number) => oy + (y - y0) * scale;

  const moveTo = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const mx = x0 + (e.clientX - r.left - ox) / scale;
    const my = y0 + (e.clientY - r.top - oy) / scale;
    editor.setView({ x: viewport.w / 2 - mx * view.zoom, y: viewport.h / 2 - my * view.zoom });
  };
  const selected = new Set(editor.selection);
  const matches = new Set(editor.find?.matches ?? []);

  return (
    <div className="minimap" onPointerDown={(e) => e.stopPropagation()}>
      <svg
        ref={ref}
        width={W}
        height={H}
        role="img"
        aria-label="Map overview. Click to move there."
        onPointerDown={(e) => { dragging.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); moveTo(e); }}
        onPointerMove={(e) => { if (dragging.current === e.pointerId) moveTo(e); }}
        onPointerUp={() => { dragging.current = null; }}
        onPointerCancel={() => { dragging.current = null; }}
      >
        {[...layout.boxes.values()].map((box) => (
          <rect
            key={box.id}
            className={`mm-${box.kind}${selected.has(box.id) ? ' mm-selected' : ''}${matches.has(box.id) ? ' mm-match' : ''}`}
            x={sx(box.x)}
            y={sy(box.y)}
            width={Math.max(1.5, box.w * scale)}
            height={Math.max(1.5, box.h * scale)}
            rx={1.5}
          />
        ))}
        <rect className="mm-view" x={sx(seen.x)} y={sy(seen.y)} width={seen.w * scale} height={seen.h * scale} rx={2} />
      </svg>
      <button className="minimap-close" onClick={() => editor.toggleMinimap(false)} title="Hide the overview (M)" aria-label="Hide the overview">×</button>
    </div>
  );
}
