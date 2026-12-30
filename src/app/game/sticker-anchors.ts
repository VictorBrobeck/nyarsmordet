// Huvudramen i selfiekameran och var varje kännetecken sitter i den. Vizor finjusterar värdena i
// `stickerAnchors`; allt annat räknas ut härifrån. Inga DOM-beroenden (tests/sticker-anchors.test.ts).
//
// Koordinater: ovalens ruta (W × H) med origo i övre vänstra hörnet. x anges i andelar av W och y i
// andelar av H. Bredden är märkets SYNLIGA bredd (PNG:ns innehåll utan genomskinlig kant) i andelar av W.
import { SELFIE_ASPECT, type Placed } from './selfie-geometry';

/**
 * Huvudramen: bredd 62 % av vyn, höjd 1,3 × bredden, mitten vid 52 % av vyns höjd (V2: luft ovanför huvudet
 * för frisyren och hatten).
 */
export const FACE_OVAL = { widthPct: 0.62, heightRatio: 1.3, centerYPct: 0.52 } as const;

/** Det synliga innehållet i en PNG, i andelar av bildens sida (märkena är kvadratiska). */
export interface ContentBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface StickerAnchor {
  x: number;
  y: number;
  width: number;
  /** Vad (x, y) anger: innehållets mitt, dess underkant (mitt) eller en greppunkt i bilden. */
  ref: 'center' | 'bottom' | 'grip';
  /** Greppunkten (t.ex. munstycket) i andelar av PNG:n, efter ev. spegling. */
  grip?: { x: number; y: number };
  rot?: number;
  flip?: boolean;
  /** Används om märket inte ryms inom vyn. */
  fallback?: Omit<StickerAnchor, 'fallback'>;
}

const SIGN: StickerAnchor = {
  x: 1.2,
  y: 0.95,
  width: 0.6,
  ref: 'center',
  fallback: { x: 0.5, y: 1.15, width: 0.6, ref: 'center' },
};

export const stickerAnchors: Readonly<Record<string, StickerAnchor>> = {
  'hog-hatt': { x: 0.5, y: 0.22, width: 0.95, ref: 'bottom' },
  'partyhatt-fjader': { x: 0.55, y: 0.12, width: 0.55, ref: 'bottom', rot: -12 },
  'glasogon-bryn-mustasch': { x: 0.5, y: 0.5, width: 0.95, ref: 'center' },
  djavulsglasogon: { x: 0.5, y: 0.42, width: 0.9, ref: 'center' },
  'partyglasogon-randiga': { x: 0.5, y: 0.42, width: 0.9, ref: 'center' },
  fjadermask: { x: 0.5, y: 0.4, width: 1.0, ref: 'center' },
  mustasch: { x: 0.5, y: 0.62, width: 0.42, ref: 'center' },
  'lappar-tander': { x: 0.5, y: 0.79, width: 0.4, ref: 'center' },
  'lappar-glans': { x: 0.5, y: 0.79, width: 0.4, ref: 'center' },
  'lappar-rod': { x: 0.5, y: 0.79, width: 0.4, ref: 'center' },
  // Munstycket i munnen, resten sticker ut åt höger/nedåt. Bilderna speglas så att munstycket hamnar till vänster.
  cigarr: { x: 0.58, y: 0.78, width: 0.5, ref: 'grip', grip: { x: 0.12, y: 0.73 }, flip: true, rot: 20 },
  pipa: { x: 0.58, y: 0.78, width: 0.5, ref: 'grip', grip: { x: 0.13, y: 0.25 }, flip: true },
  'prickig-fluga': { x: 0.5, y: 1.08, width: 0.5, ref: 'center' },
  filmklappa: SIGN,
  'skylt-not-drunk': SIGN,
  'skylt-drama-queen': SIGN,
};

/** Ovalen i vyns koordinater: andelar av vyns bredd (cx, rx) och höjd (cy, ry). */
export function faceOval(aspect = SELFIE_ASPECT): { cx: number; cy: number; rx: number; ry: number } {
  const w = FACE_OVAL.widthPct;
  return { cx: 0.5, cy: FACE_OVAL.centerYPct, rx: w / 2, ry: (w * FACE_OVAL.heightRatio) / 2 / aspect };
}

const FULL_BOX: ContentBox = { x0: 0, y0: 0, x1: 1, y1: 1 };

/** Var och hur stort märkets innehåll ska ligga, i "vybredder" (vyns höjd = aspect). */
export interface ContentTarget {
  /** Referenspunkten i vyn. */
  tx: number;
  ty: number;
  /** Synlig bredd. */
  width: number;
  ref: StickerAnchor['ref'];
  grip?: { x: number; y: number };
  rot?: number;
  flip?: boolean;
}

/** Märkets mitt och sida i vybredder samt innehållets gränser utan vridning. */
export function solveContent(a: ContentTarget, box: ContentBox): { cx: number; cy: number; side: number; bounds: ContentBox } {
  const b = a.flip ? { x0: 1 - box.x1, x1: 1 - box.x0, y0: box.y0, y1: box.y1 } : box;
  const side = a.width / Math.max(0.01, b.x1 - b.x0);
  const ref =
    a.ref === 'grip' && a.grip ? a.grip : { x: (b.x0 + b.x1) / 2, y: a.ref === 'bottom' ? b.y1 : (b.y0 + b.y1) / 2 };
  // Referenspunktens förskjutning från bildens mitt, vriden med märket.
  const rad = ((a.rot ?? 0) * Math.PI) / 180;
  const ox = (ref.x - 0.5) * side;
  const oy = (ref.y - 0.5) * side;
  const cx = a.tx - (ox * Math.cos(rad) - oy * Math.sin(rad));
  const cy = a.ty - (ox * Math.sin(rad) + oy * Math.cos(rad));
  const x0 = cx - side / 2;
  const y0 = cy - side / 2;
  return { cx, cy, side, bounds: { x0: x0 + b.x0 * side, x1: x0 + b.x1 * side, y0: y0 + b.y0 * side, y1: y0 + b.y1 * side } };
}

/** Minsta luft mellan en hatts topp och bildens överkant, i andelar av bildens bredd. */
const TOP_MARGIN = 0.01;

/** Krymper ett märke med underkanten fast (hattar) tills toppen ryms i bilden, i stället för att det klipps. */
export function fitTopInView(t: ContentTarget, box: ContentBox): { t: ContentTarget; r: ReturnType<typeof solveContent> } {
  let target = t;
  let r = solveContent(target, box);
  // Två varv räcker även med lätt vridning (skalningen är linjär runt underkanten).
  for (let i = 0; i < 2 && t.ref === 'bottom' && r.bounds.y0 < TOP_MARGIN; i++) {
    const room = Math.max(0.05, target.ty - TOP_MARGIN);
    target = { ...target, width: target.width * (room / (target.ty - r.bounds.y0)) };
    r = solveContent(target, box);
  }
  return { t: target, r };
}

/** Hur djupt en hatt sjunker ner i frisyren, i andelar av hattens höjd (Hack: ca 8 %, utan glipa). */
export const HAT_SINK = 0.08;

/**
 * Hatten på frisyrens hjässa (`crown`, vybredder): underkanten HAT_SINK av hattens höjd under hjässan. Ryms
 * hatten inte i bilden sjunker den djupare ner i håret, högst till `floorTy` (underkanten utan frisyr), och
 * krymps först därefter (fitTopInView).
 */
export function restOnCrown(t: ContentTarget, box: ContentBox, crown: { x: number; y: number }, floorTy = t.ty): ContentTarget {
  const hatH = (t.width * (box.y1 - box.y0)) / Math.max(0.01, box.x1 - box.x0);
  let target: ContentTarget = { ...t, ref: 'bottom', tx: crown.x, ty: crown.y + HAT_SINK * hatH };
  const top = solveContent(target, box).bounds.y0;
  if (top < TOP_MARGIN) target = { ...target, ty: Math.max(target.ty, Math.min(floorTy, target.ty + (TOP_MARGIN - top))) };
  return target;
}

/** Ankaret (andelar av ovalens ruta) som mål i vyn. */
function anchorTarget(a: Omit<StickerAnchor, 'fallback'>, aspect: number): ContentTarget {
  const W = FACE_OVAL.widthPct;
  const H = W * FACE_OVAL.heightRatio;
  return { ...a, tx: (1 - W) / 2 + a.x * W, ty: FACE_OVAL.centerYPct * aspect - H / 2 + a.y * H, width: a.width * W };
}

/** Från vybredder till ett placerat märke (x, y som andelar av bredd/höjd). */
export function toPlaced(id: string, key: string, a: Pick<ContentTarget, 'rot' | 'flip'>, r: { cx: number; cy: number; side: number }, aspect = SELFIE_ASPECT): Placed {
  return { key, id, x: r.cx, y: r.cy / aspect, w: r.side, rot: a.rot ?? 0, ...(a.flip ? { flip: true } : {}) };
}

/**
 * Lägger kännetecknet i huvudramen. `box` är PNG:ns synliga innehåll (utan den räknas hela bilden).
 * Returnerar null för märken utan ankare (extrana).
 */
export function placeOnFace(id: string, key: string, box: ContentBox = FULL_BOX, aspect = SELFIE_ASPECT, opts: { crown?: { x: number; y: number } } = {}): Placed | null {
  const anchor = stickerAnchors[id];
  if (!anchor) return null;
  let a: Omit<StickerAnchor, 'fallback'> = anchor;
  // Hattar (underkant som referens) vilar på frisyrens hjässa och krymps hellre än klipps i överkanten.
  const base = anchorTarget(a, aspect);
  const solved = fitTopInView(anchor.ref === 'bottom' && opts.crown ? restOnCrown(base, box, opts.crown) : base, box);
  let r = solved.r;
  const fits = r.bounds.x0 >= 0 && r.bounds.x1 <= 1 && r.bounds.y0 >= 0 && r.bounds.y1 <= aspect;
  if (!fits && anchor.fallback) {
    a = anchor.fallback;
    r = solveContent(anchorTarget(a, aspect), box);
  }
  return toPlaced(id, key, a, r, aspect);
}
