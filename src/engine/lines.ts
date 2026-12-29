// Tolkning och rendering av rader.
// - timeInterval: vilket tidsintervall en tidsfras betyder (samma tolkning för generator och lösare).
// - parseLine: vad en rad påstår, uttryckt som "person X var i något av rummen S under hela intervallet I".
//   Lösaren använder bara det spelarna ser: mall-typ, rum, person (namn eller kännetecken) och tid.
// - renderObservation: text på läsarens språk.
import { capitalizeFirst, lowerFirst, type Interval } from './core';
import type { Lang, WorldIndex } from './world';
import type { Observation, PersonRef, TimeRef } from './types';

/** Exakt klockslag tolkas ±5 min (klockor kan gå fel). */
export const EXACT_TOL = 5;
/** "runt 23:35" tolkas ±10 min. */
export const APPROX_TOL = 10;
/** "strax före/efter X" tolkas som 15 min före/efter. */
export const RELATIVE_SPAN = 15;
/** "ungefär vid X" tolkas ±10 min. */
export const AROUND_TOL = 10;

export interface LineContext {
  idx: WorldIndex;
  victimId: string;
  castIds: readonly string[];
  /** Kännetecknets fras (sv) -> vilka i spelet som har den. */
  traitOwners: Map<string, string[]>;
}

export function makeLineContext(idx: WorldIndex, victimId: string, castIds: readonly string[]): LineContext {
  const traitOwners = new Map<string, string[]>();
  for (const id of castIds) {
    const c = idx.characters.get(id);
    for (const t of c?.traits ?? []) {
      const key = t.phrase?.sv ?? t.label.sv;
      const owners = traitOwners.get(key) ?? [];
      if (!owners.includes(id)) traitOwners.set(key, [...owners, id]);
    }
  }
  return { idx, victimId, castIds, traitOwners };
}

export function timeInterval(ref: TimeRef, idx: WorldIndex): Interval {
  const phrase = idx.phrases.get(ref.phraseId);
  if (!phrase) throw new Error(`Okänd tidsfras ${ref.phraseId}`);
  if (phrase.precision === 'exact') {
    const m = ref.minute ?? 0;
    return { from: m - EXACT_TOL, to: m + EXACT_TOL };
  }
  if (phrase.precision === 'approx') {
    const m = ref.minute ?? 0;
    return { from: m - APPROX_TOL, to: m + APPROX_TOL };
  }
  const anchor = idx.anchors.find((a) => a.id === ref.anchorId);
  if (!anchor) throw new Error(`Okänt ankare ${ref.anchorId ?? '-'}`);
  const a = anchor.minute;
  switch (phrase.relation) {
    case 'before':
      return { from: a - RELATIVE_SPAN, to: a - 1 };
    case 'after':
      return { from: a + 1, to: a + RELATIVE_SPAN };
    case 'during':
      return { from: a, to: a + Math.max(anchor.durationMin ?? 0, 1) };
    default:
      return { from: a - AROUND_TOL, to: a + AROUND_TOL };
  }
}

/** Vilka i spelet en personreferens kan syfta på, utifrån det som syns i texten. */
export function resolvePerson(ref: PersonRef, ctx: LineContext): string[] {
  if (ref.via === 'name') return [ref.charId];
  const trait = ctx.idx.characters.get(ref.charId)?.traits.find((t) => t.id === ref.traitId);
  if (!trait) return [];
  return ctx.traitOwners.get(trait.phrase?.sv ?? trait.label.sv) ?? [];
}

/** "who var i något av rooms under hela iv". who = charId eller "victim". */
export interface Claim {
  who: string;
  rooms: readonly string[];
  iv: Interval;
}

export interface ParsedLine {
  obs: Observation;
  iv: Interval;
  claims: Claim[];
  /** lastSeen: offret levde under hela iv -> mordet skedde efter iv.to. */
  aliveUntil?: number;
  /** foundDead: offret var dött under hela iv -> mordet skedde före iv.from. */
  deadFrom?: number;
  deadRoom?: string;
  /** sound: mordljudet hördes någon gång i iv från ett av rummen. */
  sound?: { iv: Interval; sources: ReadonlySet<string>; weapons: string[] };
  /** objectMissing på ett vapen. */
  missingWeapon?: string;
}

export function parseLine(obs: Observation, ctx: LineContext): ParsedLine {
  const iv = timeInterval(obs.time, ctx.idx);
  const claims: Claim[] = [{ who: obs.ownerId, rooms: [obs.room], iv }];
  const subjects = obs.person ? resolvePerson(obs.person, ctx) : [];
  const subject = subjects.length === 1 ? subjects[0] : undefined;
  const parsed: ParsedLine = { obs, iv, claims };
  switch (obs.type) {
    case 'presence':
    case 'redHerring':
      if (subject) claims.push({ who: subject, rooms: [obs.room], iv });
      break;
    case 'movement':
      if (subject) claims.push({ who: subject, rooms: [obs.room, obs.room2 ?? obs.room], iv });
      break;
    case 'lastSeen':
      if (subject) claims.push({ who: subject, rooms: [obs.room], iv });
      claims.push({ who: 'victim', rooms: [obs.room], iv });
      parsed.aliveUntil = iv.to;
      break;
    case 'foundDead':
      parsed.deadFrom = iv.from;
      parsed.deadRoom = obs.room;
      break;
    case 'sound': {
      const heard = ctx.idx.weapons.get(obs.weaponId ?? '');
      const text = heard?.sound?.sv;
      const weapons = text
        ? [...ctx.idx.weapons.values()].filter((w) => w.sound?.sv === text).map((w) => w.id)
        : [];
      parsed.sound = { iv, sources: ctx.idx.hearing.get(obs.room) ?? new Set(), weapons };
      break;
    }
    case 'objectMissing':
      if (obs.objectId && ctx.idx.weapons.has(obs.objectId)) parsed.missingWeapon = obs.objectId;
      break;
  }
  return parsed;
}

/** Två påståenden krockar om samma person sägs vara i helt olika rum vid samma tid. */
export function claimsConflict(a: Claim, b: Claim): boolean {
  if (a.who !== b.who || a.who === 'victim') return false;
  if (!(a.iv.from < b.iv.to && b.iv.from < a.iv.to)) return false;
  return !a.rooms.some((r) => b.rooms.includes(r));
}

export function linesConflict(a: ParsedLine, b: ParsedLine): boolean {
  for (const ca of a.claims) for (const cb of b.claims) if (claimsConflict(ca, cb)) return true;
  return false;
}

// --- Rendering -------------------------------------------------------------

export function renderTime(ref: TimeRef, idx: WorldIndex, lang: Lang): string {
  const phrase = idx.phrases.get(ref.phraseId);
  if (!phrase) return '';
  const anchor = idx.anchors.find((a) => a.id === ref.anchorId);
  return phrase.text[lang]
    .replace('{time}', ref.minute === undefined ? '' : idx.clock.toClock(ref.minute))
    .replace('{anchor}', anchor ? anchor.label[lang] : '');
}

export function roomName(idx: WorldIndex, roomId: string, lang: Lang): string {
  const r = idx.rooms.get(roomId);
  return r ? r.name[lang] : roomId;
}

export function renderPerson(ref: PersonRef, idx: WorldIndex, lang: Lang): string {
  const c = idx.characters.get(ref.charId);
  if (!c) return '';
  if (ref.via === 'trait') {
    const t = c.traits.find((x) => x.id === ref.traitId);
    if (t) return t.phrase?.[lang] ?? lowerFirst(t.label[lang]);
  }
  return c.name[lang];
}

/** {object} skrivs alltid i bestämd form. */
export function objectName(idx: WorldIndex, objectId: string, lang: Lang): string {
  const o = idx.weapons.get(objectId) ?? idx.props.get(objectId);
  if (!o) return '';
  return (o.nameDefinite ?? o.name)[lang];
}

export interface Fill {
  time?: string;
  anchor?: string;
  room?: string;
  room2?: string;
  person?: string;
  trait?: string;
  object?: string;
  sound?: string;
  victim?: string;
  window?: string;
  line?: string;
}

/** Fyller platshållare. Rumsnamn står mitt i meningen och får liten första bokstav; hela raden versaliseras. */
export function fillTemplate(text: string, fill: Fill): string {
  const out = text.replace(/\{([a-zA-Z0-9]+)\}/g, (whole, key: string) => {
    const v = fill[key as keyof Fill];
    if (v === undefined) return whole;
    return key === 'room' || key === 'room2' ? lowerFirst(v) : v;
  });
  return capitalizeFirst(out);
}

export function renderObservation(obs: Observation, ctx: Pick<LineContext, 'idx' | 'victimId'>, lang: Lang): string {
  const { idx } = ctx;
  const text = obs.herringId
    ? idx.world.redHerrings.find((h) => h.id === obs.herringId)?.text[lang]
    : idx.templates.get(obs.templateId)?.text[lang];
  if (!text) return '';
  const victim = idx.world.victims.find((v) => v.id === ctx.victimId);
  const weapon = obs.weaponId ? idx.weapons.get(obs.weaponId) : undefined;
  return fillTemplate(text, {
    time: renderTime(obs.time, idx, lang),
    room: roomName(idx, obs.room, lang),
    room2: obs.room2 ? roomName(idx, obs.room2, lang) : undefined,
    person: obs.person ? renderPerson(obs.person, idx, lang) : undefined,
    object: obs.objectId ? objectName(idx, obs.objectId, lang) : undefined,
    sound: weapon?.sound?.[lang],
    victim: victim?.name[lang],
  });
}
