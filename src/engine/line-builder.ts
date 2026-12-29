// Bygger sanna och falska rader ur simuleringen. Varje sann rad kontrolleras mot positionerna
// med samma tolkning som lösaren använder ("hela intervallet i något av rummen").
import { overlaps, type Interval, type Rng } from './core';
import { linesConflict, parseLine, timeInterval, type LineContext, type ParsedLine } from './lines';
import { staysIn, type Positions } from './sim';
import type { ObservationTemplate, ObservationType, WorldIndex } from './world';
import type { Observation, PersonRef, TimeRef } from './types';

export interface BuildContext {
  idx: WorldIndex;
  lc: LineContext;
  pos: Positions;
  roomIdx: Map<string, number>;
  murderMinute: number;
  murderRoom: string;
  skew: Map<string, number>;
  /** Personer vars rader och omnämnanden undviks nära mordet (mördaren och de utan alibi). */
  shielded: ReadonlySet<string>;
}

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
    cands.push({ ref, iv, w });
  };
  for (const p of idx.world.timePhrases) {
    if (p.precision === 'exact') {
      if (near || opts.crowded) continue;
      for (let i = 0; i < 4; i++) {
        const t = rng.int(within.from + 5, within.to - 5);
        push({ phraseId: p.id, minute: t + skew }, 2);
      }
    } else if (p.precision === 'approx') {
      for (let d = Math.ceil((within.from + 10) / 5) * 5; d <= within.to - 10; d += 5) push({ phraseId: p.id, minute: d }, near ? 2 : 1.5);
    } else {
      for (const a of idx.anchors) push({ phraseId: p.id, anchorId: a.id }, near ? 3 : 1);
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

export function pickTemplate(
  b: BuildContext,
  rng: Rng,
  type: ObservationType,
  filter: (t: ObservationTemplate) => boolean = () => true,
): ObservationTemplate | null {
  const list = (b.idx.templatesByType.get(type) ?? []).filter(filter);
  return list.length > 0 ? rng.pick(list) : null;
}

const needs = (t: ObservationTemplate, p: string) => (t.requires ?? []).includes(p as never);

/** Personreferens; unique=true kräver namn eller ett kännetecken som bara en i spelet har. */
export function personRef(b: BuildContext, rng: Rng, charId: string, t: ObservationTemplate, unique: boolean): PersonRef | null {
  const c = b.idx.characters.get(charId);
  if (!c) return null;
  const traits = c.traits.filter((x) => x.phrase);
  const usable = unique ? traits.filter((x) => (b.lc.traitOwners.get(x.phrase?.sv ?? '') ?? []).length === 1) : traits;
  const mode = t.personAs ?? 'either';
  const wantTrait = mode === 'trait' || (mode === 'either' && rng.chance(0.6));
  if (wantTrait && usable.length > 0) {
    const prop = usable.find((x) => x.kind === 'prop');
    const trait = prop && rng.chance(0.5) ? prop : rng.pick(usable);
    return { charId, via: 'trait', traitId: trait.id };
  }
  if (mode === 'trait') return null;
  return { charId, via: 'name' };
}

/** Kontrollerar att alla påståenden i raden stämmer med simuleringen. */
export function isTrue(b: BuildContext, draft: Draft): boolean {
  const p = parseLine({ ...draft, id: 'check' }, b.lc);
  for (const c of p.claims) {
    const pos = b.pos.get(c.who);
    if (!pos) return false;
    const rooms = new Set(c.rooms.map((r) => b.roomIdx.get(r) as number));
    if (!staysIn(pos, rooms, c.iv.from, c.iv.to)) return false;
  }
  const M = b.murderMinute;
  if (p.aliveUntil !== undefined && p.aliveUntil >= M) return false;
  if (p.deadFrom !== undefined && (p.deadFrom <= M || p.deadRoom !== b.murderRoom)) return false;
  if (p.sound && (M < p.sound.iv.from || M > p.sound.iv.to || !p.sound.sources.has(b.murderRoom))) return false;
  return true;
}

export function parsedDraft(b: BuildContext, draft: Draft): ParsedLine {
  return parseLine({ ...draft, id: 'draft' }, b.lc);
}

// --- Konstruktion av radtyper ------------------------------------------------

export function presenceLine(b: BuildContext, rng: Rng, owner: string, subject: string, room: string, within: Interval, unique: boolean, prefer?: 'late' | 'early'): Draft | null {
  const t = pickTemplate(b, rng, 'presence', (x) => needs(x, 'person'));
  if (!t) return null;
  const person = personRef(b, rng, subject, t, unique);
  const time = choosePhrase(b, rng, within, { owner, crowded: b.idx.rooms.get(room)?.crowded, prefer });
  if (!person || !time) return null;
  const d: Draft = { ownerId: owner, type: 'presence', templateId: t.id, time, room, person };
  return isTrue(b, d) ? d : null;
}

/** Ägaren i `room` ser personen röra sig mellan `room` och `room2`. */
export function movementLine(b: BuildContext, rng: Rng, owner: string, subject: string, room: string, room2: string, within: Interval, unique: boolean): Draft | null {
  const t = pickTemplate(b, rng, 'movement', (x) => needs(x, 'person') && needs(x, 'room2'));
  if (!t) return null;
  const person = personRef(b, rng, subject, t, unique);
  const time = choosePhrase(b, rng, within, { owner, crowded: b.idx.rooms.get(room)?.crowded });
  if (!person || !time) return null;
  const d: Draft = { ownerId: owner, type: 'movement', templateId: t.id, time, room, room2, person };
  return isTrue(b, d) ? d : null;
}

export function lastSeenLine(b: BuildContext, rng: Rng, owner: string, room: string, within: Interval, subject: string | undefined, prefer?: 'late'): Draft | null {
  const t = pickTemplate(b, rng, 'lastSeen', (x) => needs(x, 'person') === Boolean(subject));
  if (!t) return null;
  const person = subject ? personRef(b, rng, subject, t, true) : undefined;
  if (subject && !person) return null;
  const time = choosePhrase(b, rng, within, { owner, prefer, crowded: b.idx.rooms.get(room)?.crowded });
  if (!time) return null;
  const d: Draft = { ownerId: owner, type: 'lastSeen', templateId: t.id, time, room, ...(person ? { person } : {}) };
  return isTrue(b, d) ? d : null;
}

export function foundDeadLine(b: BuildContext, rng: Rng, owner: string, within: Interval): Draft | null {
  const t = pickTemplate(b, rng, 'foundDead');
  const time = t && choosePhrase(b, rng, within, { owner, prefer: 'early', forceNear: true });
  if (!t || !time) return null;
  const d: Draft = { ownerId: owner, type: 'foundDead', templateId: t.id, time, room: b.murderRoom };
  return isTrue(b, d) ? d : null;
}

/** Ljudet från mordet. Intervallet är minst 13 min brett så att ingen enskild rad ger mordtiden. */
export function soundLine(b: BuildContext, rng: Rng, owner: string, room: string, within: Interval, weaponId: string): Draft | null {
  const t = pickTemplate(b, rng, 'sound');
  const time = t && choosePhrase(b, rng, within, { owner, mustContain: b.murderMinute, minWidth: 13, forceNear: true });
  if (!t || !time) return null;
  const d: Draft = { ownerId: owner, type: 'sound', templateId: t.id, time, room, weaponId };
  return isTrue(b, d) ? d : null;
}

export function missingLine(b: BuildContext, rng: Rng, owner: string, room: string, within: Interval, objectId: string): Draft | null {
  const t = pickTemplate(b, rng, 'objectMissing');
  const time = t && choosePhrase(b, rng, within, { owner, prefer: 'early' });
  if (!t || !time) return null;
  const d: Draft = { ownerId: owner, type: 'objectMissing', templateId: t.id, time, room, objectId };
  return isTrue(b, d) ? d : null;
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
    const ref = t ? personRef(b, rng, ev.personId, t, false) : null;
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
  return isTrue(b, d) ? d : null;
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
    const t = pickTemplate(b, rng, type, (x) => needs(x, 'person') && (type === 'presence' || needs(x, 'room2')));
    if (!t) continue;
    const person = personRef(b, rng, q, t, true);
    const time = choosePhrase(b, rng, { from: a, to: z }, { owner: input.liar, mustContain: T, crowded: idx.rooms.get(rf)?.crowded });
    if (!person || !time) continue;
    const line: Draft = {
      ownerId: input.liar,
      type,
      templateId: t.id,
      time,
      room: rf,
      ...(type === 'movement' ? { room2: rng.pick(rf2Pool) } : {}),
      person,
    };
    if (input.avoid(line)) continue;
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
        const wl = presenceLine(b, rng, w, q, rq, within, true);
        if (!wl || input.avoid(wl)) continue;
        if (!linesConflict(parsedDraft(b, wl), parsed)) continue;
        witnesses.push(wl);
        used.add(w);
        break;
      }
    }
    if (witnesses.length >= 2) return { line, witnesses };
  }
  return null;
}
