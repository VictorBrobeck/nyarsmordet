// Kör generatorn mot en världsfil och skriver ut fallet: roller, alla rader renderade, lösarens resultat.
//   npm run generate -- --world src/worlds/silvervik.json --players 14 --seed 7 [--lang en] [--difficulty easy|medium] [--player-view]
// --player-view skriver bara det varje spelare ser (roll och egna 10 rader), ingen lösning.
// OBS: utskriften innehåller lösningen och vilka rader som är falska. Visa den inte för spelarna.
import { readFileSync } from 'node:fs';
import { checkCase, contextFor, solveVisible } from '../src/engine/checks';
import { DEFAULT_CONFIG, generateCase } from '../src/engine/generator';
import { renderObservation } from '../src/engine/lines';
import { buildWorldIndex, type Lang, type World } from '../src/engine/world';
import { validateWorld } from '../src/engine/world-validate';

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const worldPath = arg('world', 'src/worlds/silvervik.json') as string;
const players = Number(arg('players', '8'));
const seed = arg('seed', '1') as string;
const lang = (arg('lang', 'sv') === 'en' ? 'en' : 'sv') as Lang;

const data: unknown = JSON.parse(readFileSync(worldPath, 'utf8'));
const validation = validateWorld(data);
if (!validation.ok) {
  console.error(`Världen är ogiltig:\n  ${validation.errors.join('\n  ')}`);
  process.exit(1);
}
const idx = buildWorldIndex(data as World);
const difficulty = arg('difficulty', 'medium') === 'easy' ? 'easy' : 'medium';
const c = generateCase(idx, { players, seed, difficulty });
const lc = contextFor(idx, c);
const name = (id: string) => idx.characters.get(id)?.name[lang] ?? id;
const t = (m: number) => idx.clock.toClock(m);
const room = (id: string) => idx.rooms.get(id)?.name[lang] ?? id;
const sv = lang === 'sv';

if (process.argv.includes('--player-view')) {
  for (const m of c.cast) {
    const role = m.role === 'murderer' ? (sv ? 'mördare' : 'murderer') : m.role === 'accomplice' ? (sv ? 'medhjälpare' : 'accomplice') : sv ? 'oskyldig' : 'innocent';
    console.log(`## ${name(m.charId)} (${role})`);
    for (const o of c.observations.filter((x) => x.ownerId === m.charId)) {
      const own = c.meta[o.id]?.isFalse && m.role !== 'innocent' ? (sv ? ' [falsk]' : ' [false]') : '';
      console.log(`   - ${renderObservation(o, lc, lang)}${own}`);
    }
    console.log('');
  }
  process.exit(0);
}

console.log(`# ${idx.world.meta.title[lang]} – ${players} ${sv ? 'spelare' : 'players'}, seed ${seed} (${c.attempts} ${sv ? 'försök' : 'attempts'})\n`);
console.log(`${sv ? 'Offer' : 'Victim'}: ${idx.world.victims.find((v) => v.id === c.victimId)?.name[lang]}`);
console.log(`${sv ? 'Mördare' : 'Murderer'}: ${name(c.solution.murdererId)}`);
if (c.solution.accompliceId) console.log(`${sv ? 'Medhjälpare' : 'Accomplice'}: ${name(c.solution.accompliceId)}`);
console.log(`${sv ? 'Vapen' : 'Weapon'}: ${idx.weapons.get(c.solution.weaponId)?.name[lang]} (${room(c.weaponRoom)})`);
console.log(`${sv ? 'Mordrum' : 'Murder room'}: ${room(c.solution.murderRoom)}, ${sv ? 'kl.' : 'at'} ${t(c.solution.murderMinute)}`);
console.log(`${sv ? 'Härlett fönster' : 'Derived window'}: ${t(c.solution.window.from)}–${t(c.solution.window.to)}`);
console.log(`${sv ? 'Utan alibi' : 'No alibi'}: ${c.noAlibi.map(name).join(', ')}\n`);

for (const m of c.cast) {
  const role = m.role === 'murderer' ? (sv ? 'MÖRDARE' : 'MURDERER') : m.role === 'accomplice' ? (sv ? 'MEDHJÄLPARE' : 'ACCOMPLICE') : '';
  const skew = m.clockSkew ? ` (${sv ? 'klockan går fel' : 'clock off'} ${m.clockSkew > 0 ? '+' : ''}${m.clockSkew})` : '';
  console.log(`## ${name(m.charId)} ${role}${skew}`);
  const sus = (c.suspicions[m.charId] ?? []).map(name).join(', ');
  console.log(`   ${sv ? 'Startmisstankar' : 'Initial suspicions'}: ${sus}`);
  for (const o of c.observations.filter((x) => x.ownerId === m.charId)) {
    const meta = c.meta[o.id];
    const tag = meta?.isFalse ? (sv ? ' [FALSK]' : ' [FALSE]') : meta?.clue ? ` [${meta.clue}]` : '';
    console.log(`   - ${renderObservation(o, lc, lang)}${tag}`);
  }
  console.log('');
}

const full = solveVisible(c, lc, DEFAULT_CONFIG);
console.log(`${sv ? 'Lösaren' : 'Solver'}: ${full.solved ? 'OK' : full.reason}`);
if (full.outcome) {
  const o = full.outcome;
  console.log(`  ${name(o.murdererId)}, ${room(o.murderRoom)}, ${idx.weapons.get(o.weaponId)?.name[lang]}, ${t(o.window.from)}–${t(o.window.to)}`);
}
console.log(`  ${sv ? 'Avslöjade lögner' : 'Exposed lies'}: ${full.refuted.length}`);
const report = checkCase(idx, c, DEFAULT_CONFIG);
console.log(`${sv ? 'Kontroller före start' : 'Pre-start checks'}: ${report.ok ? 'OK' : report.failures.join('; ')}`);
