// Simulerar spel enligt reglerna från 30 dec och skriver docs/SIMULATION.md:
// alltid 5 omgångar, 5 iakttagelser per spelare, bara häktning i omgång 1–5 och en obligatorisk slutröstning
// (flest röster döms, lika = mördaren vinner).
//   npm run simulate [-- --cases 40 --plays 5 --players 4,8,12,16]
// Silvervik simuleras på varje svårighetsnivå, testvärlden på medel.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import placeholder from '../src/worlds/placeholder.json';
import silvervik from '../src/worlds/silvervik.json';
import { Rng } from '../src/engine/core';
import { DEFAULT_CONFIG, generateCase } from '../src/engine/generator';
import { playFinal, sixOfTenRate } from '../src/engine/playtest';
import { DIFFICULTIES, type Difficulty } from '../src/engine/types';
import { ROUNDS } from '../src/game/types';
import { buildWorldIndex, MIN_PLAYERS, type World } from '../src/engine/world';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const CASES = Number(arg('cases') ?? 40);
const PLAYS = Number(arg('plays') ?? 5);
const ONLY = arg('players')?.split(',').map(Number);

const DIFF_NAME: Record<Difficulty, string> = { easy: 'Lätt', medium: 'Medel' };

interface Row {
  players: number;
  games: number;
  /** Andel spel där lösaren kunde lösa fallet ur de synliga raderna inför slutröstningen. */
  solved: number;
  /** Andel spel där gruppen dömde mördaren i slutröstningen. */
  won: number;
  /** Andel slutröstningar som blev lika (mördaren vinner). */
  tie: number;
  /** Andel fall från generatorns kompakta reservnivå. */
  compact: number;
  /** Rader per fall som placerar mordvapnet hos mördaren tidigare (punkt 7). */
  weaponLines: number;
  sixOfTen: number;
  /** Genomsnittligt antal försök per fall. */
  attempts: number;
}

interface WorldResult {
  name: string;
  difficulty: Difficulty;
  title: string;
  rows: Row[];
}

function runWorld(name: string, data: unknown, difficulty: Difficulty): WorldResult {
  const idx = buildWorldIndex(data as World);
  const rows: Row[] = [];
  for (let n = MIN_PLAYERS; n <= idx.maxPlayers; n++) {
    if (ONLY && !ONLY.includes(n)) continue;
    const rng = new Rng(`simulate:${name}:${difficulty}:${n}`);
    let solved = 0;
    let won = 0;
    let tie = 0;
    let compact = 0;
    let weaponLines = 0;
    let six = 0;
    let attempts = 0;
    for (let s = 0; s < CASES; s++) {
      const c = generateCase(idx, { players: n, seed: `sim-${s}`, difficulty });
      if (c.compact) compact++;
      attempts += c.attempts;
      weaponLines += c.observations.filter((o) => o.type === 'objectCarried' && o.objectId === c.solution.weaponId).length;
      six += sixOfTenRate(idx, c, DEFAULT_CONFIG, 10, rng);
      for (let p = 0; p < PLAYS; p++) {
        const r = playFinal(idx, c, DEFAULT_CONFIG, rng, ROUNDS);
        if (r.solved) solved++;
        if (r.won) won++;
        if (r.tie) tie++;
      }
    }
    const games = CASES * PLAYS;
    const row: Row = {
      players: n,
      games,
      solved: solved / games,
      won: won / games,
      tie: tie / games,
      compact: compact / CASES,
      weaponLines: weaponLines / CASES,
      sixOfTen: six / CASES,
      attempts: attempts / CASES,
    };
    rows.push(row);
    process.stdout.write(`${name} ${difficulty} ${n} spelare: löst ${Math.round(row.solved * 100)} %, vinst ${Math.round(row.won * 100)} %\n`);
  }
  return { name, difficulty, title: idx.world.meta.title.sv, rows };
}

const pct = (x: number) => `${Math.round(x * 100)} %`;
const results = [
  runWorld('silvervik', silvervik, 'medium'),
  ...DIFFICULTIES.filter((d) => d !== 'medium').map((d) => runWorld('silvervik', silvervik, d)),
  runWorld('placeholder', placeholder, 'medium'),
];
const silver = results.filter((w) => w.name === 'silvervik');
const at = (w: WorldResult, n: number, f: (r: Row) => number) => {
  const r = w.rows.find((x) => x.players === n);
  return r ? pct(f(r)) : '–';
};
const four = (w: WorldResult, f: (r: Row) => number) => [4, 8, 12, 16].map((n) => at(w, n, f)).join(' / ');

const lines: string[] = [
  '# Simulering: 5 omgångar och slutröstning',
  '',
  `Genererad av \`npm run simulate\` (${CASES} fall × ${PLAYS} genomspelningar per spelarantal, nivå och värld).`,
  '',
  '## Regler som simuleras (Victor 30 dec)',
  '',
  `- Alltid **${ROUNDS} omgångar** och **${DEFAULT_CONFIG.observationsPerPlayer} iakttagelser per spelare** vid alla spelarantal, även 4 (en rad per omgång).`,
  `- Omgång 1–${ROUNDS}: bara häktning (omgång 1 häkta, därefter häkta annan / behåll). Ingen dom mitt i spelet.`,
  '- Efter sista omgången: **obligatorisk slutröstning** bland dem som inte sitter häktade. Flest röster döms (ingen majoritet krävs). Lika röster eller inga röster: mördaren vinner.',
  '',
  '## Sammanfattning, Silvervik (4 / 8 / 12 / 16 spelare)',
  '',
  '| Nivå | Löst inför slutröstningen | Gruppen vinner slutröstningen | Lika röster | Kompakta fall |',
  '|---|---|---|---|---|',
  ...silver.map((w) => `| ${DIFF_NAME[w.difficulty]} | ${four(w, (r) => r.solved)} | ${four(w, (r) => r.won)} | ${four(w, (r) => r.tie)} | ${four(w, (r) => r.compact)} |`),
  '',
  '## Modell',
  '',
  '- Varje omgång lägger alla som inte sitter häktade en slumpad egen rad (ingen strategi). Den häktades rader räknas inte.',
  '- Gruppen kör lösaren på de synliga raderna. Häktning: ärliga röstar på gruppens främsta misstänkta (80 %), mördarsidan på ett nyckelvittne.',
  '- Slutröstningen: ärliga röstar på lösarens svar (90 % om fallet är löst, annars 70 % på främsta misstänkta) och annars på någon annan; mördaren och medhjälparen röstar på den oskyldiga som gruppen misstänker mest.',
  '- *Löst* = lösaren hittar mördare, rum, vapen och tidsfönster ur de synliga raderna inför slutröstningen. *Vinner* = mördaren får flest röster.',
  '- *Kompakta fall*: generatorns reservnivå (`COMPACT_FALLBACK` i `src/engine/generator.ts`) när de strikta kraven inte går att uppfylla med 5 rader. Vid 4 spelare gäller det i praktiken alla fall: varje avgörande pusselbit finns hos en spelare (inte två), varje lögn motsägs av minst en sann rad (inte två), mördaren har 1–2 lögner, och fallet behöver inte gå att lösa om vilken spelare som helst sitter häktad. Fallet går fortfarande att lösa med alla rader.',
  '- *Vapenrader*: sanna rader som placerar mordvapnet hos mördaren (signalement, aldrig namn) efter att det tagits och före mordet (punkt 7, 31 dec). Minst en per fall.',
  '- "60 % av raderna": andel slumpade utfall där fallet går att lösa när varje spelare bara visar 3 av sina 5 rader och 2 spelare sitter häktade. Bara mätning (beslut B1).',
  '',
  'Riktiga spelare väljer rader med avsikt och pratar ihop sig, så siffrorna är en försiktig undre gräns.',
  '',
];
for (const w of results) {
  lines.push(`## ${w.title} (\`${w.name}\`), nivå ${DIFF_NAME[w.difficulty]}`, '');
  lines.push('| Spelare | Spel | Löst inför slutröstningen | Gruppen vinner | Lika röster | Kompakta fall | Vapenrader per fall | 60 % av raderna | Försök per fall |');
  lines.push('|---|---|---|---|---|---|---|---|---|');
  for (const r of w.rows) {
    lines.push(
      `| ${r.players} | ${r.games} | ${pct(r.solved)} | ${pct(r.won)} | ${pct(r.tie)} | ${pct(r.compact)} | ${r.weaponLines.toFixed(1)} | ${pct(r.sixOfTen)} | ${Math.round(r.attempts)} |`,
    );
  }
  lines.push('');
}
writeFileSync(join(import.meta.dirname, '..', 'docs', 'SIMULATION.md'), lines.join('\n'));
process.stdout.write('Skrev docs/SIMULATION.md\n');
