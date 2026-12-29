// Mätvärden från Lekas granskning (docs/review/leka-2026-12-29/), med Lekas mätmetod och samma
// seeds/spelarantal som stats.ts (4,5,6,8,9,12,14,16 × seed 1–20) och mp.ts (4,6,9,14,16 × seed 1–40).
//   npm run review:metrics [-- --world src/worlds/silvervik.json --difficulty medium --json]
import { readFileSync } from 'node:fs';
import { Rng } from '../src/engine/core';
import { checkCase, contextFor } from '../src/engine/checks';
import { forcedCard, renderForcedCard } from '../src/engine/forced-cards';
import { DEFAULT_CONFIG, generateCase } from '../src/engine/generator';
import { parseLine, renderObservation, resolvePerson, timeInterval } from '../src/engine/lines';
import { sixOfTenRate } from '../src/engine/playtest';
import type { GeneratedCase, Observation } from '../src/engine/types';
import { buildWorldIndex, type World, type WorldIndex } from '../src/engine/world';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] as string) : fallback;
}
const worldPath = arg('world', 'src/worlds/silvervik.json');
const difficulty = arg('difficulty', 'medium');
const idx = buildWorldIndex(JSON.parse(readFileSync(worldPath, 'utf8')) as World);

const STATS_PLAYERS = [4, 5, 6, 8, 9, 12, 14, 16];
const MP_PLAYERS = [4, 6, 9, 14, 16];

const gen = (players: number, seed: number): GeneratedCase =>
  generateCase(idx, { players, seed: String(seed), difficulty } as never);

/** Riktning på en rörelsemall: "to" = från room mot room2, "from" = från room2 in i room. */
function direction(w: WorldIndex, templateId: string): 'to' | 'from' {
  const t = w.templates.get(templateId) as { direction?: 'to' | 'from' } | undefined;
  if (t?.direction) return t.direction;
  return /headed|hurried|slipped|left/.test(templateId) ? 'to' : 'from';
}

/** Stämmer en rörelserad mot en riktig övergång i positions inom tidsfrasens tolkning? */
function movementMatches(c: GeneratedCase, o: Observation): boolean {
  const subject = o.person?.charId;
  if (!subject || !o.room2) return true;
  const pos = c.positions[subject] ?? [];
  const iv = timeInterval(o.time, idx);
  const dir = direction(idx, o.templateId);
  const r = idx.roomIds.indexOf(o.room);
  const r2 = idx.roomIds.indexOf(o.room2);
  for (let m = Math.max(1, iv.from); m <= Math.min(iv.to, pos.length - 1); m++) {
    const a = pos[m - 1];
    const b = pos[m];
    if (dir === 'to' ? a === r && b === r2 : a === r2 && b === r) return true;
  }
  return false;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
const pct = (x: number) => `${Math.round(x * 100)} %`;

// --- Punkt 1, 4, 6, 7, 8 och 6 av 10 (som stats.ts) -------------------------------------------
let games = 0;
let gamesNamed = 0;
let gamesPinned = 0;
const pinningFrom6: number[] = [];
let namesInDecisive = 0;
let fillerLines = 0;
let allLines = 0;
let dupPersonRoom = 0;
let dupText = 0;
let templateRepeats = 0;
let earlyGenericOver3 = 0;
let herringGames0 = 0;
let herringUnder2From9 = 0;
let murderAtMidnight = 0;
const lenMatch: Record<'sv' | 'en', number[]> = { sv: [], en: [] };
const lenAmb: Record<'sv' | 'en', number[]> = { sv: [], en: [] };
const lenMurderer: number[] = [];
const lenInnocent: number[] = [];
const sixOfTen = new Map<number, number[]>();
let failedChecks = 0;
// Lekas L1: största rummets andel av raderna per spel (snitt) och 14 spelare, seed 77.
const topRoomShare: number[] = [];

for (const players of STATS_PLAYERS) {
  for (let s = 1; s <= 20; s++) {
    const c = gen(players, s);
    const lc = contextFor(idx, c);
    games++;
    const murderer = c.solution.murdererId;
    const M = c.solution.murderMinute;
    const mp = c.observations.filter((o) => c.meta[o.id]?.clue === 'murdererPresence');
    if (mp.some((o) => o.person?.via === 'name' && o.person.charId === murderer)) gamesNamed++;
    // Rader som ensamma pekar ut mördaren: entydig person (namn eller unikt kännetecken), i eller på väg
    // till/från mordrummet nära mordet. En sådan + "hittad död" räcker.
    const pinning = c.observations.filter((o) => {
      if (c.meta[o.id]?.isFalse || !o.person || o.person.charId !== murderer) return false;
      const who = resolvePerson(o.person, lc).filter((x) => x !== o.ownerId);
      if (who.length !== 1) return false;
      const iv = parseLine(o, lc).iv;
      const touches = o.room === c.solution.murderRoom || o.room2 === c.solution.murderRoom;
      return touches && iv.from < M + 25 && iv.to > M - 20;
    });
    if (pinning.length > 0) gamesPinned++;
    if (players >= 6) pinningFrom6.push(pinning.length);

    const texts = new Map<string, number>();
    for (const o of c.observations) {
      allLines++;
      const meta = c.meta[o.id];
      if (meta?.purpose === 'generic') fillerLines++;
      const p = parseLine(o, lc);
      const decisive = ['clue', 'false', 'decoy', 'witness'].includes(meta?.purpose ?? '');
      const inWindow = p.iv.from <= c.solution.window.to + 15 && p.iv.to >= c.solution.window.from - 15;
      if (o.person?.via === 'name' && (decisive || inWindow)) namesInDecisive++;
      const t = renderObservation(o, lc, 'sv');
      texts.set(t, (texts.get(t) ?? 0) + 1);
    }
    for (const n of texts.values()) if (n > 1) dupText += n - 1;
    for (const m of c.cast) {
      const own = c.observations.filter((o) => o.ownerId === m.charId).map((o) => ({ o, iv: parseLine(o, lc).iv }));
      for (let i = 0; i < own.length; i++) {
        for (let j = i + 1; j < own.length; j++) {
          const a = own[i] as (typeof own)[number];
          const b = own[j] as (typeof own)[number];
          const same = a.o.person && b.o.person && a.o.person.charId === b.o.person.charId && a.o.room === b.o.room;
          if (same && a.iv.from < b.iv.to && b.iv.from < a.iv.to) dupPersonRoom++;
        }
      }
      const tpl = new Map<string, number>();
      for (const x of own) if (x.o.templateId) tpl.set(x.o.templateId, (tpl.get(x.o.templateId) ?? 0) + 1);
      for (const n of tpl.values()) if (n > 2) templateRepeats += n - 2;
      if (own.filter((x) => c.meta[x.o.id]?.purpose === 'generic' && x.iv.to < M - 60).length > 3) earlyGenericOver3++;
    }
    const perRoom = new Map<string, number>();
    for (const o of c.observations) perRoom.set(o.room, (perRoom.get(o.room) ?? 0) + 1);
    const top = [...perRoom].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
    topRoomShare.push(top[1] / c.observations.length);
    const herrings = c.observations.filter((o) => o.type === 'redHerring').length;
    if (herrings === 0) herringGames0++;
    if (players >= 9 && herrings < 2) herringUnder2From9++;
    if (idx.clock.toClock(M) === '00:00') murderAtMidnight++;
    if (!checkCase(idx, c, DEFAULT_CONFIG).ok) failedChecks++;

    // Punkt 6: tvingade kort för mordrummet ±10 min runt mordet (som stats.ts).
    const q = { room: c.solution.murderRoom, window: { from: M - 10, to: M + 10 } };
    for (const m of c.cast) {
      const card = forcedCard(idx, c, lc, DEFAULT_CONFIG, m.charId, q, [], new Rng(s * 31 + m.charId.length));
      for (const lang of ['sv', 'en'] as const) {
        const len = renderForcedCard(idx, c, card, lang).length;
        if (card.kind === 'match') lenMatch[lang].push(len);
        if (card.kind === 'ambiguous') lenAmb[lang].push(len);
        if (lang === 'sv') (m.role === 'murderer' ? lenMurderer : lenInnocent).push(len);
      }
    }
    const list = sixOfTen.get(players) ?? [];
    list.push(sixOfTenRate(idx, c, DEFAULT_CONFIG, 10, new Rng(`six:${players}:${s}`)));
    sixOfTen.set(players, list);
  }
}

// --- Punkt 2 (som mp.ts) ---------------------------------------------------------------------
let mpTotal = 0;
let mpNotMatching = 0;
let mpAfterDiscovery = 0;
let trueMovement = 0;
let trueMovementNotMatching = 0;
for (const players of MP_PLAYERS) {
  for (let s = 1; s <= 40; s++) {
    const c = gen(players, s);
    for (const o of c.observations) {
      if (o.type === 'movement' && !c.meta[o.id]?.isFalse) {
        trueMovement++;
        if (!movementMatches(c, o)) trueMovementNotMatching++;
      }
      if (c.meta[o.id]?.clue !== 'murdererPresence') continue;
      mpTotal++;
      if (o.type === 'movement' && !movementMatches(c, o)) mpNotMatching++;
      if (timeInterval(o.time, idx).from > c.discoveryMinute) mpAfterDiscovery++;
    }
  }
}

/** Lekas hand-räkning: 14 spelare, seed 77 – utfyllnad och rader per rum. */
const l1Case = gen(14, 77);
const l1Rooms = new Map<string, number>();
for (const o of l1Case.observations) l1Rooms.set(o.room, (l1Rooms.get(o.room) ?? 0) + 1);
const l1 = {
  filler: l1Case.observations.filter((o) => l1Case.meta[o.id]?.purpose === 'generic').length,
  lines: l1Case.observations.length,
  rooms: Object.fromEntries([...l1Rooms].sort((a, b) => b[1] - a[1])),
};

const r = {
  world: idx.world.meta.id,
  difficulty,
  games,
  p1: {
    gamesMurdererNamed: gamesNamed / games,
    gamesWithPinningLine: gamesPinned / games,
    pinningLinesPerGameFrom6: mean(pinningFrom6),
    namesInDecisiveOrWindowLines: namesInDecisive,
  },
  p2: { mpTotal, mpNotMatching, mpNotMatchingShare: mpTotal ? mpNotMatching / mpTotal : 0, mpAfterDiscovery, trueMovement, trueMovementNotMatching },
  p4: { fillerShare: fillerLines / allLines, topRoomShare: mean(topRoomShare), p14s77: l1, dupPersonRoom, dupText, templateRepeats, playersOver3EarlyGeneric: earlyGenericOver3 },
  p6: { match: { sv: mean(lenMatch.sv), en: mean(lenMatch.en) }, ambiguous: { sv: mean(lenAmb.sv), en: mean(lenAmb.en) }, murdererSv: mean(lenMurderer), innocentSv: mean(lenInnocent) },
  p7: { gamesWithoutHerring: herringGames0, gamesFrom9WithUnder2: herringUnder2From9 },
  p8: { murderAtMidnight },
  sixOfTen: Object.fromEntries([...sixOfTen].map(([n, xs]) => [n, mean(xs)])),
  failedChecks,
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(r, null, 2));
} else {
  console.log(`# ${r.world} (${r.difficulty}), ${r.games} spel`);
  console.log(`1. mördaren vid namn i en närvarorad: ${pct(r.p1.gamesMurdererNamed)} av spelen`);
  console.log(`1. spel med en rad som ensam pekar ut mördaren (entydig person, till/från/i mordrummet nära mordet): ${pct(r.p1.gamesWithPinningLine)}`);
  console.log(`1. sådana rader per spel från 6 spelare: ${r.p1.pinningLinesPerGameFrom6.toFixed(2)}`);
  console.log(`1. namn i avgörande rader eller rader i mordfönstret: ${r.p1.namesInDecisiveOrWindowLines}`);
  console.log(`2. närvarorader om mördaren: ${r.p2.mpTotal}, utan riktig övergång: ${r.p2.mpNotMatching} (${pct(r.p2.mpNotMatchingShare)}), efter fyndet: ${r.p2.mpAfterDiscovery}`);
  console.log(`2. alla sanna rörelserader: ${r.p2.trueMovement}, utan riktig övergång: ${r.p2.trueMovementNotMatching}`);
  console.log(`4. utfyllnad: ${pct(r.p4.fillerShare)}, dubbletter (person, rum, tid) per spelare: ${r.p4.dupPersonRoom}, identisk text: ${r.p4.dupText}, mall >2 ggr per spelare: ${r.p4.templateRepeats}, spelare med >3 tidiga generiska: ${r.p4.playersOver3EarlyGeneric}`);
  console.log(`L1. största rummets andel av raderna (snitt per spel): ${pct(r.p4.topRoomShare)}; 14 sp seed 77: utfyllnad ${r.p4.p14s77.filler}/${r.p4.p14s77.lines}, per rum ${Object.entries(r.p4.p14s77.rooms).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`6. snittlängd match sv ${r.p6.match.sv.toFixed(1)} / en ${r.p6.match.en.toFixed(1)}, tvetydig sv ${r.p6.ambiguous.sv.toFixed(1)} / en ${r.p6.ambiguous.en.toFixed(1)}; mördarens kort sv ${r.p6.murdererSv.toFixed(1)}, oskyldigas sv ${r.p6.innocentSv.toFixed(1)}`);
  console.log(`7. spel utan röd tråd: ${r.p7.gamesWithoutHerring}, från 9 spelare med <2: ${r.p7.gamesFrom9WithUnder2}`);
  console.log(`8. mord kl. 00:00: ${r.p8.murderAtMidnight} av ${r.games}`);
  console.log(`6 av 10 + 2 häktade: ${Object.entries(r.sixOfTen).map(([n, x]) => `${n}: ${pct(x)}`).join(', ')}`);
  console.log(`kontroller före start som fallerar: ${r.failedChecks}`);
}
