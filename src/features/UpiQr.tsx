import { qrPath } from './upi';

/** A UPI pay QR drawn as SVG, so it works with no internet and no image files. */
export function UpiQr({ link, label }: { link: string; label: string }) {
  const { size, d } = qrPath(link);
  const pad = 4;
  return (
    <svg className="upiqr" role="img" aria-label={label} viewBox={`${-pad} ${-pad} ${size + 2 * pad} ${size + 2 * pad}`}
      width={220} height={220} shapeRendering="crispEdges" style={{ background: '#fff', display: 'block', margin: '8px auto' }}>
      <path d={d} fill="#000" />
    </svg>
  );
}
