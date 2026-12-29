// Autojusteringen: märket följer ansiktets landmärken, men flyttar inte längre än 25 % av ramens bredd.
import { describe, expect, it } from 'vitest';
import { fitToFace, LM, MAX_SHIFT, type Landmark } from '../src/app/game/face-fit';
import { FACE_OVAL, placeOnFace } from '../src/app/game/sticker-anchors';
import { SELFIE_ASPECT } from '../src/app/game/selfie-geometry';

const BOX = { x0: 0, y0: 0, x1: 1, y1: 1 };

/** Ett syntetiskt ansikte i huvudramen, förskjutet (dx, dy) i andelar av bredd/höjd. */
function face(dx = 0, dy = 0, tilt = 0): Landmark[] {
  const pts: Landmark[] = Array.from({ length: 478 }, () => ({ x: 0.5 + dx, y: 0.5 + dy }));
  const cy = FACE_OVAL.centerYPct;
  const set = (i: number, x: number, y: number) => {
    pts[i] = { x: 0.5 + dx + x, y: cy + dy + y + tilt * x };
  };
  set(LM.irisA, -0.1, -0.06);
  set(LM.irisB, 0.1, -0.06);
  set(LM.cheekA, -0.28, 0);
  set(LM.cheekB, 0.28, 0);
  set(LM.noseBottom, 0, 0.06);
  set(LM.upperLip, 0, 0.09);
  set(LM.innerLipTop, 0, 0.11);
  set(LM.innerLipBottom, 0, 0.13);
  set(LM.mouthA, -0.08, 0.12);
  set(LM.mouthB, 0.08, 0.12);
  set(LM.chin, 0, 0.27);
  set(LM.forehead, 0, -0.22);
  return pts;
}

describe('autojustering efter ansiktet', () => {
  it('glasögon: mitt mellan pupillerna, bredd 2,2 × ögonavståndet', () => {
    const p = placeOnFace('djavulsglasogon', 'k', BOX);
    if (!p) throw new Error('saknas');
    const f = fitToFace(p, face(0.03, 0.01), BOX);
    if (!f) throw new Error('ingen justering');
    expect(f.x).toBeCloseTo(0.53);
    expect(f.y).toBeCloseTo(FACE_OVAL.centerYPct + 0.01 - 0.06);
    expect(f.w).toBeCloseTo(2.2 * 0.2);
    expect(f.rot).toBeCloseTo(0);
  });

  it('vinkeln följer ögonlinjen', () => {
    const p = placeOnFace('fjadermask', 'k', BOX);
    if (!p) throw new Error('saknas');
    const f = fitToFace(p, face(0, 0, 0.1), BOX);
    expect(f?.rot).toBeGreaterThan(5);
  });

  it('läppar på munnens mitt med bredd 1,3 × munbredden', () => {
    const p = placeOnFace('lappar-rod', 'k', BOX);
    if (!p) throw new Error('saknas');
    const f = fitToFace(p, face(), BOX);
    expect(f?.w).toBeCloseTo(1.3 * 0.16);
    expect(f?.y).toBeCloseTo(FACE_OVAL.centerYPct + 0.12);
  });

  it('inget ansikte eller för stor flytt: märket ligger kvar på ankaret', () => {
    const p = placeOnFace('mustasch', 'k', BOX);
    if (!p) throw new Error('saknas');
    expect(fitToFace(p, null, BOX)).toBeNull();
    expect(fitToFace(p, face(MAX_SHIFT * FACE_OVAL.widthPct + 0.05, 0), BOX)).toBeNull();
    expect(fitToFace(p, face(0, 0.4 / SELFIE_ASPECT), BOX)).toBeNull();
  });

  it('extrana justeras aldrig', () => {
    expect(fitToFace({ key: 'x', id: 'extra-konfetti', x: 0.5, y: 0.5, w: 0.3, rot: 0 }, face(), BOX)).toBeNull();
  });
});
