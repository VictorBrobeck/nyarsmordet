// Regressionstester för Lekas granskning 29 dec (punkt 1, 2, 4, 7 och namnregeln), medelsvår nivå.
// Lätt variant av mätningarna i scripts/review-metrics.ts så att sviten går snabbt.
import { describe, expect, it } from 'vitest';
import { checkCase, contextFor, lineRuleFailures } from '../src/engine/checks';
import { difficultyProfile, herringTarget, lureTarget } from '../src/engine/difficulty';
import { DEFAULT_CONFIG, generateCase } from '../src/engine/generator';
import { parseLine, resolvePerson, timeInterval } from '../src/engine/lines';
import type { GeneratedCase, Observation } from '../src/engine/types';
import { buildWorldIndex, type World, type WorldIndex } from '../src/engine/world';
import { WORLDS } from './helpers';

const SEEDS = 8;
const cache = new Map<string, GeneratedCase>();
function gen(w: (typeof WORLDS)[number], players: number, seed: number, difficulty: 'easy' | 'medium' = 'medium'): GeneratedCase {
  const k = `${w.name}:${players}:${seed}:${difficulty}`;
  let c = cache.get(k);
  if (!c) {
    c = generateCase(w.idx, { players, seed: `leka-${seed}`, difficulty } as never);
    cache.set(k, c);
  }
  return c;
}

function direction(w: WorldIndex, templateId: string): 'to' | 'from' {
  const t = w.templates.get(templateId) as { direction?: 'to' | 'from' } | undefined;
  if (t?.direction) return t.direction;
  return /headed|hurried|slipped|left/.test(templateId) ? 'to' : 'from';
}
function movementMatches(idx: WorldIndex, c: GeneratedCase, o: Observation): boolean {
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
/** Sanna rader som ensamma pekar ut mördaren nära mordrummet runt mordet (Lekas mätmetod). */
function pinning(w: (typeof WORLDS)[number], c: GeneratedCase): number {
  const lc = contextFor(w.idx, c);
  const M = c.solution.murderMinute;
  return c.observations.filter((o) => {
    if (c.meta[o.id]?.isFalse || !o.person || o.person.charId !== c.solution.murdererId) return false;
    if (resolvePerson(o.person, lc).filter((x) => x !== o.ownerId).length !== 1) return false;
    const iv = parseLine(o, lc).iv;
    const touches = o.room === c.solution.murderRoom || o.room2 === c.solution.murderRoom;
    return touches && iv.from < M + 25 && iv.to > M - 20;
  }).length;
}

const silvervik = WORLDS.find((w) => w.name === 'silvervik') as (typeof WORLDS)[number];

describe('Lekas granskning 29 dec', () => {
  it('punkt 1: mördaren pekas inte ut av en ensam rad i de flesta medelspel från 8 spelare', () => {
    const counts: number[] = [];
    for (const n of [8, 10, 12, 14, 16]) for (let s = 0; s < SEEDS; s++) counts.push(pinning(silvervik, gen(silvervik, n, s)));
    const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
    // Före rättningen: 1,7 sådana rader per spel. Nu under 1.
    expect(mean).toBeLessThan(1);
  }, 120_000);

  it('namnregeln: namn bara i sociala rader utanför nyckelögonblicket, aldrig i avgörande eller falska rader', () => {
    for (const w of WORLDS) {
      for (const n of [4, 6, 9, 16]) {
        for (let s = 0; s < 4; s++) {
          for (const d of ['easy', 'medium'] as const) {
            const c = gen(w, n, s, d);
            const lc = contextFor(w.idx, c);
            expect(lineRuleFailures(w.idx, c, lc).filter((x) => x.startsWith('namn')), `${w.name} ${n} ${s} ${d}`).toEqual([]);
            for (const o of c.observations) {
              const meta = c.meta[o.id];
              if (meta?.isFalse || meta?.clue === 'murdererPresence') expect(o.person?.via, o.id).not.toBe('name');
            }
          }
        }
      }
    }
  }, 180_000);

  it('punkt 2: alla sanna rörelserader bygger på riktiga övergångar', () => {
    for (const w of WORLDS) {
      for (const n of [4, 9, 16]) {
        for (let s = 0; s < 4; s++) {
          const c = gen(w, n, s);
          const bad = c.observations.filter((o) => !c.meta[o.id]?.isFalse && o.room2 && o.person && !movementMatches(w.idx, c, o));
          expect(bad.map((o) => o.id), `${w.name} ${n} ${s}`).toEqual([]);
        }
      }
    }
  }, 120_000);

  it('punkt 4 och 7: inga dubbletter, och röda trådar enligt nivån', () => {
    for (const w of WORLDS) {
      for (const n of [4, 5, 9, 16]) {
        for (let s = 0; s < 4; s++) {
          const c = gen(w, n, s);
          const f = lineRuleFailures(w.idx, c, contextFor(w.idx, c)).filter((x) => /dubblett|identisk|röda/.test(x));
          expect(f, `${w.name} ${n} ${s}`).toEqual([]);
          const herrings = c.observations.filter((o) => o.type === 'redHerring').length;
          expect(herrings).toBeGreaterThanOrEqual(n >= 9 ? 2 : 1);
          expect(herrings).toBeGreaterThanOrEqual(herringTarget(n, difficultyProfile('medium')));
          expect(checkCase(w.idx, c, DEFAULT_CONFIG).failures).toEqual([]);
        }
      }
    }
  }, 180_000);

  it('punkt 5: under ett mörkt ankare (dark) bara röst, doft och ljud – aldrig synintryck eller namn', () => {
    let checked = 0;
    // Platshållarvärlden har inget mörkt ankare: en testvariant där det längsta ankaret är dark.
    const ph = WORLDS.find((x) => x.name === 'placeholder') as (typeof WORLDS)[number];
    const phData = ph.data as World;
    const longest = [...phData.anchors].sort((a, b) => (b.durationMin ?? 0) - (a.durationMin ?? 0))[0]?.id;
    const darkData = { ...phData, anchors: phData.anchors.map((a) => (a.id === longest ? { ...a, dark: true, durationMin: Math.max(a.durationMin ?? 0, 8) } : a)) };
    const darkWorld = { name: 'placeholder-dark', data: darkData, idx: buildWorldIndex(darkData as World) } as (typeof WORLDS)[number];
    for (const w of [WORLDS[0] as (typeof WORLDS)[number], darkWorld]) {
      expect(w.idx.darkSpans.length, w.name).toBeGreaterThan(0);
      for (const n of [5, 9, 14]) {
        for (let s = 0; s < 4; s++) {
          const c = gen(w, n, s);
          for (const o of c.observations) {
            const iv = timeInterval(o.time, w.idx);
            if (!w.idx.darkSpans.some((d) => iv.from <= d.to && d.from <= iv.to)) continue;
            checked++;
            const t = w.idx.templates.get(o.templateId) as { heard?: boolean } | undefined;
            expect(o.type === 'sound' || Boolean(t?.heard), `${w.name} ${n} ${s} ${o.templateId}`).toBe(true);
            if (o.person) {
              expect(o.person.via).toBe('trait');
              const kinds = (o.person.traits ?? []).map((tr) => w.idx.characters.get(o.person?.charId ?? '')?.traits.find((x) => x.id === tr.id)?.kind);
              for (const k of kinds) expect(['voice', 'scent']).toContain(k);
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  }, 180_000);

  it('L1 (omtest 29 dec): utfyllnaden är högst 30 % och inget rum har mer än hälften av raderna', () => {
    const silvervik = WORLDS.find((w) => w.name === 'silvervik') ?? (WORLDS[0] as (typeof WORLDS)[number]);
    let filler = 0;
    let lines = 0;
    const tops: number[] = [];
    for (const n of [9, 14]) {
      for (let s = 0; s < 3; s++) {
        const c = gen(silvervik, n, s);
        const perRoom = new Map<string, number>();
        for (const o of c.observations) {
          lines++;
          if (c.meta[o.id]?.purpose === 'generic') filler++;
          perRoom.set(o.room, (perRoom.get(o.room) ?? 0) + 1);
        }
        tops.push(Math.max(...perRoom.values()) / c.observations.length);
      }
    }
    expect(filler / lines).toBeLessThanOrEqual(0.3);
    expect(Math.max(...tops)).toBeLessThanOrEqual(0.5);
    expect(tops.reduce((a, b) => a + b, 0) / tops.length).toBeLessThanOrEqual(0.45);
    // Lekas exempel: 14 spelare, seed 77 hade 50 av 140 i utfyllnad och 89 av 140 i salongen.
    const c77 = generateCase(silvervik.idx, { players: 14, seed: '77', difficulty: 'medium' } as never);
    expect(c77.observations.filter((o) => c77.meta[o.id]?.purpose === 'generic').length).toBeLessThanOrEqual(42);
    expect(c77.observations.filter((o) => o.room === 'salon').length).toBeLessThanOrEqual(70);
  }, 180_000);

    it('små sällskap: högst en lockrad och inga extra röda trådar vid 4–5 spelare', () => {
    const p = difficultyProfile('medium');
    expect(lureTarget(4, p)).toBe(1);
    expect(lureTarget(9, p)).toBe(p.lures);
    expect(herringTarget(5, p)).toBe(1);
    expect(herringTarget(9, p)).toBe(2 + p.extraHerrings);
  });
});


describe('svårighetsnivåer', () => {
  it('båda nivåerna klarar hårda kraven, och lätt har inga lockrader', () => {
    for (const w of WORLDS) {
      for (const n of [4, 7, 12]) {
        for (let s = 0; s < 3; s++) {
          for (const d of ['easy', 'medium'] as const) {
            const c = gen(w, n, s, d);
            expect(c.difficulty).toBe(d);
            expect(checkCase(w.idx, c, DEFAULT_CONFIG).failures, `${w.name} ${n} ${s} ${d}`).toEqual([]);
          }
        }
      }
    }
    expect(lureTarget(12, difficultyProfile('easy'))).toBe(0);
  }, 180_000);
});

