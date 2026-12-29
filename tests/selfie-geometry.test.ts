// Klistermärkenas geometri: ankare, dra, nyp/vrid och beskärning.
import { describe, expect, it } from 'vitest';
import { centerSquare, drag, MAX_W, MIN_W, normalizeDeg, pinch, placeAtAnchor, replacePlaced, rotateBy, scaleBy } from '../src/app/game/selfie-geometry';
import { TRAIT_STICKERS } from '../src/theme/stickers';

const base = { key: 'k', id: 'hog-hatt', x: 0.5, y: 0.5, w: 0.4, rot: 0 };

describe('selfie-geometri', () => {
  it('ett tryck lägger märket på stilguidens ankarpunkt med standardbredden', () => {
    const hat = TRAIT_STICKERS.find((s) => s.id === 'hog-hatt');
    expect(hat).toBeDefined();
    const p = placeAtAnchor(hat as (typeof TRAIT_STICKERS)[number], 'a');
    expect(p).toMatchObject({ id: 'hog-hatt', x: hat?.anchor.x, y: hat?.anchor.y, w: 0.62, rot: 0 });
  });

  it('dra flyttar i andelar av scenen och håller märket inom scenen', () => {
    expect(drag(base, { x: 0, y: 0 }, { x: 50, y: -100 }, 500)).toMatchObject({ x: 0.6, y: 0.3 });
    expect(drag(base, { x: 0, y: 0 }, { x: 5000, y: 5000 }, 500)).toMatchObject({ x: 1, y: 1 });
  });

  it('två fingrar skalar med avståndet och vrider med vinkeln', () => {
    const p = pinch(base, { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 200 }, 500);
    expect(p.w).toBeCloseTo(0.8);
    expect(p.rot).toBeCloseTo(90);
    // Mittpunkten flyttas från (50,0) till (0,100).
    expect(p.x).toBeCloseTo(0.4);
    expect(p.y).toBeCloseTo(0.7);
  });

  it('storlek och vinkel hålls inom gränserna', () => {
    expect(scaleBy(base, 100).w).toBe(MAX_W);
    expect(scaleBy(base, 0.001).w).toBe(MIN_W);
    expect(rotateBy({ ...base, rot: 170 }, 30).rot).toBe(-160);
    expect(normalizeDeg(-190)).toBe(170);
  });

  it('mittbeskärning till kvadrat', () => {
    expect(centerSquare(1280, 720)).toEqual({ sx: 280, sy: 0, side: 720 });
    expect(centerSquare(600, 800)).toEqual({ sx: 0, sy: 100, side: 600 });
  });

  it('ersätter utan att ändra originalet', () => {
    const list = [base, { ...base, key: 'b' }];
    const next = replacePlaced(list, { ...base, x: 0.1 });
    expect(next[0]?.x).toBe(0.1);
    expect(list[0]?.x).toBe(0.5);
  });

  it('märkesraden följer stilguidens tabellordning', () => {
    expect(TRAIT_STICKERS[0]?.id).toBe('hog-hatt');
    expect(TRAIT_STICKERS.at(-1)?.id).toBe('skylt-drama-queen');
  });
});
