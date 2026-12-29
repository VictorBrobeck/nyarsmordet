// Validerar en världsfil mot schemat och motorns semantiska krav.
//   npm run validate:world -- docs/world/world.json
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateWorld } from '../src/engine/world-validate';

const path = process.argv.slice(2).find((a) => !a.startsWith('-')) ?? 'src/worlds/silvervik.json';
if (!existsSync(path)) {
  console.error(`Hittar inte ${path}`);
  process.exit(1);
}

let data: unknown;
try {
  data = JSON.parse(readFileSync(path, 'utf8'));
} catch (e) {
  console.error(`${path} är inte giltig JSON: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}

// Giltiga kännetecken = manifestets traits (extra-märken räknas aldrig). Kör npm run sync:design först.
const manifestPath = join(import.meta.dirname, '..', 'src', 'theme', 'stickers.manifest.json');
const stickers = existsSync(manifestPath)
  ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as { traits: { id: string }[] }).traits.map((s) => s.id)
  : undefined;
const res = validateWorld(data, stickers);

for (const w of res.warnings) console.warn(`varning: ${w}`);
for (const e of res.errors) console.error(`fel: ${e}`);
if (!res.ok) {
  console.error(`${path}: ogiltig (${res.errors.length} fel)`);
  process.exit(1);
}
console.log(`${path}: giltig, ${res.maxPlayers} spelare max${res.warnings.length ? `, ${res.warnings.length} varningar` : ''}.`);
