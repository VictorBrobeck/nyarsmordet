// Simulerar tusentals spel per värld och spelarantal och skriver docs/SIMULATION.md.
//   npm run simulate [-- --cases 40 --plays 5]
// Silvervik simuleras på varje svårighetsnivå (medel = standard), testvärlden på medel.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import placeholder from '../src/worlds/placeholder.json';
import silvervik from '../src/worlds/silvervik.json';
import { Rng } from '../src/engine/core';
import { DEFAULT_CONFIG, generateCase } from '../src/engine/generator';
import { playGame, recommendRounds, roundStats, sixOfTenRate, type RoundStats, type Trajectory } from '../src/engine/playtest';
import { DIFFICULTIES, type Difficulty } from '../src/engine/types';
import { buildWorldIndex, MIN_PLAYERS, type World } from '../src/engine/world';

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : fallback;
}
const CASES = arg('cases', 40);
const PLAYS = arg('plays', 5);
const CAP = 12;
/** Ungefärliga fasminuter per omgång: lägg rad 1, diskutera 3, rösta 1. */
const MINUTES_PER_ROUND = 5;
const TARGET_MINUTES = 35;

const DIFF_NAME: Record<Difficulty, string> = { easy: 'Lätt', medium: 'Medel' };

interface WorldResult {
  name: string;
  difficulty: Difficulty;
  title: string;
  rows: { stats: RoundStats; recommended: number; sixOfTen: number }[];
}

function runWorld(name: string, data: unknown, difficulty: Difficulty): WorldResult {
  const idx = buildWorldIndex(data as World);
  const rows: WorldResult['rows'] = [];
  for (let n = MIN_PLAYERS; n <= idx.maxPlayers; n++) {
    const rng = new Rng(`simulate:${name}:${difficulty}:${n}`);
    const trajectories: Trajectory[] = [];
    let six = 0;
    for (let s = 0; s < CASES; s++) {
      const c = generateCase(idx, { players: n, seed: `sim-${s}`, difficulty });
      six += sixOfTenRate(idx, c, DEFAULT_CONFIG, 10, rng);
      for (let p = 0; p < PLAYS; p++) trajectories.push(playGame(idx, c, DEFAULT_CONFIG, rng, CAP));
    }
    const stats = roundStats(n, trajectories, CAP);
    rows.push({ stats, recommended: recommendRounds(stats), sixOfTen: six / CASES });
    process.stdout.write(`${name} ${difficulty} ${n} spelare: rek. ${recommendRounds(stats)} omgångar\n`);
  }
  return { name, difficulty, title: idx.world.meta.title.sv, rows };
}

const pct = (x: number) => `${Math.round(x * 100)} %`;
const results = [
  runWorld('silvervik', silvervik, 'medium'),
  ...DIFFICULTIES.filter((d) => d !== 'medium').map((d) => runWorld('silvervik', silvervik, d)),
  runWorld('placeholder', placeholder, 'medium'),
];
const timeCap = Math.floor(TARGET_MINUTES / MINUTES_PER_ROUND);
const standard = results[0] as WorldResult;
// En omgång per iakttagelse: fler omgångar än rader betyder att raderna tar slut (Victors testspel 1: 5 rader).
const linesCap = DEFAULT_CONFIG.observationsPerPlayer;
const fromFive = (w: WorldResult) => w.rows.filter((r) => r.stats.players >= 5);
const needed = Math.max(...fromFive(standard).map((r) => r.recommended));
const neededAtFour = standard.rows.find((r) => r.stats.players === 4)?.recommended ?? needed;
const recommended = Math.min(Math.max(needed, 4), timeCap, linesCap);
const recommendedAtFour = Math.min(Math.max(neededAtFour, 4), timeCap, DEFAULT_CONFIG.observationsAtFourPlayers);

const lines: string[] = [
  '# Simulering av omgångar',
  '',
  `Genererad av \`npm run simulate\` (${CASES} fall × ${PLAYS} genomspelningar per spelarantal och värld, tak ${CAP} omgångar).`,
  '',
  '## Rekommendation',
  '',
  `**Standard maxRounds = ${recommended}** (5–16 spelare), **${recommendedAtFour} vid exakt 4 spelare.** Värden kan ändra det när spelet skapas; sista omgången kräver dom.`,
  '',
  `- Varje spelare har ${linesCap} iakttagelser (${DEFAULT_CONFIG.observationsAtFourPlayers} vid 4 spelare) och lägger en per omgång, så fler omgångar än rader betyder att raderna tar slut.`,
  `- Simuleringen behöver upp till ${needed} omgångar för att gruppens vinstchans ska plana ut (95 % av bästa) vid 5–16 spelare, och ${neededAtFour} vid 4 spelare.`,
  `- Med cirka ${MINUTES_PER_ROUND} minuter per omgång (lägg rad 1, diskutera 3, rösta 1) ryms ${timeCap} omgångar i målet på ${TARGET_MINUTES} minuter.`,
  '- Rekommendationen är det minsta av de tre, men minst 4. Det gör inget om spelet drar över när spänningen är hög.',
  '',
  '## Per svårighetsnivå (Silvervik)',
  '',
  '| Nivå | Behövs för att plana ut (5–16 spelare) | Förslag maxRounds | Vinst vid standard, 4 / 8 / 12 / 16 spelare |',
  '|---|---|---|---|',
  ...results
    .filter((w) => w.name === 'silvervik')
    .map((w) => {
      const need = Math.max(...fromFive(w).map((r) => r.recommended));
      const at = (n: number) => pct(w.rows.find((r) => r.stats.players === n)?.stats.winRate[recommended] ?? 0);
      return `| ${DIFF_NAME[w.difficulty]} | ${need} | ${Math.min(Math.max(need, 4), timeCap, linesCap)} | ${at(4)} / ${at(8)} / ${at(12)} / ${at(16)} |`;
    }),
  '',
  '## Modell',
  '',
  '- Varje omgång visar alla som inte sitter häktade en slumpad rad (ingen strategi).',
  '- Gruppen använder lösaren på de synliga raderna. Är fallet löst försöker gruppen döma från omgång 2.',
  '- Annars häktas gruppens främsta misstänkta (avslöjade lögnare, personer i mordrummet). Mördaren och medhjälparen röstar för att häkta ett nyckelvittne.',
  '- Dom kräver mer än hälften av rösterna från de icke-häktade. Lika = ingen dom. Ärliga följer slutsatsen med 90 % (löst) eller 70 % (aning).',
  '- Sista omgången kräver dom. Utan dom vinner mördaren.',
  '- "60 %" är specens kontroll ("6 av 10"), skalad till 5 rader: andel slumpade utfall där fallet går att lösa när varje spelare bara visar 3 av sina 5 rader (5 av 7 vid 4 spelare) och 2 spelare sitter häktade. Bara mätning (beslut B1).',
  '',
  'Riktiga spelare väljer rader med avsikt, så siffrorna är en försiktig undre gräns för hur snabbt gruppen kan lösa fallet.',
  '',
];
for (const w of results) {
  lines.push(`## ${w.title} (\`${w.name}\`), nivå ${DIFF_NAME[w.difficulty]}`, '');
  lines.push(`| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid ${recommended} (standard) | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 60 % av raderna |`);
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of w.rows) {
    const s = r.stats;
    lines.push(
      `| ${s.players} | ${s.games} | ${s.medianSolvedRound > CAP ? `>${CAP}` : s.medianSolvedRound} | ${r.recommended} | ${pct(s.winRate[4] ?? 0)} | ${pct(s.winRate[6] ?? 0)} | ${pct(s.winRate[recommended] ?? 0)} | ${pct(s.winRate[r.recommended] ?? 0)} | ${pct(s.winRate[CAP] ?? 0)} | ${pct(s.solvedBy[6] ?? 0)} | ${pct(r.sixOfTen)} |`,
    );
  }
  lines.push('');
}
writeFileSync(join(import.meta.dirname, '..', 'docs', 'SIMULATION.md'), lines.join('\n'));
process.stdout.write(`Skrev docs/SIMULATION.md (rekommenderat maxRounds = ${recommended})\n`);
