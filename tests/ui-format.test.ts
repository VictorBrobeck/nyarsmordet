// Skärmarnas hjälpfunktioner: klockor, nedräkning, filter, tidsfönster, ordning och röstval.
import { describe, expect, it } from 'vitest';
import { actionsFor, buildBallot, filterSlots, formatDuration, inRoom, matchesFilter, moveEntry, phaseRemaining, targetsFor, totalElapsed, traitValue, windowIsRight, windowMinutes } from '../src/app/game/format';
import { buildWorldIndex, type World } from '../src/engine/world';
import { DEFAULT_DURATIONS, type PublicGame, type PublicPlayer, type TimelineEntry } from '../src/game/types';
import { STRINGS } from '../src/i18n/strings';
import silvervik from '../src/worlds/silvervik.json';

const idx = buildWorldIndex(silvervik as unknown as World);
const game = (over: Partial<PublicGame>): PublicGame => ({
  id: 'g', code: 'KRAN', worldId: 'silvervik', phase: 'play', round: 1, maxRounds: 7, plannedPlayers: 4, durations: DEFAULT_DURATIONS,
  phaseStartedAt: 0, startedAt: 0, detainedId: null, victimId: null, window: null, lastResult: null, detention: null, outcome: null, convictedId: null, ...over,
});
const player = (id: string): PublicPlayer => ({ id, name: id, lang: 'sv', isHost: false, charId: null, sticker: null, ready: false, hasSelfie: false });
const entry = (room: string, from: number, to: number): TimelineEntry => ({ id: `${room}${from}`, playerId: 'a', round: 1, line: { room, from, to, text: { sv: '', en: '' } } });

describe('klockor', () => {
  it('nedräkningen stannar på 0:00 och låser inget', () => {
    expect(formatDuration(-5000)).toBe('0:00');
    expect(formatDuration(65_000)).toBe('1:05');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
    expect(phaseRemaining(game({ phaseStartedAt: 0 }), 10_000_000)).toBe(0);
    expect(phaseRemaining(game({ phaseStartedAt: 0 }), 30_000)).toBe(30_000);
    expect(phaseRemaining(game({ phase: 'lobby' }), 0)).toBeNull();
    expect(totalElapsed(game({ startedAt: 1000 }), 61_000)).toBe(60_000);
    expect(totalElapsed(game({ startedAt: null }), 1)).toBeNull();
  });
});

describe('tidslinjen', () => {
  it('filtrerar på rum (även andra rummet) och tidslucka', () => {
    const slot = filterSlots(idx)[1];
    expect(slot).toEqual({ from: 30, to: 60 });
    expect(matchesFilter(entry('salon', 40, 45), { room: 'salon', slot: slot ?? null })).toBe(true);
    expect(matchesFilter(entry('salon', 70, 80), { room: null, slot: slot ?? null })).toBe(false);
    expect(matchesFilter({ ...entry('hall', 0, 5), line: { ...entry('hall', 0, 5).line, room2: 'salon' } }, { room: 'salon', slot: null })).toBe(true);
  });

  it('flyttar en rad i gemensam ordning utan att ändra originalet', () => {
    const ids = ['a', 'b', 'c'];
    expect(moveEntry(ids, 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveEntry(ids, 'c', 1)).toEqual(['a', 'b', 'c']);
    expect(ids).toEqual(['a', 'b', 'c']);
  });

  it('tidsfönstret går i steg om 5 min runt världens mordfönster', () => {
    const ms = windowMinutes(idx);
    expect(ms.every((m) => m % 5 === 0)).toBe(true);
    expect(ms[0]).toBeLessThanOrEqual(idx.murderWindow.from - 30);
    expect(ms.at(-1)).toBeGreaterThanOrEqual(Math.min(idx.duration, idx.murderWindow.to + 30) - 5);
    expect(windowIsRight({ from: 100, to: 120 }, 110)).toBe(true);
    expect(windowIsRight({ from: 100, to: 120 }, 121)).toBe(false);
    expect(windowIsRight(null, 1)).toBeNull();
  });

  it('rumsfraser på båda språken', () => {
    expect(inRoom(idx, 'hall', 'sv')).toBe('i entréhallen');
    expect(inRoom(idx, 'hall', 'en')).toBe('in the entrance hall');
  });
});

describe('röstval', () => {
  it('visar rätt val per omgångstyp (regel: omgång 1 häktning, sista omgången dom)', () => {
    expect(actionsFor('detain-only')).toEqual(['detain']);
    expect(actionsFor('choice')).toEqual(['detain', 'keep', 'convict']);
    expect(actionsFor('convict-only')).toEqual(['convict']);
  });

  it('den häktade kan inte häktas igen men kan dömas', () => {
    const ps = ['a', 'b', 'c'].map(player);
    expect(targetsFor('detain', ps, 'b').map((p) => p.id)).toEqual(['a', 'c']);
    expect(targetsFor('convict', ps, 'b').map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(targetsFor('keep', ps, 'b')).toEqual([]);
  });

  it('bygger bara kompletta röster', () => {
    expect(buildBallot(null, 'a')).toBeNull();
    expect(buildBallot('detain', null)).toBeNull();
    expect(buildBallot('keep', 'a')).toEqual({ action: 'keep' });
    expect(buildBallot('convict', 'a')).toEqual({ action: 'convict', target: 'a' });
  });
});

describe('i18n', () => {
  it('svenska och engelska har samma nycklar och inga tomma texter', () => {
    const keys = (o: object) => Object.keys(o).sort();
    expect(keys(STRINGS.en)).toEqual(keys(STRINGS.sv));
    for (const lang of ['sv', 'en'] as const) {
      for (const [k, v] of Object.entries(STRINGS[lang])) {
        if (typeof v === 'string') expect(v.length, `${lang}.${k}`).toBeGreaterThan(0);
        if (v && typeof v === 'object') expect(keys(v)).toEqual(keys((STRINGS.sv as unknown as Record<string, object>)[k] as object));
      }
    }
  });

  it('UI-texterna visar inga interna id:n', () => {
    const all = JSON.stringify(STRINGS);
    expect(all).not.toMatch(/charId|playerId|murderer_id|extra-/);
  });
});

describe('gästgalleriets kännetecken (Vizor BÖR 6)', () => {
  it('upprepar inte kategorin', () => {
    expect(traitValue('scent', 'Doft av punsch', 'Doft')).toBe('punsch');
    expect(traitValue('scent', 'Smell of camphor', 'Scent')).toBe('camphor');
    expect(traitValue('clothing', 'Svart sammet', 'Kläder')).toBe('Svart sammet');
    expect(traitValue('scent', 'Doft', 'Doft')).toBe('Doft');
  });
});
