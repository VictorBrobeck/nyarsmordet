import { describe, expect, it } from 'vitest';
import { Rng } from '../src/engine/core';
import { contextFor } from '../src/engine/checks';
import { forcedCard, renderForcedCard, type ForcedCard, type ForcedQuery } from '../src/engine/forced-cards';
import { DEFAULT_CONFIG } from '../src/engine/generator';
import { LANGS } from '../src/engine/world';
import { caseFor, WORLDS } from './helpers';

const PLAYERS = [5, 9, 14];
const SEEDS = 60;

interface Sample {
  role: string;
  card: ForcedCard;
  query: ForcedQuery;
  text: Record<'sv' | 'en', string>;
}

/** Total variationsavstånd mellan två fördelningar över mall-id. */
function tvd(a: string[], b: string[]): number {
  const keys = new Set([...a, ...b]);
  let d = 0;
  for (const k of keys) d += Math.abs(a.filter((x) => x === k).length / a.length - b.filter((x) => x === k).length / b.length);
  return d / 2;
}
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

describe.each(WORLDS)('tvingade kort i $name', (w) => {
  const { idx } = w;
  const samples: Sample[] = [];
  const doubles: [ForcedCard, ForcedCard][] = [];
  const rng = new Rng(`forced-${w.name}`);

  for (const n of PLAYERS) {
    for (let seed = 0; seed < SEEDS; seed++) {
      const c = caseFor(w, n, seed);
      const lc = contextFor(idx, c);
      const M = c.solution.murderMinute;
      // Samma fråga till alla: mordrummet runt mordet, och ett slumpat rum/fönster.
      const start = rng.int(M - 60, M + 20);
      const queries: ForcedQuery[] = [
        { room: c.solution.murderRoom, window: { from: M - 10, to: M + 10 } },
        { room: rng.pick(idx.roomIds), window: { from: start, to: start + rng.pick([15, 20, 30]) } },
      ];
      for (const q of queries) {
        for (const m of c.cast) {
          const card = forcedCard(idx, c, lc, DEFAULT_CONFIG, m.charId, q, [], rng);
          const text = { sv: renderForcedCard(idx, c, card, 'sv'), en: renderForcedCard(idx, c, card, 'en') };
          samples.push({ role: m.role, card, query: q, text });
          if (m.role === 'murderer') {
            const second = forcedCard(idx, c, lc, DEFAULT_CONFIG, m.charId, q, [card.templateId], rng);
            doubles.push([card, second]);
          }
        }
      }
    }
  }
  const murderer = samples.filter((s) => s.role === 'murderer');
  const innocent = samples.filter((s) => s.role === 'innocent');

  it('genereras för exakt det rum och fönster som frågan gäller', () => {
    for (const s of samples) {
      expect(s.card.room).toBe(s.query.room);
      expect(s.card.window).toEqual(s.query.window);
      for (const lang of LANGS) expect(s.text[lang]).not.toMatch(/\{|\}/);
    }
  });

  it('mördaren får aldrig ett match-kort och oftast ett tvetydigt', () => {
    expect(murderer.every((s) => s.card.kind !== 'match')).toBe(true);
    expect(murderer.filter((s) => s.card.kind === 'ambiguous').length / murderer.length).toBeGreaterThan(0.8);
  });

  it('oskyldiga får också "inga iakttagelser" och tvetydiga kort', () => {
    const kinds = new Set(innocent.map((s) => s.card.kind));
    expect(kinds.has('none')).toBe(true);
    expect(kinds.has('ambiguous')).toBe(true);
    expect(kinds.has('match')).toBe(true);
  });

  it('dubbelhäktning ger aldrig samma mall två gånger', () => {
    for (const [a, b] of doubles) expect(b.templateId).not.toBe(a.templateId);
  });

  it('mördarens tvetydiga kort har samma mallfördelning som de oskyldigas för samma fråga', () => {
    const murderAmb = murderer.filter((s) => s.card.kind === 'ambiguous');
    const innoAmb = innocent.filter((s) => s.card.kind === 'ambiguous');
    expect(innoAmb.length).toBeGreaterThan(100);
    expect(tvd(murderAmb.map((s) => s.card.templateId), innoAmb.map((s) => s.card.templateId))).toBeLessThan(0.15);
  });

  it.each(LANGS)('mördarens kort har samma längd som de oskyldigas (%s)', (lang) => {
    const murderAmb = murderer.filter((s) => s.card.kind === 'ambiguous').map((s) => s.text[lang].length);
    const innoAmb = innocent.filter((s) => s.card.kind === 'ambiguous').map((s) => s.text[lang].length);
    const innoAll = innocent.map((s) => s.text[lang].length);
    expect(Math.abs(mean(murderAmb) - mean(innoAmb)) / mean(innoAmb)).toBeLessThan(0.08);
    expect(Math.min(...murderer.map((s) => s.text[lang].length))).toBeGreaterThanOrEqual(Math.min(...innoAll));
    expect(Math.max(...murderer.map((s) => s.text[lang].length))).toBeLessThanOrEqual(Math.max(...innoAll));
  });

  it.each(LANGS)('mördarens kort är i snitt inte längre än oskyldigas kort av alla slag (%s)', (lang) => {
    const len = (xs: Sample[]) => mean(xs.map((x) => x.text[lang].length));
    // Mördaren får alltid ett tvetydigt kort; "inga iakttagelser" får inte vara märkbart kortare.
    expect(Math.abs(len(murderer) - len(innocent)), `mördare ${len(murderer).toFixed(1)}, oskyldiga ${len(innocent).toFixed(1)}`).toBeLessThanOrEqual(8);
  });

  it.each(LANGS)('punkt 6: match och tvetydiga kort har samma form och längd ±5 tecken i snitt (%s)', (lang) => {
    const of = (kind: string) => samples.filter((x) => x.card.kind === kind).map((x) => x.text[lang]);
    const match = of('match');
    const amb = of('ambiguous');
    const lens = (xs: string[]) => mean(xs.map((x) => x.length));
    expect(match.length).toBeGreaterThan(20);
    expect(Math.abs(lens(match) - lens(amb)), `match ${lens(match).toFixed(1)}, tvetydig ${lens(amb).toFixed(1)}`).toBeLessThanOrEqual(5);
    // Samma prefix "{rum}, {fönster}: " och ingen upprepning av rum eller tid efter prefixet.
    for (const s of samples.filter((x) => x.card.kind === 'match' || x.card.kind === 'ambiguous')) {
      const m = /^([^,]+), (\d\d:\d\d–\d\d:\d\d): (.*)$/.exec(s.text[lang]);
      expect(m, s.text[lang]).not.toBeNull();
      expect(m?.[3]).not.toMatch(/\d\d:\d\d/);
    }
  });
});
