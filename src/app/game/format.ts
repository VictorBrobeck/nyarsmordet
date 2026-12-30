// Rena hjälpfunktioner för skärmarna: klockor, namn, filter, tidsfönster och röstval. Inget DOM/React här,
// så att det går att testa i Node (tests/ui-format.test.ts).
import { playerDisplayName, selectableCharacters, type Character, type Lang, type WorldIndex } from '../../engine/world';
import type { Ballot, BallotAction, PublicGame, PublicPlayer, TimelineEntry, VoteKind } from '../../game/types';

/** Steg och marginal för gruppens tidsfönster (OPEN-QUESTIONS 12). */
export const WINDOW_STEP = 5;
export const WINDOW_MARGIN = 30;
/** Filtrets tidsluckor på tidslinjen. */
export const FILTER_SLOT = 30;

export function clockOf(idx: WorldIndex, minute: number): string {
  return idx.clock.toClock(minute);
}

/** Nedräkning/klocka som m:ss (eller h:mm:ss). Negativa värden blir 0:00: nedräkningen stannar där. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Klockan som spelet räknar med: står still på pausens början medan värden har pausat (B22). */
export function gameClock(game: PublicGame, now: number): number {
  return game.pausedAt ?? now;
}

/** Kvarvarande tid i fasen, minst 0. Null om fasen saknar nedräkning. Fryst under paus. */
export function phaseRemaining(game: PublicGame, now: number): number | null {
  if (game.phase === 'lobby' || game.phase === 'reveal' || game.phaseStartedAt === null) return null;
  return Math.max(0, game.phaseStartedAt + game.durations[game.phase] * 1000 - gameClock(game, now));
}

export function totalElapsed(game: PublicGame, now: number): number | null {
  return game.startedAt === null ? null : Math.max(0, gameClock(game, now) - game.startedAt);
}

export function roomName(idx: WorldIndex, id: string, lang: Lang): string {
  return idx.rooms.get(id)?.name[lang] ?? id;
}

/** "i salongen" / "in the salon". */
export function inRoom(idx: WorldIndex, id: string, lang: Lang): string {
  const r = idx.rooms.get(id);
  if (!r) return id;
  if (r.inRoom) return r.inRoom[lang];
  const name = r.name[lang];
  return lang === 'sv' ? `i ${name.charAt(0).toLowerCase()}${name.slice(1)}` : `in ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

export function charName(idx: WorldIndex, charId: string | null, lang: Lang): string {
  return charId ? (idx.characters.get(charId)?.name[lang] ?? '') : '';
}

/** Fyller i offrets namn i världstexter som motivet ("{victim} har lovat att ..."). */
export function fillVictim(text: string, victim: string): string {
  return text.replaceAll('{victim}', victim);
}

export function victimName(idx: WorldIndex, victimId: string | null, lang: Lang): string {
  return idx.world.victims.find((v) => v.id === victimId)?.name[lang] ?? '';
}

export function weaponName(idx: WorldIndex, weaponId: string, lang: Lang): string {
  return idx.weapons.get(weaponId)?.name[lang] ?? '';
}

export function playerById(players: readonly PublicPlayer[], id: string | null | undefined): PublicPlayer | undefined {
  return id ? players.find((p) => p.id === id) : undefined;
}

/** Spelarens karaktär: den tilldelade, eller i lobbyn den bakom det valda kännetecknet. */
export function playerCharacter(idx: WorldIndex | null, p: PublicPlayer | undefined): Character | undefined {
  if (!idx || !p) return undefined;
  if (p.charId) return idx.characters.get(p.charId);
  return p.sticker ? selectableCharacters(idx).get(p.sticker) : undefined;
}

/**
 * Namnet överallt (Victors testspel 1): spelarens förnamn + karaktärens efternamn, "Victor af Lejonklo".
 * Innan spelaren har en karaktär: namnet hen skrev.
 */
export function playerLabel(idx: WorldIndex | null, p: PublicPlayer | undefined, _lang?: Lang): string {
  if (!p) return '';
  const c = playerCharacter(idx, p);
  return c ? playerDisplayName(p.name, c) : p.name;
}

/** Karaktärens korta titel ("självutnämnd baron"), som undertext under namnet. */
export function charTitle(idx: WorldIndex, charId: string | null, lang: Lang): string {
  return charId ? (idx.characters.get(charId)?.title?.[lang] ?? '') : '';
}

export interface TimeSlot {
  from: number;
  to: number;
}

export function filterSlots(idx: WorldIndex): TimeSlot[] {
  const out: TimeSlot[] = [];
  for (let from = 0; from < idx.duration; from += FILTER_SLOT) out.push({ from, to: Math.min(idx.duration, from + FILTER_SLOT) });
  return out;
}

export interface TimelineFilter {
  room: string | null;
  slot: TimeSlot | null;
}

export function matchesFilter(e: TimelineEntry, f: TimelineFilter): boolean {
  if (f.room && e.line.room !== f.room && e.line.room2 !== f.room) return false;
  if (f.slot && (e.line.to < f.slot.from || e.line.from >= f.slot.to)) return false;
  return true;
}

/** Möjliga start- och sluttider för gruppens tidsfönster: världens mordfönster ±30 min i steg om 5 min. */
export function windowMinutes(idx: WorldIndex): number[] {
  const lo = Math.max(0, Math.floor((idx.murderWindow.from - WINDOW_MARGIN) / WINDOW_STEP) * WINDOW_STEP);
  const hi = Math.min(idx.duration, idx.murderWindow.to + WINDOW_MARGIN);
  const out: number[] = [];
  for (let m = lo; m <= hi; m += WINDOW_STEP) out.push(m);
  return out;
}

export function windowIsRight(window: { from: number; to: number } | null, murderMinute: number): boolean | null {
  if (!window) return null;
  return window.from <= murderMinute && murderMinute <= window.to;
}

/** Vilka val som visas för röstningens sort (stilguiden 8.4). */
export function actionsFor(kind: VoteKind): BallotAction[] {
  if (kind === 'detain-only') return ['detain'];
  if (kind === 'convict-only') return ['convict'];
  return ['detain', 'keep', 'convict'];
}

/** Vilka personer som går att välja för handlingen. Den häktade kan inte häktas igen. */
export function targetsFor(action: BallotAction, players: readonly PublicPlayer[], detainedId: string | null): PublicPlayer[] {
  if (action === 'keep') return [];
  if (action === 'detain') return players.filter((p) => p.id !== detainedId);
  return [...players];
}

/** Rösten om den är komplett, annars null. */
export function buildBallot(action: BallotAction | null, target: string | null): Ballot | null {
  if (!action) return null;
  if (action === 'keep') return { action };
  return target ? { action, target } : null;
}

export function sameBallot(a: Ballot | null, b: Ballot | null): boolean {
  return a?.action === b?.action && a?.target === b?.target;
}

/** Inledningar som upprepar kategorin, per kategori (Vizor BÖR 6: "Doft: Doft av punsch" → "Doft: punsch"). */
const KIND_PREFIXES: Record<string, RegExp> = {
  scent: /^(doft|lukt|smell|scent)( av| of)?\s+/i,
  voice: /^(röst|voice)(:)?\s+/i,
};

/** Känneteckens värde utan en inledning som upprepar kategorin, som står före kolonet i galleriet. */
export function traitValue(kind: string, label: string, kindLabel: string): string {
  const own = new RegExp(`^${kindLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( av| of|:)?\\s+`, 'i');
  const re = KIND_PREFIXES[kind];
  const stripped = label.replace(own, '').replace(re ?? /^$/, '');
  return stripped.length > 0 ? stripped : label;
}
