// Typer som speglar docs/world/world.schema.json, plus ett uppslagsindex som generatorn använder.
// Generatorn är världsoberoende: allt den behöver läses härifrån.
import { ANCHOR_REF_RE, makeClock, type Clock, type Interval } from './core';

export type Lang = 'sv' | 'en';
export const LANGS: readonly Lang[] = ['sv', 'en'];

export interface Localized {
  sv: string;
  en: string;
}
export interface Pronoun {
  sv: 'han' | 'hon' | 'hen';
  en: 'he' | 'she' | 'they';
}

export type TraitKind = 'prop' | 'clothing' | 'accessory' | 'voice' | 'scent' | 'other';
export interface Trait {
  id: string;
  kind: TraitKind;
  label: Localized;
  phrase?: Localized;
  /** Vagare fras som flera karaktärer delar ("någon i mörka kläder"); samma text = samma grupp. */
  broad?: Localized;
  sticker?: string;
  sharedWith?: string[];
}

export interface Room {
  id: string;
  name: Localized;
  inRoom?: Localized;
  adjacent: string[];
  hearsFrom?: string[];
  crowded?: boolean;
  canBeMurderRoom?: boolean;
}

export interface Anchor {
  id: string;
  time: string;
  label: Localized;
  durationMin?: number;
  masksSound?: boolean;
  /** Mörkt under durationMin: bara röst, doft och ljud går att uppfatta. */
  dark?: boolean;
}

/** Titel först i namnet, skriven som mitt i en mening ({sv:'baron', en:'Baron'}). */
export type Honorific = Partial<Localized>;

export interface Victim {
  id: string;
  name: Localized;
  honorific?: Honorific;
  pronoun: Pronoun;
  bio: Localized;
  traits: Trait[];
}

export interface RelWindow {
  from: string;
  to: string;
}

export interface Secret {
  text: Localized;
  room?: string;
  window?: RelWindow;
  errand?: Localized;
  object?: string;
  revealText: Localized;
}

export interface Character {
  id: string;
  name: Localized;
  /** Påhittat efternamn efter spelarens förnamn ("Victor af Lejonklo"); annars namnets sista ord. */
  surname?: string;
  honorific?: Honorific;
  pronoun: Pronoun;
  title?: Localized;
  bio?: Localized;
  traits: Trait[];
  motive: Localized;
  secret: Secret;
  tags?: string[];
}

export interface Weapon {
  id: string;
  name: Localized;
  nameDefinite?: Localized;
  rooms: string[];
  sound?: Localized;
  silent?: boolean;
}

export interface Prop {
  id: string;
  name: Localized;
  nameDefinite?: Localized;
  rooms?: string[];
}

export type Precision = 'exact' | 'approx' | 'relative';
export type Relation = 'before' | 'after' | 'during' | 'around';
export interface TimePhrase {
  id: string;
  precision: Precision;
  relation?: Relation;
  text: Localized;
}

export type ObservationType =
  | 'movement'
  | 'presence'
  | 'sound'
  | 'lastSeen'
  | 'foundDead'
  | 'redHerring'
  | 'objectMissing'
  /** Någon (signalement) bar på ett föremål, i spelet mordvapnet innan det försvann (punkt 7, 31 dec). Valfri i världen. */
  | 'objectCarried';
export const OBSERVATION_TYPES: readonly ObservationType[] = [
  'movement',
  'presence',
  'sound',
  'lastSeen',
  'foundDead',
  'redHerring',
  'objectMissing',
  'objectCarried',
];

export type Placeholder = 'time' | 'anchor' | 'room' | 'room2' | 'person' | 'trait' | 'object' | 'sound' | 'victim';
export interface ObservationTemplate {
  id: string;
  type: ObservationType;
  text: Localized;
  requires?: Placeholder[];
  personAs?: 'name' | 'trait' | 'either';
  /** movement: 'to' = från {room} mot {room2}, 'from' = in i {room} från {room2}. */
  direction?: 'to' | 'from';
  /** Direkt möte (pratade/skålade/dansade med). Bara sådana rader får nämna namn. */
  social?: boolean;
  /** Går att uppfatta utan att se (används under mörka ankare). */
  heard?: boolean;
}

export type ForcedCardKind = 'match' | 'none' | 'ambiguous';
export interface ForcedCardTemplate {
  id: string;
  kind: ForcedCardKind;
  text: Localized;
}

export interface RedHerring {
  id: string;
  text: Localized;
  rooms?: string[];
  explanation?: Localized;
  heard?: boolean;
}

/**
 * Ramen runt spelet (punkt 3, 31 dec): tidspress, klocka per omgång och slutröstning. All storytext ligger här
 * så att den kan bytas med bara text. Platshållare: {place}, {address}, {arrival}.
 */
export interface Story {
  clock: { start: string; stepMinutes: number };
  intro: Localized;
  secretHint?: Localized;
  clockLabel: Localized;
  arrival: Localized;
  lastRound: Localized;
  finalVote: { title: Localized; text: Localized };
  signal: Localized;
  address?: Localized;
  outcome?: { group?: Localized; murderer?: Localized };
}

export interface World {
  $schema?: string;
  meta: {
    id: string;
    version: number;
    title: Localized;
    intro?: Localized;
    partyStart: string;
    partyEnd: string;
    murderWindow?: { from: string; to: string };
  };
  house: { name: Localized; description?: Localized; rooms: Room[] };
  anchors: Anchor[];
  victims: Victim[];
  characters: Character[];
  weapons: Weapon[];
  props: Prop[];
  timePhrases: TimePhrase[];
  observationTemplates: ObservationTemplate[];
  forcedCardTemplates: ForcedCardTemplate[];
  redHerrings: RedHerring[];
  story?: Story;
}

/** Absolut maxantal spelare enligt specen. */
export const MAX_PLAYERS = 16;
export const MIN_PLAYERS = 4;

export interface AnchorInfo extends Anchor {
  minute: number;
}

/** Förberäknat index över en värld. Byggs en gång per värld och delas mellan fall. */
export interface WorldIndex {
  world: World;
  clock: Clock;
  duration: number;
  murderWindow: Interval;
  rooms: Map<string, Room>;
  roomIds: string[];
  adjacent: Map<string, Set<string>>;
  /** Rum vars ljud hörs i nyckelrummet: adjacent ∪ hearsFrom. */
  hearing: Map<string, Set<string>>;
  hub: string;
  anchors: AnchorInfo[];
  /** Spann (festminuter, inklusive) då ett ankare med dark pågår. */
  darkSpans: Interval[];
  characters: Map<string, Character>;
  weapons: Map<string, Weapon>;
  props: Map<string, Prop>;
  templatesByType: Map<ObservationType, ObservationTemplate[]>;
  templates: Map<string, ObservationTemplate>;
  forcedByKind: Map<ForcedCardKind, ForcedCardTemplate[]>;
  forced: Map<string, ForcedCardTemplate>;
  phrases: Map<string, TimePhrase>;
  /** Antal olika prop-stickers; begränsar max antal spelare (hård regel: olika props). */
  distinctPropStickers: number;
  maxPlayers: number;
}

export function propTrait(c: Character): Trait {
  const t = c.traits.find((x) => x.kind === 'prop');
  if (!t) throw new Error(`Karaktären ${c.id} saknar kännetecken med kind "prop"`);
  return t;
}

/** Extra-klistermärken (id börjar på "extra-") är dekor och får aldrig vara en karaktärs kännetecken. */
export const EXTRA_STICKER_PREFIX = 'extra-';
export function isExtraSticker(id: string): boolean {
  return id.startsWith(EXTRA_STICKER_PREFIX);
}

export function propSticker(c: Character): string {
  const s = propTrait(c).sticker;
  if (!s) throw new Error(`Karaktären ${c.id} har prop utan sticker`);
  return s;
}

/** Efternamnet spelaren får: världens `surname`, annars sista ordet i karaktärens namn. */
export function characterSurname(c: Character): string {
  return c.surname ?? c.name.sv.trim().split(/\s+/).pop() ?? c.name.sv;
}

/** Spelarens förnamn: första ordet i namnet hen skrev. */
export function firstName(playerName: string): string {
  return playerName.trim().split(/\s+/)[0] ?? playerName.trim();
}

/** Namnet överallt i UI och rader: spelarens riktiga förnamn + karaktärens efternamn, t.ex. "Victor Silfverhjelm". */
export function playerDisplayName(playerName: string, c: Character): string {
  return `${firstName(playerName)} ${characterSurname(c)}`;
}

/**
 * De valbara kännetecknen (Victors testspel 1): varje prop-sticker hör till EN fast karaktär, den första i
 * världens ordning som har stickern. Delar flera karaktärer en sticker (sharedWith) används alltså den
 * första; de andra kan inte väljas. Ordningen följer världen.
 */
export function selectableCharacters(idx: WorldIndex): Map<string, Character> {
  const out = new Map<string, Character>();
  for (const c of idx.world.characters) {
    const s = propSticker(c);
    if (!isExtraSticker(s) && !out.has(s)) out.set(s, c);
  }
  return out;
}

/**
 * Karaktärerna servern får dela ut (punkt 8, 31 dec): alla med ett riktigt kännetecken (inte extra-märken).
 * Servern ger varje spelare en på måfå och aldrig två med samma kännetecken (16 fysiska rekvisita i Silvervik).
 */
export function castPool(world: World): { charId: string; sticker: string }[] {
  return world.characters.map((c) => ({ charId: c.id, sticker: propSticker(c) })).filter((c) => !isExtraSticker(c.sticker));
}

/**
 * Namnet som det skrivs mitt i en mening: titeln ur `honorific` ersätter namnets första ord
 * ("Baron Fredrik" -> "baron Fredrik" på svenska). Versal i radens början sätts vid renderingen.
 */
export function nameInSentence(p: { name: Localized; honorific?: Honorific }, lang: Lang): string {
  const name = p.name[lang];
  const h = p.honorific?.[lang];
  if (!h || !honorificMatches(name, h)) return name;
  return h + name.slice(h.length);
}

/** Namnet börjar med titeln (oavsett versal), följd av mellanslag eller slut. */
export function honorificMatches(name: string, honorific: string): boolean {
  const head = name.slice(0, honorific.length);
  const next = name.charAt(honorific.length);
  return head.toLocaleLowerCase('sv') === honorific.toLocaleLowerCase('sv') && (next === '' || next === ' ');
}

/** Tolkar "23:20" eller "anchor:fireworks-15" till festminut. */
export function resolveTimeRef(ref: string, clock: Clock, anchors: readonly AnchorInfo[]): number {
  const m = ref.match(ANCHOR_REF_RE);
  if (!m) return clock.toMinute(ref);
  const anchor = anchors.find((a) => a.id === m[1]);
  if (!anchor) throw new Error(`Okänt ankare i ${ref}`);
  return anchor.minute + (m[2] ? Number(m[2]) : 0);
}

export function buildWorldIndex(world: World): WorldIndex {
  const clock = makeClock(world.meta.partyStart);
  const duration = clock.toMinute(world.meta.partyEnd);
  const rooms = new Map(world.house.rooms.map((r) => [r.id, r]));
  const adjacent = new Map<string, Set<string>>();
  for (const r of world.house.rooms) adjacent.set(r.id, new Set());
  // Dörrar är symmetriska även om världen bara anger ena hållet.
  for (const r of world.house.rooms) {
    for (const a of r.adjacent) {
      if (!rooms.has(a) || a === r.id) continue;
      adjacent.get(r.id)?.add(a);
      adjacent.get(a)?.add(r.id);
    }
  }
  const hearing = new Map<string, Set<string>>();
  for (const r of world.house.rooms) {
    const s = new Set(adjacent.get(r.id));
    for (const h of r.hearsFrom ?? []) if (rooms.has(h) && h !== r.id) s.add(h);
    hearing.set(r.id, s);
  }
  const crowded = world.house.rooms.filter((r) => r.crowded);
  const hub =
    crowded[0]?.id ??
    [...world.house.rooms].sort((a, b) => (adjacent.get(b.id)?.size ?? 0) - (adjacent.get(a.id)?.size ?? 0))[0]?.id;
  if (!hub) throw new Error('Världen saknar rum');

  const anchors = world.anchors
    .map((a) => ({ ...a, minute: clock.toMinute(a.time) }))
    .sort((a, b) => a.minute - b.minute);

  const mw = world.meta.murderWindow;
  const murderWindow: Interval = mw
    ? { from: clock.toMinute(mw.from), to: clock.toMinute(mw.to) }
    : { from: Math.round(duration * 0.4), to: Math.round(duration * 0.8) };

  const templatesByType = new Map<ObservationType, ObservationTemplate[]>();
  for (const t of world.observationTemplates) {
    templatesByType.set(t.type, [...(templatesByType.get(t.type) ?? []), t]);
  }
  const forcedByKind = new Map<ForcedCardKind, ForcedCardTemplate[]>();
  for (const t of world.forcedCardTemplates) {
    forcedByKind.set(t.kind, [...(forcedByKind.get(t.kind) ?? []), t]);
  }
  const stickers = new Set(
    world.characters
      .map((c) => c.traits.find((t) => t.kind === 'prop')?.sticker)
      .filter((x): x is string => Boolean(x) && !isExtraSticker(x as string)),
  );
  const maxPlayers = Math.min(MAX_PLAYERS, stickers.size, world.characters.length);

  return {
    world,
    clock,
    duration,
    murderWindow,
    rooms,
    roomIds: world.house.rooms.map((r) => r.id),
    adjacent,
    hearing,
    hub,
    anchors,
    darkSpans: anchors.filter((a) => a.dark).map((a) => ({ from: a.minute, to: a.minute + Math.max(a.durationMin ?? 0, 1) })),
    characters: new Map(world.characters.map((c) => [c.id, c])),
    weapons: new Map(world.weapons.map((w) => [w.id, w])),
    props: new Map(world.props.map((p) => [p.id, p])),
    templatesByType,
    templates: new Map(world.observationTemplates.map((t) => [t.id, t])),
    forcedByKind,
    forced: new Map(world.forcedCardTemplates.map((t) => [t.id, t])),
    phrases: new Map(world.timePhrases.map((p) => [p.id, p])),
    distinctPropStickers: stickers.size,
    maxPlayers,
  };
}

/** Kortaste väg mellan två rum (BFS), valfritt med förbjudna rum. Returnerar rumslistan inklusive start och mål. */
export function shortestPath(
  idx: WorldIndex,
  from: string,
  to: string,
  blocked: (room: string) => boolean = () => false,
): string[] | null {
  if (from === to) return [from];
  const prev = new Map<string, string>([[from, from]]);
  const queue = [from];
  while (queue.length > 0) {
    const cur = queue.shift() as string;
    for (const n of idx.adjacent.get(cur) ?? []) {
      if (prev.has(n) || (n !== to && blocked(n))) continue;
      prev.set(n, cur);
      if (n === to) {
        const path = [to];
        let p = cur;
        while (p !== from) {
          path.unshift(p);
          p = prev.get(p) as string;
        }
        path.unshift(from);
        return path;
      }
      queue.push(n);
    }
  }
  return null;
}
