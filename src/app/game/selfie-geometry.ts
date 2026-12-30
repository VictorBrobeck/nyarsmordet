// Geometrin för klistermärken på selfien. Allt i andelar av scenen (0–1), så att samma värden gäller
// på skärmen och i den sparade bilden. Scenen är stående 3:4 (SELFIE_ASPECT). Inga DOM-beroenden
// (tests/selfie-geometry.test.ts).
import type { StickerInfo } from '../../theme/stickers';

export interface Placed {
  key: string;
  id: string;
  /** Märkets mitt, andel av scenens bredd/höjd. */
  x: number;
  y: number;
  /** Bredd som andel av scenens bredd (märkena är kvadratiska). */
  w: number;
  /** Rotation i grader. */
  rot: number;
  /** Spegelvänt i sidled (t.ex. cigarren, så att munstycket hamnar i munnen). */
  flip?: boolean;
}

/** Scenens mått i px; ett tal betyder en kvadrat. */
export type StageSize = number | { w: number; h: number };

/** Selfiens höjd/bredd: stående 3:4, så att hattar och flugor får plats ovanför och under ansiktet. */
export const SELFIE_ASPECT = 4 / 3;

const sizeOf = (s: StageSize) => (typeof s === 'number' ? { w: s, h: s } : s);

export interface Point {
  x: number;
  y: number;
}

export const MIN_W = 0.08;
export const MAX_W = 1.4;
export const SCALE_STEP = 1.15;
export const ROTATE_STEP = 15;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Ett tryck i märkesraden lägger märket på stilguidens ankarpunkt med standardbredden. */
export function placeAtAnchor(info: Pick<StickerInfo, 'id' | 'anchor' | 'widthPct'>, key: string): Placed {
  return { key, id: info.id, x: info.anchor.x, y: info.anchor.y, w: clamp(info.widthPct / 100, MIN_W, MAX_W), rot: 0 };
}

/** Dra med ett finger: flytta med pekarens förflyttning (px) i en scen med måtten `size` px. */
export function drag(start: Placed, from: Point, to: Point, size: StageSize): Placed {
  const { w, h } = sizeOf(size);
  return {
    ...start,
    x: clamp(start.x + (to.x - from.x) / w, 0, 1),
    y: clamp(start.y + (to.y - from.y) / h, 0, 1),
  };
}

/**
 * Två fingrar: skala med avståndets förändring, rotera med vinkelns förändring och flytta med mittpunkten.
 * a0/b0 är fingrarnas startlägen, a1/b1 deras nuvarande lägen, i px.
 */
export function pinch(start: Placed, a0: Point, b0: Point, a1: Point, b1: Point, size: StageSize): Placed {
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y);
  const d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y);
  const ang0 = Math.atan2(b0.y - a0.y, b0.x - a0.x);
  const ang1 = Math.atan2(b1.y - a1.y, b1.x - a1.x);
  const scale = d0 > 0 ? d1 / d0 : 1;
  const mid0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
  const mid1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
  const moved = drag(start, mid0, mid1, size);
  return { ...moved, w: clamp(start.w * scale, MIN_W, MAX_W), rot: normalizeDeg(start.rot + ((ang1 - ang0) * 180) / Math.PI) };
}

export function scaleBy(p: Placed, factor: number): Placed {
  return { ...p, w: clamp(p.w * factor, MIN_W, MAX_W) };
}

export function rotateBy(p: Placed, deg: number): Placed {
  return { ...p, rot: normalizeDeg(p.rot + deg) };
}

export function normalizeDeg(d: number): number {
  const r = ((d % 360) + 360) % 360;
  return r > 180 ? r - 360 : r;
}

/** Mittbeskärning av en bild med måtten w×h till förhållandet höjd/bredd = `aspect`: källrektangeln. */
export function centerCrop(w: number, h: number, aspect: number): { sx: number; sy: number; sw: number; sh: number } {
  const sw = Math.min(w, h / aspect);
  const sh = sw * aspect;
  return { sx: (w - sw) / 2, sy: (h - sh) / 2, sw, sh };
}

/**
 * Beskärning till stående `aspect` för selfien (V2): en högre källa (t.ex. 9:16 från mobilkameran) tappar bara
 * nederkanten (sy = 0), så att hjässan och luften ovanför huvudet blir kvar; en bredare källa mittbeskärs i sidled.
 */
export function portraitCrop(w: number, h: number, aspect: number): { sx: number; sy: number; sw: number; sh: number } {
  const sw = Math.min(w, h / aspect);
  return { sx: (w - sw) / 2, sy: 0, sw, sh: sw * aspect };
}

/** Kvadratisk mittbeskärning av en bild med måtten w×h: källrektangeln. */
export function centerSquare(w: number, h: number): { sx: number; sy: number; side: number } {
  const side = Math.min(w, h);
  return { sx: (w - side) / 2, sy: (h - side) / 2, side };
}

/** Ersätter märket med samma nyckel; ny lista. */
export function replacePlaced(list: readonly Placed[], next: Placed): Placed[] {
  return list.map((p) => (p.key === next.key ? next : p));
}
