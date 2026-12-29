// Fallgeneratorn: väljer roller och mord, simulerar kvällen, härleder 10 rader per spelare
// och slumpar om tills alla kontroller före start (checks.ts) håller.
import { overlaps, Rng, type Interval } from './core';
import { checkCase, clueOf, noAlibiTarget, suspiciousSubject } from './checks';
import {
  coRuns,
  foundDeadLine,
  herringLine,
  lastSeenLine,
  makeFalseLine,
  missingLine,
  movementLine,
  parsedDraft,
  presenceLine,
  SHIELD_AFTER,
  SHIELD_BEFORE,
  soundLine,
  type BuildContext,
  type Draft,
  type HerringSpec,
} from './line-builder';
import { makeLineContext, timeInterval } from './lines';
import { simulateEvening, SimulationError, type Commitment, type ForbiddenZone } from './sim';
import { solve } from './solver';
import type {
  CaseSolution,
  CastMember,
  ClueKind,
  EngineConfig,
  GenerateOptions,
  GeneratedCase,
  LineMeta,
  LinePurpose,
  Observation,
  VictimSegment,
} from './types';
import { isExtraSticker, MIN_PLAYERS, propSticker, resolveTimeRef, shortestPath, type Character, type WorldIndex } from './world';

export const DEFAULT_CONFIG: EngineConfig = {
  observationsPerPlayer: 10,
  accompliceMinPlayers: 9,
  falseLinesMurderer: [2, 3],
  falseLinesAccomplice: 2,
  maxAttempts: 1000,
  innocentAmbiguousRate: 0.6,
  windowMax: 40,
};

export class GenerationError extends Error {}
class AttemptFailed extends Error {}
const fail = (msg: string): never => {
  throw new AttemptFailed(msg);
};

export interface GenerateDiagnostics {
  onAttemptFailed?: (reason: string) => void;
}

export function generateCase(idx: WorldIndex, opts: GenerateOptions, diag: GenerateDiagnostics = {}): GeneratedCase {
  const cfg: EngineConfig = { ...DEFAULT_CONFIG, ...opts.config };
  const players = opts.players;
  if (players < MIN_PLAYERS || players > idx.maxPlayers) {
    throw new GenerationError(`Världen stöder ${MIN_PLAYERS}–${idx.maxPlayers} spelare, inte ${players}`);
  }
  const seed = String(opts.seed);
  const base = new Rng(`${idx.world.meta.id}:${players}:${seed}`);
  let last = '';
  for (let attempt = 0; attempt < cfg.maxAttempts; attempt++) {
    const rng = base.fork(attempt);
    try {
      const c = buildAttempt(idx, cfg, players, rng, seed, attempt + 1);
      const report = checkCase(idx, c, cfg);
      if (report.ok) return c;
      last = report.failures[0] ?? 'okänt';
    } catch (e) {
      if (!(e instanceof AttemptFailed || e instanceof SimulationError)) throw e;
      last = e.message;
    }
    diag.onAttemptFailed?.(last);
  }
  throw new GenerationError(`Inget giltigt fall efter ${cfg.maxAttempts} försök (senast: ${last})`);
}

/** Hård regel: alla valda karaktärer har olika prop-sticker. */
export function pickCast(idx: WorldIndex, n: number, rng: Rng): string[] {
  const bySticker = new Map<string, Character[]>();
  for (const c of idx.world.characters) {
    const s = propSticker(c);
    if (isExtraSticker(s)) continue;
    bySticker.set(s, [...(bySticker.get(s) ?? []), c]);
  }
  if (bySticker.size < n) throw new GenerationError(`Bara ${bySticker.size} olika prop-stickers för ${n} spelare`);
  return rng.shuffle([...bySticker.keys()]).slice(0, n).map((s) => rng.pick(bySticker.get(s) as Character[]).id);
}

interface Plan {
  cast: string[];
  murderer: string;
  accomplice?: string;
  honest: string[];
  victim: string;
  weaponId: string;
  weaponRoom: string;
  mr: string;
  A: string;
  R2: string;
  M: number;
  k: number;
  F: number;
  Wt: number;
  soundClue: boolean;
  noAlibi: string[];
  zones: Map<string, string>;
  r2w: string[];
  lsHolders: string[];
  finders: string[];
  soundHolders: string[];
  missingHolders: string[];
  decoy: string;
  observer: string;
  companionIsMurderer: boolean;
}

function makePlan(idx: WorldIndex, cfg: EngineConfig, n: number, rng: Rng): Plan {
  const cast = pickCast(idx, n, rng);
  const murderer = rng.pick(cast);
  const accomplice = n >= cfg.accompliceMinPlayers ? rng.pick(cast.filter((c) => c !== murderer)) : undefined;
  const honest = cast.filter((c) => c !== murderer && c !== accomplice);
  const victim = rng.pick(idx.world.victims).id;

  const mrCands = idx.roomIds.filter((r) => idx.rooms.get(r)?.canBeMurderRoom !== false && r !== idx.hub && (idx.adjacent.get(r)?.size ?? 0) > 0);
  if (mrCands.length === 0) fail('inget mordrum');
  const mr = rng.pick(mrCands);
  const weapons = idx.world.weapons.filter((w) => w.rooms.some((r) => r !== mr && idx.rooms.has(r)));
  if (weapons.length === 0) fail('inget vapen');
  const weapon = rng.pick(weapons);
  const weaponRoom = rng.pick(weapon.rooms.filter((r) => r !== mr && idx.rooms.has(r)));

  const D = idx.duration;
  const lo = Math.max(idx.murderWindow.from, 100);
  const hi = Math.min(idx.murderWindow.to, D - 50);
  if (hi < lo) fail('mordfönstret ryms inte');
  const M = rng.int(lo, hi);
  const k = rng.int(4, 8);
  const F = M + rng.int(12, 18);
  const Wt = rng.int(Math.max(5, M - 130), M - 95);
  const masked = idx.anchors.some((a) => a.masksSound && a.minute <= M && M <= a.minute + (a.durationMin ?? 0));
  const soundClue = Boolean(!weapon.silent && weapon.sound && !masked);

  const exits = [...(idx.adjacent.get(mr) ?? [])];
  const R2 = rng.pick(exits);
  const target = noAlibiTarget(n);
  const poolSize = honest.length - target;
  if (poolSize < 2) fail('för få vittnen');
  const others = exits.filter((r) => r !== R2);
  const A = poolSize >= 5 && others.length > 0 && rng.chance(0.5) ? rng.pick(others) : R2;

  // Oskyldiga utan alibi: ensamma i varsitt rum runt mordet, gärna där deras hemlighet utspelar sig.
  const blockedRooms = new Set([mr, A, R2, idx.hub]);
  const nearMr = new Set([...exits, ...idx.roomIds.filter((r) => idx.hearing.get(r)?.has(mr))]);
  const noAlibi: string[] = [];
  const zones = new Map<string, string>();
  for (const id of rng.shuffle(honest)) {
    if (noAlibi.length >= target) break;
    const secretRoom = idx.characters.get(id)?.secret.room;
    const free = idx.roomIds.filter((r) => !blockedRooms.has(r) && ![...zones.values()].includes(r));
    if (free.length === 0) break;
    const preferred = free.filter((r) => nearMr.has(r));
    const room = secretRoom && free.includes(secretRoom) ? secretRoom : rng.pick(preferred.length > 0 && rng.chance(0.6) ? preferred : free);
    noAlibi.push(id);
    zones.set(id, room);
  }
  if (noAlibi.length < target) fail('inga rum för de utan alibi');

  const pool = rng.shuffle(honest.filter((h) => !noAlibi.includes(h)));
  const r2w = pool.slice(0, Math.min(3, pool.length));
  let rest = pool.slice(r2w.length);
  let lsHolders: string[];
  let finalA = A;
  if (A === R2) lsHolders = r2w;
  else if (rest.length >= 2) {
    lsHolders = rest.slice(0, Math.min(3, rest.length));
    rest = rest.slice(lsHolders.length);
  } else {
    finalA = R2;
    lsHolders = r2w;
  }
  const finders = rest.length >= 2 ? rest.slice(0, Math.min(3, rest.length)) : r2w.slice(0, rng.int(2, r2w.length));
  const soundHolders = soundClue ? r2w : [];
  const missingPool = rng.shuffle(honest);
  const missingHolders = missingPool.slice(0, Math.min(rng.int(2, 3), missingPool.length));
  if (missingHolders.length < 2) fail('för få som kan se att vapnet saknas');

  // Lockbetet hinner från mordrummet (slutar M-42) till sitt alibilösa rum (från M-35).
  const reachable = (id: string) => {
    const z = zones.get(id);
    return !z || (shortestPath(idx, mr, z)?.length ?? 99) - 1 <= 2;
  };
  const decoyCands = [...(accomplice && rng.chance(0.5) ? [accomplice] : []), ...rng.shuffle(honest)].filter(reachable);
  const decoy = decoyCands[0] as string;
  const observer = rng.pick(honest.filter((h) => h !== decoy && !noAlibi.includes(h)));

  return {
    cast, murderer, accomplice, honest, victim, weaponId: weapon.id, weaponRoom, mr, A: finalA, R2, M, k, F, Wt, soundClue,
    noAlibi, zones, r2w, lsHolders, finders, soundHolders, missingHolders, decoy, observer,
    companionIsMurderer: rng.chance(0.5),
  };
}

function commitmentsFor(idx: WorldIndex, p: Plan, rng: Rng): { commits: Map<string, Commitment[]>; forbidden: ForbiddenZone[] } {
  const D = idx.duration;
  const commits = new Map<string, Commitment[]>();
  const add = (who: string, room: string, from: number, to: number) => {
    const list = commits.get(who) ?? [];
    for (const c of list) {
      if (from < c.to && c.from < to) {
        if (c.room !== room) fail(`${who}: krockande åtaganden`);
        c.from = Math.min(c.from, from);
        c.to = Math.max(c.to, to);
        return;
      }
    }
    commits.set(who, [...list, { room, from, to }]);
  };
  const { M, k, F, mr, A, R2 } = p;
  add('victim', A, M - 30, M - k);
  add('victim', mr, M - k, D + 1);
  add(p.murderer, p.weaponRoom, p.Wt, p.Wt + 3);
  if (p.companionIsMurderer) add(p.murderer, A, M - 30, M - k);
  add(p.murderer, mr, M - k, M + 1);
  add(p.murderer, R2, M + 1, M + 24);
  for (const w of p.r2w) {
    const start = A === R2 ? M - 30 : M - k - 2;
    if (p.finders.includes(w)) {
      add(w, R2, start, F);
      add(w, mr, F, F + 20);
    } else add(w, R2, start, M + 24);
  }
  if (A !== R2) for (const h of p.lsHolders) add(h, A, M - 30, M - k);
  for (const f of p.finders) if (!p.r2w.includes(f)) add(f, mr, F, F + 20);
  for (const [id, room] of p.zones) add(id, room, M - 35, M + 25);
  for (const h of p.missingHolders) add(h, p.weaponRoom, p.Wt + 4, p.Wt + 26);
  add(p.decoy, mr, M - 58, M - 42);
  add(p.observer, mr, M - 58, M - 42);

  const forbidden: ForbiddenZone[] = [{ room: mr, from: M - 30, to: F, allowed: new Set(['victim', p.murderer]) }];
  for (const [id, room] of p.zones) forbidden.push({ room, from: M - 35, to: M + 25, allowed: new Set([id]) });

  // Hemliga ärenden: personen är på hemlighetens plats när det inte krockar med något annat.
  for (const id of p.cast) {
    const s = idx.characters.get(id)?.secret;
    if (!s?.room || !s.window || !rng.chance(0.8)) continue;
    const from = resolveTimeRef(s.window.from, idx.clock, idx.anchors);
    const to = resolveTimeRef(s.window.to, idx.clock, idx.anchors);
    if (to - from < 5 || from < 2 || to > D) continue;
    const travel = (r: string) => Math.max(8, 2 * ((shortestPath(idx, r, s.room as string)?.length ?? 6) - 1) + 4);
    const busy = (commits.get(id) ?? []).some((c) => from - travel(c.room) < c.to && c.from < to + travel(c.room));
    const zoned = forbidden.some((z) => z.room === s.room && from < z.to && z.from < to && !z.allowed.has(id));
    const shielded = id === p.murderer && overlaps({ from, to }, { from: M - SHIELD_BEFORE, to: M + SHIELD_AFTER });
    if (!busy && !zoned && !shielded) add(id, s.room, from, to);
  }
  return { commits, forbidden };
}

interface LineBook {
  drafts: Map<string, { d: Draft; meta: LineMeta }[]>;
  suspects: Map<string, Set<string>>;
}

export function buildAttempt(idx: WorldIndex, cfg: EngineConfig, n: number, rng: Rng, seed: string, attempts: number): GeneratedCase {
  const p = makePlan(idx, cfg, n, rng.fork('plan'));
  const { commits, forbidden } = commitmentsFor(idx, p, rng.fork('commit'));
  const pos = simulateEvening(idx, [...p.cast, 'victim'], commits, forbidden, rng.fork('sim'));
  const roomIdx = new Map(idx.roomIds.map((r, i) => [r, i]));
  const lc = makeLineContext(idx, p.victim, p.cast);
  const skew = new Map<string, number>();
  for (const id of rng.shuffle(p.cast).slice(0, rng.int(1, 2))) skew.set(id, (rng.chance(0.5) ? -1 : 1) * rng.int(2, 4));
  const b: BuildContext = {
    idx, lc, pos, roomIdx, murderMinute: p.M, murderRoom: p.mr, skew,
    shielded: new Set([p.murderer, ...p.noAlibi]),
  };
  const solution: CaseSolution = {
    murdererId: p.murderer,
    ...(p.accomplice ? { accompliceId: p.accomplice } : {}),
    weaponId: p.weaponId,
    murderRoom: p.mr,
    murderMinute: p.M,
    window: { from: p.M, to: p.M },
  };
  const book: LineBook = { drafts: new Map(p.cast.map((c) => [c, []])), suspects: new Map(p.cast.map((c) => [c, new Set()])) };
  const max = cfg.observationsPerPlayer;
  const lr = rng.fork('lines');

  const put = (d: Draft, purpose: LinePurpose, clue?: ClueKind) => {
    const list = book.drafts.get(d.ownerId) as { d: Draft; meta: LineMeta }[];
    if (list.length >= max) fail(`${d.ownerId} har för många rader`);
    list.push({ d, meta: { purpose, isFalse: purpose === 'false', ...(clue ? { clue } : {}) } });
    const s = suspiciousSubject(parsedDraft(b, d), idx, solution);
    if (s) book.suspects.get(d.ownerId)?.add(s);
  };
  const retry = (what: string, make: () => Draft | null, tries = 8): Draft => {
    for (let i = 0; i < tries; i++) {
      const d = make();
      if (d) return d;
    }
    return fail(what);
  };
  const runAround = (who: string, rooms: string[], minute: number, other?: { who: string; rooms: string[] }): Interval => {
    const a = pos.get(who) as Int16Array;
    const o = other ? (pos.get(other.who) as Int16Array) : undefined;
    const ok = (t: number) =>
      rooms.includes(idx.roomIds[a[t] as number] as string) &&
      (!o || !other || other.rooms.includes(idx.roomIds[o[t] as number] as string));
    if (!ok(minute)) return { from: minute, to: minute - 1 };
    let from = minute;
    let to = minute;
    while (from > 0 && ok(from - 1)) from--;
    while (to < a.length - 1 && ok(to + 1)) to++;
    return { from, to };
  };

  // 1. Avgörande pusselbitar.
  for (const w of p.r2w) {
    const within = runAround(w, [p.R2], p.M + 1, { who: p.murderer, rooms: [p.mr, p.R2] });
    put(retry('mördarens närvaro', () => movementLine(b, lr, w, p.murderer, p.R2, p.mr, within, true)), 'clue', 'murdererPresence');
  }
  for (const h of p.lsHolders) {
    const companion = p.companionIsMurderer ? p.murderer : rng.chance(0.6) ? p.lsHolders.find((x) => x !== h) : undefined;
    const people = companion ? [h, 'victim', companion] : [h, 'victim'];
    const run = coRuns(b, people).find((r) => r.room === p.A && r.to >= p.M - p.k - 2 && r.from <= p.M - p.k - 3);
    if (!run) fail('ingen senast-sedd-sträcka');
    const within = { from: (run as Interval).from, to: Math.min((run as Interval).to, p.M - 1) };
    const d = retry('senast sedd', () => {
      const x = lastSeenLine(b, lr, h, p.A, within, companion, 'late');
      return x && timeInterval(x.time, idx).to >= p.M - 25 ? x : null;
    });
    put(d, 'clue', 'lastSeen');
  }
  for (const h of p.soundHolders) {
    const within = runAround(h, [p.R2], p.M);
    put(retry('ljud', () => soundLine(b, lr, h, p.R2, within, p.weaponId)), 'clue', 'sound');
  }
  for (const f of p.finders) {
    const within = runAround(f, [p.mr], p.F);
    put(retry('hittad död', () => foundDeadLine(b, lr, f, within)), 'clue', 'foundDead');
  }
  for (const h of p.missingHolders) {
    const run = runAround(h, [p.weaponRoom], p.Wt + 10);
    const within = { from: Math.max(run.from, p.Wt + 3), to: run.to };
    put(retry('vapnet saknas', () => missingLine(b, lr, h, p.weaponRoom, within, p.weaponId)), 'clue', 'weaponMissing');
  }
  const clueParsed = [...book.drafts.values()].flat().map((x) => parsedDraft(b, x.d));

  // 2. Lockbetet: någon syns i mordrummet en bra stund före mordet.
  const decoyRun = coRuns(b, [p.observer, p.decoy]).find((r) => r.room === p.mr && r.from <= p.M - 50 && r.to >= p.M - 45);
  if (!decoyRun) fail('lockbetet syns inte');
  put(retry('lockbete', () => presenceLine(b, lr, p.observer, p.decoy, p.mr, decoyRun as Interval, true)), 'decoy');

  // 3. Falska rader med 2–3 motsägande vittnen var.
  const M = p.M;
  const shieldIv = { from: M - SHIELD_BEFORE, to: M + SHIELD_AFTER };
  const avoidGeneric = (d: Draft) =>
    parsedDraft(b, d).claims.some(
      (c) =>
        (b.shielded.has(c.who) && overlaps(c.iv, shieldIv)) ||
        (c.rooms.includes(p.mr) && c.iv.to > M - 45) ||
        (c.who === 'victim' && c.iv.to > M - 45),
    );
  const avoidFalse = (d: Draft) => parsedDraft(b, d).claims.some((c) => c.rooms.includes(p.mr) || c.who === 'victim');
  const suspectRooms = [...new Set([...(idx.adjacent.get(p.mr) ?? []), p.A, p.R2])].filter((r) => r !== p.mr);
  const liars: [string, number][] = [[p.murderer, rng.int(cfg.falseLinesMurderer[0], cfg.falseLinesMurderer[1])]];
  if (p.accomplice) liars.push([p.accomplice, cfg.falseLinesAccomplice]);
  const targets = p.honest.filter((h) => !p.noAlibi.includes(h));
  for (const [liar, count] of liars) {
    for (let i = 0; i < count; i++) {
      const load = new Map([...book.drafts].map(([k2, v]) => [k2, v.length]));
      const res = makeFalseLine(b, lr, {
        liar, targets, honest: p.honest, suspectRooms, clueLines: clueParsed, load, maxLoad: max - 1, avoid: avoidFalse,
      });
      if (!res) fail('ingen falsk rad med vittnen');
      const r = res as NonNullable<typeof res>;
      if (r.witnesses.some(avoidGeneric)) fail('vittne bryter alibi');
      put(r.line, 'false');
      for (const w of r.witnesses) put(w, 'witness');
    }
  }

  // 4. Startmisstankar: varje spelare misstänker 1–2 andra.
  const herrings = scheduleHerrings(b, p, rng.fork('herrings'));
  for (const owner of p.cast) {
    const sus = book.suspects.get(owner) as Set<string>;
    if (sus.size > 2) fail(`${owner} misstänker för många`);
    if (sus.size > 0) continue;
    // Förstahand: sågs med offret tidigare på kvällen. Annars: sågs intill mordrummet en timme före mordet.
    const nearMr = new Set(idx.adjacent.get(p.mr) ?? []);
    const others = rng.shuffle(p.cast.filter((c) => c !== owner));
    const candidates: (() => Draft | null)[] = [];
    for (const q of others) {
      const run = coRuns(b, [owner, 'victim', q]).find((r) => r.from <= M - 62 && r.to - r.from >= 16);
      if (run) candidates.push(() => lastSeenLine(b, lr, owner, run.room, { from: run.from, to: Math.min(run.to, M - 46) }, q));
    }
    for (const q of others) {
      const run = coRuns(b, [owner, q]).find((r) => nearMr.has(r.room) && r.to >= M - 70 && r.from <= M - 57 && r.to - r.from >= 16);
      if (run) candidates.push(() => presenceLine(b, lr, owner, q, run.room, { from: run.from, to: Math.min(run.to, M - 41) }, false));
    }
    // Sist: ett falskt spår där någon beter sig konstigt (alltid misstänkt, men ofarligt).
    const personHerrings = (idx.templatesByType.get('redHerring') ?? []).filter((t) => (t.requires ?? []).includes('person'));
    for (const q of others) {
      if (personHerrings.length === 0) break;
      const run = coRuns(b, [owner, q]).find((r) => r.room !== p.mr && r.to - r.from >= 16 && (r.to < M - 45 || r.from > M + 35));
      if (!run) continue;
      const t = rng.pick(personHerrings);
      const props = idx.world.props;
      const spec: HerringSpec = {
        templateId: t.id,
        room: run.room,
        minute: Math.round((run.from + run.to) / 2),
        personId: q,
        ...((t.requires ?? []).includes('object') && props.length > 0 ? { objectId: rng.pick(props).id } : {}),
      };
      candidates.push(() => {
        const x = herringLine(b, lr, owner, spec, run);
        if (x) herrings.push(spec);
        return x;
      });
    }
    let d: Draft | null = null;
    for (const make of candidates) {
      const x = make();
      if (x && !avoidGeneric(x) && suspiciousSubject(parsedDraft(b, x), idx, solution)) {
        d = x;
        break;
      }
    }
    if (!d) fail(`${owner} saknar startmisstanke`);
    put(d as Draft, 'suspicion');
  }

  // 5. Fyll upp med vardagliga rader tills alla har exakt 10.
  for (const owner of p.cast) fillGeneric(b, p, book, owner, max, lr, herrings, avoidGeneric, solution, put);

  return assemble(idx, p, book, pos, solution, skew, herrings, seed, attempts, n, lc);
}

function scheduleHerrings(b: BuildContext, p: Plan, rng: Rng): HerringSpec[] {
  const { idx } = b;
  const out: HerringSpec[] = [];
  const herringTemplates = idx.templatesByType.get('redHerring') ?? [];
  for (let i = 0; i < 8; i++) {
    let minute = rng.int(20, idx.duration - 20);
    if (minute > p.M - 45 && minute < p.M + 35) minute = rng.chance(0.5) ? p.M - 50 - rng.int(0, 30) : p.M + 40 + rng.int(0, 15);
    if (minute < 5 || minute > idx.duration - 5) continue;
    const world = idx.world.redHerrings.filter((h) => (h.rooms ?? []).some((r) => r !== p.mr));
    if (world.length > 0 && rng.chance(0.65)) {
      const h = rng.pick(world);
      const room = rng.pick((h.rooms ?? []).filter((r) => r !== p.mr));
      out.push({ herringId: h.id, room, minute });
      continue;
    }
    const t = herringTemplates.length > 0 ? rng.pick(herringTemplates) : undefined;
    if (!t) continue;
    const room = rng.pick(idx.roomIds.filter((r) => r !== p.mr));
    const ri = b.roomIdx.get(room) as number;
    const spec: HerringSpec = { templateId: t.id, room, minute };
    if ((t.requires ?? []).includes('person')) {
      const present = p.cast.filter((c) => b.pos.get(c)?.[minute] === ri);
      if (present.length === 0) continue;
      spec.personId = rng.pick(present);
    }
    if ((t.requires ?? []).includes('object')) {
      const secretObj = spec.personId ? idx.characters.get(spec.personId)?.secret.object : undefined;
      const props = idx.world.props.filter((x) => (x.rooms ?? []).includes(room));
      spec.objectId = secretObj && idx.props.has(secretObj) ? secretObj : (rng.pick(props.length > 0 ? props : idx.world.props)).id;
    }
    out.push(spec);
  }
  return out;
}

function fillGeneric(
  b: BuildContext,
  p: Plan,
  book: LineBook,
  owner: string,
  max: number,
  rng: Rng,
  herrings: readonly HerringSpec[],
  avoid: (d: Draft) => boolean,
  solution: CaseSolution,
  put: (d: Draft, purpose: LinePurpose) => void,
): void {
  const { idx } = b;
  const list = book.drafts.get(owner) as { d: Draft }[];
  const others = p.cast.filter((c) => c !== owner);
  const ownerPos = b.pos.get(owner) as Int16Array;
  let guard = 0;
  while (list.length < max) {
    if (++guard > 300) fail(`kunde inte fylla ${owner}`);
    const roll = rng.next();
    let d: Draft | null = null;
    if (roll < 0.15 && herrings.length > 0) {
      const ev = rng.pick(herrings);
      if (ownerPos[ev.minute] !== b.roomIdx.get(ev.room)) continue;
      let from = ev.minute;
      let to = ev.minute;
      while (from > 0 && ownerPos[from - 1] === ownerPos[ev.minute]) from--;
      while (to < ownerPos.length - 1 && ownerPos[to + 1] === ownerPos[ev.minute]) to++;
      d = herringLine(b, rng, owner, ev, { from, to });
    } else if (roll < 0.45) {
      const q = rng.pick(others);
      const qPos = b.pos.get(q) as Int16Array;
      const t = rng.int(1, ownerPos.length - 2);
      if (qPos[t] === qPos[t - 1] || ownerPos[t] !== qPos[t - 1] || ownerPos[t - 1] !== ownerPos[t]) continue;
      const x = idx.roomIds[ownerPos[t] as number] as string;
      const y = idx.roomIds[qPos[t] as number] as string;
      let from = t;
      let to = t;
      const okAt = (m: number) => ownerPos[m] === ownerPos[t] && (qPos[m] === ownerPos[t] || qPos[m] === qPos[t]);
      while (from > 0 && okAt(from - 1)) from--;
      while (to < ownerPos.length - 1 && okAt(to + 1)) to++;
      d = movementLine(b, rng, owner, q, x, y, { from, to }, false);
    } else {
      const q = rng.pick(others);
      const runs = coRuns(b, [owner, q]).filter((r) => r.to - r.from >= 10);
      if (runs.length === 0) continue;
      const r = rng.pick(runs);
      d = presenceLine(b, rng, owner, q, r.room, r, false);
    }
    if (!d || avoid(d)) continue;
    const pd = parsedDraft(b, d);
    if (clueOf(pd, solution)) continue;
    const mid = (iv: Interval) => (iv.from + iv.to) / 2;
    const crowdedTime = guard < 120 && list.some((x) => Math.abs(mid(parsedDraft(b, x.d).iv) - mid(pd.iv)) < 12);
    const dup = list.some((x) => {
      const px = parsedDraft(b, x.d);
      return x.d.type === d?.type && x.d.person?.charId === d.person?.charId && overlaps(px.iv, pd.iv);
    });
    if (dup || crowdedTime) continue;
    const s = suspiciousSubject(pd, idx, solution);
    const sus = book.suspects.get(owner) as Set<string>;
    if (s && !sus.has(s) && sus.size >= 2) continue;
    put(d, 'generic');
  }
}

function assemble(
  idx: WorldIndex,
  p: Plan,
  book: LineBook,
  pos: Map<string, Int16Array>,
  solution: CaseSolution,
  skew: Map<string, number>,
  herrings: HerringSpec[],
  seed: string,
  attempts: number,
  n: number,
  lc: ReturnType<typeof makeLineContext>,
): GeneratedCase {
  const observations: Observation[] = [];
  const meta: Record<string, LineMeta> = {};
  let counter = 0;
  for (const owner of p.cast) {
    const entries = [...(book.drafts.get(owner) ?? [])].sort(
      (a, b2) => timeInterval(a.d.time, idx).from - timeInterval(b2.d.time, idx).from,
    );
    for (const e of entries) {
      const id = `o${++counter}`;
      observations.push({ id, ...e.d });
      meta[id] = e.meta;
    }
  }
  const full = solve(observations, lc, { windowMax: DEFAULT_CONFIG.windowMax });
  const window = full.outcome?.window ?? { from: p.M, to: p.M };

  const cast: CastMember[] = p.cast.map((id) => ({
    charId: id,
    role: id === p.murderer ? 'murderer' : id === p.accomplice ? 'accomplice' : 'innocent',
    clockSkew: skew.get(id) ?? 0,
  }));
  const positions: Record<string, number[]> = {};
  for (const [k, v] of pos) positions[k] = Array.from(v);
  const suspicions: Record<string, string[]> = {};
  for (const [owner, set] of book.suspects) suspicions[owner] = [...set];

  return {
    seed,
    worldId: idx.world.meta.id,
    playerCount: n,
    attempts,
    cast,
    victimId: p.victim,
    solution: { ...solution, window },
    discoveryMinute: p.F,
    weaponRoom: p.weaponRoom,
    lastSeenRoom: p.A,
    exitRoom: p.R2,
    noAlibi: p.noAlibi,
    decoys: [p.decoy],
    observations,
    meta,
    suspicions,
    positions,
    victimTimeline: victimTimeline(idx, positions, p),
    herrings,
  };
}

function victimTimeline(idx: WorldIndex, positions: Record<string, number[]>, p: Plan): VictimSegment[] {
  const v = positions.victim ?? [];
  const out: VictimSegment[] = [];
  let start = 0;
  for (let t = 1; t <= v.length; t++) {
    const boundary = t === v.length || v[t] !== v[start] || t === p.M;
    if (!boundary) continue;
    const span = t - start;
    const withIds = p.cast.filter((c) => {
      let n2 = 0;
      for (let m = start; m < t; m++) if (positions[c]?.[m] === v[start]) n2++;
      return n2 * 2 >= span;
    });
    out.push({ room: idx.roomIds[v[start] as number] as string, from: start, to: t - 1, with: withIds });
    start = t;
  }
  return out;
}

/** Hjälp för tester: alla rum nås från festens nav. */
export function houseIsConnected(idx: WorldIndex): boolean {
  return idx.roomIds.every((r) => shortestPath(idx, idx.hub, r) !== null);
}
