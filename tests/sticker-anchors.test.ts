// Huvudramen och ankartabellen: varje kännetecken har ett ankare, och placeringen följer Vizors mått.
import { describe, expect, it } from 'vitest';
import { FACE_OVAL, faceOval, placeOnFace, stickerAnchors, type ContentBox } from '../src/app/game/sticker-anchors';
import { SELFIE_ASPECT } from '../src/app/game/selfie-geometry';
import { EXTRA_STICKERS, TRAIT_STICKERS } from '../src/theme/stickers';

const W = FACE_OVAL.widthPct;
const H = W * FACE_OVAL.heightRatio;
const LEFT = (1 - W) / 2;
const TOP = FACE_OVAL.centerYPct * SELFIE_ASPECT - H / 2;
const BOX: ContentBox = { x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.8 };

describe('huvudram och ankare', () => {
  it('alla 16 kännetecken har ett ankare, extrana inget', () => {
    for (const s of TRAIT_STICKERS) expect(stickerAnchors[s.id], s.id).toBeDefined();
    for (const s of EXTRA_STICKERS) expect(placeOnFace(s.id, 'k')).toBeNull();
  });

  it('ovalen: 62 % av bredden, höjd 1,3 W, mitt vid 52 % av höjden (V2)', () => {
    const o = faceOval();
    expect(o.rx * 2).toBeCloseTo(0.62);
    expect(o.ry * 2 * SELFIE_ASPECT).toBeCloseTo(0.62 * 1.3);
    expect(o.cy).toBeCloseTo(0.52);
  });

  it('glasögon: innehållets mitt på ankaret och synlig bredd 0,90 W', () => {
    const p = placeOnFace('djavulsglasogon', 'k', BOX);
    expect(p).not.toBeNull();
    if (!p) return;
    expect(p.x).toBeCloseTo(LEFT + 0.5 * W);
    expect(p.y * SELFIE_ASPECT).toBeCloseTo(TOP + 0.42 * H);
    expect(p.w * (BOX.x1 - BOX.x0)).toBeCloseTo(0.9 * W);
  });

  it('hög hatt: innehållets underkant vid 0,22 H och synlig bredd 0,95 W', () => {
    // En låg hatt som ryms: exakt ankarbredd (högre hattar krymps, se nedan).
    const flat: ContentBox = { x0: 0.1, y0: 0.4, x1: 0.9, y1: 0.8 };
    const p = placeOnFace('hog-hatt', 'k', flat);
    if (!p) throw new Error('saknas');
    const bottom = p.y * SELFIE_ASPECT - p.w / 2 + flat.y1 * p.w;
    expect(bottom).toBeCloseTo(TOP + 0.22 * H);
    expect(p.w * (flat.x1 - flat.x0)).toBeCloseTo(0.95 * W);
    expect(p.rot).toBe(0);
  });

  it('pipan speglas så att munstycket hamnar vid munnen (0,58 W, 0,78 H)', () => {
    const p = placeOnFace('pipa', 'k', BOX);
    if (!p) throw new Error('saknas');
    expect(p.flip).toBe(true);
    const grip = stickerAnchors.pipa?.grip ?? { x: 0, y: 0 };
    expect(p.x - p.w / 2 + grip.x * p.w).toBeCloseTo(LEFT + 0.58 * W);
    expect(p.y * SELFIE_ASPECT - p.w / 2 + grip.y * p.w).toBeCloseTo(TOP + 0.78 * H);
  });

  it('skyltar som inte ryms till höger hamnar under hakan', () => {
    const p = placeOnFace('skylt-not-drunk', 'k', BOX);
    if (!p) throw new Error('saknas');
    expect(p.x).toBeCloseTo(LEFT + 0.5 * W);
    expect(p.y * SELFIE_ASPECT).toBeCloseTo(TOP + 1.15 * H);
  });

  it('hög hatt med hög PNG krymps i stället för att klippas i överkanten', () => {
    const tall: ContentBox = { x0: 0.2, y0: 0, x1: 0.8, y1: 1 };
    const p = placeOnFace('hog-hatt', 'k', tall);
    if (!p) throw new Error('saknas');
    const top = p.y * SELFIE_ASPECT - p.w / 2;
    const bottom = top + p.w;
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeCloseTo(TOP + 0.22 * H);
    expect(p.w * (tall.x1 - tall.x0)).toBeLessThan(0.95 * W);
  });
});
