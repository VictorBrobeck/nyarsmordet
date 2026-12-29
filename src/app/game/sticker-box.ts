// Det synliga innehållet i ett märkes PNG (alfa > 16), mätt en gång per märke i webbläsaren och cachat.
// Gör att ankarvärdena i sticker-anchors.ts gäller märket och inte bildens genomskinliga kant.
import { stickerUrl } from '../../theme/stickers';
import type { ContentBox } from './sticker-anchors';

const SAMPLE = 128;
const ALPHA_MIN = 16;
const cache = new Map<string, Promise<ContentBox | undefined>>();

function measure(img: HTMLImageElement): ContentBox | undefined {
  const c = document.createElement('canvas');
  c.width = SAMPLE;
  c.height = SAMPLE;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return undefined;
  ctx.drawImage(img, 0, 0, SAMPLE, SAMPLE);
  const d = ctx.getImageData(0, 0, SAMPLE, SAMPLE).data;
  let x0 = SAMPLE;
  let y0 = SAMPLE;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < SAMPLE; y++) {
    for (let x = 0; x < SAMPLE; x++) {
      if ((d[(y * SAMPLE + x) * 4 + 3] ?? 0) <= ALPHA_MIN) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  return x1 < 0 ? undefined : { x0: x0 / SAMPLE, y0: y0 / SAMPLE, x1: (x1 + 1) / SAMPLE, y1: (y1 + 1) / SAMPLE };
}

/** Innehållsrutan, eller undefined om bilden inte gick att läsa (då räknas hela bilden). */
export function stickerBox(id: string): Promise<ContentBox | undefined> {
  let p = cache.get(id);
  if (!p) {
    p = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = stickerUrl(id);
    })
      .then(measure)
      .catch(() => undefined);
    cache.set(id, p);
  }
  return p;
}
