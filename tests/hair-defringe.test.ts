// Grönkanten på frisyrerna (scripts/hair-defringe.mjs, körs av sync:design efter nedskalningen): PNG-rundtur,
// 1 px alpha-erodering av grönstickiga kantpixlar och despill av halvgenomskinliga grönstickiga pixlar.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeRgba, defringe, defringePng, encodeRgba, type RgbaImage } from '../scripts/hair-defringe.mjs';
import manifest from '../src/theme/hair.manifest.json';

const px = (img: RgbaImage, x: number, y: number) => [...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];

/** 5 × 5: genomskinlig ram, mörkt hår inuti, grön kantpixel (1,2) och halvgenomskinlig grönstickig mitt (2,2). */
function sample(): RgbaImage {
  const width = 5;
  const height = 5;
  const data = Buffer.alloc(width * height * 4);
  for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) data.set([20, 20, 20, 255], (y * width + x) * 4);
  data.set([10, 90, 10, 255], (2 * width + 1) * 4);
  data.set([30, 80, 40, 200], (2 * width + 2) * 4);
  return { width, height, data };
}

describe('frisyrernas grönkant', () => {
  it('PNG-rundtur ger samma pixlar', () => {
    const img = sample();
    const back = decodeRgba(encodeRgba(img));
    expect(back?.width).toBe(5);
    expect(back?.data.equals(img.data)).toBe(true);
  });

  it('eroderar grönstickiga kantpixlar och avfärgar halvgenomskinliga, utan att röra originalet', () => {
    const img = sample();
    const before = Buffer.from(img.data);
    const { image, eroded, despilled } = defringe(img);
    expect(eroded).toBe(1);
    expect(despilled).toBe(1);
    expect(px(image, 1, 2)[3]).toBe(0);
    expect(px(image, 2, 2)).toEqual([30, 40, 40, 200]);
    expect(px(image, 3, 2)).toEqual([20, 20, 20, 255]);
    expect(img.data.equals(before)).toBe(true);
  });

  it('lämnar annat än 8 bitar RGBA orört', () => {
    expect(defringePng(Buffer.from('inte en png'))).toBeNull();
  });

  // 1 px erodering: en enstaka grön pixel i andra lagret får ligga kvar (förr 11–72 per bild).
  it('de synkade frisyrerna i public/hair har nästan ingen grön kant kvar', () => {
    for (const { file } of Object.values(manifest)) {
      const img = decodeRgba(readFileSync(`public/${file}`));
      expect(img, file).not.toBeNull();
      expect(defringe(img as RgbaImage).eroded, file).toBeLessThanOrEqual(5);
    }
  });
});
