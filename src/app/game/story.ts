// Ramen runt spelet ur världsdatan (punkt 3 och 5, 31 dec): tidspressen, klockan som flyttas fram varje
// omgång, slutröstningen och värdens valfria platsnamn och adress. Ingen storytext här, bara uppslag och
// ifyllning av {place}, {address} och {arrival}; texten ligger i världen (world.story).
import type { Lang, Localized, Story, WorldIndex } from '../../engine/world';
import type { PublicGame } from '../../game/types';

type StoryGame = Pick<PublicGame, 'phase' | 'round' | 'maxRounds'> & { place?: string | null; address?: string | null };

/** Platsens namn: värdens, annars världens. */
export function placeName(idx: WorldIndex, game: Pick<StoryGame, 'place'>, lang: Lang): string {
  return game.place?.trim() || idx.world.house.name[lang];
}

function minuteOfDay(clock: string): number {
  const [h, m] = clock.split(':').map(Number);
  return ((h ?? 0) * 60 + (m ?? 0)) % 1440;
}

/** "00.30" på svenska, "00:30" på engelska. */
export function formatStoryTime(minute: number, lang: Lang): string {
  const t = ((minute % 1440) + 1440) % 1440;
  const hh = String(Math.floor(t / 60)).padStart(2, '0');
  const mm = String(t % 60).padStart(2, '0');
  return lang === 'sv' ? `${hh}.${mm}` : `${hh}:${mm}`;
}

export interface StoryClock {
  /** Klockan i spelet just nu. */
  time: string;
  /** Klockslaget då båten lägger till: sista omgången och slutröstningen. */
  arrival: string;
  /** Sista omgången eller slutröstningen: visa signalen (ångbåtsvisslan). */
  signal: boolean;
  final: boolean;
}

/**
 * Omgång r visar start + (r − 1) × steg; före omgång 1 starttiden. Sista omgången och slutröstningen visar
 * ankomsten (med 5 omgångar och 15 min: 00.30, 00.45, 01.00, 01.15, 01.30).
 */
export function storyClock(story: Story, game: StoryGame, lang: Lang): StoryClock {
  const start = minuteOfDay(story.clock.start);
  const step = story.clock.stepMinutes;
  const arrival = start + (game.maxRounds - 1) * step;
  const final = game.round > game.maxRounds;
  const r = Math.min(Math.max(game.round, 1), game.maxRounds);
  const now = final ? arrival : start + (r - 1) * step;
  return { time: formatStoryTime(now, lang), arrival: formatStoryTime(arrival, lang), signal: final || game.round >= game.maxRounds, final };
}

/** Fyller i platshållarna. Resultatet är ren text och renderas som text (aldrig som HTML). */
export function fillStory(text: string, vars: { place: string; address?: string | null; arrival?: string }): string {
  return text
    .replaceAll('{place}', vars.place)
    .replaceAll('{address}', vars.address ?? '')
    .replaceAll('{arrival}', vars.arrival ?? '');
}

/** En text ur världen på läsarens språk med platsen, adressen och ankomsten ifyllda. */
export function storyText(idx: WorldIndex, game: StoryGame, lang: Lang, text: Localized | undefined): string {
  if (!text) return '';
  const story = idx.world.story;
  const arrival = story ? storyClock(story, game, lang).arrival : '';
  return fillStory(text[lang], { place: placeName(idx, game, lang), address: game.address, arrival });
}

/** Adressraden ur världen ("Adress: …"), eller tom om värden inte fyllt i någon. */
export function addressLine(idx: WorldIndex, game: StoryGame, lang: Lang): string {
  const tpl = idx.world.story?.address;
  if (!game.address || !tpl) return '';
  return storyText(idx, game, lang, tpl);
}
