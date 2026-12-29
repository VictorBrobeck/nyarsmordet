// Spelreglerna för röstning och fasbyten (docs/SPEC-v5.md, "Röstning" och "Omgångar och häktning").
// Samma regler finns i SQL (supabase/migrations/*_init.sql, funktionen nm_resolve_vote); testerna i
// tests/rules.test.ts beskriver dem. Antaganden där specen är öppen: docs/OPEN-QUESTIONS.md #4–#10.
import type { Ballot, Phase, VoteKind, VoteResult } from './types';

/** Omgång 1: bara häktning. Sista omgången: bara dom. Däremellan: häkta annan / behåll / döm. */
export function voteKind(round: number, maxRounds: number): VoteKind {
  if (round <= 1) return 'detain-only';
  if (round >= maxRounds) return 'convict-only';
  return 'choice';
}

/** Den häktade får inte bidra, och dom räknas på de spelare som inte sitter häktade. */
export function eligibleVoters(playerIds: readonly string[], detainedId: string | null): string[] {
  return playerIds.filter((id) => id !== detainedId);
}

export function isBallotAllowed(kind: VoteKind, b: Ballot, playerIds: readonly string[], detainedId: string | null): boolean {
  const hasTarget = b.target !== undefined && playerIds.includes(b.target);
  switch (b.action) {
    case 'keep':
      return kind === 'choice' && b.target === undefined;
    case 'detain':
      return kind !== 'convict-only' && hasTarget && b.target !== detainedId;
    case 'convict':
      return kind !== 'detain-only' && hasTarget;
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

function convict(ballots: readonly Ballot[], eligible: number): VoteResult {
  const targets = ballots.filter((b) => b.action === 'convict').map((b) => b.target as string);
  const needed = Math.floor(eligible / 2) + 1;
  const top = uniqueTop(targets);
  if (top && top.votes >= needed) return { kind: 'convicted', target: top.target, votes: top.votes, needed };
  return { kind: 'acquitted', target: top?.target ?? null, votes: top?.votes ?? 0, needed };
}

function detain(ballots: readonly Ballot[]): VoteResult {
  const targets = ballots.filter((b) => b.action === 'detain').map((b) => b.target as string);
  if (targets.length === 0) return { kind: 'none', reason: 'novotes' };
  const top = uniqueTop(targets);
  return top ? { kind: 'detain', target: top.target, votes: top.votes } : { kind: 'none', reason: 'tie' };
}

/**
 * Räknar en omröstning.
 * - detain-only: flest röster häktas; lika = ingen ny häktas.
 * - choice: det av de tre valen med flest röster gäller (lika mellan valen = behåll). "Häkta annan" följer
 *   häktningsregeln (lika = behåll). "Döm" kräver mer än hälften av de icke-häktade för samma person,
 *   annars frikänns personen och spelet fortsätter.
 * - convict-only (sista omgången): samma krav för dom. Utan dom vinner mördaren.
 */
export function resolveVote(kind: VoteKind, ballots: readonly Ballot[], eligible: number): VoteResult {
  if (kind === 'detain-only') return detain(ballots);
  if (kind === 'convict-only') return convict(ballots, eligible);
  const n = (a: Ballot['action']) => ballots.filter((b) => b.action === a).length;
  const counts = [
    { action: 'keep' as const, votes: n('keep') },
    { action: 'detain' as const, votes: n('detain') },
    { action: 'convict' as const, votes: n('convict') },
  ];
  const max = Math.max(...counts.map((c) => c.votes));
  const winners = counts.filter((c) => c.votes === max);
  if (max === 0 || winners.length > 1 || winners[0]?.action === 'keep') return { kind: 'keep' };
  if (winners[0]?.action === 'convict') return convict(ballots, eligible);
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

/** Vad som händer efter att värden stängt röstningen. */
export function afterVote(
  result: VoteResult,
  state: { round: number; maxRounds: number; detainedId: string | null; murdererId: string },
): AfterVote {
  const next = { round: state.round + 1, detainedId: state.detainedId, convictedId: null, outcome: null };
  switch (result.kind) {
    case 'detain':
      return { ...next, round: state.round, phase: 'detention', detainedId: result.target };
    case 'convicted':
      return {
        phase: 'reveal',
        round: state.round,
        detainedId: state.detainedId,
        convictedId: result.target,
        outcome: result.target === state.murdererId ? 'group' : 'murderer',
      };
    default:
      if (state.round >= state.maxRounds) {
        return { phase: 'reveal', round: state.round, detainedId: state.detainedId, convictedId: null, outcome: 'murderer' };
      }
      return { ...next, phase: 'play' };
  }
}

/** Värdens "Nästa": fasordningen utanför röstningen. */
export function nextPhase(phase: Phase): Phase | null {
  switch (phase) {
    case 'intro':
      return 'play';
    case 'play':
      return 'discuss';
    case 'discuss':
      return 'vote';
    case 'detention':
      return 'play';
    default:
      return null;
  }
}
