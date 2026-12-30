// Karikatyren: mjuk förvrängning (ingen knäck vid radien), förflyttade landmärken och 30-talsfiltret.
import { describe, expect, it } from 'vitest';
import { bulgeSource, CARICATURE, caricature, thirtiesFilter, warpForward, warpSource, type Bulge, type Pixels } from '../src/app/game/caricature';

const B: Bulge = { cx: 50, cy: 50, radius: 20, scale: 1.25 };

function gradient(w: number, h: number): Pixels {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const v = x < w / 2 ? 30 : 220;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  return { width: w, height: h, data };
}

describe('karikatyr', () => {
  it('förstorar runt mitten och är identitet utanför radien', () => {
    const [x] = bulgeSource(B, 55, 50);
    // r = 5 av 20: vikt (1 − 1/16)² ≈ 0,88, så 55 hämtas från ≈ 54,1 (nära 1/1,25 i mitten).
    expect(x).toBeCloseTo(54.121, 2);
    expect(bulgeSource(B, 50.001, 50)[0] - 50).toBeCloseTo(0.001 / 1.25, 6);
    expect(bulgeSource(B, 75, 50)).toEqual([75, 50]);
  });

  it('mjuk falloff: ingen knäck vid radien', () => {
    const inside = bulgeSource(B, 50 + 19.9, 50)[0] - (50 + 19.9);
    expect(Math.abs(inside)).toBeLessThan(0.01);
  });

  it('framåtavbildningen är bakåtavbildningens invers', () => {
    const bs = [B, { cx: 60, cy: 40, radius: 15, scale: 0.85 }];
    const [fx, fy] = warpForward(bs, 57, 48);
    const [sx, sy] = warpSource(bs, fx, fy);
    expect(sx).toBeCloseTo(57, 3);
    expect(sy).toBeCloseTo(48, 3);
  });

  it('filtret: sex tonnivåer i sepia/elfenben och mörka konturer vid kanter', () => {
    const out = thirtiesFilter(gradient(40, 20));
    const colors = new Set<string>();
    for (let i = 0; i < out.data.length; i += 4) colors.add(`${out.data[i]},${out.data[i + 1]},${out.data[i + 2]}`);
    expect(colors.has('26,20,8')).toBe(true); // #1A1408 längs kanten
    expect(colors.size).toBeLessThanOrEqual(CARICATURE.levels + 1);
    // Ljusa sidan går mot elfenben (varmare än grått: röd > blå).
    const i = (10 * 40 + 35) * 4;
    expect(out.data[i] as number).toBeGreaterThan(out.data[i + 2] as number);
  });

  it('utan ansikte: bara filtret och inga landmärken', () => {
    const r = caricature(gradient(20, 20), null);
    expect(r.landmarks).toBeNull();
    expect(r.pixels.width).toBe(20);
  });

  it('konturen förtjockas inte: bara pixlarna närmast kanten blir bläck', () => {
    const out = thirtiesFilter(gradient(40, 20));
    let ink = 0;
    for (let x = 0; x < 40; x++) {
      const i = (10 * 40 + x) * 4;
      if (out.data[i] === 26 && out.data[i + 1] === 20) ink++;
    }
    expect(ink).toBeGreaterThan(0);
    expect(ink).toBeLessThanOrEqual(4);
  });

  it('kanter utanför ansiktet tonas ned till hälften', () => {
    const w = 40;
    // Kanten (x = 20) ligger utanför ellipsen till vänster; stegets kantstyrka ligger mellan 0,72 och 1,44.
    const step = gradient(w, 20);
    for (let i = 0; i < step.data.length; i += 4) if ((step.data[i] as number) > 100) { step.data[i] = step.data[i + 1] = step.data[i + 2] = 190; }
    const inFace = thirtiesFilter(step, CARICATURE.levels, CARICATURE.edgeAt, { cx: 20, cy: 10, rx: 30, ry: 30 });
    const outside = thirtiesFilter(step, CARICATURE.levels, CARICATURE.edgeAt, { cx: 5, cy: 10, rx: 2, ry: 2 });
    const count = (p: Pixels) => { let n = 0; for (let i = 0; i < p.data.length; i += 4) if (p.data[i] === 26 && p.data[i + 1] === 20) n++; return n; };
    expect(count(inFace)).toBeGreaterThan(0);
    expect(count(outside)).toBe(0);
  });
});
