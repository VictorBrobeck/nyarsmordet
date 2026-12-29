// Huvudramen i kameravyn: oval kontur (elfenben 70 %) och toning utanför (nästan svart 45 %). Följer inte med
// i den sparade bilden. Måtten kommer från FACE_OVAL i sticker-anchors.ts.
import { faceOval } from './sticker-anchors';

const VB_W = 300;
const VB_H = 400;

export function FaceFrame() {
  const o = faceOval(VB_H / VB_W);
  const cx = o.cx * VB_W;
  const cy = o.cy * VB_H;
  const rx = o.rx * VB_W;
  const ry = o.ry * VB_H;
  const ellipse = `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${2 * rx} 0 a ${rx} ${ry} 0 1 0 ${-2 * rx} 0 Z`;
  return (
    <svg className="face-frame" viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`M 0 0 H ${VB_W} V ${VB_H} H 0 Z ${ellipse}`} fill="#100E0C" fillOpacity={0.45} fillRule="evenodd" />
      <path d={ellipse} fill="none" stroke="#F4EBD6" strokeOpacity={0.7} strokeWidth={3} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
