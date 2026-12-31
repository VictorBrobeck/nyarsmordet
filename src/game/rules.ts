// Spelreglerna för röstning och fasbyten. Samma regler finns i SQL (supabase/migrations/
// 20261231100000_final_vote.sql: nm_private.vote_kind, resolve_vote, close_vote, nm_host_advance) och i
// src/net/local-server.ts; testerna i tests/rules.test.ts och tests/final-vote.test.ts beskriver dem.
// Victor 30 dec: alltid alla omgångar (5) med bara häktning, sedan en obligatorisk slutröstning där flest
// röster döms. Lika röster (eller inga) ger mördarens vinst. Ingen dom mitt i spelet.
import type { Ballot, Phase, VoteKind, VoteResult } from './types';

/** Omgång 1: bara häktning. Omgång 2–max: häkta annan eller behåll. Därefter (round > max): slutröstningen. */
export function voteKind(round: number, maxRounds: number): VoteKind {
  if (round > maxRounds) return 'final';
  if (round <= 1) return 'detain-only';
  return 'choice';
}

/** Slutröstningen pågår (fasen 'vote' efter sista omgången). */
export function isFinalVote(game: { phase: Phase; round: number; maxRounds: number }): boolean {
  return game.phase === 'vote' && game.round > game.maxRounds;
}

/** Den häktade får inte bidra eller rösta; alla andra röstar, också i slutröstningen. */
export function eligibleVoters(playerIds: readonly string[], detainedId: string | null): string[] {
  return playerIds.filter((id) => id !== detainedId);
}

export function isBallotAllowed(kind: VoteKind, b: Ballot, playerIds: readonly string[], detainedId: string | null): boolean {
  const hasTarget = b.target !== undefined && playerIds.includes(b.target);
  switch (b.action) {
    case 'keep':
      return kind === 'choice' && b.target === undefined;
    case 'detain':
      return kind !== 'final' && hasTarget && b.target !== detainedId;
    case 'convict':
      // Också den häktade kan pekas ut som mördare.
      return kind === 'final' && hasTarget;
  }
}

/** Den enda som fått flest röster, eller null vid lika/inga röster. */
function uniqueTop(targets: readonly string[]): { target: string; votes: number } | null {
  const counts = new Map<string, number>();
  for (const t of targets) counts.set(t, (counts.get(t) ?? 0) + 1);
  let best: { target: string; votes: number } | null = null;
  let tie = false;
  for (const [target, votes] of counts) {
    if (!best || votes > best.votes) {
      best = { target, votes };
      tie = false;
    } else if (votes === best.votes) tie = true;
  }
  return tie ? null : best;
}

function detain(ballots: readonly Ballot[]): VoteResult {
  const targets = ballots.filter((b) => b.action === 'detain').map((b) => b.target as string);
  if (targets.length === 0) return { kind: 'none', reason: 'novotes' };
  const top = uniqueTop(targets);
  return top ? { kind: 'detain', target: top.target, votes: top.votes } : { kind: 'none', reason: 'tie' };
}

/** Slutröstningen: flest röster döms (ingen majoritet krävs); lika eller inga röster = ingen dom. */
function verdict(ballots: readonly Ballot[]): VoteResult {
  const targets = ballots.filter((b) => b.action === 'convict').map((b) => b.target as string);
  if (targets.length === 0) return { kind: 'undecided', reason: 'novotes' };
  const top = uniqueTop(targets);
  return top ? { kind: 'convicted', target: top.target, votes: top.votes } : { kind: 'undecided', reason: 'tie' };
}

/**
 * Räknar en omröstning.
 * - detain-only: flest röster häktas; lika = ingen ny häktas.
 * - choice: "behåll" mot "häkta annan" (lika mellan valen = behåll); häktningen följer häktningsregeln.
 * - final: flest röster döms; lika eller inga röster = ingen dom (mördaren vinner).
 */
export function resolveVote(kind: VoteKind, ballots: readonly Ballot[], _eligible?: number): VoteResult {
  if (kind === 'detain-only') return detain(ballots);
  if (kind === 'final') return verdict(ballots);
  const keep = ballots.filter((b) => b.action === 'keep').length;
  const other = ballots.filter((b) => b.action === 'detain').length;
  if (other === 0 || keep >= other) return { kind: 'keep' };
  const d = detain(ballots);
  return d.kind === 'detain' ? d : { kind: 'keep' };
}

export interface AfterVote {
  phase: Phase;
  round: number;
  detainedId: string | null;
  convictedId: string | null;
  /** Sätts när spelet tar slut. */
  outcome: 'group' | 'murderer' | null;
}

/**
 * Vad som händer efter att röstningen stängts. Spelet tar bara slut efter slutröstningen: med en dom
 * (rätt = gruppen vinner, fel = mördaren vinner) eller, vid lika/inga röster, med mördarens vinst.
 */
export function afterVote(
  result: VoteResult,
  state: { round: number; maxRounds: number; detainedId: string | null; murdererId: string },
): AfterVote {
  const keepState = { detainedId: state.detainedId, convictedId: null, outcome: null };
  if (state.round > state.maxRounds) {
    const convictedId = result.kind === 'convicted' ? result.target : null;
    return {
      phase: 'reveal',
      round: state.round,
      detainedId: state.detainedId,
      convictedId,
      outcome: convictedId !== null && convictedId === state.murdererId ? 'group' : 'murderer',
    };
  }
  if (result.kind === 'detain') return { ...keepState, phase: 'detention', round: state.round, detainedId: result.target };
  // Efter sista omgången: direkt till slutröstningen.
  if (state.round >= state.maxRounds) return { ...keepState, phase: 'vote', round: state.round + 1 };
  return { ...keepState, phase: 'play', round: state.round + 1 };
}

/** Värdens "Nästa": fasordningen utanför röstningen. Efter häktningen i sista omgången: slutröstningen. */
export function nextPhase(phase: Phase, round = 0, maxRounds = Number.POSITIVE_INFINITY): Phase | null {
  switch (phase) {
    case 'intro':
      return 'play';
    case 'play':
      return 'discuss';
    case 'discuss':
      return 'vote';
    case 'detention':
      return round >= maxRounds ? 'vote' : 'play';
    default:
      return null;
  }
}

/** Omgången efter värdens "Nästa": ny omgång när en omgång börjar, och när slutröstningen börjar. */
export function nextRound(phase: Phase, round: number, maxRounds: number): number {
  const next = nextPhase(phase, round, maxRounds);
  if (next === 'play' && phase !== 'play') return round + 1;
  if (phase === 'detention' && next === 'vote') return round + 1;
  return round;
}
