// Fallgeneratorn: väljer roller och mord, simulerar kvällen, härleder 5 rader per spelare (alla spelarantal)
// och slumpar om tills alla kontroller före start (checks.ts) håller. Går det inte med de strikta kraven
// (i praktiken vid 4 spelare) används den kompakta reservnivån COMPACT_FALLBACK, se generateCase.
import { overlaps, Rng, type Interval } from './core';
import { checkCase, clueOf, noAlibiTarget, observationsFor, suspiciousSubject } from './checks';

export { observationsFor };
import { difficultyProfile, herringTarget, lureTarget, type DifficultyProfile } from './difficulty';
import {
  coRuns,
  foundDeadLine,
  herringLine,
  KEY_AFTER,
  KEY_BEFORE,
  lastSeenLine,
  carriedLine,
  makeFalseLine,
  missingLine,
  movementLine,
  parsedDraft,
  presenceLine,
  register,
  SHIELD_AFTER,
  SHIELD_BEFORE,
  soundLine,
  traitRef,
  type BuildContext,
  type Draft,
  type HerringSpec,
  TEMPLATE_REPEAT_MAX,
} from './line-builder';
import { makeLineContext, resolvePerson, timeInterval, type Claim } from './lines';
import { simulateEvening, SimulationError, type Commitment, type ForbiddenZone } from './sim';
import { solve } from './solver';
import type {
  CaseSolution,
  CastMember,
  ClueKind,
  Difficulty,
  EngineConfig,
  GenerateOptions,
  GeneratedCase,
  LineMeta,
  LinePurpose,
  Observation,
  PersonRef,
  VictimSegment,
} from './types';
import { isExtraSticker, MIN_PLAYERS, propSticker, resolveTimeRef, shortestPath, type Character, type WorldIndex } from './world';

export const DEFAULT_CONFIG: EngineConfig = {
  observationsPerPlayer: 5,
  clueHolders: 2,
  falseLineWitnesses: 2,
  requireDetainedSolvable: true,
  accompliceMinPlayers: 9,
  falseLinesMurderer: [2, 3],
  falseLinesAccomplice: 2,
  maxAttempts: 3000,
  innocentAmbiguousRate: 0.6,
  windowMax: 40,
};

/**
 * Reservnivån när inget fall klarar de strikta kraven (B10: vid 4 spelare ryms inte 5 sorters pusselbitar
 * × 2 innehavare + lögner med 2 vittnen i 20 rader). Reglerna för spelet är desamma (5 rader, 5 omgångar);
 * bara generatorns marginaler krymper: varje pusselbit hos en spelare, en motsägelse per lögn, 1–2 lögner,
 * och fallet behöver inte gå att lösa med varje enskild spelare häktad. Lösbart med alla rader krävs fortfarande.
 */
export const COMPACT_FALLBACK: Partial<EngineConfig> = {
  clueHolders: 1,
  falseLineWitnesses: 1,
  falseLinesMurderer: [1, 2],
  requireDetainedSolvable: false,
};
/** Konfigurationen ett fall kontrolleras mot: den kompakta för fall ur reservnivån. */
export function configFor(c: Pick<GeneratedCase, 'compact'>, base: EngineConfig = DEFAULT_CONFIG): EngineConfig {
  return c.compact ? { ...base, ...COMPACT_FALLBACK } : base;
}
/** Strikta försök före reservnivån när den strikta nivån i praktiken aldrig lyckas (4 spelare). */
const STRICT_TRIES_SMALL = 200;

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
  const difficulty: Difficulty = opts.difficulty ?? 'medium';
  // Valda karaktärer kontrolleras före försöken: ett fel där är permanent, inte ett misslyckat försök.
  const cast = opts.cast ? validCast(idx, players, opts.cast) : undefined;
  // Medel behåller samma seedström som tidigare; andra nivåer får en egen.
  const base = new Rng(`${idx.world.meta.id}:${players}:${seed}${difficulty === 'medium' ? '' : `:${difficulty}`}`);
  const run = (c: EngineConfig, tries: number, stream: string): GeneratedCase | string => {
    let last = '';
    for (let attempt = 0; attempt < tries; attempt++) {
      const rng = stream ? base.fork(stream).fork(attempt) : base.fork(attempt);
      try {
        const g = buildAttempt(idx, c, players, rng, seed, attempt + 1, difficulty, cast);
        const report = checkCase(idx, g, c);
        if (report.ok) return g;
        last = report.failures[0] ?? 'okänt';
      } catch (e) {
        if (!(e instanceof AttemptFailed || e instanceof SimulationError)) throw e;
        last = e.message;
      }
      diag.onAttemptFailed?.(last);
    }
    return last;
  };
  // Små sällskap: den strikta nivån lyckas i praktiken aldrig med 5 rader, så den får färre försök.
  const small = players <= MIN_PLAYERS && !opts.config?.clueHolders;
  const strict = run(cfg, small ? Math.min(cfg.maxAttempts, STRICT_TRIES_SMALL) : cfg.maxAttempts, '');
  if (typeof strict !== 'string') return strict;
  if (opts.config?.clueHolders === undefined) {
    const compactCfg: EngineConfig = { ...cfg, ...COMPACT_FALLBACK };
    const compact = run(compactCfg, cfg.maxAttempts, 'compact');
    if (typeof compact !== 'string') return { ...compact, compact: true };
    throw new GenerationError(`Inget giltigt fall efter ${cfg.maxAttempts} försök, inte heller kompakt (senast: ${compact})`);
  }
  throw new GenerationError(`Inget giltigt fall efter ${cfg.maxAttempts} försök (senast: ${strict})`);
}

/** Hård regel: alla valda karaktärer har olika prop-sticker. */
export function pickCast(idx: WorldIndex, n: number, rng: Rng, chosen?: readonly string[]): string[] {
  if (chosen) return validCast(idx, n, chosen);
  const bySticker = new Map<string, Character[]>();
  for (const c of idx.world.characters) {
    const s = propSticker(c);
    if (isExtraSticker(s)) continue;
    bySticker.set(s, [...(bySticker.get(s) ?? []), c]);
  }
  if (bySticker.size < n) throw new GenerationError(`Bara ${bySticker.size} olika prop-stickers för ${n} spelare`);
  return rng.shuffle([...bySticker.keys()]).slice(0, n).map((s) => rng.pick(bySticker.get(s) as Character[]).id);
}

/** Valda karaktärer: rätt antal, finns i världen, olika prop-stickers. */
function validCast(idx: WorldIndex, n: number, chosen: readonly string[]): string[] {
  if (chosen.length !== n) throw new GenerationError(`${chosen.length} valda karaktärer för ${n} spelare`);
  const missing = chosen.find((id) => !idx.characters.has(id));
  if (missing) throw new GenerationError(`Okänd karaktär: ${missing}`);
  const stickers = chosen.map((id) => propSticker(idx.characters.get(id) as Character));
  if (new Set(stickers).size !== n) throw new GenerationError('Två valda karaktärer har samma kännetecken');
  return [...chosen];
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
  /** Lockbeten: oskyldiga utan alibi som går från mordrummet in i sitt rum (intill) strax före fönstret. */
  lures: { who: string; witness: string; room: string }[];
  r2w: string[];
  lsHolders: string[];
  finders: string[];
  soundHolders: string[];
  missingHolders: string[];
  /** Punkt 7: vittnen som ser mördaren bära på vapnet en stund efter att det tagits (rum och minut). */
  carriers: { who: string; room: string; at: number }[];
  decoy: string;
  observer: string;
  companionIsMurderer: boolean;
}

/** Varje avgörande pusselbit finns hos exakt så här många spelare (beslut 29 dec, OPEN-QUESTIONS). */
export const CLUE_HOLDERS = DEFAULT_CONFIG.clueHolders;

function makePlan(idx: WorldIndex, cfg: EngineConfig, profile: DifficultyProfile, n: number, rng: Rng, chosen?: readonly string[]): Plan {
  const cast = pickCast(idx, n, rng, chosen);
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
  const lureRooms: string[] = [];
  for (const id of rng.shuffle(honest)) {
    if (noAlibi.length >= target) break;
    const secretRoom = idx.characters.get(id)?.secret.room;
    const free = idx.roomIds.filter((r) => !blockedRooms.has(r) && ![...zones.values()].includes(r));
    if (free.length === 0) break;
    // Lockbeten behöver ett rum med dörr till mordrummet; övriga gärna nära mordrummet eller vid hemligheten.
    const doors = free.filter((r) => exits.includes(r));
    let room: string;
    if (lureRooms.length < lureTarget(n, profile) && doors.length > 0) {
      room = rng.pick(doors);
      lureRooms.push(id);
    } else {
      const preferred = free.filter((r) => nearMr.has(r));
      room = secretRoom && free.includes(secretRoom) ? secretRoom : rng.pick(preferred.length > 0 && rng.chance(0.6) ? preferred : free);
    }
    noAlibi.push(id);
    zones.set(id, room);
  }
  if (noAlibi.length < target) fail('inga rum för de utan alibi');

  const pool = rng.shuffle(honest.filter((h) => !noAlibi.includes(h)));
  const r2w = pool.slice(0, cfg.clueHolders);
  if (r2w.length < cfg.clueHolders) fail('för få vittnen');
  let rest = pool.slice(r2w.length);
  let lsHolders: string[];
  let finalA = A;
  if (A === R2) lsHolders = r2w;
  else if (rest.length >= cfg.clueHolders) {
    lsHolders = rest.slice(0, cfg.clueHolders);
    rest = rest.slice(lsHolders.length);
  } else {
    finalA = R2;
    lsHolders = r2w;
  }
  const finders = rest.length >= cfg.clueHolders ? rest.slice(0, cfg.clueHolders) : r2w;
  const soundHolders = soundClue ? r2w : [];
  const missingHolders = rng.shuffle(honest).slice(0, cfg.clueHolders);
  if (missingHolders.length < cfg.clueHolders) fail('för få som kan se att vapnet saknas');

  // Lockbetet hinner från mordrummet (slutar M-42) till sitt alibilösa rum (från M-35).
  const reachable = (id: string) => {
    const z = zones.get(id);
    return !z || (shortestPath(idx, mr, z)?.length ?? 99) - 1 <= 2;
  };
  const decoyCands = [...(accomplice && rng.chance(0.5) ? [accomplice] : []), ...rng.shuffle(honest)].filter(reachable);
  const decoy = decoyCands[0] as string;
  const observer = rng.pick(honest.filter((h) => h !== decoy && !noAlibi.includes(h)));

  // Lockbetenas vittnen står i lockbetets rum en stund innan det blir förbjudet för andra (M-35).
  const lures: Plan['lures'] = [];
  const busyEarly = new Set([decoy, observer, ...noAlibi]);
  for (const who of lureRooms) {
    const witness = rng.shuffle(honest.filter((h) => !busyEarly.has(h)))[0];
    if (!witness) break;
    busyEarly.add(witness);
    lures.push({ who, witness, room: zones.get(who) as string });
  }

  // Vapnet hos mördaren tidigare på kvällen: Wt+28..M-60, så att det inte krockar med att vapnet saknas
  // (Wt+4..Wt+26), lockbetet (M-58..M-42) eller rummen runt mordet. Inte i mordrummet.
  const carrierRooms = idx.roomIds.filter((r) => r !== mr);
  const carriers = (idx.templatesByType.get('objectCarried') ?? []).length === 0 ? [] : rng
    .shuffle(honest)
    .slice(0, cfg.clueHolders)
    .reduce<Plan['carriers']>((acc, who) => {
      const at = rng.int(Wt + 28, M - 66);
      // Mördaren kan inte vara i två rum samtidigt: nära i tid = samma scen som förra vittnet.
      const near = acc.find((c) => Math.abs(c.at - at) < 15);
      return [...acc, near ? { who, room: near.room, at: near.at } : { who, room: rng.pick(carrierRooms), at }];
    }, []);

  return {
    cast, murderer, accomplice, honest, victim, weaponId: weapon.id, weaponRoom, mr, A: finalA, R2, M, k, F, Wt, soundClue,
    noAlibi, zones, lures, r2w, lsHolders, finders, soundHolders, missingHolders, carriers, decoy, observer,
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
  for (const l of p.lures) {
    add(l.who, mr, M - 58, LURE_EXIT(M));
    add(l.who, l.room, LURE_EXIT(M), M - 35);
    add(l.witness, l.room, M - 56, M - 36);
  }
  for (const [id, room] of p.zones) add(id, room, M - 35, M + 25);
  for (const h of p.missingHolders) add(h, p.weaponRoom, p.Wt + 4, p.Wt + 26);
  add(p.decoy, mr, M - 58, M - 42);
  add(p.observer, mr, M - 58, M - 42);
  for (const c of p.carriers) {
    add(p.murderer, c.room, c.at, c.at + 5);
    add(c.who, c.room, c.at - 1, c.at + 6);
  }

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

/** Minuten då lockbetet går från mordrummet in i sitt rum. */
const LURE_EXIT = (M: number) => M - 41;

interface LineBook {
  drafts: Map<string, { d: Draft; meta: LineMeta }[]>;
  suspects: Map<string, Set<string>>;
}

export function buildAttempt(
  idx: WorldIndex,
  cfg: EngineConfig,
  n: number,
  rng: Rng,
  seed: string,
  attempts: number,
  difficulty: Difficulty = 'medium',
  cast?: readonly string[],
): GeneratedCase {
  const profile = difficultyProfile(difficulty);
  const p = makePlan(idx, cfg, profile, n, rng.fork('plan'), cast);
  const { commits, forbidden } = commitmentsFor(idx, p, rng.fork('commit'));
  const pos = simulateEvening(idx, [...p.cast, 'victim'], commits, forbidden, rng.fork('sim'));
  const roomIdx = new Map(idx.roomIds.map((r, i) => [r, i]));
  const lc = makeLineContext(idx, p.victim, p.cast);
  const skew = new Map<string, number>();
  for (const id of rng.shuffle(p.cast).slice(0, rng.int(1, 2))) skew.set(id, (rng.chance(0.5) ? -1 : 1) * rng.int(2, 4));
  const b: BuildContext = {
    strictUnique: attempts <= cfg.maxAttempts / 3,
    idx, lc, pos, roomIdx, murderMinute: p.M, murderRoom: p.mr, discovery: p.F, skew,
    shielded: new Set([p.murderer, ...p.noAlibi]),
    profile,
    usage: { texts: new Set(), templates: new Map(), parsed: new Map() },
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
  const max = observationsFor(cfg, p.cast.length);
  const lr = rng.fork('lines');
  const M = p.M;

  const load = (owner: string) => (book.drafts.get(owner) as unknown[]).length;
  const put = (d: Draft, purpose: LinePurpose, clue?: ClueKind) => {
    const list = book.drafts.get(d.ownerId) as { d: Draft; meta: LineMeta }[];
    if (list.length >= max) fail(`${d.ownerId} har för många rader`);
    list.push({ d, meta: { purpose, isFalse: purpose === 'false', ...(clue ? { clue } : {}) } });
    register(b, d);
    const s = suspiciousSubject(parsedDraft(b, d), idx, solution);
    if (s) book.suspects.get(d.ownerId)?.add(s);
  };
  const retry = (what: string, make: () => Draft | null, tries = 12): Draft => {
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

  // 1. Avgörande pusselbitar, var och en hos exakt två spelare.
  const refs = murdererRefs(b, p, lr);
  const presenceLines: Draft[] = [];
  p.r2w.forEach((w, i) => {
    const within = runAround(w, [p.R2], M + 1, { who: p.murderer, rooms: [p.mr, p.R2] });
    const ref = refs.lines[i] as PersonRef;
    const d = retry('mördarens närvaro', () => movementLine(b, lr, w, p.murderer, p.R2, p.mr, within, 'unique', ref));
    put(d, 'clue', 'murdererPresence');
    presenceLines.push(d);
  });
  for (const h of p.lsHolders) {
    const companion = p.companionIsMurderer ? p.murderer : rng.chance(0.6) ? p.lsHolders.find((x) => x !== h) : undefined;
    const people = companion ? [h, 'victim', companion] : [h, 'victim'];
    const run = coRuns(b, people).find((r) => r.room === p.A && r.to >= M - p.k - 2 && r.from <= M - p.k - 3);
    if (!run) fail('ingen senast-sedd-sträcka');
    const within = { from: (run as Interval).from, to: Math.min((run as Interval).to, M - 1) };
    const d = retry('senast sedd', () => {
      const ref = companion === p.murderer && refs.companion.length > 0 ? lr.pick(refs.companion) : undefined;
      const x = lastSeenLine(b, lr, h, p.A, within, companion, 'late', ref);
      return x && timeInterval(x.time, idx).to >= M - 25 ? x : null;
    });
    put(d, 'clue', 'lastSeen');
  }
  for (const h of p.soundHolders) {
    const within = runAround(h, [p.R2], M);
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

  // 1b. Alibin för dem som delar mördarens vaga signalement: andra vittnen placerar dem någon annanstans.
  const shieldIv = { from: M - SHIELD_BEFORE, to: M + SHIELD_AFTER };
  const busyNear = (id: string) => b.shielded.has(id) || id === p.accomplice;
  for (const [i, d] of presenceLines.entries()) {
    const iv = timeInterval(d.time, idx);
    for (const other of refs.sharers[i] ?? []) {
      let made = 0;
      for (const h of lr.shuffle(p.honest)) {
        if (made >= 2) break;
        if (h === other || busyNear(h) || load(h) >= max - 1) continue;
        const run = coRuns(b, [h, other]).find((r) => r.room !== p.mr && r.room !== p.R2 && r.from <= iv.to && r.to >= iv.from);
        if (!run) continue;
        const within = { from: Math.max(run.from, iv.from - 12), to: Math.min(run.to, iv.to + 12) };
        for (let k = 0; k < 6; k++) {
          const a = presenceLine(b, lr, h, other, run.room, within, 'unique', { social: false });
          if (a && overlaps(timeInterval(a.time, idx), iv) && !clueOf(parsedDraft(b, a), solution)) {
            put(a, 'alibi');
            made++;
            break;
          }
        }
      }
    }
  }

  // 2. Lockbetet: någon syns i mordrummet en bra stund före mordet.
  const decoyRun = coRuns(b, [p.observer, p.decoy]).find((r) => r.room === p.mr && r.from <= M - 50 && r.to >= M - 45);
  if (!decoyRun) fail('lockbetet syns inte');
  put(retry('lockbete', () => presenceLine(b, lr, p.observer, p.decoy, p.mr, decoyRun as Interval, 'unique', { social: false })), 'decoy');

  // 2b. Lockrader: oskyldiga utan alibi går från mordrummet in i sitt rum strax före mordfönstret,
  //     helst med ett signalement som mördaren delar. Fel fönster pekar då på fel person.
  for (const l of p.lures) {
    const within = { from: M - 56, to: M - 36 };
    const ref = lureRef(b, p, l.who, lr);
    const d = retry('lockrad', () => movementLine(b, lr, l.witness, l.who, l.room, p.mr, within, 'unique', ref), 8);
    put(d, 'lure');
  }

  // 3. Falska rader med 2–3 motsägande vittnen var.
  const subjectClaims = (d: Draft): Claim[] => {
    const pd = parsedDraft(b, d);
    return pd.maybe && d.person ? [...pd.claims, { who: d.person.charId, rooms: pd.maybe.rooms, iv: pd.maybe.iv }] : pd.claims;
  };
  const avoidGeneric = (d: Draft) =>
    subjectClaims(d).some(
      (c) =>
        (b.shielded.has(c.who) && overlaps(c.iv, shieldIv)) ||
        (c.rooms.includes(p.mr) && c.iv.to > M - 45) ||
        (c.who === 'victim' && c.iv.to > M - 45),
    );
  const avoidFalse = (d: Draft) => subjectClaims(d).some((c) => c.rooms.includes(p.mr) || c.who === 'victim');
  const suspectRooms = [...new Set([...(idx.adjacent.get(p.mr) ?? []), p.A, p.R2])].filter((r) => r !== p.mr);
  const liars: [string, number][] = [[p.murderer, rng.int(cfg.falseLinesMurderer[0], cfg.falseLinesMurderer[1])]];
  if (p.accomplice) liars.push([p.accomplice, cfg.falseLinesAccomplice]);
  const targets = p.honest.filter((h) => !p.noAlibi.includes(h));
  for (const [liar, count] of liars) {
    for (let i = 0; i < count; i++) {
      const loads = new Map([...book.drafts].map(([k2, v]) => [k2, v.length]));
      const res = makeFalseLine(b, lr, {
        liar, targets, honest: p.honest, suspectRooms, clueLines: clueParsed, load: loads, maxLoad: max - 1, avoid: avoidFalse, minWitnesses: cfg.falseLineWitnesses,
      });
      if (!res) fail('ingen falsk rad med vittnen');
      const r = res as NonNullable<typeof res>;
      if (r.witnesses.some(avoidGeneric)) fail('vittne bryter alibi');
      put(r.line, 'false');
      for (const w of r.witnesses) put(w, 'witness');
    }
  }

  // 3b. Punkt 7 (31 dec): vem som hade mordvapnet tidigare. Vittnet ser mördaren (signalement, aldrig namn)
  //     bära på vapnet en stund efter att det tagits. Lätt: exakt kännetecken; medel: vilket som helst, ibland
  //     en gruppfras. Minst en sådan rad per fall; den andra bara om vittnet har plats kvar.
  const carryMode = profile.murdererRef === 'unique' ? 'unique' : 'any';
  let carried = 0;
  for (const c of p.carriers) {
    if (load(c.who) >= max) continue;
    const run = coRuns(b, [c.who, p.murderer]).find((r) => r.room === c.room && r.from <= c.at + 5 && r.to >= c.at && r.from > p.Wt + 3 && r.to < M - 35);
    if (!run) continue;
    for (let tries = 0; tries < 8; tries++) {
      const d = carriedLine(b, lr, c.who, p.murderer, c.room, run, carryMode, p.weaponId);
      if (d && !avoidGeneric(d) && (book.suspects.get(c.who)?.size ?? 0) < 2) {
        put(d, 'clue');
        carried++;
        break;
      }
    }
  }
  if (p.carriers.length > 0 && carried === 0) fail('ingen såg vapnet');

  // 4. Startmisstankar: varje spelare misstänker 1–2 andra.
  const herrings = scheduleHerrings(b, p, rng.fork('herrings'));
  for (const owner of p.cast) {
    const sus = book.suspects.get(owner) as Set<string>;
    if (sus.size > 2) fail(`${owner} misstänker för många`);
    if (sus.size > 0) continue;
    if (load(owner) >= max) fail(`${owner} saknar plats för startmisstanke`);
    // Förstahand: sågs med offret tidigare på kvällen. Annars: sågs intill mordrummet en timme före mordet.
    const nearMr = new Set(idx.adjacent.get(p.mr) ?? []);
    const others = rng.shuffle(p.cast.filter((c) => c !== owner));
    const candidates: { make: () => Draft | null; purpose: LinePurpose }[] = [];
    for (const q of others) {
      const run = coRuns(b, [owner, 'victim', q]).find((r) => r.from <= M - 62 && r.to - r.from >= 16);
      if (run) candidates.push({ make: () => lastSeenLine(b, lr, owner, run.room, { from: run.from, to: Math.min(run.to, M - 46) }, q), purpose: 'suspicion' });
    }
    for (const q of others) {
      const run = coRuns(b, [owner, q]).find((r) => nearMr.has(r.room) && r.to >= M - 70 && r.from <= M - 57 && r.to - r.from >= 16);
      if (run) {
        candidates.push({
          make: () => presenceLine(b, lr, owner, q, run.room, { from: run.from, to: Math.min(run.to, M - 41) }, 'any', { social: false }),
          purpose: 'suspicion',
        });
      }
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
      candidates.push({
        make: () => {
          const x = herringLine(b, lr, owner, spec, run);
          if (x) herrings.push(spec);
          return x;
        },
        purpose: 'herring',
      });
    }
    let chosen: { d: Draft; purpose: LinePurpose } | undefined;
    for (const c of candidates) {
      const x = c.make();
      if (x && !avoidGeneric(x) && suspiciousSubject(parsedDraft(b, x), idx, solution)) {
        chosen = { d: x, purpose: c.purpose };
        break;
      }
    }
    if (!chosen) fail(`${owner} saknar startmisstanke`);
    put((chosen as { d: Draft }).d, (chosen as { purpose: LinePurpose }).purpose);
  }

  // 5. Röda trådar: minst 1, minst 2 från 9 spelare (plus nivåns extra).
  const sus2 = (owner: string, d: Draft) => {
    const s = suspiciousSubject(parsedDraft(b, d), idx, solution);
    const set = book.suspects.get(owner) as Set<string>;
    return !s || set.has(s) || set.size < 2;
  };
  const herringCount = () => [...book.drafts.values()].flat().filter((x) => x.d.type === 'redHerring').length;
  const wanted = herringTarget(n, profile);
  for (const ev of rng.shuffle(herrings)) {
    if (herringCount() >= wanted) break;
    const ri = roomIdx.get(ev.room) as number;
    for (const owner of rng.shuffle(p.cast)) {
      if (load(owner) >= max) continue;
      const op = pos.get(owner) as Int16Array;
      if (op[ev.minute] !== ri) continue;
      const run = runAround(owner, [ev.room], ev.minute);
      const d = herringLine(b, lr, owner, ev, run);
      if (d && !avoidGeneric(d) && sus2(owner, d)) {
        put(d, 'herring');
        break;
      }
    }
  }
  if (herringCount() < wanted) fail('för få röda trådar');

  // 6. Namngivna sociala möten (pratade/skålade/dansade med X) utanför mordets nyckelögonblick.
  const keyIv = { from: M - KEY_BEFORE, to: p.F + KEY_AFTER };
  for (const owner of p.cast) {
    const want = Math.min(profile.namedSocialMax, max - load(owner) - 2);
    let made = 0;
    for (let tries = 0; tries < 12 && made < want; tries++) {
      const q = rng.pick(p.cast.filter((c) => c !== owner));
      const runs = coRuns(b, [owner, q]).filter((r) => r.to - r.from >= 10 && r.room !== p.mr && !overlaps(r, keyIv));
      if (runs.length === 0) continue;
      // Helst utanför samlingsrummet, så att inte allt hamnar i salongen (Lekas L1).
      const away = runs.filter((r) => r.room !== idx.hub);
      const r = rng.pick(away.length > 0 && rng.chance(0.8) ? away : runs);
      const d = presenceLine(b, lr, owner, q, r.room, r, 'social', { social: true });
      if (!d || d.person?.via !== 'name' || avoidGeneric(d) || overlaps(timeInterval(d.time, idx), keyIv)) continue;
      if (clueOf(parsedDraft(b, d), solution) || !sus2(owner, d)) continue;
      put(d, 'social');
      made++;
    }
  }

  // 7. Fyll upp tills alla har exakt max rader: helst runt mordet (alibin), med tak för tidig utfyllnad.
  for (const owner of p.cast) fillGeneric(b, p, book, owner, max, lr, herrings, avoidGeneric, solution, put);

  return assemble(idx, p, book, pos, solution, skew, herrings, seed, attempts, n, lc, difficulty);
}

/**
 * Hur raderna vid mordrummet beskriver mördaren (en per vittne) och vilka andra som passar varje
 * signalement (de får alibin). Lätt: exakta kännetecken, ibland två i samma rad. Medel: gruppfraser som
 * minst en annan i spelet delar, och där alla andra som passar går att placera någon annanstans
 * (inte de utan alibi och inte någon som står vid mordrummet) – eller två gruppfraser som korsade bara
 * passar mördaren. Finns inget sådant: ett exakt kännetecken.
 */
function murdererRefs(b: BuildContext, p: Plan, rng: Rng): { lines: PersonRef[]; sharers: string[][]; companion: PersonRef[] } {
  const c = b.idx.characters.get(p.murderer) as Character;
  const specific = c.traits.filter((t) => t.phrase);
  const pickSpecific = (avoid: string[]): PersonRef => {
    const pool = specific.filter((t) => !avoid.includes(t.id));
    const list = pool.length > 0 ? pool : specific;
    if (b.profile.doubleTraitRate > 0 && list.length >= 2 && rng.chance(b.profile.doubleTraitRate)) {
      return traitRef(p.murderer, rng.shuffle(list).slice(0, 2));
    }
    return traitRef(p.murderer, [rng.pick(list)]);
  };
  if (b.profile.murdererRef === 'unique') {
    const first = pickSpecific([]);
    const second = pickSpecific((first.traits ?? []).map((t) => t.id));
    return { lines: [first, second], sharers: [[], []], companion: specific.map((t) => traitRef(p.murderer, [t])) };
  }
  const M = p.M;
  const placeable = (id: string, owner: string) => {
    if (p.noAlibi.includes(id) || id === owner) return false;
    for (let t = M - 10; t <= M + 12; t++) if ([p.mr, p.R2].includes(b.idx.roomIds[(b.pos.get(id) as Int16Array)[t] as number] as string)) return false;
    return p.honest.some((h) => h !== id && h !== owner && !b.shielded.has(h) && coRuns(b, [h, id]).some((r) => r.room !== p.mr && r.room !== p.R2 && r.from <= M + 12 && r.to >= M - 10));
  };
  const broad = c.traits.filter((t) => t.broad);
  const options: PersonRef[] = [];
  for (const t of broad) options.push(traitRef(p.murderer, [t], true));
  for (let i = 0; i < broad.length; i++) for (let j = i + 1; j < broad.length; j++) options.push(traitRef(p.murderer, [broad[i] as Character['traits'][number], broad[j] as Character['traits'][number]], true));
  const chosen: PersonRef[] = [];
  const sharers: string[][] = [];
  for (const owner of p.r2w) {
    const scored = options
      .map((ref) => {
        const others = resolvePerson(ref, b.lc).filter((x) => x !== owner && x !== p.murderer);
        const ok = others.every((o) => placeable(o, owner));
        const score = !ok ? -1 : others.length > 0 ? 3 - (ref.traits?.length ?? 1) + 0.1 * Math.min(others.length, 3) : (ref.traits?.length ?? 1) > 1 ? 1 : 0.5;
        return { ref, others, score };
      })
      .filter((x) => x.score >= 0)
      .filter((x) => x.others.length > 0 || !chosen.some((r) => JSON.stringify(r) === JSON.stringify(x.ref)) || options.length === 1);
    const best = Math.max(-1, ...scored.map((x) => x.score));
    const top = scored.filter((x) => x.score >= best - 0.2);
    // Medel från 6 spelare: mördarens närvarorad får aldrig ensam peka ut hen (Lekas punkt 1).
    // Medel: en närvarorad som ensam pekar ut mördaren gör fallet för lätt (Lekas punkt 1). Från 8 spelare
    // görs försöket oftast om i stället, så att delade signalement vinner utan att generatorn fastnar.
    if (b.strictUnique && p.cast.length >= 8 && !top.some((x) => x.others.length > 0) && rng.chance(b.profile.uniqueRetry)) fail('mördaren pekas ut entydigt');
    if (top.length === 0) {
      chosen.push(pickSpecific([]));
      sharers.push([]);
      continue;
    }
    const shared = top.filter((x) => x.others.length > 0);
    const pick = rng.pick(shared.length > 0 ? shared : top);
    chosen.push(pick.ref);
    sharers.push(pick.others);
  }
  return { lines: chosen, sharers, companion: broad.map((t) => traitRef(p.murderer, [t], true)) };
}

/** Lockradens signalement: helst en gruppfras som mördaren också har (medel), annars ett kännetecken. */
function lureRef(b: BuildContext, p: Plan, who: string, rng: Rng): PersonRef | undefined {
  const c = b.idx.characters.get(who) as Character;
  const m = b.idx.characters.get(p.murderer) as Character;
  const shared = c.traits.filter((t) => t.broad && m.traits.some((x) => x.broad?.sv === t.broad?.sv));
  if (shared.length > 0) return traitRef(who, [rng.pick(shared)], true);
  const broad = c.traits.filter((t) => t.broad);
  if (broad.length > 0 && rng.chance(0.5)) return traitRef(who, [rng.pick(broad)], true);
  return undefined;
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

/** Vardagliga rader: runt mordet (alibin) blir 'alibi', resten 'generic' (utfyllnad) med tak per spelare. */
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
  const { idx, profile } = b;
  const M = p.M;
  const list = book.drafts.get(owner) as { d: Draft; meta: LineMeta }[];
  const others = p.cast.filter((c) => c !== owner);
  const ownerPos = b.pos.get(owner) as Int16Array;
  const shielded = b.shielded.has(owner);
  const critical = { from: M - SHIELD_BEFORE, to: M + SHIELD_AFTER };
  const isEarly = (iv: Interval) => iv.to < M - 60;
  const purposeOf = (iv: Interval): LinePurpose => (overlaps(iv, critical) ? 'alibi' : 'generic');
  const count = (pred: (x: { d: Draft; meta: LineMeta }) => boolean) => list.filter(pred).length;
  // Rumsfördelningen i hela spelet, så att utfyllnaden inte hamnar i samma rum som allt annat.
  const roomCount = (room: string) => {
    let k = 0;
    for (const v of book.drafts.values()) for (const x of v) if (x.d.room === room) k++;
    return k;
  };
  const total = () => [...book.drafts.values()].reduce((s2, v) => s2 + v.length, 0);
  const crowdedRoom = (room: string) => total() >= 20 && (roomCount(room) + 1) / (total() + 1) > profile.roomShareMax;
  /** Utanför mordet: av tre slumpade minuter väljs den där ägaren står i det minst använda rummet. */
  const pickMinute = () => {
    let best = rng.int(2, ownerPos.length - 3);
    for (let k = 0; k < 2; k++) {
      const alt = rng.int(2, ownerPos.length - 3);
      const room = (m: number) => idx.roomIds[ownerPos[m] as number] as string;
      if (roomCount(room(alt)) < roomCount(room(best))) best = alt;
    }
    return best;
  };
  let guard = 0;
  while (list.length < max) {
    if (++guard > 400) fail(`kunde inte fylla ${owner}`);
    const relax = guard > 250;
    const fillers = count((x) => x.meta.purpose === 'generic');
    const early = count((x) => x.meta.purpose === 'generic' && isEarly(timeInterval(x.d.time, idx)));
    // Var på kvällen nästa rad ska ligga: runt mordet (om ägaren får rader där) eller var som helst.
    // När utfyllnaden är full blir nästa rad ett möte (se nedan), inte fler alibin runt mordet.
    const wantCritical = !shielded && rng.chance(profile.criticalBias);
    const t = wantCritical ? rng.int(critical.from, critical.to) : pickMinute();
    const roll = rng.next();
    let d: Draft | null = null;
    if (roll < 0.12 && herrings.length > 0) {
      const ev = rng.pick(herrings);
      if (ownerPos[ev.minute] !== b.roomIdx.get(ev.room)) continue;
      let from = ev.minute;
      let to = ev.minute;
      while (from > 0 && ownerPos[from - 1] === ownerPos[ev.minute]) from--;
      while (to < ownerPos.length - 1 && ownerPos[to + 1] === ownerPos[ev.minute]) to++;
      d = herringLine(b, rng, owner, ev, { from, to });
    } else if (roll < 0.45) {
      // Rörelse: en riktig övergång där någon går in i eller ut ur ägarens rum.
      const x = idx.roomIds[ownerPos[t] as number] as string;
      const q = rng.pick(others);
      const qPos = b.pos.get(q) as Int16Array;
      let m = -1;
      for (let k = Math.max(1, t - 12); k <= Math.min(qPos.length - 1, t + 12); k++) {
        if (qPos[k] !== qPos[k - 1] && (qPos[k] === ownerPos[t] || qPos[k - 1] === ownerPos[t]) && ownerPos[k] === ownerPos[t] && ownerPos[k - 1] === ownerPos[t]) {
          m = k;
          break;
        }
      }
      if (m < 0) continue;
      const yIdx = qPos[m] === ownerPos[t] ? qPos[m - 1] : qPos[m];
      const y = idx.roomIds[yIdx as number] as string;
      const okAt = (k: number) => ownerPos[k] === ownerPos[t] && (qPos[k] === ownerPos[t] || qPos[k] === yIdx);
      let from = m;
      let to = m;
      while (from > 0 && okAt(from - 1)) from--;
      while (to < ownerPos.length - 1 && okAt(to + 1)) to++;
      d = movementLine(b, rng, owner, q, x, y, { from, to }, 'any');
    } else {
      const q = rng.pick(others);
      // Ett möte (skålade/pratade med någon, via signalement) i stället för en innehållslös rad när ägaren
      // redan har sin utfyllnad, och ibland annars (Lekas L1).
      const used = b.usage.templates.get(owner);
      const socialLeft = (idx.templatesByType.get('presence') ?? []).some((x) => x.social && (used?.get(x.id) ?? 0) < TEMPLATE_REPEAT_MAX);
      const wantSocial = socialLeft && (fillers >= profile.maxFillerPerPlayer || rng.chance(0.3));
      // Mötet får ligga när som helst på kvällen men inte i ett rum som redan har för många rader;
      // vardagliga rader ligger nära den slumpade minuten.
      const all = coRuns(b, [owner, q]).filter((r) => r.to - r.from >= 10);
      const socialRuns = wantSocial ? all.filter((r) => !crowdedRoom(r.room)) : [];
      const social = socialRuns.length > 0;
      const runs = social ? socialRuns : all.filter((r) => r.from <= t + 15 && r.to >= t - 15);
      if (runs.length === 0) continue;
      // Helst i ett rum som har få rader hittills (Lekas L1: inte allt i salongen).
      const fewest = Math.min(...runs.map((x) => roomCount(x.room)));
      const r = rng.pick(runs.filter((x) => roomCount(x.room) <= fewest + 2));
      d = presenceLine(b, rng, owner, q, r.room, r, 'any', { social });
    }
    if (!d || avoid(d)) continue;
    const pd = parsedDraft(b, d);
    if (clueOf(pd, solution)) continue;
    const isSocial = Boolean(idx.templates.get(d.templateId)?.social);
    const purpose: LinePurpose = purposeOf(pd.iv) === 'generic' && isSocial ? 'social' : purposeOf(pd.iv);
    if (purpose === 'generic' && !relax) {
      if (!shielded && fillers >= profile.maxFillerPerPlayer) continue;
      if (isEarly(pd.iv) && early >= profile.earlyGenericMax) continue;
    }
    if (purpose === 'generic' && isEarly(pd.iv) && early >= profile.earlyGenericMax) continue;
    if (!relax && crowdedRoom(d.room)) continue;
    // Lekas punkt 4: ingen ny rad om samma person i samma rum under en tid som redan har en rad hos ägaren.
    if (d.person && list.some((x) => x.d.person?.charId === d.person?.charId && x.d.room === d.room && overlaps(parsedDraft(b, x.d).iv, pd.iv))) continue;
    const mid = (iv: Interval) => (iv.from + iv.to) / 2;
    const crowdedTime = guard < 150 && list.some((x) => Math.abs(mid(parsedDraft(b, x.d).iv) - mid(pd.iv)) < 10);
    if (crowdedTime) continue;
    const s = suspiciousSubject(pd, idx, solution);
    const sus = book.suspects.get(owner) as Set<string>;
    if (s && !sus.has(s) && sus.size >= 2) continue;
    put(d, d.type === 'redHerring' ? 'herring' : purpose);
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
  difficulty: Difficulty,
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
    difficulty,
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
    lures: p.lures.map((l) => l.who),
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
