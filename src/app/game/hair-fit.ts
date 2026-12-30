// Frisyrlagret på selfien (1c, stilguiden §11). Rena funktioner (tests/hair-fit.test.ts):
// - skala likformigt så att faceWidth × bildens sida = ansiktsbredden (kinderna 234–454) × 1,05,
// - lägg ankaret `forehead` på hårfästet, 6 % av ansiktshöjden (landmärke 10 → hakan 152) ovanför landmärke 10,
// - vrid runt hårfästet efter ögonlinjen (iris 468–473),
// - utan ansikte: hårfästet i huvudramen och bredden efter ramens bredd.
// En hög peruk krymps runt hårfästet i stället för att klippas i bildens överkant (som fitTopInView för hattar).
import { hairId, type HairAnchors, type HairPoint } from '../../theme/hair';
import { LM, MAX_SHIFT, type Landmark } from './face-fit';
import { SELFIE_ASPECT, type Placed } from './selfie-geometry';
import { FACE_OVAL } from './sticker-anchors';

export const HAIR_FACE_SCALE = 1.05;
/** Hårfästet ovanför landmärke 10, i andelar av ansiktshöjden. */
export const HAIRLINE_ABOVE_LM10 = 0.06;
/** Hårfästet i huvudramen, i andelar av ovalens höjd uppifrån (ovalen ramar in ansiktet med pannan). */
export const OVAL_HAIRLINE_Y = 0.12;
/** Minsta luft mellan hjässan och bildens överkant, i andelar av bildens bredd. */
const TOP_MARGIN = 0.01;
/** En frisyr krymps aldrig under 40 % av sin rätta storlek. */
const MIN_SCALE = 0.4;
const MIN_LANDMARKS = 474;

/** En punkt i "vybredder": x och y i andelar av bildens bredd (höjden = aspect). */
type P = HairPoint;

const turn = (v: P, deg: number): P => {
  const r = (deg * Math.PI) / 180;
  return { x: v.x * Math.cos(r) - v.y * Math.sin(r), y: v.x * Math.sin(r) + v.y * Math.cos(r) };
};

/** Hjässan (`crown`) för en placerad frisyr, i vybredder. Följer spelarens egna drag och nyp. */
export function crownOf(p: Placed, a: HairAnchors, aspect = SELFIE_ASPECT): P {
  const o = turn({ x: (a.crown.x - 0.5) * p.w, y: (a.crown.y - 0.5) * p.w }, p.rot);
  return { x: p.x + o.x, y: p.y * aspect + o.y };
}

/** Frisyren med `forehead` på `hairline` (vybredder), ansiktsbredden `faceW` och vridningen `rot`. */
export function solveHair(charId: string, a: HairAnchors, hairline: P, faceW: number, rot: number, aspect = SELFIE_ASPECT): Placed {
  let side = (faceW * HAIR_FACE_SCALE) / Math.max(0.05, a.faceWidth);
  const crownY = (s: number) => hairline.y + turn({ x: (a.crown.x - a.forehead.x) * s, y: (a.crown.y - a.forehead.y) * s }, rot).y;
  const rise = hairline.y - crownY(side);
  if (rise > 0 && crownY(side) < TOP_MARGIN) side *= Math.max(MIN_SCALE, (hairline.y - TOP_MARGIN) / rise);
  const o = turn({ x: (a.forehead.x - 0.5) * side, y: (a.forehead.y - 0.5) * side }, rot);
  const id = hairId(charId);
  return { key: id, id, x: hairline.x - o.x, y: (hairline.y - o.y) / aspect, w: side, rot };
}

/** Huvudramens hårfäste i vybredder. */
export function ovalHairline(aspect = SELFIE_ASPECT): P {
  const H = FACE_OVAL.widthPct * FACE_OVAL.heightRatio;
  return { x: 0.5, y: FACE_OVAL.centerYPct * aspect - H / 2 + OVAL_HAIRLINE_Y * H };
}

/** Frisyren i huvudramen (inget ansikte, och kameravyn före bilden). */
export function hairOnOval(charId: string, a: HairAnchors, aspect = SELFIE_ASPECT): Placed {
  return solveHair(charId, a, ovalHairline(aspect), FACE_OVAL.widthPct, 0, aspect);
}

/**
 * Frisyren efter ansiktets landmärken, eller null (för få landmärken, eller på en kamerabild längre än
 * MAX_SHIFT från ramen, precis som kännetecknet).
 */
export function hairOnFace(charId: string, a: HairAnchors, lms: readonly Landmark[] | null, aspect = SELFIE_ASPECT, opts: { unbounded?: boolean } = {}): Placed | null {
  if (!lms || lms.length < MIN_LANDMARKS) return null;
  const at = (i: number): P => {
    const l = lms[i] as Landmark;
    return { x: l.x, y: l.y * aspect };
  };
  const [eyeL, eyeR] = [at(LM.irisA), at(LM.irisB)].sort((p, q) => p.x - q.x) as [P, P];
  const faceW = Math.hypot(at(LM.cheekB).x - at(LM.cheekA).x, at(LM.cheekB).y - at(LM.cheekA).y);
  const f = at(LM.forehead);
  const chin = at(LM.chin);
  const faceH = Math.hypot(chin.x - f.x, chin.y - f.y);
  if (faceW <= 0 || faceH <= 0) return null;
  const up = { x: (f.x - chin.x) / faceH, y: (f.y - chin.y) / faceH };
  const hairline = { x: f.x + up.x * HAIRLINE_ABOVE_LM10 * faceH, y: f.y + up.y * HAIRLINE_ABOVE_LM10 * faceH };
  const rot = (Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x) * 180) / Math.PI;
  const home = ovalHairline(aspect);
  if (!opts.unbounded && Math.hypot(hairline.x - home.x, hairline.y - home.y) > MAX_SHIFT * FACE_OVAL.widthPct) return null;
  return solveHair(charId, a, hairline, faceW, rot, aspect);
}
