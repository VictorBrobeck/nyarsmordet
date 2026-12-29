#!/usr/bin/env node
// Synkar Vizors stilpaket (design/) in i appen. Kör om när design/ uppdateras.
//   design/tokens.css        -> src/theme/tokens.css
//   design/fonts/*.ttf       -> src/theme/fonts/
//   design/stickers/*.svg    -> public/stickers/ (inaktuella filer tas bort)
//   + src/theme/stickers.manifest.json: id = filnamn, färg = --kt-<id> ur tokens.css,
//     etikett/kategori/bredd ur tabellen i design/stilguide.md om den finns.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const designDir = join(root, 'design');
const themeDir = join(root, 'src', 'theme');
const fontsOut = join(themeDir, 'fonts');
const stickersOut = join(root, 'public', 'stickers');

for (const dir of [themeDir, fontsOut, stickersOut]) mkdirSync(dir, { recursive: true });

const tokensSrc = join(designDir, 'tokens.css');
const tokens = readFileSync(tokensSrc, 'utf8');
copyFileSync(tokensSrc, join(themeDir, 'tokens.css'));

for (const font of readdirSync(join(designDir, 'fonts')).filter((f) => /\.(ttf|otf|woff2?)$/i.test(f))) {
  copyFileSync(join(designDir, 'fonts', font), join(fontsOut, font));
}

const svgs = readdirSync(join(designDir, 'stickers')).filter((f) => f.endsWith('.svg')).sort();
const ids = svgs.map((f) => basename(f, '.svg'));
for (const stale of readdirSync(stickersOut).filter((f) => f.endsWith('.svg') && !svgs.includes(f))) {
  rmSync(join(stickersOut, stale));
}
for (const f of svgs) copyFileSync(join(designDir, 'stickers', f), join(stickersOut, f));

/** --kt-<id>: <color>; ur tokens.css */
const tokenColors = new Map();
for (const m of tokens.matchAll(/--kt-([a-z0-9-]+)\s*:\s*([^;]+);/g)) tokenColors.set(m[1], m[2].trim());

/** Rader i stilguidens märkestabell: | `id` | sv | en | kategori | ankare. Bredd NN % | ... */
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

/** Ankarpunkt (andel av selfiens bredd/höjd) per kategori; okända id:n gissas på namnet. */
function anchorFor(id, row) {
  const cat = row?.category ?? guessCategory(id);
  const text = row?.anchorText ?? '';
  if (/mungipan/i.test(text)) return { category: cat, x: 0.62, y: 0.62 };
  switch (cat) {
    case 'huvud': return { category: cat, x: 0.5, y: 0.16 };
    case 'ögon': return { category: cat, x: 0.5, y: 0.4 };
    case 'mun': return { category: cat, x: 0.5, y: 0.6 };
    case 'accessoar': return { category: cat, x: 0.5, y: 0.8 };
    case 'skylt': return /hörn/i.test(text) ? { category: cat, x: 0.78, y: 0.86 } : { category: cat, x: 0.74, y: 0.82 };
    default: return { category: cat, x: 0.5, y: 0.5 };
  }
}
function guessCategory(id) {
  if (/^skylt|klappa/.test(id)) return 'skylt';
  if (/lappar|mustasch|pipa|cigarr/.test(id)) return 'mun';
  if (/glasogon|mask/.test(id)) return 'ögon';
  if (/hatt/.test(id)) return 'huvud';
  if (/fluga/.test(id)) return 'accessoar';
  return 'övrigt';
}

const warnings = [];
const manifest = ids.map((id) => {
  const row = guideRows.get(id);
  const color = tokenColors.get(id) ?? null;
  if (!color) warnings.push(`sticker ${id} saknar --kt-${id} i tokens.css`);
  if (!row) warnings.push(`sticker ${id} saknas i stilguidens tabell (ankare gissat)`);
  const anchor = anchorFor(id, row);
  return {
    id,
    file: `stickers/${id}.svg`,
    colorVar: `--kt-${id}`,
    color,
    label: row?.label ?? null,
    category: anchor.category,
    anchor: { x: anchor.x, y: anchor.y },
    widthPct: row?.widthPct ?? 45,
  };
});
for (const id of tokenColors.keys()) if (!ids.includes(id)) warnings.push(`--kt-${id} finns i tokens.css men ingen ${id}.svg`);

writeFileSync(join(themeDir, 'stickers.manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`sync:design: ${ids.length} klistermärken, ${tokenColors.size} signaturfärger, typsnitt kopierade.`);
for (const w of warnings) console.warn(`  varning: ${w}`);
