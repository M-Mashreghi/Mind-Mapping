import qrcode from 'qrcode-generator';

/** The dark squares of a QR code for `text`, as an SVG path in module units. */
export function qrPath(text: string): { size: number; d: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  }
  return { size: n, d };
}

/** A QR code that a phone camera can scan to open `text`. */
export function QrCode({ text, size = 168, label }: { text: string; size?: number; label?: string }) {
  const { size: n, d } = qrPath(text);
  const m = 2;
  return (
    <svg className="qr-code" width={size} height={size} viewBox={`${-m} ${-m} ${n + m * 2} ${n + m * 2}`} role="img" aria-label={label ?? `QR code for ${text}`} shapeRendering="crispEdges">
      <rect x={-m} y={-m} width={n + m * 2} height={n + m * 2} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
