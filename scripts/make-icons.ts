// npm run icons – ritar PWA-ikonerna (PNG) ur public/icon.svg med Playwrights Chromium.
// any: ikonen som den är; maskable och apple-touch: hel kvällsbakgrund utan rundade hörn och motivet inom
// den säkra zonen (80 %), eftersom plattformen själv beskär. Kör om när icon.svg ändras; PNG:erna checkas in.
// PW_CHROMIUM kan peka på en lokal Chromium (som i playwright.config.ts).
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const root = join(import.meta.dirname, '..');
const svg = readFileSync(join(root, 'public', 'icon.svg'), 'utf8');
const BG = '#100E0C'; // --nm-bg (manifestets färger är literala)
const out = join(root, 'public', 'icons');

const ICONS = [
  { file: 'icon-192.png', size: 192, inset: 1 },
  { file: 'icon-512.png', size: 512, inset: 1 },
  { file: 'maskable-512.png', size: 512, inset: 0.8 },
  { file: 'apple-touch-icon.png', size: 180, inset: 0.86 },
];

mkdirSync(out, { recursive: true });
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage();
for (const icon of ICONS) {
  const px = Math.round(icon.size * icon.inset);
  const bleed = icon.inset < 1;
  // Utfallande ikoner: rundade hörnet tas bort så att bakgrunden fyller hela rutan.
  const motif = (bleed ? svg.replace(/ rx="\d+"/, '') : svg).replace('<svg ', `<svg width="${px}" height="${px}" `);
  await page.setViewportSize({ width: icon.size, height: icon.size });
  await page.setContent(
    `<html><body style="margin:0;display:grid;place-items:center;width:${icon.size}px;height:${icon.size}px;background:${bleed ? BG : 'transparent'}">${motif}</body></html>`,
  );
  await page.screenshot({ path: join(out, icon.file), omitBackground: !bleed });
  console.log(`  ${icon.file} (${icon.size} px)`);
}
await browser.close();
