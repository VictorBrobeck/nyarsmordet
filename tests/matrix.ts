// Kravmatris: varje krav kontrolleras för varje värld × spelarantal × seed.
// Testfilerna matrix-*.test.ts delar upp körningen så att Vitest kan köra dem parallellt.
import { describe, expect, it } from 'vitest';
import { overlaps } from '../src/engine/core';
import {
  clueHolders,
  contextFor,
  contradictions,
  expectedClues,
  innocentsWithoutAlibi,
  isCorrect,
  nearMurderAtTime,
  noAlibiTarget,
  solveVisible,
  suspicionsFromLines,
  wrongOrderSuspects,
} from '../src/engine/checks';
import { DEFAULT_CONFIG, observationsFor } from '../src/engine/generator';
import { parseLine, renderObservation, timeInterval } from '../src/engine/lines';
import { evaluate } from '../src/engine/solver';
import type { GeneratedCase } from '../src/engine/types';
import { LANGS, propSticker, type Character } from '../src/engine/world';
import { caseFor, SEEDS, WORLDS, type TestWorld } from './helpers';

/** Seeds per spelarantal där även alla par av rader prövas (dyrt). */
const PAIR_SEEDS = 3;

export function verifyCase(w: TestWorld, c: GeneratedCase, checkPairs: boolean): string[] {
  const { idx } = w;
  const lc = contextFor(idx, c);
  const f: string[] = [];
  const ids = c.cast.map((m) => m.charId);
  const M = c.solution.murderMinute;

  // Reservnivån (bara när de strikta kraven inte går, i praktiken 4 spelare): 1 innehavare per pusselbit,
  // 1 motsägelse per lögn, inget krav på lösbart med varje enskild häktad (generator.ts COMPACT_FALLBACK).
  const holdersMin = c.compact ? 1 : 2;
  if (c.compact && c.playerCount > 4) f.push('kompakt fall vid fler än 4 spelare');
  // Exakt 5 iakttagelser per spelare, vid alla spelarantal.
  const want = observationsFor(DEFAULT_CONFIG, ids.length);
  for (const id of ids) {
    const n = c.observations.filter((o) => o.ownerId === id).length;
    if (n !== want) f.push(`${id}: ${n} rader`);
  }
  // Hård regel: olika prop-stickers.
  const stickers = ids.map((id) => propSticker(idx.characters.get(id) as Character));
  if (new Set(stickers).size !== ids.length) f.push('dubbla prop-stickers');
  // Medhjälpare bara från 9 spelare.
  const acc = c.cast.filter((m) => m.role === 'accomplice').length;
  if (acc !== (c.playerCount >= DEFAULT_CONFIG.accompliceMinPlayers ? 1 : 0)) f.push(`medhjälpare: ${acc}`);
  if (c.cast.filter((m) => m.role === 'murderer').length !== 1) f.push('inte exakt en mördare');

  // Varje falsk rad motsägs av minst 2 sanna rader hos olika oskyldiga.
  const falseCount = c.observations.filter((o) => c.meta[o.id]?.isFalse).length;
  if (falseCount < holdersMin) f.push('för få falska rader');
  for (const x of contradictions(c, lc)) if (x.owners.length < holdersMin) f.push(`falsk ${x.id}: ${x.owners.length} motsägelser`);

  // Avgörande pusselbitar hos 2–3 spelare.
  const holders = clueHolders(c, lc);
  for (const k of expectedClues(idx, c)) {
    const n = holders[k].length;
    if (n < holdersMin || n > 3) f.push(`${k}: ${n} innehavare`);
  }

  // Punkt 7: minst en sann rad placerar mordvapnet hos mördaren tidigare, med signalement (aldrig namn).
  if ((idx.templatesByType.get('objectCarried') ?? []).length > 0) {
    const carried = c.observations.filter((o) => o.type === 'objectCarried');
    if (!carried.some((o) => o.objectId === c.solution.weaponId && o.person?.charId === c.solution.murdererId)) f.push('ingen rad med vapnet hos mördaren');
    for (const o of carried) {
      if (o.person?.via !== 'trait') f.push(`vapenrad med namn: ${o.id}`);
      if (c.meta[o.id]?.isFalse) f.push(`vapenrad falsk: ${o.id}`);
      if (timeInterval(o.time, idx).to >= M) f.push(`vapenrad efter mordet: ${o.id}`);
    }
  }

  // Lösaren: unikt svar med alla rader, och med varje enskild spelare häktad.
  const full = solveVisible(c, lc, DEFAULT_CONFIG);
  if (!isCorrect(full, c.solution)) f.push(`lösaren: ${full.reason}`);
  for (const id of c.compact ? [] : ids) {
    if (!isCorrect(solveVisible(c, lc, DEFAULT_CONFIG, [id]), c.solution)) f.push(`häktad ${id} gör fallet olösbart`);
  }

  // Minst 2–3 oskyldiga utan alibi (1 vid 4 spelare, se OPEN-QUESTIONS).
  if (innocentsWithoutAlibi(c, lc, full).length < noAlibiTarget(c.playerCount)) f.push('för få utan alibi');
  // Minst 3 personer nära mordplatsen vid mordtiden.
  if (nearMurderAtTime(idx, c).length < 3) f.push('för få nära mordplatsen');

  // Nära mordet: bara ungefärliga/relativa tider. Ingen enskild rad ger exakt mordtid.
  for (const o of c.observations) {
    const p = parseLine(o, lc);
    const exact = idx.phrases.get(o.time.phraseId)?.precision === 'exact';
    if (exact && overlaps(p.iv, { from: M - 40, to: M + 40 })) f.push(`exakt tid nära mordet: ${o.id}`);
    if (p.sound && p.sound.iv.to - p.sound.iv.from < 10) f.push(`ljud för exakt: ${o.id}`);
  }
  // Klockor som går fel finns.
  if (!c.cast.some((m) => m.clockSkew !== 0)) f.push('ingen klocka går fel');

  // Rimliga felaktiga ordningar pekar mot andra misstänkta.
  if (wrongOrderSuspects(c, lc, full).length === 0) f.push('fel ordning pekar inte mot någon');

  // Startmisstankar 1–2 andra per spelare.
  const sus = suspicionsFromLines(c, idx, lc);
  for (const id of ids) {
    const n = sus[id]?.length ?? 0;
    if (n < 1 || n > 2) f.push(`${id} misstänker ${n}`);
  }

  // Alla rader renderas på båda språken utan kvarglömda platshållare.
  for (const o of c.observations) {
    for (const lang of LANGS) {
      const text = renderObservation(o, lc, lang);
      if (!text || text.includes('{')) f.push(`rendering ${o.id} ${lang}`);
      if (/^\p{L}/u.test(text) && text.charAt(0) !== text.charAt(0).toLocaleUpperCase('sv')) f.push(`gemen först ${o.id}`);
    }
  }

  // Inte trivialt: ingen enskild rad och inget par av rader löser fallet.
  if (checkPairs) {
    const parsed = c.observations.map((o) => parseLine(o, lc));
    const opts = { windowMax: DEFAULT_CONFIG.windowMax };
    for (let i = 0; i < parsed.length; i++) {
      if (typeof evaluate([parsed[i] as never], opts) !== 'string') f.push(`en rad löser: ${parsed[i]?.obs.id}`);
      for (let j = i + 1; j < parsed.length; j++) {
        if (typeof evaluate([parsed[i] as never, parsed[j] as never], opts) !== 'string') {
          f.push(`två rader löser: ${parsed[i]?.obs.id}+${parsed[j]?.obs.id}`);
        }
      }
    }
  }
  return f;
}

export function runMatrix(worldName: string, counts: readonly number[]): void {
  const w = WORLDS.find((x) => x.name === worldName) as TestWorld;
  describe(`kravmatris ${worldName}`, () => {
    for (const n of counts.filter((x) => x <= w.idx.maxPlayers)) {
      it(`${n} spelare × ${SEEDS} seeds`, () => {
        const failures: string[] = [];
        for (let seed = 0; seed < SEEDS; seed++) {
          const c = caseFor(w, n, seed);
          for (const msg of verifyCase(w, c, seed < PAIR_SEEDS)) failures.push(`seed ${seed}: ${msg}`);
        }
        expect(failures.slice(0, 20)).toEqual([]);
      });
    }
  });
}
