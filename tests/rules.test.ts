// Röstreglerna (Victor 30 dec): alltid 5 omgångar med bara häktning, sedan en obligatorisk slutröstning där
// flest röster döms och lika röster ger mördarens vinst. Samma regler i SQL (20261231100000_final_vote.sql).
import { describe, expect, it } from 'vitest';
import { afterVote, eligibleVoters, isBallotAllowed, isFinalVote, nextPhase, nextRound, resolveVote, voteKind } from '../src/game/rules';
import { ROUNDS, type Ballot } from '../src/game/types';

const d = (target: string): Ballot => ({ action: 'detain', target });
const c = (target: string): Ballot => ({ action: 'convict', target });
const keep: Ballot = { action: 'keep' };

describe('voteKind', () => {
  it('omgång 1 bara häktning, omgång 2–5 häkta annan/behåll, efter omgång 5 slutröstningen', () => {
    expect(ROUNDS).toBe(5);
    expect(voteKind(1, 5)).toBe('detain-only');
    expect(voteKind(2, 5)).toBe('choice');
    expect(voteKind(5, 5)).toBe('choice');
    expect(voteKind(6, 5)).toBe('final');
    expect(isFinalVote({ phase: 'vote', round: 6, maxRounds: 5 })).toBe(true);
    expect(isFinalVote({ phase: 'vote', round: 5, maxRounds: 5 })).toBe(false);
  });
});

describe('isBallotAllowed', () => {
  const ids = ['a', 'b', 'c', 'd'];
  it('dom bara i slutröstningen; häktning och behåll bara i omgångarna', () => {
    expect(isBallotAllowed('detain-only', d('a'), ids, null)).toBe(true);
    expect(isBallotAllowed('detain-only', c('a'), ids, null)).toBe(false);
    expect(isBallotAllowed('detain-only', keep, ids, null)).toBe(false);
    expect(isBallotAllowed('choice', keep, ids, 'a')).toBe(true);
    expect(isBallotAllowed('choice', d('a'), ids, 'a')).toBe(false);
    expect(isBallotAllowed('choice', d('b'), ids, 'a')).toBe(true);
    // Ingen väg till dom mitt i spelet.
    expect(isBallotAllowed('choice', c('b'), ids, 'a')).toBe(false);
    expect(isBallotAllowed('final', c('b'), ids, 'a')).toBe(true);
    // Den häktade kan pekas ut som mördare.
    expect(isBallotAllowed('final', c('a'), ids, 'a')).toBe(true);
    expect(isBallotAllowed('final', d('b'), ids, 'a')).toBe(false);
    expect(isBallotAllowed('final', keep, ids, 'a')).toBe(false);
    expect(isBallotAllowed('final', c('x'), ids, 'a')).toBe(false);
  });
});

describe('eligibleVoters', () => {
  it('den häktade röstar inte, varken i omgångarna eller i slutröstningen', () => {
    expect(eligibleVoters(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
    expect(eligibleVoters(['a', 'b', 'c'], null)).toEqual(['a', 'b', 'c']);
  });
});

describe('resolveVote', () => {
  it('häktning: flest röster, lika = ingen', () => {
    expect(resolveVote('detain-only', [d('a'), d('a'), d('b')])).toEqual({ kind: 'detain', target: 'a', votes: 2 });
    expect(resolveVote('detain-only', [d('a'), d('b')])).toEqual({ kind: 'none', reason: 'tie' });
    expect(resolveVote('detain-only', [])).toEqual({ kind: 'none', reason: 'novotes' });
  });
  it('omgång 2–5: behåll mot häkta annan, lika = behåll', () => {
    expect(resolveVote('choice', [keep, keep, d('a')])).toEqual({ kind: 'keep' });
    expect(resolveVote('choice', [keep, d('a')])).toEqual({ kind: 'keep' });
    expect(resolveVote('choice', [keep, d('a'), d('a')])).toEqual({ kind: 'detain', target: 'a', votes: 2 });
    expect(resolveVote('choice', [keep, d('a'), d('b')])).toEqual({ kind: 'keep' });
    expect(resolveVote('choice', [d('a'), d('b')])).toEqual({ kind: 'keep' });
    expect(resolveVote('choice', [])).toEqual({ kind: 'keep' });
  });
  it('slutröstningen: flest röster döms även utan majoritet', () => {
    // 3 av 8 röstande räcker när ingen annan har lika många.
    const ballots = [c('a'), c('a'), c('a'), c('b'), c('b'), c('c'), c('d'), c('e')];
    expect(resolveVote('final', ballots, 8)).toEqual({ kind: 'convicted', target: 'a', votes: 3 });
  });
  it('slutröstningen: lika röster eller inga röster = ingen dom', () => {
    expect(resolveVote('final', [c('a'), c('a'), c('b'), c('b')], 4)).toEqual({ kind: 'undecided', reason: 'tie' });
    expect(resolveVote('final', [], 4)).toEqual({ kind: 'undecided', reason: 'novotes' });
  });
});

describe('afterVote', () => {
  const base = { round: 2, maxRounds: 5, detainedId: 'x', murdererId: 'm' };
  it('i omgångarna: häktning eller nästa omgång, aldrig slut på spelet', () => {
    expect(afterVote({ kind: 'detain', target: 'a', votes: 2 }, base)).toMatchObject({ phase: 'detention', round: 2, detainedId: 'a' });
    expect(afterVote({ kind: 'keep' }, base)).toMatchObject({ phase: 'play', round: 3, detainedId: 'x', outcome: null });
    expect(afterVote({ kind: 'none', reason: 'tie' }, { ...base, round: 1 })).toMatchObject({ phase: 'play', round: 2 });
  });
  it('efter omgång 5 kommer slutröstningen, inte avslöjandet', () => {
    expect(afterVote({ kind: 'keep' }, { ...base, round: 5 })).toMatchObject({ phase: 'vote', round: 6, outcome: null });
    expect(afterVote({ kind: 'detain', target: 'a', votes: 3 }, { ...base, round: 5 })).toMatchObject({ phase: 'detention', round: 5 });
  });
  it('slutröstningen avgör: rätt = gruppen, fel = mördaren, lika = mördaren', () => {
    const fin = { ...base, round: 6 };
    expect(afterVote({ kind: 'convicted', target: 'm', votes: 3 }, fin)).toMatchObject({ phase: 'reveal', outcome: 'group', convictedId: 'm' });
    expect(afterVote({ kind: 'convicted', target: 'a', votes: 3 }, fin)).toMatchObject({ phase: 'reveal', outcome: 'murderer', convictedId: 'a' });
    expect(afterVote({ kind: 'undecided', reason: 'tie' }, fin)).toMatchObject({ phase: 'reveal', outcome: 'murderer', convictedId: null });
    expect(afterVote({ kind: 'undecided', reason: 'novotes' }, fin)).toMatchObject({ phase: 'reveal', outcome: 'murderer', convictedId: null });
  });
  it('ingen väg till avslöjandet före slutröstningen', () => {
    const results = [{ kind: 'detain', target: 'a', votes: 1 }, { kind: 'keep' }, { kind: 'none', reason: 'tie' }, { kind: 'none', reason: 'novotes' }] as const;
    for (let round = 1; round <= 5; round++) for (const r of results) expect(afterVote(r, { ...base, round }).phase).not.toBe('reveal');
  });
});

describe('nextPhase', () => {
  it('värdens Nästa följer fasordningen; häktningen i sista omgången går till slutröstningen', () => {
    expect(nextPhase('intro')).toBe('play');
    expect(nextPhase('play')).toBe('discuss');
    expect(nextPhase('discuss')).toBe('vote');
    expect(nextPhase('detention', 3, 5)).toBe('play');
    expect(nextPhase('detention', 5, 5)).toBe('vote');
    expect(nextPhase('vote')).toBe(null);
    expect(nextPhase('reveal')).toBe(null);
    expect(nextRound('intro', 0, 5)).toBe(1);
    expect(nextRound('play', 2, 5)).toBe(2);
    expect(nextRound('detention', 3, 5)).toBe(4);
    expect(nextRound('detention', 5, 5)).toBe(6);
  });
});
