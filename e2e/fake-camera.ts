/// <reference lib="dom" />
// Låtsaskamera med ett ansikte: getUserMedia ersätts med en canvasström som ritar e2e/fixtures/face.jpg
// som en stående mobilkamera (720 × 960) med ansiktet ungefär i huvudramen.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

const FACE = `data:image/jpeg;base64,${readFileSync(new URL('./fixtures/face.jpg', import.meta.url)).toString('base64')}`;

export async function useFaceCamera(page: Page): Promise<void> {
  await page.addInitScript((src: string) => {
    const img = new Image();
    img.src = src;
    const c = document.createElement('canvas');
    c.width = 720;
    c.height = 960;
    const ctx = c.getContext('2d') as CanvasRenderingContext2D;
    // Ansiktets mitt i bilden (820 × 1024) ≈ (400, 205), bredd ≈ 250 px → mitt (360, 442), bredd ≈ 420 px.
    const draw = () => {
      ctx.fillStyle = '#7a3b30';
      ctx.fillRect(0, 0, c.width, c.height);
      if (img.complete) {
        const s = 1.68;
        const y0 = 442 - 205 * s;
        ctx.drawImage(img, 360 - 400 * s, y0, img.width * s, img.height * s);
        // Bilden räcker inte upp till kanten: sträck ut översta raden (gardinen) uppåt.
        ctx.drawImage(img, 0, 0, img.width, 4, 360 - 400 * s, 0, img.width * s, y0 + 1);
      }
    };
    // setInterval i stället för requestAnimationFrame: värdfliken ligger ibland i bakgrunden.
    setInterval(draw, 66);
    img.onload = draw;
    // En ny ström per anrop: appen stoppar spåren när kameravyn stängs (och StrictMode monterar två gånger).
    const capture = () => (c as HTMLCanvasElement & { captureStream(fps: number): MediaStream }).captureStream(15);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => capture(), enumerateDevices: async () => [] },
    });
  }, FACE);
}
