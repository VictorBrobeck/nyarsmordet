#!/usr/bin/env node
// Synkar Vizors stilpaket (design/) in i appen. Kör om när design/ uppdateras.
//   design/tokens.css                     -> src/theme/tokens.css
//   design/fonts/*.ttf                    -> src/theme/fonts/
//   design/stickers-png/<id>.png          -> public/stickers/<id>.png   (kännetecken, gäller)
//   design/stickers/<id>.svg              -> public/stickers/<id>.svg   (reserv)
//   design/stickers-png/extra/extra-*.png -> public/stickers/extra/     (extra-dekor, aldrig kännetecken)
//   design/hair/<characterId>.png         -> public/hair/<characterId>.png (frisyrlagret, nedskalat till 512 px)
//   design/hair/anchors.json              -> src/theme/hair.manifest.json (ankare per karaktärs-id; se hair.ts)
//   + src/theme/stickers.manifest.json: { traits: [...], extras: [...] }. Id = filnamn, färg = --kt-<id> ur
//     tokens.css, etikett/kategori/ankare/bredd ur tabellerna i design/stilguide.md. Inget är hårdkodat.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { defringePng } from './hair-defringe.mjs';

const root = new URL('..', import.meta.url).pathname;
const designDir = join(root, 'design');
const themeDir = join(root, 'src', 'theme');
const fontsOut = join(themeDir, 'fonts');
const stickersOut = join(root, 'public', 'stickers');
const extrasOut = join(stickersOut, 'extra');
const pngDir = join(designDir, 'stickers-png');
const pngExtraDir = join(pngDir, 'extra');
const svgDir = join(designDir, 'stickers');

for (const dir of [themeDir, fontsOut, stickersOut, extrasOut]) mkdirSync(dir, { recursive: true });

const tokensSrc = join(designDir, 'tokens.css');
const tokens = readFileSync(tokensSrc, 'utf8');
copyFileSync(tokensSrc, join(themeDir, 'tokens.css'));

for (const font of readdirSync(join(designDir, 'fonts')).filter((f) => /\.(ttf|otf|woff2?)$/i.test(f))) {
  copyFileSync(join(designDir, 'fonts', font), join(fontsOut, font));
}

const list = (dir, ext) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(ext)).sort() : []);
const isExtra = (id) => id.startsWith('extra-');

// Kännetecken: PNG gäller, SVG är reserv. Ett id som bara finns som SVG används ändå (med varning).
const pngIds = list(pngDir, '.png').map((f) => basename(f, '.png')).filter((id) => !isExtra(id));
const svgIds = list(svgDir, '.svg').map((f) => basename(f, '.svg')).filter((id) => !isExtra(id));
const traitIds = [...new Set([...pngIds, ...svgIds])].sort();
const extraIds = list(pngExtraDir, '.png').map((f) => basename(f, '.png')).filter(isExtra);

/** Kopierar filerna och tar bort inaktuella bilder i målmappen. */
function syncFiles(outDir, files) {
  const names = files.map((f) => basename(f));
  for (const stale of readdirSync(outDir).filter((f) => /\.(png|svg)$/.test(f) && !names.includes(f))) {
    rmSync(join(outDir, stale));
  }
  for (const f of files) copyFileSync(f, join(outDir, basename(f)));
}
syncFiles(stickersOut, [...pngIds.map((id) => join(pngDir, `${id}.png`)), ...svgIds.map((id) => join(svgDir, `${id}.svg`))]);
syncFiles(extrasOut, extraIds.map((id) => join(pngExtraDir, `${id}.png`)));

/** --kt-<id>: <color>; ur tokens.css */
const tokenColors = new Map();
for (const m of tokens.matchAll(/--kt-([a-z0-9-]+)\s*:\s*([^;]+);/g)) tokenColors.set(m[1], m[2].trim());

/** Rader i stilguidens märkestabeller: | `id` | sv | en | kategori | ankare. Bredd NN % | ... */
const guidePath = join(designDir, 'stilguide.md');
const guideRows = new Map();
if (existsSync(guidePath)) {
  for (const line of readFileSync(guidePath, 'utf8').split('\n')) {
    const m = line.match(/^\|\s*`([a-z0-9-]+)`\s*\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|/);
    if (!m) continue;
    const width = m[5].match(/Bredd\s+(\d+)\s*%/);
    guideRows.set(m[1], {
      label: { sv: m[2].trim(), en: m[3].trim() },
      category: m[4].trim(),
      anchorText: m[5].trim(),
      widthPct: width ? Number(width[1]) : null,
    });
  }
}

/** Ankarpunkt (andel av selfiens bredd/höjd) ur stilguidens ankartext, annars kategorin. */
function anchorFor(id, row) {
  const cat = row?.category ?? guessCategory(id);
  const text = row?.anchorText ?? '';
  const at = (x, y) => ({ category: cat, x, y });
  if (/mungipan/i.test(text)) return at(0.62, 0.64);
  if (/hörn/i.test(text)) return at(0.76, 0.84);
  if (/nedre kanten/i.test(text)) return at(0.72, 0.86);
  if (/hakan|halsen/i.test(text)) return at(0.5, 0.82);
  if (/hjässan/i.test(text)) return at(0.5, 0.14);
  if (/ögonen/i.test(text)) return at(0.5, 0.4);
  if (/näsa|överläpp/i.test(text)) return at(0.5, 0.56);
  if (/munnen/i.test(text)) return at(0.5, 0.63);
  switch (cat) {
    case 'huvud': return at(0.5, 0.14);
    case 'ögon': return at(0.5, 0.4);
    case 'mun': return at(0.5, 0.63);
    case 'accessoar': return at(0.5, 0.82);
    case 'skylt': return at(0.72, 0.86);
    default: return at(0.5, 0.5);
  }
}
function guessCategory(id) {
  const bare = id.replace(/^extra-/, '');
  if (/^skylt|klappa/.test(bare)) return 'skylt';
  if (/lappar|mustasch|pipa|cigarr/.test(bare)) return 'mun';
  if (/glasogon|mask/.test(bare)) return 'ögon';
  if (/hatt/.test(bare)) return 'huvud';
  if (/fluga/.test(bare)) return 'accessoar';
  return 'övrigt';
}

const warnings = [];
function entry(id, file, fallback) {
  const row = guideRows.get(id);
  const colorValue = tokenColors.get(id) ?? null;
  if (!colorValue) warnings.push(`${id} saknar --kt-${id} i tokens.css`);
  if (!row) warnings.push(`${id} saknas i stilguidens tabell (ankare gissat)`);
  const anchor = anchorFor(id, row);
  return {
    id,
    file,
    ...(fallback ? { fallback } : {}),
    color: `--kt-${id}`,
    colorValue,
    label: row?.label ?? null,
    category: anchor.category,
    anchor: { x: anchor.x, y: anchor.y },
    widthPct: row?.widthPct ?? 45,
  };
}

// Märkesraden följer stilguidens tabellordning; id:n som saknas i tabellen hamnar sist i bokstavsordning.
const guideOrder = [...guideRows.keys()];
const byGuide = (a, b) => {
  const ia = guideOrder.indexOf(a);
  const ib = guideOrder.indexOf(b);
  return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib) || a.localeCompare(b);
};
traitIds.sort(byGuide);
extraIds.sort(byGuide);

const traits = traitIds.map((id) => {
  const hasPng = pngIds.includes(id);
  const hasSvg = svgIds.includes(id);
  if (!hasPng) warnings.push(`${id} saknar PNG, SVG-reserven används`);
  return entry(id, hasPng ? `stickers/${id}.png` : `stickers/${id}.svg`, hasPng && hasSvg ? `stickers/${id}.svg` : undefined);
});
const extras = extraIds.map((id) => entry(id, `stickers/extra/${id}.png`));
for (const id of tokenColors.keys()) {
  if (!traitIds.includes(id) && !extraIds.includes(id)) warnings.push(`--kt-${id} finns i tokens.css men ingen fil`);
}

writeFileSync(join(themeDir, 'stickers.manifest.json'), JSON.stringify({ traits, extras }, null, 2) + '\n');

// Frisyrer (1c): Vizors design/hair/<characterId>.png (1024 × 1024, ca 1 MB) skalas ned till HAIR_PX med sips
// (macOS) eller ImageMagick. Finns inget verktyg kopieras bilden som den är, utom när en nyare nedskalad bild
// redan ligger i public/hair/ (incheckad). Ankarna är normaliserade och gäller i alla storlekar.
const HAIR_PX = 512;
const hairDir = join(designDir, 'hair');
const hairOut = join(root, 'public', 'hair');
mkdirSync(hairOut, { recursive: true });
const hairIds = list(hairDir, '.png').map((f) => basename(f, '.png'));
const hairAnchorsPath = join(hairDir, 'anchors.json');
const hairAnchors = existsSync(hairAnchorsPath) ? JSON.parse(readFileSync(hairAnchorsPath, 'utf8')) : {};
const tryRun = (cmd, args) => spawnSync(cmd, args, { stdio: 'ignore' }).status === 0;
function resizePng(src, dst) {
  if (tryRun('sips', ['-Z', String(HAIR_PX), src, '--out', dst])) return;
  if (tryRun('magick', [src, '-resize', `${HAIR_PX}x${HAIR_PX}`, '-strip', dst])) return;
  if (tryRun('convert', [src, '-resize', `${HAIR_PX}x${HAIR_PX}`, '-strip', dst])) return;
  warnings.push(`hair/${basename(src)}: inget verktyg för nedskalning (sips/ImageMagick), kopierad i full storlek`);
  copyFileSync(src, dst);
}
/** Nedskalning och grönkantsrensning (hair-defringe.mjs), bara när källan är nyare än public/hair/. */
function shrinkPng(src, dst) {
  if (existsSync(dst) && statSync(dst).mtimeMs >= statSync(src).mtimeMs) return;
  resizePng(src, dst);
  const clean = defringePng(readFileSync(dst));
  if (clean) writeFileSync(dst, clean.png);
  else warnings.push(`hair/${basename(src)}: inte 8 bitar RGBA, grönkanten rensades inte`);
}
for (const stale of readdirSync(hairOut).filter((f) => f.endsWith('.png') && !hairIds.includes(basename(f, '.png')))) {
  rmSync(join(hairOut, stale));
}
const point = (v) => (v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x, y: v.y } : null);
const hairManifest = {};
for (const id of hairIds) {
  shrinkPng(join(hairDir, `${id}.png`), join(hairOut, `${id}.png`));
  const a = hairAnchors[id];
  const forehead = point(a?.forehead);
  const crown = point(a?.crown);
  const ok = forehead && crown && Number.isFinite(a?.faceWidth) && a.faceWidth > 0;
  if (!ok) warnings.push(`hair/${id}.png saknar giltiga ankare i design/hair/anchors.json (standardankare används)`);
  hairManifest[id] = {
    file: `hair/${id}.png`,
    forehead: ok ? forehead : { x: 0.5, y: 0.42 },
    crown: ok ? crown : { x: 0.5, y: 0.08 },
    faceWidth: ok ? a.faceWidth : 0.45,
    style: a?.style_sv && a?.style_en ? { sv: a.style_sv, en: a.style_en } : null,
    color: a?.hairColor_sv && a?.hairColor_en ? { sv: a.hairColor_sv, en: a.hairColor_en } : null,
  };
}
const hairMissing = Object.keys(hairAnchors).filter((id) => !hairIds.includes(id));
if (hairMissing.length > 0) warnings.push(`design/hair/: ${hairMissing.length} frisyrer i anchors.json saknar PNG (platshållare används): ${hairMissing.join(', ')}`);
writeFileSync(join(themeDir, 'hair.manifest.json'), JSON.stringify(hairManifest, null, 2) + '\n');
console.log(
  `sync:design: ${traits.length} kännetecken (${pngIds.length} PNG), ${extras.length} extra, ${hairIds.length} frisyrer, ${tokenColors.size} signaturfärger, typsnitt kopierade.`,
);
for (const w of warnings) console.warn(`  varning: ${w}`);

// Ansiktsigenkänning för selfien (lokalt, ingen CDN): MediaPipes wasm ur node_modules och Face Landmarker-modellen
// ur vendor/mediapipe/ till public/mediapipe/ (inte incheckat). Laddas lazy först i selfiekameran.
const mpOut = join(root, 'public', 'mediapipe');
const mpWasm = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const mpModel = join(root, 'vendor', 'mediapipe', 'face_landmarker.task');
if (existsSync(mpWasm) && existsSync(mpModel)) {
  mkdirSync(mpOut, { recursive: true });
  for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) copyFileSync(join(mpWasm, f), join(mpOut, f));
  copyFileSync(mpModel, join(mpOut, 'face_landmarker.task'));
} else {
  console.warn('  varning: MediaPipe saknas (npm install / vendor/mediapipe) – selfien använder bara ankarläget');
}
