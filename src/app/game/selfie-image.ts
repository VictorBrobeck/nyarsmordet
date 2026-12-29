// Bildhantering för selfien i webbläsaren: foto från kameran eller en fil, beskuret till en kvadrat, och den
// färdiga bilden med märken som komprimerad JPEG (max 512 px, cirka 60 kB) för uppladdning.
import { SELFIE_MAX_CHARS } from '../../net/transport';
import { stickerFallbackUrl, stickerUrl } from '../../theme/stickers';
import { centerSquare, type Placed } from './selfie-geometry';

export const SELFIE_SIZE = 512;
/** Cirka 60 kB JPEG som base64-data-URL. */
export const SELFIE_TARGET_CHARS = 82_000;
const QUALITIES = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35];

function canvas(size = SELFIE_SIZE): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas saknas');
  return { c, ctx };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Bilden gick inte att läsa: ${src.slice(0, 40)}`));
    img.src = src;
  });
}

async function loadSticker(id: string): Promise<HTMLImageElement> {
  try {
    return await loadImage(stickerUrl(id));
  } catch (e) {
    const fb = stickerFallbackUrl(id);
    if (!fb) throw e;
    return loadImage(fb);
  }
}

/** Selfien spegelvänds som i förhandsvisningen, så att den ser ut som i en spegel. */
export function photoFromVideo(video: HTMLVideoElement): string {
  const { c, ctx } = canvas();
  const { sx, sy, side } = centerSquare(video.videoWidth, video.videoHeight);
  ctx.translate(SELFIE_SIZE, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, sx, sy, side, side, 0, 0, SELFIE_SIZE, SELFIE_SIZE);
  return c.toDataURL('image/jpeg', 0.9);
}

export async function photoFromFile(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const { c, ctx } = canvas();
    const { sx, sy, side } = centerSquare(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, SELFIE_SIZE, SELFIE_SIZE);
    return c.toDataURL('image/jpeg', 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Ritar märkena på fotot och komprimerar tills bilden ryms. Kastar om den inte går att få liten nog. */
export async function composeSelfie(photo: string, placed: readonly Placed[]): Promise<string> {
  const { c, ctx } = canvas();
  ctx.drawImage(await loadImage(photo), 0, 0, SELFIE_SIZE, SELFIE_SIZE);
  for (const p of placed) {
    const img = await loadSticker(p.id);
    const w = p.w * SELFIE_SIZE;
    ctx.save();
    ctx.translate(p.x * SELFIE_SIZE, p.y * SELFIE_SIZE);
    ctx.rotate((p.rot * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -w / 2, w, w);
    ctx.restore();
  }
  let out = '';
  for (const q of QUALITIES) {
    out = c.toDataURL('image/jpeg', q);
    if (out.length <= SELFIE_TARGET_CHARS) return out;
  }
  if (out.length <= SELFIE_MAX_CHARS) return out;
  throw new Error('Selfien blev för stor');
}
