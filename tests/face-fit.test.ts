// Autojusteringen: märket följer ansiktets landmärken. Kamerabild: högst 25 % av ramens bredd; uppladdad bild: ingen gräns.
import { describe, expect, it } from 'vitest';
import { fitToFace, LM, MAX_SHIFT, type Landmark } from '../src/app/game/face-fit';
import { FACE_OVAL, placeOnFace, solveContent, stickerAnchors } from '../src/app/game/sticker-anchors';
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

  it('uppladdad bild: litet ansikte högt upp, kännetecknet flyttas dit trots gränsen', () => {
    const p = placeOnFace('lappar-rod', 'k', BOX);
    if (!p) throw new Error('saknas');
    // Överkroppsbild: ansiktet halva storleken och långt upp till vänster.
    const small = face(-0.2, -0.25).map((l) => ({ x: 0.3 + (l.x - 0.3) * 0.5, y: 0.21 + (l.y - 0.21) * 0.5 }));
    expect(fitToFace(p, small, BOX)).toBeNull();
    const f = fitToFace(p, small, BOX, SELFIE_ASPECT, { unbounded: true });
    if (!f) throw new Error('ingen justering');
    const lips = small[LM.innerLipTop] as Landmark;
    expect(f.x).toBeCloseTo(lips.x);
    expect(f.w).toBeCloseTo(1.3 * 0.16 * 0.5);
  });

  it('mustasch: mitten 60 % av vägen från näsbotten mot överläppen', () => {
    const p = placeOnFace('mustasch', 'k', BOX);
    if (!p) throw new Error('saknas');
    const f = fitToFace(p, face(), BOX);
    expect(f?.y).toBeCloseTo(FACE_OVAL.centerYPct + 0.06 + 0.6 * 0.03);
  });

  it('cigarr: greppunkten exakt på högra mungipan', () => {
    const p = placeOnFace('cigarr', 'k', BOX);
    if (!p) throw new Error('saknas');
    const f = fitToFace(p, face(), BOX);
    if (!f) throw new Error('ingen justering');
    const grip = stickerAnchors.cigarr?.grip ?? { x: 0, y: 0 };
    // Speglad bild: greppet räknas i den speglade PNG:n; vrid tillbaka runt mitten.
    const rad = (f.rot * Math.PI) / 180;
    const ox = (grip.x - 0.5) * f.w;
    const oy = (grip.y - 0.5) * f.w;
    expect(f.x + ox * Math.cos(rad) - oy * Math.sin(rad)).toBeCloseTo(0.5 + 0.08);
    expect(f.y * SELFIE_ASPECT + ox * Math.sin(rad) + oy * Math.cos(rad)).toBeCloseTo((FACE_OVAL.centerYPct + 0.12) * SELFIE_ASPECT);
  });

  it('hög hatt krymps i stället för att klippas när pannan ligger högt', () => {
    const p = placeOnFace('hog-hatt', 'k', BOX);
    if (!p) throw new Error('saknas');
    const high = face(0, -0.15);
    const f = fitToFace(p, high, BOX, SELFIE_ASPECT, { unbounded: true });
    if (!f) throw new Error('ingen justering');
    const top = solveContent({ tx: f.x, ty: f.y * SELFIE_ASPECT, width: f.w, ref: 'center' }, { x0: 0, y0: 0, x1: 1, y1: 1 }).bounds.y0 + BOX.y0 * f.w;
    expect(top).toBeGreaterThanOrEqual(0);
    expect(f.w).toBeLessThan(1.0 * 0.56);
  });

  it('hög hatt utan trängsel: bredd 1,0 × ansiktet, underkant 0,02 × ansiktet över pannan', () => {
    const p = placeOnFace('hog-hatt', 'k', BOX);
    if (!p) throw new Error('saknas');
    const f = fitToFace(p, face(0, 0.25), BOX, SELFIE_ASPECT, { unbounded: true });
    if (!f) throw new Error('ingen justering');
    expect(f.w * (BOX.x1 - BOX.x0)).toBeCloseTo(0.56);
    const bottom = f.y * SELFIE_ASPECT - f.w / 2 + BOX.y1 * f.w;
    expect(bottom).toBeCloseTo((FACE_OVAL.centerYPct + 0.25 - 0.22) * SELFIE_ASPECT - 0.02 * 0.56);
  });

  it('uppladdad bild: skylten följer med ansiktet och behåller läget mot det', () => {
    const p = placeOnFace('skylt-not-drunk', 'k', BOX);
    if (!p) throw new Error('saknas');
    const f = fitToFace(p, face(-0.1, -0.2), BOX, SELFIE_ASPECT, { unbounded: true });
    if (!f) throw new Error('ingen justering');
    const scale = 0.56 / FACE_OVAL.widthPct;
    // Ansiktets mitt (panna–haka) ligger 0,025 under ovalens mitt i det syntetiska ansiktet.
    expect(f.x).toBeCloseTo(0.4 + (p.x - 0.5) * scale);
    expect(f.y).toBeCloseTo(FACE_OVAL.centerYPct - 0.2 + 0.025 + (p.y - FACE_OVAL.centerYPct) * scale);
    expect(f.w).toBeCloseTo(p.w * scale);
  });
});
