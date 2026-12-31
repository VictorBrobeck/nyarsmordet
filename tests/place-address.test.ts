// Punkt 5 (Victor 31 dec): valfritt platsnamn (högst 40 tecken) och adress (högst 60) när värden skapar spelet.
// Tomt platsnamn = världens namn (Villa Silvervik), tom adress = ingen adress. Ifyllda värden ersätter
// {place}/{address} i storyn, rollkortet, klockan och avslöjandet; allt visas som ren text.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GameContextForTests, type GameContextValue } from '../src/app/game/GameContext';
import { RoleCardView } from '../src/app/game/RoleCard';
import { addressLine, fillStory, placeName, storyClock, storyText } from '../src/app/game/story';
import { StoryClockBar } from '../src/app/game/StoryClockBar';
import { buildWorldIndex, type World } from '../src/engine/world';
import { ADDRESS_MAX, DEFAULT_DURATIONS, PLACE_MAX, type GameSnapshot, type PublicGame, type RoleCard } from '../src/game/types';
import { STRINGS } from '../src/i18n/strings';
import { LocalTransport } from '../src/net/local';
import { cleanOptionalText } from '../src/net/transport';
import silvervik from '../src/worlds/silvervik.json';

const idx = buildWorldIndex(silvervik as unknown as World);
const story = idx.world.story;

function game(over: Partial<PublicGame> = {}): PublicGame {
  return {
    id: 'g', code: 'KRAN', worldId: 'silvervik', phase: 'play', round: 1, maxRounds: 5, plannedPlayers: 4, durations: DEFAULT_DURATIONS,
    phaseStartedAt: 0, startedAt: 0, detainedId: null, victimId: 'consul-ebbe', window: null, lastResult: null, detention: null,
    outcome: null, convictedId: null, pausedAt: null, place: null, address: null, ...over,
  };
}

function render(node: Parameters<typeof createElement>[0], g: PublicGame, lang: 'sv' | 'en' = 'sv', role: RoleCard | null = null): string {
  const me = { id: 'p1', name: 'Victor', lang, isHost: true, charId: 'baron-fredrik', sticker: 'hog-hatt', ready: false, hasSelfie: false };
  const snap: GameSnapshot = { game: g, players: [me], timeline: [], vote: null };
  const value = { t: STRINGS[lang], lang, idx, snap, me, role, selfies: {}, isHost: true } as unknown as GameContextValue;
  return renderToStaticMarkup(createElement(GameContextForTests.Provider, { value }, createElement(node as never)));
}

describe('validering', () => {
  it('trimmar, slår ihop blanktecken och gör tomt till null', () => {
    expect(cleanOptionalText('  Villa   Rosendal ', PLACE_MAX)).toBe('Villa Rosendal');
    expect(cleanOptionalText('   ', PLACE_MAX)).toBeNull();
    expect(cleanOptionalText(undefined, PLACE_MAX)).toBeNull();
  });
  it('för långt eller styrtecken nekas', () => {
    expect(cleanOptionalText('x'.repeat(PLACE_MAX), PLACE_MAX)).toHaveLength(PLACE_MAX);
    expect(() => cleanOptionalText('x'.repeat(PLACE_MAX + 1), PLACE_MAX)).toThrow();
    expect(() => cleanOptionalText('a'.repeat(ADDRESS_MAX + 1), ADDRESS_MAX)).toThrow();
    expect(() => cleanOptionalText('Villa\u0007', PLACE_MAX)).toThrow();
    // Tecken räknas som tecken, inte UTF-16-enheter.
    expect(cleanOptionalText('å'.repeat(PLACE_MAX), PLACE_MAX)).toHaveLength(PLACE_MAX);
  });
  it('servern sparar trimmat och nekar för långt', async () => {
    const t = new LocalTransport();
    const s = await t.createGame({ name: 'V', lang: 'sv', plannedPlayers: 4, worldId: 'silvervik', place: '  Villa  Rosendal ', address: ' Strandvägen 1 ' });
    expect((await t.snapshot(s)).game).toMatchObject({ place: 'Villa Rosendal', address: 'Strandvägen 1' });
    const empty = await t.createGame({ name: 'V', lang: 'sv', plannedPlayers: 4, worldId: 'silvervik', place: ' ', address: '' });
    expect((await t.snapshot(empty)).game).toMatchObject({ place: null, address: null });
    await expect(t.createGame({ name: 'V', lang: 'sv', plannedPlayers: 4, worldId: 'silvervik', place: 'x'.repeat(41) })).rejects.toMatchObject({ code: 'invalid' });
    await expect(t.createGame({ name: 'V', lang: 'sv', plannedPlayers: 4, worldId: 'silvervik', address: 'x'.repeat(61) })).rejects.toMatchObject({ code: 'invalid' });
  });
});

describe('standardvärden', () => {
  it('tomt platsnamn = Villa Silvervik, tom adress = ingen adressrad', () => {
    expect(placeName(idx, game(), 'sv')).toBe('Villa Silvervik');
    expect(placeName(idx, game(), 'en')).toBe('Villa Silvervik');
    expect(addressLine(idx, game(), 'sv')).toBe('');
    expect(storyText(idx, game(), 'sv', story?.clockLabel)).toBe('Klockan på Villa Silvervik');
  });
});

describe('ersättning i texterna', () => {
  const g = game({ place: 'Villa Rosendal', address: 'Strandvägen 1' });
  it('platsnamnet ersätter Villa Silvervik i introt, storyn, klockan och slutröstningen, på båda språken', () => {
    for (const lang of ['sv', 'en'] as const) {
      const texts = [idx.world.meta.intro, story?.intro, story?.clockLabel, story?.finalVote.text, story?.outcome?.group].map((x) => storyText(idx, g, lang, x));
      for (const text of texts) expect(text).not.toContain('Silvervik');
      expect(texts.join(' ')).toContain('Villa Rosendal');
      expect(texts.every((x) => !/\{(place|address|arrival)\}/.test(x))).toBe(true);
    }
    expect(addressLine(idx, g, 'sv')).toBe('Adress: Strandvägen 1');
    expect(addressLine(idx, g, 'en')).toBe('Address: Strandvägen 1');
  });
  it('herrgården, ön och ångbåtsstoryn ändras inte, bara namnet', () => {
    const text = storyText(idx, g, 'sv', story?.intro);
    expect(text).toContain('ångbåten');
    expect(text).toContain('01.30');
    expect(storyText(idx, g, 'sv', idx.world.meta.intro)).toContain('Saltsjöbaden');
  });
  it('klockan flyttas fram varje omgång: 00.30, 00.45, 01.00, 01.15, 01.30 och 01.30 i slutröstningen', () => {
    if (!story) throw new Error('världen saknar story');
    const times = [1, 2, 3, 4, 5, 6].map((round) => storyClock(story, game({ round, phase: round > 5 ? 'vote' : 'play' }), 'sv'));
    expect(times.map((x) => x.time)).toEqual(['00.30', '00.45', '01.00', '01.15', '01.30', '01.30']);
    expect(times.map((x) => x.signal)).toEqual([false, false, false, false, true, true]);
    expect(times[5]?.final).toBe(true);
    expect(storyClock(story, game({ round: 2 }), 'en').time).toBe('00:45');
  });
  it('klockans rubrik i UI:t har platsnamnet', () => {
    expect(render(StoryClockBar, game({ phase: 'intro', round: 0 }))).toBe('');
    const html = render(StoryClockBar, g);
    expect(html).toContain('Klockan på Villa Rosendal');
    expect(html).toContain('00.30');
    expect(render(StoryClockBar, game({ round: 5 }))).toContain('steam-whistle');
  });
});

describe('ren text', () => {
  it('fillStory sätter inte in något annat än texten', () => {
    expect(fillStory('{place}!', { place: '<b>x</b>' })).toBe('<b>x</b>!');
  });
  it('HTML i platsnamn och adress visas som text i klockan och rollkortet', () => {
    const evil = game({ place: '<img src=x onerror=alert(1)>', address: '<script>alert(2)</script>' });
    const clock = render(StoryClockBar, evil);
    expect(clock).not.toContain('<img');
    expect(clock).toContain('&lt;img src=x onerror=alert(1)&gt;');
    const role: RoleCard = { charId: 'baron-fredrik', role: 'innocent', lines: [] };
    const card = render(RoleCardView, evil, 'sv', role);
    expect(card).not.toContain('<script>');
    expect(card).toContain('&lt;script&gt;alert(2)&lt;/script&gt;');
    expect(card).toContain('Det här får polisen inte hitta.');
  });
});
