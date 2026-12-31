// Bygger sanna och falska rader ur simuleringen. Varje sann rad kontrolleras mot positionerna
// med samma tolkning som lösaren använder ("hela intervallet i något av rummen"), och rörelserader
// byggs bara ur riktiga övergångar mellan rum i den minutvisa simuleringen.
import { overlaps, type Interval, type Rng } from './core';
import type { DifficultyProfile } from './difficulty';
import { linesConflict, parseLine, renderObservation, timeInterval, type LineContext, type ParsedLine } from './lines';
import { staysIn, type Positions } from './sim';
import type { ObservationTemplate, ObservationType, Trait, WorldIndex } from './world';
import type { Observation, PersonRef, TimeRef, TraitRef } from './types';

/** Vad som redan finns i fallet: för att undvika identisk text och upprepningar hos samma spelare. */
export interface Usage {
  texts: Set<string>;
  templates: Map<string, Map<string, number>>;
  parsed: Map<string, ParsedLine[]>;
}

export interface BuildContext {
  idx: WorldIndex;
  lc: LineContext;
  pos: Positions;
  roomIdx: Map<string, number>;
  murderMinute: number;
  murderRoom: string;
  /** När kroppen hittas. Inga rader om mordrummet efter fyndet (utom "hittad död"). */
  discovery: number;
  skew: Map<string, number>;
  /** Personer vars rader och omnämnanden undviks nära mordet (mördaren och de utan alibi). */
  shielded: ReadonlySet<string>;
  profile: DifficultyProfile;
  usage: Usage;
  /** Tidiga försök: gör om när mördarens närvarorad bara kan peka ut hen (se uniqueRetry). Sena försök: tillåt. */
  strictUnique?: boolean;
}

/** Samma mall högst så här många gånger hos en spelare. */
export const TEMPLATE_REPEAT_MAX = 2;
/** Mordets nyckelögonblick: här skrivs personer aldrig vid namn (minuter före mordet / efter fyndet). */
export const KEY_BEFORE = 45;
export const KEY_AFTER = 10;

export type Draft = Omit<Observation, 'id'>;

/** Rader nära mordet skrivs med ungefärliga eller relativa tider. */
export const NEAR_MURDER = 40;
/** Inga allmänna rader om mördaren/de utan alibi i detta spann runt mordet. */
export const SHIELD_BEFORE = 40;
export const SHIELD_AFTER = 30;

export function isNear(b: BuildContext, iv: Interval): boolean {
  return overlaps(iv, { from: b.murderMinute - NEAR_MURDER, to: b.murderMinute + NEAR_MURDER });
}

interface PhraseOpts {
  owner: string;
  mustContain?: number;
  minWidth?: number;
  prefer?: 'late' | 'early';
  crowded?: boolean;
  forceNear?: boolean;
  /** Tillåt tider under mörka ankare (bara ljudrader). */
  allowDark?: boolean;
}

/** Väljer en tidsfras vars tolkade intervall ligger helt inom `within`. */
export function choosePhrase(b: BuildContext, rng: Rng, within: Interval, opts: PhraseOpts): TimeRef | null {
  const { idx } = b;
  const near = opts.forceNear || isNear(b, within);
  const skew = b.skew.get(opts.owner) ?? 0;
  const cands: { ref: TimeRef; iv: Interval; w: number }[] = [];
  const push = (ref: TimeRef, w: number) => {
    const iv = timeInterval(ref, idx);
    if (iv.from < within.from || iv.to > within.to) return;
    if (opts.mustContain !== undefined && (opts.mustContain < iv.from || opts.mustContain > iv.to)) return;
    if (opts.minWidth !== undefined && iv.to - iv.from < opts.minWidth) return;
    if (isNear(b, iv) && idx.phrases.get(ref.phraseId)?.precision === 'exact') return;
    if (!opts.allowDark && inDark(b, iv)) return;
    cands.push({ ref, iv, w });
  };
  const w = b.profile.phraseWeights;
  for (const p of idx.world.timePhrases) {
    if (p.precision === 'exact') {
      if (near || opts.crowded) continue;
      for (let i = 0; i < 4; i++) {
        const t = rng.int(within.from + 5, within.to - 5);
        push({ phraseId: p.id, minute: t + skew }, 2 * w.exact);
      }
    } else if (p.precision === 'approx') {
      for (let d = Math.ceil((within.from + 10) / 5) * 5; d <= within.to - 10; d += 5) push({ phraseId: p.id, minute: d }, (near ? 2 : 1.5) * w.approx);
    } else {
      for (const a of idx.anchors) push({ phraseId: p.id, anchorId: a.id }, (near ? 3 : 1) * w.relative);
    }
  }
  if (cands.length === 0) return null;
  let pool = cands;
  if (opts.prefer === 'late') {
    const best = Math.max(...cands.map((c) => c.iv.to));
    pool = cands.filter((c) => c.iv.to >= best - 3);
  } else if (opts.prefer === 'early') {
    const best = Math.min(...cands.map((c) => c.iv.from));
    pool = cands.filter((c) => c.iv.from <= best + 3);
  }
  const total = pool.reduce((s, c) => s + c.w, 0);
  let r = rng.next() * total;
  for (const c of pool) {
    r -= c.w;
    if (r <= 0) return c.ref;
  }
  return (pool[pool.length - 1] as { ref: TimeRef }).ref;
}

/** Sammanhängande minuter då alla personer var i samma rum. */
const coRunCache = new WeakMap<Positions, Map<string, { room: string; from: number; to: number }[]>>();

export function coRuns(b: BuildContext, people: readonly string[]): { room: string; from: number; to: number }[] {
  let cache = coRunCache.get(b.pos);
  if (!cache) {
    cache = new Map();
    coRunCache.set(b.pos, cache);
  }
  const key = people.join('|');
  const hit = cache.get(key);
  if (hit) return hit;
  const out = computeCoRuns(b, people);
  cache.set(key, out);
  return out;
}

function computeCoRuns(b: BuildContext, people: readonly string[]): { room: string; from: number; to: number }[] {
  const arrays = people.map((p) => b.pos.get(p));
  if (arrays.some((a) => !a)) return [];
  const first = arrays[0] as Int16Array;
  const out: { room: string; from: number; to: number }[] = [];
  let start = -1;
  for (let t = 0; t <= first.length; t++) {
    const same = t < first.length && arrays.every((a) => (a as Int16Array)[t] === first[t]);
    const cont = same && start >= 0 && first[t] === first[start];
    if (same && start < 0) start = t;
    else if (!cont && start >= 0) {
      out.push({ room: b.idx.roomIds[first[start] as number] as string, from: start, to: t - 1 });
      start = same ? t : -1;
    }
  }
  return out;
}

/** Mallar av en typ; mallar som ägaren redan använt TEMPLATE_REPEAT_MAX gånger väljs bara om inget annat finns. */
export function pickTemplate(
  b: BuildContext,
  rng: Rng,
  type: ObservationType,
  filter: (t: ObservationTemplate) => boolean = () => true,
  owner?: string,
): ObservationTemplate | null {
  const list = (b.idx.templatesByType.get(type) ?? []).filter(filter);
  if (list.length === 0) return null;
  const used = owner ? b.usage.templates.get(owner) : undefined;
  const fresh = used ? list.filter((t) => (used.get(t.id) ?? 0) < TEMPLATE_REPEAT_MAX) : list;
  return rng.pick(fresh.length > 0 ? fresh : list);
}

const needs = (t: ObservationTemplate, p: string) => (t.requires ?? []).includes(p as never);

/** Spann då ett mörkt ankare pågår och iv överlappar. */
export function inDark(b: Pick<BuildContext, 'idx'>, iv: Interval): boolean {
  return b.idx.darkSpans.some((s) => iv.from <= s.to && s.from <= iv.to);
}

const HEARD_KINDS = new Set(['voice', 'scent']);

/**
 * Hur personen beskrivs:
 * - 'social': namn om mallen är ett direkt möte (social) – annars som 'any'. Generatorn ger bara 'social'
 *   för rader utanför mordets nyckelögonblick.
 * - 'any': ett kännetecken (ibland gruppfrasen, enligt nivåns broadGenericRate).
 * - 'unique': ett kännetecken som bara en i spelet har (falska rader, vittnen, alibin).
 * I mörker (dark-ankare) bara röst och doft, aldrig namn eller synintryck.
 */
export type RefMode = 'social' | 'any' | 'unique';

export function personRef(b: BuildContext, rng: Rng, charId: string, t: ObservationTemplate, mode: RefMode, dark = false): PersonRef | null {
  const c = b.idx.characters.get(charId);
  if (!c) return null;
  const as = t.personAs ?? 'either';
  if (mode === 'social' && t.social && as !== 'trait' && !dark) return { charId, via: 'name' };
  if (as === 'name') return null;
  let traits = c.traits.filter((x) => x.phrase);
  if (dark) traits = traits.filter((x) => HEARD_KINDS.has(x.kind));
  if (mode === 'unique') traits = traits.filter((x) => (b.lc.traitOwners.get(x.phrase?.sv ?? '') ?? []).length === 1);
  if (traits.length === 0) return null;
  const prop = traits.find((x) => x.kind === 'prop');
  const trait = prop && rng.chance(0.4) ? prop : rng.pick(traits);
  const broad = mode === 'any' && Boolean(trait.broad) && rng.chance(b.profile.broadGenericRate);
  return { charId, via: 'trait', traits: [{ id: trait.id, ...(broad ? { broad: true } : {}) }] };
}

/** Signalement ur givna kännetecken. */
export function traitRef(charId: string, traits: readonly (Trait | TraitRef)[], broad = false): PersonRef {
  return { charId, via: 'trait', traits: traits.map((t) => ({ id: t.id, ...(broad || ('broad' in t && t.broad) ? { broad: true } : {}) })) };
}

/** Övergångar för personen mellan room och room2 inom [from, to]: minuten då personen står i det nya rummet. */
export function transitions(b: BuildContext, who: string, room: string, room2: string, from: number, to: number): { minute: number; dir: 'to' | 'from' }[] {
  const pos = b.pos.get(who);
  if (!pos) return [];
  const r = b.roomIdx.get(room);
  const r2 = b.roomIdx.get(room2);
  const out: { minute: number; dir: 'to' | 'from' }[] = [];
  for (let m = Math.max(1, from); m <= Math.min(to, pos.length - 1); m++) {
    if (pos[m - 1] === r && pos[m] === r2) out.push({ minute: m, dir: 'to' });
    if (pos[m - 1] === r2 && pos[m] === r) out.push({ minute: m, dir: 'from' });
  }
  return out;
}

/** Kontrollerar att alla påståenden i raden stämmer med simuleringen, och att rörelser är riktiga övergångar. */
export function isTrue(b: BuildContext, draft: Draft): boolean {
  const p = parseLine({ ...draft, id: 'check' }, b.lc);
  for (const c of p.claims) {
    const pos = b.pos.get(c.who);
    if (!pos) return false;
    const rooms = new Set(c.rooms.map((r) => b.roomIdx.get(r) as number));
    if (!staysIn(pos, rooms, c.iv.from, c.iv.to)) return false;
  }
  if (draft.type === 'movement' && draft.person && draft.room2) {
    // Även när signalementet är vagt: personen raden gäller rörde sig faktiskt så inom tidsfrasens tolkning.
    const dir = b.idx.templates.get(draft.templateId)?.direction;
    const tr = transitions(b, draft.person.charId, draft.room, draft.room2, p.iv.from, p.iv.to);
    if (!tr.some((x) => x.dir === dir)) return false;
    const pos = b.pos.get(draft.person.charId) as Int16Array;
    const rooms = new Set([b.roomIdx.get(draft.room) as number, b.roomIdx.get(draft.room2) as number]);
    if (!staysIn(pos, rooms, p.iv.from, p.iv.to)) return false;
  }
  if (p.maybe && draft.person && draft.type !== 'movement') {
    const pos = b.pos.get(draft.person.charId) as Int16Array;
    if (!staysIn(pos, new Set(p.maybe.rooms.map((r) => b.roomIdx.get(r) as number)), p.iv.from, p.iv.to)) return false;
  }
  const M = b.murderMinute;
  if (p.aliveUntil !== undefined && p.aliveUntil >= M) return false;
  if (p.deadFrom !== undefined && (p.deadFrom <= M || p.deadRoom !== b.murderRoom)) return false;
  if (p.sound && (M < p.sound.iv.from || M > p.sound.iv.to || !p.sound.sources.has(b.murderRoom))) return false;
  return true;
}

/**
 * Raden går att uppfatta och motsäger inte fyndet: under mörka ankare bara ljud, röst och doft (mallar med
 * heard, kännetecken av typen voice/scent, inga namn); inga rader om mordrummet efter att kroppen hittats.
 */
export function fits(b: BuildContext, draft: Draft): boolean {
  const iv = timeInterval(draft.time, b.idx);
  if (inDark(b, iv) && draft.type !== 'sound') {
    const heard = draft.herringId
      ? b.idx.world.redHerrings.find((h) => h.id === draft.herringId)?.heard
      : b.idx.templates.get(draft.templateId)?.heard;
    if (!heard) return false;
    if (draft.person) {
      if (draft.person.via === 'name') return false;
      const c = b.idx.characters.get(draft.person.charId);
      const kinds = (draft.person.traits ?? []).map((tr) => c?.traits.find((x) => x.id === tr.id)?.kind ?? 'other');
      if (kinds.some((k) => !HEARD_KINDS.has(k))) return false;
    }
  }
  if (draft.type !== 'foundDead' && iv.to >= b.discovery && (draft.room === b.murderRoom || draft.room2 === b.murderRoom)) return false;
  return true;
}

/** Inte identisk text med en annan rad i spelet, och inte samma slags rad om samma person i samma rum vid samma tid hos samma spelare. */
export function fresh(b: BuildContext, draft: Draft): boolean {
  if (b.usage.texts.has(renderObservation({ ...draft, id: 'fresh' }, b.lc, 'sv'))) return false;
  if (!draft.person) return true;
  const iv = timeInterval(draft.time, b.idx);
  const mine = b.usage.parsed.get(draft.ownerId) ?? [];
  return !mine.some((x) => x.obs.type === draft.type && x.obs.person?.charId === draft.person?.charId && x.obs.room === draft.room && overlaps(x.iv, iv));
}

/** En sann rad som går att uppfatta och inte upprepar något. */
export function ok(b: BuildContext, draft: Draft): boolean {
  return isTrue(b, draft) && fits(b, draft) && fresh(b, draft);
}

/** Registrerar en rad som lagts i fallet. */
export function register(b: BuildContext, draft: Draft): void {
  b.usage.texts.add(renderObservation({ ...draft, id: 'reg' }, b.lc, 'sv'));
  const t = b.usage.templates.get(draft.ownerId) ?? new Map<string, number>();
  if (draft.templateId) t.set(draft.templateId, (t.get(draft.templateId) ?? 0) + 1);
  b.usage.templates.set(draft.ownerId, t);
  const list = b.usage.parsed.get(draft.ownerId) ?? [];
  list.push(parsedDraft(b, draft));
  b.usage.parsed.set(draft.ownerId, list);
}

export function parsedDraft(b: BuildContext, draft: Draft): ParsedLine {
  return parseLine({ ...draft, id: 'draft' }, b.lc);
}

// --- Konstruktion av radtyper ------------------------------------------------

export function presenceLine(
  b: BuildContext,
  rng: Rng,
  owner: string,
  subject: string,
  room: string,
  within: Interval,
  mode: RefMode,
  opts: { prefer?: 'late' | 'early'; ref?: PersonRef; social?: boolean } = {},
): Draft | null {
  const t = pickTemplate(b, rng, 'presence', (x) => needs(x, 'person') && (opts.social === undefined || Boolean(x.social) === opts.social), owner);
  if (!t) return null;
  const time = choosePhrase(b, rng, within, { owner, crowded: b.idx.rooms.get(room)?.crowded, prefer: opts.prefer });
  if (!time) return null;
  const person = opts.ref ?? personRef(b, rng, subject, t, mode, inDark(b, timeInterval(time, b.idx)));
  if (!person) return null;
  const d: Draft = { ownerId: owner, type: 'presence', templateId: t.id, time, room, person };
  return ok(b, d) ? d : null;
}

/** Punkt 7 (31 dec): ägaren ser personen bära på föremålet (mordvapnet efter att det tagits) i rummet. */
export function carriedLine(
  b: BuildContext,
  rng: Rng,
  owner: string,
  subject: string,
  room: string,
  within: Interval,
  mode: RefMode,
  objectId: string,
): Draft | null {
  const t = pickTemplate(b, rng, 'objectCarried', (x) => needs(x, 'person') && needs(x, 'object'), owner);
  if (!t) return null;
  const time = choosePhrase(b, rng, within, { owner, crowded: b.idx.rooms.get(room)?.crowded });
  if (!time) return null;
  const person = personRef(b, rng, subject, t, mode, inDark(b, timeInterval(time, b.idx)));
  if (!person) return null;
  const d: Draft = { ownerId: owner, type: 'objectCarried', templateId: t.id, time, room, person, objectId };
  return ok(b, d) ? d : null;
}

/**
 * Ägaren i `room` ser personen gå mellan `room` och `room2`. Byggs bara ur en riktig övergång i
 * simuleringen inom `within`; mallens riktning (direction) följer övergången och tidsfrasen omfattar den.
 */
export function movementLine(
  b: BuildContext,
  rng: Rng,
  owner: string,
  subject: string,
  room: string,
  room2: string,
  within: Interval,
  mode: RefMode,
  ref?: PersonRef,
): Draft | null {
  const tr = transitions(b, subject, room, room2, within.from, within.to);
  if (tr.length === 0) return null;
  const move = rng.pick(tr);
  const t = pickTemplate(b, rng, 'movement', (x) => needs(x, 'person') && needs(x, 'room2') && x.direction === move.dir, owner);
  if (!t) return null;
  const time = choosePhrase(b, rng, within, { owner, mustContain: move.minute, crowded: b.idx.rooms.get(room)?.crowded });
  if (!time) return null;
  const person = ref ?? personRef(b, rng, subject, t, mode, inDark(b, timeInterval(time, b.idx)));
  if (!person) return null;
  const d: Draft = { ownerId: owner, type: 'movement', templateId: t.id, time, room, room2, person };
  return ok(b, d) ? d : null;
}

export function lastSeenLine(b: BuildContext, rng: Rng, owner: string, room: string, within: Interval, subject: string | undefined, prefer?: 'late', ref?: PersonRef): Draft | null {
  const t = pickTemplate(b, rng, 'lastSeen', (x) => needs(x, 'person') === Boolean(subject), owner);
  if (!t) return null;
  const time = choosePhrase(b, rng, within, { owner, prefer, crowded: b.idx.rooms.get(room)?.crowded });
  if (!time) return null;
  const person = subject ? (ref ?? personRef(b, rng, subject, t, 'unique', inDark(b, timeInterval(time, b.idx)))) : undefined;
  if (subject && !person) return null;
  const d: Draft = { ownerId: owner, type: 'lastSeen', templateId: t.id, time, room, ...(person ? { person } : {}) };
  return ok(b, d) ? d : null;
}

export function foundDeadLine(b: BuildContext, rng: Rng, owner: string, within: Interval): Draft | null {
  const t = pickTemplate(b, rng, 'foundDead', undefined, owner);
  const time = t && choosePhrase(b, rng, within, { owner, prefer: 'early', forceNear: true });
  if (!t || !time) return null;
  const d: Draft = { ownerId: owner, type: 'foundDead', templateId: t.id, time, room: b.murderRoom };
  return ok(b, d) ? d : null;
}

/** Ljudet från mordet. Intervallet är minst 13 min brett så att ingen enskild rad ger mordtiden. */
export function soundLine(b: BuildContext, rng: Rng, owner: string, room: string, within: Interval, weaponId: string): Draft | null {
  const t = pickTemplate(b, rng, 'sound', undefined, owner);
  const time = t && choosePhrase(b, rng, within, { owner, mustContain: b.murderMinute, minWidth: 13, forceNear: true, allowDark: true });
  if (!t || !time) return null;
  const d: Draft = { ownerId: owner, type: 'sound', templateId: t.id, time, room, weaponId };
  return ok(b, d) ? d : null;
}

export function missingLine(b: BuildContext, rng: Rng, owner: string, room: string, within: Interval, objectId: string): Draft | null {
  const t = pickTemplate(b, rng, 'objectMissing', undefined, owner);
  const time = t && choosePhrase(b, rng, within, { owner, prefer: 'early' });
  if (!t || !time) return null;
  const d: Draft = { ownerId: owner, type: 'objectMissing', templateId: t.id, time, room, objectId };
  return ok(b, d) ? d : null;
}

export interface HerringSpec {
  herringId?: string;
  templateId?: string;
  room: string;
  minute: number;
  personId?: string;
  objectId?: string;
}

export function herringLine(b: BuildContext, rng: Rng, owner: string, ev: HerringSpec, within: Interval): Draft | null {
  const time = choosePhrase(b, rng, within, { owner, mustContain: ev.minute });
  if (!time) return null;
  let person: PersonRef | undefined;
  if (ev.personId) {
    const t = b.idx.templates.get(ev.templateId ?? '');
    const ref = t ? personRef(b, rng, ev.personId, t, 'any', inDark(b, timeInterval(time, b.idx))) : null;
    if (!ref) return null;
    person = ref;
  }
  const d: Draft = {
    ownerId: owner,
    type: 'redHerring',
    templateId: ev.templateId ?? '',
    ...(ev.herringId ? { herringId: ev.herringId } : {}),
    time,
    room: ev.room,
    ...(person ? { person } : {}),
    ...(ev.objectId ? { objectId: ev.objectId } : {}),
  };
  return ok(b, d) ? d : null;
}

// --- Falska rader ------------------------------------------------------------

export interface FalseLineResult {
  line: Draft;
  witnesses: Draft[];
}

export interface FalseLineInput {
  liar: string;
  /** Oskyldiga som kan ramas in (har vittnen). */
  targets: readonly string[];
  /** Oskyldiga som får bära motsägande rader. */
  honest: readonly string[];
  /** Rummen som lögnen helst placerar någon i (nära mordrummet). */
  suspectRooms: readonly string[];
  clueLines: readonly ParsedLine[];
  /** Hur många rader varje spelare redan har. */
  load: ReadonlyMap<string, number>;
  maxLoad: number;
  avoid: (d: Draft) => boolean;
  /** Minsta antal motsägande vittnen (EngineConfig.falseLineWitnesses). */
  minWitnesses?: number;
}

/**
 * Byter person (eller tid) i en sann iakttagelse: målet Q var i rummet Rq, lögnen placerar Q i Rf.
 * Sanna rader från 2–3 andra oskyldiga som såg Q i Rq motsäger lögnen.
 */
export function makeFalseLine(b: BuildContext, rng: Rng, input: FalseLineInput): FalseLineResult | null {
  const { idx } = b;
  const M = b.murderMinute;
  for (let attempt = 0; attempt < 40; attempt++) {
    const q = rng.pick(input.targets);
    const near = rng.chance(0.75);
    const T = near ? rng.int(M - 70, M + 25) : rng.int(25, idx.duration - 25);
    const qPos = b.pos.get(q);
    if (!qPos || T < 0 || T >= qPos.length) continue;
    const rq = idx.roomIds[qPos[T] as number] as string;
    let a = T;
    let z = T;
    while (a > 0 && qPos[a - 1] === qPos[T]) a--;
    while (z < qPos.length - 1 && qPos[z + 1] === qPos[T]) z++;
    const roomsPool = (rng.chance(0.7) ? input.suspectRooms : idx.roomIds).filter((r) => r !== rq && r !== b.murderRoom);
    if (roomsPool.length === 0) continue;
    const rf = rng.pick(roomsPool);
    const useMove = rng.chance(0.4);
    const rf2Pool = [...(idx.adjacent.get(rf) ?? [])].filter((r) => r !== rq && r !== b.murderRoom);
    const type: ObservationType = useMove && rf2Pool.length > 0 ? 'movement' : 'presence';
    const t = pickTemplate(
      b,
      rng,
      type,
      (x) => needs(x, 'person') && !x.social && (type === 'presence' || (needs(x, 'room2') && Boolean(x.direction))),
      input.liar,
    );
    if (!t) continue;
    const time = choosePhrase(b, rng, { from: a, to: z }, { owner: input.liar, mustContain: T, crowded: idx.rooms.get(rf)?.crowded });
    if (!time) continue;
    const person = personRef(b, rng, q, t, 'unique', inDark(b, timeInterval(time, idx)));
    if (!person) continue;
    const line: Draft = {
      ownerId: input.liar,
      type,
      templateId: t.id,
      time,
      room: rf,
      ...(type === 'movement' ? { room2: rng.pick(rf2Pool) } : {}),
      person,
    };
    if (input.avoid(line) || !fits(b, line) || !fresh(b, line)) continue;
    const parsed = parsedDraft(b, line);
    if (parsed.claims.some((c) => c.rooms.includes(b.murderRoom))) continue;
    if (input.clueLines.some((cl) => linesConflict(parsed, cl))) continue;

    const witnesses: Draft[] = [];
    const used = new Set<string>();
    for (const w of rng.shuffle(input.honest)) {
      if (witnesses.length >= 3) break;
      if (w === q || w === input.liar || used.has(w)) continue;
      if ((input.load.get(w) ?? 0) >= input.maxLoad) continue;
      const run = coRuns(b, [w, q]).find((r) => r.room === rq && overlaps(r, parsed.iv));
      if (!run) continue;
      const within = { from: Math.max(run.from, parsed.iv.from - 20), to: Math.min(run.to, parsed.iv.to + 20) };
      for (let k = 0; k < 4; k++) {
        const wl = presenceLine(b, rng, w, q, rq, within, 'unique', { social: false });
        if (!wl || input.avoid(wl)) continue;
        if (!linesConflict(parsedDraft(b, wl), parsed)) continue;
        witnesses.push(wl);
        used.add(w);
        break;
      }
    }
    if (witnesses.length >= (input.minWitnesses ?? 2)) return { line, witnesses };
  }
  return null;
}
