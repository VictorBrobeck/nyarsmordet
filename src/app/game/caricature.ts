// Karikatyr av selfien, helt lokalt och utan AI: mjuk förvrängning från ansiktets landmärken och ett
// 30-talsfilter (sepia mot elfenben, 5 tonnivåer, tjocka mörka konturer). Rena funktioner på RGBA-pixlar,
// så att de går att testa utan canvas (tests/caricature.test.ts). Hittas inget ansikte: bara filtret.
import { LM, type Landmark } from './face-fit';

export interface Pixels {
  width: number;
  height: number;
  /** RGBA, 4 byte per pixel. */
  data: Uint8ClampedArray;
}

/** En mjuk lokal skalning runt en punkt (px). scale > 1 förstorar, < 1 krymper. */
export interface Bulge {
  cx: number;
  cy: number;
  radius: number;
  scale: number;
}

/** Vizors mått: ögon och huvud ~1,25×, haka ~0,85×, näsa och mun ~1,15×. */
export const CARICATURE = { eyes: 1.25, head: 1.25, chin: 0.85, nose: 1.15, mouth: 1.15, levels: 5 } as const;
const INK = [0x1a, 0x14, 0x08] as const;
const IVORY = [0xf4, 0xeb, 0xd6] as const;
const SEPIA = [0x8a, 0x5f, 0x34] as const;
const FORWARD_ITERATIONS = 20;

type Vec = [number, number];

/**
 * Bakåtavbildning för en bula: var i källbilden pixeln (x, y) hämtas. Falloff (1 − (r/R)²)² ger en mjuk
 * övergång utan knäckar; utanför radien är avbildningen identitet.
 */
export function bulgeSource(b: Bulge, x: number, y: number): Vec {
  const dx = x - b.cx;
  const dy = y - b.cy;
  const r2 = (dx * dx + dy * dy) / (b.radius * b.radius);
  if (r2 >= 1) return [x, y];
  const w = (1 - r2) * (1 - r2);
  const f = 1 + (1 / b.scale - 1) * w;
  return [b.cx + dx * f, b.cy + dy * f];
}

/** Hela förvrängningen i bakåtled (sista bulan först). */
export function warpSource(bulges: readonly Bulge[], x: number, y: number): Vec {
  let p: Vec = [x, y];
  for (let i = bulges.length - 1; i >= 0; i--) p = bulgeSource(bulges[i] as Bulge, p[0], p[1]);
  return p;
}

/** Var en källpunkt hamnar efter förvrängningen (fixpunktsiteration av bakåtavbildningen). */
export function warpForward(bulges: readonly Bulge[], x: number, y: number): Vec {
  let p: Vec = [x, y];
  for (let i = 0; i < FORWARD_ITERATIONS; i++) {
    const s = warpSource(bulges, p[0], p[1]);
    p = [p[0] + (x - s[0]), p[1] + (y - s[1])];
  }
  return p;
}

/** Bulorna ur landmärkena (normaliserade) för en bild med måtten w × h. */
export function bulgesFor(lms: readonly Landmark[], w: number, h: number): Bulge[] {
  const at = (i: number) => {
    const l = lms[i] as Landmark;
    return { x: l.x * w, y: l.y * h };
  };
  const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const cheekA = at(LM.cheekA);
  const cheekB = at(LM.cheekB);
  const faceW = Math.hypot(cheekB.x - cheekA.x, cheekB.y - cheekA.y);
  const chin = at(LM.chin);
  const center = mid(at(LM.forehead), chin);
  const eyeA = at(LM.irisA);
  const eyeB = at(LM.irisB);
  const eyeD = Math.hypot(eyeB.x - eyeA.x, eyeB.y - eyeA.y);
  const nose = mid(at(LM.noseBottom), mid(eyeA, eyeB));
  const mouth = mid(at(LM.innerLipTop), at(LM.innerLipBottom));
  return [
    { cx: center.x, cy: center.y - 0.15 * faceW, radius: 1.05 * faceW, scale: CARICATURE.head },
    { cx: chin.x, cy: chin.y, radius: 0.45 * faceW, scale: CARICATURE.chin },
    { cx: nose.x, cy: nose.y, radius: 0.32 * faceW, scale: CARICATURE.nose },
    { cx: mouth.x, cy: mouth.y, radius: 0.38 * faceW, scale: CARICATURE.mouth },
    { cx: eyeA.x, cy: eyeA.y, radius: 0.55 * eyeD, scale: CARICATURE.eyes },
    { cx: eyeB.x, cy: eyeB.y, radius: 0.55 * eyeD, scale: CARICATURE.eyes },
  ];
}

/** Förvränger bilden med bilinjär sampling. */
export function warp(src: Pixels, bulges: readonly Bulge[]): Pixels {
  const { width: w, height: h, data } = src;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [sx, sy] = warpSource(bulges, x + 0.5, y + 0.5);
      const fx = Math.min(w - 1.001, Math.max(0, sx - 0.5));
      const fy = Math.min(h - 1.001, Math.max(0, sy - 0.5));
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const ax = fx - x0;
      const ay = fy - y0;
      const i00 = (y0 * w + x0) * 4;
      const i01 = i00 + w * 4;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top = (data[i00 + c] as number) * (1 - ax) + (data[i00 + 4 + c] as number) * ax;
        const bot = (data[i01 + c] as number) * (1 - ax) + (data[i01 + 4 + c] as number) * ax;
        out[o + c] = top * (1 - ay) + bot * ay;
      }
    }
  }
  return { width: w, height: h, data: out };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Tonen för en ljushet 0–1: mörkt bläck → sepia → elfenben. */
function tone(l: number): Vec3 {
  const [a, b, t] = l < 0.5 ? [INK, SEPIA, l / 0.5] : [SEPIA, IVORY, (l - 0.5) / 0.5];
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
type Vec3 = readonly [number, number, number];

/** Värdet vid (x, y) med kanten upprepad utanför bilden. */
const sample = (a: Float32Array, w: number, h: number, x: number, y: number) =>
  a[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))] as number;

/** Luminans 0–1, lätt utjämnad (3 × 3) så att hud och bakgrund inte blir brus. */
function softLuminance(src: Pixels): Float32Array {
  const { width: w, height: h, data: d } = src;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = (0.2126 * (d[i * 4] as number) + 0.7152 * (d[i * 4 + 1] as number) + 0.0722 * (d[i * 4 + 2] as number)) / 255;
  const soft = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += sample(lum, w, h, x + dx, y + dy);
      soft[y * w + x] = s / 9;
    }
  }
  return soft;
}

/** Sobelkanter, förtjockade en pixel åt varje håll. */
export function edges(lum: Float32Array, w: number, h: number): Float32Array {
  const mag = new Float32Array(w * h);
  const L = (x: number, y: number) => sample(lum, w, h, x, y);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = -L(x - 1, y - 1) - 2 * L(x - 1, y) - L(x - 1, y + 1) + L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1);
      const gy = -L(x - 1, y - 1) - 2 * L(x, y - 1) - L(x + 1, y - 1) + L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1);
      mag[y * w + x] = Math.hypot(gx, gy);
    }
  }
  const thick = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let m = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) m = Math.max(m, sample(mag, w, h, x + dx, y + dy));
      thick[y * w + x] = m;
    }
  }
  return thick;
}

/** 30-talsfiltret: sepia mot elfenben i `levels` nivåer och tjocka mörka konturer (#1A1408). */
export function thirtiesFilter(src: Pixels, levels: number = CARICATURE.levels, edgeAt = 0.55): Pixels {
  const { width: w, height: h } = src;
  const soft = softLuminance(src);
  const ed = edges(soft, w, h);
  const out = new Uint8ClampedArray(src.data.length);
  for (let i = 0; i < w * h; i++) {
    const q = Math.round((soft[i] as number) * (levels - 1)) / (levels - 1);
    const [r, g, b] = (ed[i] as number) > edgeAt ? INK : tone(q);
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = b;
    out[i * 4 + 3] = 255;
  }
  return { width: w, height: h, data: out };
}

/** Karikatyren och landmärkena efter förvrängningen (för kännetecknet). Utan ansikte: bara filtret. */
export function caricature(src: Pixels, lms: readonly Landmark[] | null): { pixels: Pixels; landmarks: Landmark[] | null } {
  if (!lms) return { pixels: thirtiesFilter(src), landmarks: null };
  const bulges = bulgesFor(lms, src.width, src.height);
  const moved = lms.map((l) => {
    const [x, y] = warpForward(bulges, l.x * src.width, l.y * src.height);
    return { x: x / src.width, y: y / src.height };
  });
  return { pixels: thirtiesFilter(warp(src, bulges)), landmarks: moved };
}
