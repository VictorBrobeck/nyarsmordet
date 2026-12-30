// Frisyrlagret (1c, stilguiden §11): skala efter ansiktsbredden × 1,05, hårfästet 6 % av ansiktshöjden ovanför
// landmärke 10, vridning efter ögonlinjen, huvudramen utan ansikte, krympning i stället för klippning, hattar
// på hjässan och lagerordningen foto → frisyr → kännetecken.
import { describe, expect, it } from 'vitest';
import { LM, fitToFace, type Landmark } from '../src/app/game/face-fit';
import { crownOf, HAIR_FACE_SCALE, HAIRLINE_ABOVE_LM10, hairOnFace, hairOnOval, ovalHairline, solveHair } from '../src/app/game/hair-fit';
import { portraitCrop, SELFIE_ASPECT } from '../src/app/game/selfie-geometry';
import { FACE_OVAL, HAT_SINK, placeOnFace, restOnCrown, solveContent } from '../src/app/game/sticker-anchors';
import { DEFAULT_HAIR_ANCHORS, hairAnchors, hairFile, hairFirst, hairId, isHairId, type HairAnchors } from '../src/theme/hair';
import { stickerFallbackUrl, stickerUrl } from '../src/theme/stickers';
import silvervik from '../src/worlds/silvervik.json';

const A = SELFIE_ASPECT;
// Baronens ankare ur Vizors anchors.json.
const BARON: HairAnchors = { forehead: { x: 0.5068, y: 0.4473 }, crown: { x: 0.4927, y: 0.0967 }, faceWidth: 0.6045 };

/** Ett syntetiskt ansikte: pannan (10) vid (0.5, fy), hakan 0,3 under, kinderna ±0,2 (bildbredder). */
function face(fy = 0.45, tilt = 0): Landmark[] {
  const pts: Landmark[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  const set = (i: number, x: number, y: number) => {
    pts[i] = { x: 0.5 + x, y: (fy + y + tilt * x) / A };
  };
  set(LM.forehead, 0, 0);
  set(LM.chin, 0, 0.3);
  set(LM.cheekA, -0.2, 0.12);
  set(LM.cheekB, 0.2, 0.12);
  set(LM.irisA, -0.08, 0.08);
  set(LM.irisB, 0.08, 0.08);
  return pts;
}

/** Ankaret `pt` (andelar av PNG:n) för en placerad frisyr, i vybredder. */
const pointOf = (p: { x: number; y: number; w: number; rot: number }, pt: { x: number; y: number }) => {
  const r = (p.rot * Math.PI) / 180;
  const dx = (pt.x - 0.5) * p.w;
  const dy = (pt.y - 0.5) * p.w;
  return { x: p.x + dx * Math.cos(r) - dy * Math.sin(r), y: p.y * A + dx * Math.sin(r) + dy * Math.cos(r) };
};

describe('frisyrlagret', () => {
  it('skalar så att faceWidth × sidan = ansiktsbredden × 1,05', () => {
    const p = hairOnFace('baron-fredrik', BARON, face(0.5), A, { unbounded: true });
    if (!p) throw new Error('ingen frisyr');
    expect(BARON.faceWidth * p.w).toBeCloseTo(0.4 * HAIR_FACE_SCALE);
  });

  it('lägger forehead 6 % av ansiktshöjden ovanför landmärke 10', () => {
    const p = hairOnFace('baron-fredrik', BARON, face(0.5), A, { unbounded: true });
    if (!p) throw new Error('ingen frisyr');
    const f = pointOf(p, BARON.forehead);
    expect(f.x).toBeCloseTo(0.5);
    expect(f.y).toBeCloseTo(0.5 - HAIRLINE_ABOVE_LM10 * 0.3);
    expect(p.rot).toBeCloseTo(0);
  });

  it('vrider runt hårfästet efter ögonlinjen', () => {
    const p = hairOnFace('baron-fredrik', BARON, face(0.5, 0.2), A, { unbounded: true });
    expect(p?.rot).toBeGreaterThan(5);
  });

  it('utan ansikte: hårfästet i huvudramen och bredden efter ramens bredd', () => {
    expect(hairOnFace('baron-fredrik', BARON, null)).toBeNull();
    const p = hairOnOval('baron-fredrik', BARON);
    const f = pointOf(p, BARON.forehead);
    expect(f.x).toBeCloseTo(ovalHairline().x);
    expect(f.y).toBeCloseTo(ovalHairline().y);
    expect(BARON.faceWidth * p.w).toBeCloseTo(FACE_OVAL.widthPct * HAIR_FACE_SCALE);
    expect(p.id).toBe('hair/baron-fredrik');
  });

  it('kamerabild: ett ansikte långt från ramen flyttar inte frisyren', () => {
    expect(hairOnFace('baron-fredrik', BARON, face(1.1))).toBeNull();
  });

  it('en hög peruk krymps runt hårfästet i stället för att klippas i överkanten', () => {
    const p = solveHair('x', BARON, { x: 0.5, y: 0.2 }, 0.6, 0);
    const crown = pointOf(p, BARON.crown);
    expect(crown.y).toBeGreaterThanOrEqual(0.0099);
    const f = pointOf(p, BARON.forehead);
    expect(f.y).toBeCloseTo(0.2);
    expect(BARON.faceWidth * p.w).toBeLessThan(0.6 * HAIR_FACE_SCALE);
  });

  it('crownOf följer frisyrens läge och storlek', () => {
    const p = hairOnOval('baron-fredrik', BARON);
    const c = crownOf(p, BARON);
    expect(c).toEqual(pointOf(p, BARON.crown));
    const bigger = crownOf({ ...p, w: p.w * 1.2 }, BARON);
    expect(bigger.y).toBeLessThan(c.y);
  });
});

describe('hattar på frisyren', () => {
  const box = { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.7 };

  it('underkanten ligger HAT_SINK av hattens höjd under hjässan när hatten ryms', () => {
    const t = { tx: 0.5, ty: 0.9, width: 0.3, ref: 'bottom' as const };
    const crown = { x: 0.45, y: 0.6 };
    const r = restOnCrown(t, box, crown);
    const hatH = 0.3 * (0.6 / 0.8);
    expect(r.tx).toBeCloseTo(0.45);
    expect(r.ty).toBeCloseTo(0.6 + HAT_SINK * hatH);
    expect(solveContent(r, box).bounds.y1).toBeCloseTo(r.ty);
  });

  it('sjunker djupare ner i håret (högst till pannan) om toppen annars hamnar ovanför bilden', () => {
    const t = { tx: 0.5, ty: 0.5, width: 0.6, ref: 'bottom' as const };
    const r = restOnCrown(t, box, { x: 0.5, y: 0.2 });
    expect(r.ty).toBeGreaterThan(0.2 + HAT_SINK * 0.45);
    expect(r.ty).toBeLessThanOrEqual(0.5);
  });

  it('placeOnFace och fitToFace lägger hatten på hjässan', () => {
    const hair = hairOnOval('baron-fredrik', BARON);
    const crown = crownOf(hair, BARON);
    // En låg hatt ryms ovanför frisyren: underkanten på hjässan, inte på pannan.
    const low = { x0: 0.1, y0: 0.7, x1: 0.9, y1: 0.9 };
    const onHair = placeOnFace('hog-hatt', 'k', low, A, { crown });
    const bare = placeOnFace('hog-hatt', 'k', low);
    if (!onHair || !bare) throw new Error('saknas');
    expect(onHair.y).toBeLessThan(bare.y);
    expect(onHair.x).toBeCloseTo(crown.x);
    const fitted = fitToFace(onHair, face(0.45), { x0: 0, y0: 0, x1: 1, y1: 1 }, A, { unbounded: true, crown: { x: 0.5, y: 0.3 } });
    expect(fitted?.x).toBeCloseTo(0.5);
  });
});

describe('frisyrernas filer och lager', () => {
  it('nycklas efter karaktärens id; platshållare när bilden saknas', () => {
    expect(hairId('baron-fredrik')).toBe('hair/baron-fredrik');
    expect(isHairId('hair/baron-fredrik')).toBe(true);
    expect(isHairId('hog-hatt')).toBe(false);
    expect(hairFile('hair/finns-inte')).toBe('hair/placeholder.svg');
    expect(hairAnchors('finns-inte')).toEqual(DEFAULT_HAIR_ANCHORS);
    expect(stickerUrl('hair/finns-inte')).toMatch(/hair\/placeholder\.svg$/);
    expect(stickerFallbackUrl('hair/baron-fredrik')).toMatch(/hair\/placeholder\.svg$/);
  });

  it('varje spelbar karaktär har ankare (Vizors eller standard) och ett giltigt id', () => {
    for (const c of silvervik.characters) {
      const a = hairAnchors(c.id);
      expect(a.faceWidth, c.id).toBeGreaterThan(0);
      expect(a.crown.y, c.id).toBeLessThan(a.forehead.y);
      expect(hairFile(hairId(c.id)), c.id).toMatch(/^hair\/[a-z0-9-]+\.(png|svg)$/);
    }
  });

  it('ritordningen: frisyren först (under kännetecknen), annars oförändrad', () => {
    const list = [{ id: 'hog-hatt' }, { id: 'mustasch' }, { id: 'hair/baron-fredrik' }];
    expect(hairFirst(list).map((p) => p.id)).toEqual(['hair/baron-fredrik', 'hog-hatt', 'mustasch']);
    expect(list[0]?.id).toBe('hog-hatt');
  });
});

describe('beskärning för frisyrens luft (V2)', () => {
  it('stående källa: bara nederkanten tas bort', () => {
    const c = portraitCrop(1080, 1920, A);
    expect(c.sy).toBe(0);
    expect(c.sw).toBe(1080);
    expect(c.sh).toBeCloseTo(1440);
  });

  it('liggande källa: mittbeskärs i sidled', () => {
    const c = portraitCrop(1920, 1080, A);
    expect(c.sy).toBe(0);
    expect(c.sh).toBe(1080);
    expect(c.sx).toBeCloseTo((1920 - 810) / 2);
  });

  it('huvudramen lämnar minst 22 % av fotots höjd ovanför hårfästet', () => {
    expect(ovalHairline().y / A).toBeGreaterThanOrEqual(0.22);
  });
});
