// Tolkning och rendering av rader.
// - timeInterval: vilket tidsintervall en tidsfras betyder (samma tolkning för generator och lösare).
// - parseLine: vad en rad påstår, uttryckt som "person X var i något av rummen S under hela intervallet I".
//   Lösaren använder bara det spelarna ser: mall-typ, rum, person (namn eller kännetecken) och tid.
// - renderObservation: text på läsarens språk.
import { capitalizeFirst, lowerFirst, type Interval } from './core';
import { nameInSentence, type Lang, type Trait, type WorldIndex } from './world';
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
  /** Kännetecknets nyckel (traitKey) -> vilka i spelet som har det. */
  traitOwners: Map<string, string[]>;
}

/** Nyckel för vilka som delar ett kännetecken: den exakta frasen, eller gruppfrasen med prefixet "broad:". */
export function traitKey(t: Trait, broad = false): string | undefined {
  if (broad) return t.broad ? `broad:${t.broad.sv}` : undefined;
  return t.phrase?.sv ?? t.label.sv;
}

export function makeLineContext(idx: WorldIndex, victimId: string, castIds: readonly string[]): LineContext {
  const traitOwners = new Map<string, string[]>();
  const add = (key: string | undefined, id: string) => {
    if (!key) return;
    const owners = traitOwners.get(key) ?? [];
    if (!owners.includes(id)) traitOwners.set(key, [...owners, id]);
  };
  for (const id of castIds) {
    for (const t of idx.characters.get(id)?.traits ?? []) {
      add(traitKey(t), id);
      add(traitKey(t, true), id);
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

/**
 * Vilka i spelet en personreferens kan syfta på, utifrån det som syns i texten (lösaren antar att alla
 * kännetecken är kända, se OPEN-QUESTIONS). Flera kännetecken: den som har alla.
 */
export function resolvePerson(ref: PersonRef, ctx: LineContext): string[] {
  if (ref.via === 'name') return [ref.charId];
  const c = ctx.idx.characters.get(ref.charId);
  let out: string[] | undefined;
  for (const tr of ref.traits ?? []) {
    const trait = c?.traits.find((t) => t.id === tr.id);
    const key = trait ? traitKey(trait, tr.broad) : undefined;
    const owners = key ? (ctx.traitOwners.get(key) ?? []) : [];
    out = out ? out.filter((x) => owners.includes(x)) : owners;
  }
  return out ?? [];
}

/** "who var i något av rooms under hela iv". who = charId eller "victim". self = ägarens eget påstående. */
export interface Claim {
  who: string;
  rooms: readonly string[];
  iv: Interval;
  self?: boolean;
}

/** Ett signalement som passar flera: "en av cands var i något av rooms under hela iv". */
export interface MaybeClaim {
  cands: string[];
  rooms: readonly string[];
  iv: Interval;
}

export interface ParsedLine {
  obs: Observation;
  iv: Interval;
  claims: Claim[];
  /** Personen i raden passar flera i spelet (vagt signalement). */
  maybe?: MaybeClaim;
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
  const claims: Claim[] = [{ who: obs.ownerId, rooms: [obs.room], iv, self: true }];
  // Man beskriver inte sig själv: ägaren räknas aldrig som den som syftas på.
  const subjects = obs.person ? resolvePerson(obs.person, ctx).filter((x) => x !== obs.ownerId) : [];
  const subject = subjects.length === 1 ? subjects[0] : undefined;
  const parsed: ParsedLine = { obs, iv, claims };
  const about = (rooms: readonly string[]) => {
    if (subject) claims.push({ who: subject, rooms, iv });
    else if (subjects.length > 1) parsed.maybe = { cands: subjects, rooms, iv };
  };
  switch (obs.type) {
    case 'presence':
    case 'redHerring':
    case 'objectCarried':
      about([obs.room]);
      break;
    case 'movement':
      about([obs.room, obs.room2 ?? obs.room]);
      break;
    case 'lastSeen':
      about([obs.room]);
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
    const phrases = (ref.traits ?? []).flatMap((tr) => {
      const t = c.traits.find((x) => x.id === tr.id);
      if (!t) return [];
      return [(tr.broad ? t.broad?.[lang] : undefined) ?? t.phrase?.[lang] ?? lowerFirst(t.label[lang])];
    });
    if (phrases.length > 0) return combinePhrases(phrases, lang);
  }
  return nameInSentence(c, lang);
}

const SOMEONE: Record<Lang, string> = { sv: 'någon ', en: 'someone ' };

/**
 * Slår ihop signalement till en fras: "någon i mörka kläder" + "någon som doftade parfym" ->
 * "någon i mörka kläder som doftade parfym"; "someone in tails" + "someone smelling of perfume" ->
 * "someone in tails, smelling of perfume". Prepositionsfraser först, bisatser/particip sist.
 */
export function combinePhrases(phrases: readonly string[], lang: Lang): string {
  if (phrases.length === 1) return phrases[0] as string;
  const head = SOMEONE[lang];
  if (!phrases.every((p) => p.startsWith(head))) return phrases.join(', ');
  const parts = phrases.map((p) => p.slice(head.length));
  const isClause = (p: string) => (lang === 'sv' ? p.startsWith('som ') : /^(who |\w+ing\b)/.test(p));
  const rank = (p: string) => (lang === 'sv' ? (p.startsWith('i ') ? 0 : p.startsWith('med ') ? 1 : 2) : p.startsWith('in ') ? 0 : p.startsWith('with ') ? 1 : 2);
  const preps = parts.filter((p) => !isClause(p)).sort((a, b) => rank(a) - rank(b));
  const clauses = parts.filter(isClause);
  if (lang === 'sv') {
    const tail = clauses.map((c, i) => (i === 0 ? c : `och ${c.replace(/^som /, '')}`));
    return head + [...preps, ...tail].join(' ');
  }
  const pre = preps.join(' ');
  const post = clauses.join(' and ');
  return head + (pre && post ? `${pre}, ${post}` : pre || post);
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
export function fillTemplate(text: string, fill: Fill, capitalize = true): string {
  const out = text.replace(/\{([a-zA-Z0-9]+)\}/g, (whole, key: string) => {
    const v = fill[key as keyof Fill];
    if (v === undefined) return whole;
    return key === 'room' || key === 'room2' ? lowerFirst(v) : v;
  });
  return capitalize ? capitalizeFirst(out) : out;
}

function observationText(obs: Observation, idx: WorldIndex, lang: Lang): string | undefined {
  return obs.herringId
    ? idx.world.redHerrings.find((h) => h.id === obs.herringId)?.text[lang]
    : idx.templates.get(obs.templateId)?.text[lang];
}

function observationFill(obs: Observation, ctx: Pick<LineContext, 'idx' | 'victimId'>, lang: Lang): Fill {
  const { idx } = ctx;
  const victim = idx.world.victims.find((v) => v.id === ctx.victimId);
  const weapon = obs.weaponId ? idx.weapons.get(obs.weaponId) : undefined;
  return {
    time: renderTime(obs.time, idx, lang),
    room: roomName(idx, obs.room, lang),
    room2: obs.room2 ? roomName(idx, obs.room2, lang) : undefined,
    person: obs.person ? renderPerson(obs.person, idx, lang) : undefined,
    object: obs.objectId ? objectName(idx, obs.objectId, lang) : undefined,
    sound: weapon?.sound?.[lang],
    victim: victim ? nameInSentence(victim, lang) : undefined,
  };
}

export function renderObservation(obs: Observation, ctx: Pick<LineContext, 'idx' | 'victimId'>, lang: Lang): string {
  const text = observationText(obs, ctx.idx, lang);
  return text ? fillTemplate(text, observationFill(obs, ctx, lang)) : '';
}

/** Mallens inledning "{time}, {room}: " – tid och rum som match-kortet redan har i sitt eget prefix. */
export const LINE_PREFIX_RE = /^\{time\},\s*\{room\}:\s*/;

/**
 * Radens innehåll utan tid och rum, med liten bokstav som mitt i en mening ("någon i mörka kläder kom in
 * från biblioteket."). För match-kortet, som redan skriver rum och fönster först. Mallar utan prefixet
 * renderas hela.
 */
export function renderObservationBody(obs: Observation, ctx: Pick<LineContext, 'idx' | 'victimId'>, lang: Lang): string {
  const text = observationText(obs, ctx.idx, lang);
  if (!text) return '';
  if (!LINE_PREFIX_RE.test(text)) return renderObservation(obs, ctx, lang);
  return fillTemplate(text.replace(LINE_PREFIX_RE, ''), observationFill(obs, ctx, lang), false);
}
