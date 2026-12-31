// Simulerade spelomgångar för att uppskatta hur många omgångar som behövs (docs/SIMULATION.md).
// Förenklad modell av gruppen:
// - Varje omgång visar alla som inte sitter häktade en slumpad rad (kan upprepa när listan tagit slut).
// - Gruppen kör lösaren på synliga rader. Är fallet löst röstar gruppen om dom från omgång 2.
// - Annars häktar gruppen sin främsta misstänkta (avslöjade lögnare, personer i mordrummet).
//   Mördaren och medhjälparen röstar för att häkta ett nyckelvittne.
// - Dom kräver mer än hälften av rösterna från dem som inte sitter häktade; lika = ingen dom.
// - Sista omgången kräver dom. Ingen dom = mördaren vinner.
// playGame är den gamla modellen (dom mitt i spelet, används för att jämföra antal omgångar).
// playFinal följer reglerna från 30 dec: alltid alla omgångar med bara häktning, sedan en obligatorisk
// slutröstning där flest röster döms och lika röster ger mördarens vinst.
import type { Rng } from './core';
import { clueHolders, contextFor } from './checks';
import { parseLine, type LineContext, type ParsedLine } from './lines';
import { deriveWindow, presentInRoom, solve } from './solver';
import type { EngineConfig, GeneratedCase, Observation } from './types';
import type { WorldIndex } from './world';

/** Sannolikhet att en ärlig spelare röstar enligt gruppens slutsats. */
const HONEST_FOLLOW_SOLVED = 0.9;
const HONEST_FOLLOW_HUNCH = 0.7;

export interface Trajectory {
  /** Omgången då gruppen frivilligt dömde någon, om det hände. */
  verdictRound?: number;
  verdictCorrect?: boolean;
  /** Utfall om sista omgången (index = omgång) hade krävt dom. */
  forcedCorrect: boolean[];
  /** Första omgången då lösaren kunde lösa fallet ur synliga rader. */
  solvedRound?: number;
}

function plurality(votes: Map<string, number>): string | undefined {
  let best: string | undefined;
  let max = 0;
  let tie = false;
  for (const [k, v] of votes) {
    if (v > max) {
      best = k;
      max = v;
      tie = false;
    } else if (v === max) tie = true;
  }
  return tie ? undefined : best;
}

function suspects(visible: readonly ParsedLine[], refuted: ReadonlySet<string>, rng: Rng): Map<string, number> {
  const score = new Map<string, number>();
  const add = (id: string, v: number) => score.set(id, (score.get(id) ?? 0) + v);
  for (const p of visible) if (refuted.has(p.obs.id)) add(p.obs.ownerId, 3);
  const kept = visible.filter((p) => !refuted.has(p.obs.id));
  const room = kept.find((p) => p.deadRoom)?.deadRoom;
  if (room) {
    const w = deriveWindow(kept, room);
    const deadFrom = kept.find((p) => p.deadFrom !== undefined)?.deadFrom ?? 0;
    const window = typeof w === 'string' ? { from: deadFrom - 40, to: deadFrom } : w;
    for (const id of presentInRoom(kept, room, window)) add(id, 2);
  }
  for (const [k, v] of score) score.set(k, v + rng.next() * 0.5);
  return score;
}

function topSuspect(score: Map<string, number>, candidates: readonly string[], rng: Rng): string {
  const noise = new Map(candidates.map((c) => [c, (score.get(c) ?? 0) + rng.next() * 0.1]));
  return [...candidates].sort((a, b) => (noise.get(b) ?? 0) - (noise.get(a) ?? 0))[0] as string;
}

export function playGame(idx: WorldIndex, c: GeneratedCase, cfg: EngineConfig, rng: Rng, maxRounds: number): Trajectory {
  const lc: LineContext = contextFor(idx, c);
  const parsed = new Map(c.observations.map((o) => [o.id, parseLine(o, lc)]));
  const ids = c.cast.map((m) => m.charId);
  const murderer = c.solution.murdererId;
  const evil = new Set([murderer, ...(c.solution.accompliceId ? [c.solution.accompliceId] : [])]);
  const keyWitnesses = new Map<string, number>();
  for (const list of Object.values(clueHolders(c, lc))) for (const id of list) keyWitnesses.set(id, (keyWitnesses.get(id) ?? 0) + 1);

  const unrevealed = new Map(ids.map((id) => [id, rng.shuffle(c.observations.filter((o) => o.ownerId === id))]));
  const revealed: Observation[] = [];
  let detained: string | undefined;
  const traj: Trajectory = { forcedCorrect: [false] };

  const verdictPasses = (target: string, follow: number, active: readonly string[]): boolean => {
    let yes = 0;
    for (const v of active) {
      if (evil.has(v)) yes += target === murderer ? 0 : 1;
      else yes += rng.chance(follow) ? 1 : 0;
    }
    return yes * 2 > active.length;
  };

  for (let round = 1; round <= maxRounds; round++) {
    const active = ids.filter((id) => id !== detained);
    for (const id of active) {
      const queue = unrevealed.get(id) as Observation[];
      revealed.push(queue.shift() ?? rng.pick(c.observations.filter((o) => o.ownerId === id)));
    }
    const visibleLines = revealed.filter((o) => o.ownerId !== detained);
    const res = solve(visibleLines, lc, { windowMax: cfg.windowMax });
    if (res.solved && traj.solvedRound === undefined) traj.solvedRound = round;
    const score = suspects(visibleLines.map((o) => parsed.get(o.id) as ParsedLine), new Set(res.refuted), rng);
    const hunch = res.solved && res.outcome ? res.outcome.murdererId : topSuspect(score, active, rng);

    // Om detta vore sista omgången: gruppen måste döma sin främsta misstänkta.
    traj.forcedCorrect[round] = hunch === murderer && verdictPasses(hunch, res.solved ? HONEST_FOLLOW_SOLVED : HONEST_FOLLOW_HUNCH, active);

    if (round >= 2 && res.solved && res.outcome && verdictPasses(res.outcome.murdererId, HONEST_FOLLOW_SOLVED, active)) {
      traj.verdictRound = round;
      traj.verdictCorrect = res.outcome.murdererId === murderer;
      for (let r = round + 1; r <= maxRounds; r++) traj.forcedCorrect[r] = traj.verdictCorrect;
      return traj;
    }

    // Häktning: ärliga röstar på sin misstänkta, mördarsidan på ett nyckelvittne. Lika = ingen ny häktad.
    const witness = [...keyWitnesses.entries()]
      .filter(([id]) => active.includes(id) && !evil.has(id))
      .sort((a, b) => b[1] - a[1])[0]?.[0];
    const votes = new Map<string, number>();
    for (const v of active) {
      const others = active.filter((x) => x !== v);
      const target = evil.has(v) ? (witness ?? rng.pick(others)) : rng.chance(0.8) ? hunch : rng.pick(others);
      if (target === v) continue;
      votes.set(target, (votes.get(target) ?? 0) + 1);
    }
    const winner = plurality(votes);
    if (winner) detained = winner;
  }
  return traj;
}

export interface RoundStats {
  players: number;
  games: number;
  /** Andel vinster för gruppen om spelet har R omgångar (index = R). */
  winRate: number[];
  /** Andel spel där lösaren kunde lösa fallet senast omgång R. */
  solvedBy: number[];
  medianSolvedRound: number;
}

export function roundStats(players: number, trajectories: readonly Trajectory[], maxRounds: number): RoundStats {
  const winRate: number[] = [0];
  const solvedBy: number[] = [0];
  for (let R = 1; R <= maxRounds; R++) {
    let wins = 0;
    let solved = 0;
    for (const t of trajectories) {
      const won = t.verdictRound !== undefined && t.verdictRound <= R ? Boolean(t.verdictCorrect) : Boolean(t.forcedCorrect[R]);
      if (won) wins++;
      if (t.solvedRound !== undefined && t.solvedRound <= R) solved++;
    }
    winRate.push(wins / trajectories.length);
    solvedBy.push(solved / trajectories.length);
  }
  const rounds = trajectories.map((t) => t.solvedRound ?? maxRounds + 1).sort((a, b) => a - b);
  return { players, games: trajectories.length, winRate, solvedBy, medianSolvedRound: rounds[Math.floor(rounds.length / 2)] ?? maxRounds + 1 };
}

/** Minsta R där gruppens vinstchans når 95 % av den bästa inom taket. */
export function recommendRounds(stats: RoundStats, minRounds = 3): number {
  const best = Math.max(...stats.winRate);
  for (let R = minRounds; R < stats.winRate.length; R++) if ((stats.winRate[R] ?? 0) >= best * 0.95) return R;
  return stats.winRate.length - 1;
}

/** Specens kontroll, skalad: löses fallet om alla visar 60 % av sina rader (3 av 5) och 2 spelare är häktade? */
export function sixOfTenRate(idx: WorldIndex, c: GeneratedCase, cfg: EngineConfig, samples: number, rng: Rng): number {
  const lc = contextFor(idx, c);
  let ok = 0;
  for (let s = 0; s < samples; s++) {
    const detained = rng.shuffle(c.cast.map((m) => m.charId)).slice(0, 2);
    const lines: Observation[] = [];
    for (const m of c.cast) {
      if (detained.includes(m.charId)) continue;
      const own = c.observations.filter((o) => o.ownerId === m.charId);
      lines.push(...rng.shuffle(own).slice(0, Math.ceil(own.length * 0.6)));
    }
    const res = solve(lines, lc, { windowMax: cfg.windowMax });
    if (res.solved && res.outcome?.murdererId === c.solution.murdererId) ok++;
  }
  return ok / samples;
}

export interface FinalResult {
  /** Lösaren kunde lösa fallet ur de synliga raderna inför slutröstningen. */
  solved: boolean;
  /** Gruppen dömde mördaren i slutröstningen. */
  won: boolean;
  /** Slutröstningen blev lika (eller tom): mördaren vinner. */
  tie: boolean;
}

/**
 * Reglerna från 30 dec: `rounds` omgångar (en rad per spelare och omgång, den häktade lägger ingen), bara
 * häktning, sedan slutröstning bland dem som inte sitter häktade. Ärliga röstar på gruppens slutsats (90 % om
 * fallet är löst, annars 70 % på främsta misstänkta) och annars på någon annan; mördarsidan röstar på den
 * oskyldiga som gruppen misstänker mest. Flest röster döms; lika = mördaren vinner.
 */
export function playFinal(idx: WorldIndex, c: GeneratedCase, cfg: EngineConfig, rng: Rng, rounds = 5): FinalResult {
  const lc: LineContext = contextFor(idx, c);
  const parsed = new Map(c.observations.map((o) => [o.id, parseLine(o, lc)]));
  const ids = c.cast.map((m) => m.charId);
  const murderer = c.solution.murdererId;
  const evil = new Set([murderer, ...(c.solution.accompliceId ? [c.solution.accompliceId] : [])]);
  const keyWitnesses = new Map<string, number>();
  for (const list of Object.values(clueHolders(c, lc))) for (const id of list) keyWitnesses.set(id, (keyWitnesses.get(id) ?? 0) + 1);
  const unrevealed = new Map(ids.map((id) => [id, rng.shuffle(c.observations.filter((o) => o.ownerId === id))]));
  const revealed: Observation[] = [];
  let detained: string | undefined;

  const view = () => {
    const visibleLines = revealed.filter((o) => o.ownerId !== detained);
    const res = solve(visibleLines, lc, { windowMax: cfg.windowMax });
    const score = suspects(visibleLines.map((o) => parsed.get(o.id) as ParsedLine), new Set(res.refuted), rng);
    return { res, score };
  };

  for (let round = 1; round <= rounds; round++) {
    const active = ids.filter((id) => id !== detained);
    for (const id of active) {
      const queue = unrevealed.get(id) as Observation[];
      revealed.push(queue.shift() ?? rng.pick(c.observations.filter((o) => o.ownerId === id)));
    }
    const { res, score } = view();
    const hunch = res.solved && res.outcome ? res.outcome.murdererId : topSuspect(score, active, rng);
    const witness = [...keyWitnesses.entries()]
      .filter(([id]) => active.includes(id) && !evil.has(id))
      .sort((a, b) => b[1] - a[1])[0]?.[0];
    const votes = new Map<string, number>();
    for (const v of active) {
      const others = active.filter((x) => x !== v);
      const target = evil.has(v) ? (witness ?? rng.pick(others)) : rng.chance(0.8) ? hunch : rng.pick(others);
      if (target === v) continue;
      votes.set(target, (votes.get(target) ?? 0) + 1);
    }
    const winner = plurality(votes);
    if (winner) detained = winner;
  }

  const active = ids.filter((id) => id !== detained);
  const { res, score } = view();
  const solved = Boolean(res.solved && res.outcome?.murdererId === murderer);
  const hunch = res.solved && res.outcome ? res.outcome.murdererId : topSuspect(score, ids, rng);
  const scapegoat = topSuspect(score, ids.filter((x) => !evil.has(x)), rng);
  const votes = new Map<string, number>();
  for (const v of active) {
    const others = ids.filter((x) => x !== v);
    const follow = res.solved ? HONEST_FOLLOW_SOLVED : HONEST_FOLLOW_HUNCH;
    const target = evil.has(v) ? scapegoat : rng.chance(follow) && hunch !== v ? hunch : rng.pick(others);
    votes.set(target, (votes.get(target) ?? 0) + 1);
  }
  const convicted = plurality(votes);
  return { solved, won: convicted === murderer, tie: convicted === undefined };
}
