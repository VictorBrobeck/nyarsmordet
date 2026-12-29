// Röstreglerna (specens "Röstning") och vad som händer efter en röstning.
import { describe, expect, it } from 'vitest';
import { afterVote, eligibleVoters, isBallotAllowed, nextPhase, resolveVote, voteKind } from '../src/game/rules';
import type { Ballot } from '../src/game/types';

const d = (target: string): Ballot => ({ action: 'detain', target });
const c = (target: string): Ballot => ({ action: 'convict', target });
const keep: Ballot = { action: 'keep' };

describe('voteKind', () => {
  it('omgång 1 bara häktning, sista omgången bara dom, däremellan tre val', () => {
    expect(voteKind(1, 7)).toBe('detain-only');
    expect(voteKind(2, 7)).toBe('choice');
    expect(voteKind(6, 7)).toBe('choice');
    expect(voteKind(7, 7)).toBe('convict-only');
  });
});

describe('isBallotAllowed', () => {
  const ids = ['a', 'b', 'c', 'd'];
  it('tillåter bara val som hör till omröstningen', () => {
    expect(isBallotAllowed('detain-only', d('a'), ids, null)).toBe(true);
    expect(isBallotAllowed('detain-only', c('a'), ids, null)).toBe(false);
    expect(isBallotAllowed('detain-only', keep, ids, null)).toBe(false);
    expect(isBallotAllowed('choice', keep, ids, 'a')).toBe(true);
    expect(isBallotAllowed('choice', d('a'), ids, 'a')).toBe(false);
    expect(isBallotAllowed('choice', d('b'), ids, 'a')).toBe(true);
    expect(isBallotAllowed('choice', c('a'), ids, 'a')).toBe(true);
    expect(isBallotAllowed('convict-only', d('b'), ids, 'a')).toBe(false);
    expect(isBallotAllowed('convict-only', c('x'), ids, 'a')).toBe(false);
  });
  it('den häktade räknas inte som röstberättigad', () => {
    expect(eligibleVoters(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });
});

describe('resolveVote', () => {
  it('häktning: flest röster häktas, lika = ingen', () => {
    expect(resolveVote('detain-only', [d('a'), d('a'), d('b')], 5)).toEqual({ kind: 'detain', target: 'a', votes: 2 });
    expect(resolveVote('detain-only', [d('a'), d('b')], 5)).toEqual({ kind: 'none', reason: 'tie' });
    expect(resolveVote('detain-only', [], 5)).toEqual({ kind: 'none', reason: 'novotes' });
  });

  it('dom kräver mer än hälften av de icke-häktade', () => {
    // 6 icke-häktade: 4 krävs.
    expect(resolveVote('convict-only', [c('a'), c('a'), c('a'), c('b')], 6).kind).toBe('acquitted');
    expect(resolveVote('convict-only', [c('a'), c('a'), c('a'), c('a')], 6)).toEqual({ kind: 'convicted', target: 'a', votes: 4, needed: 4 });
    // 5 icke-häktade: 3 krävs.
    expect(resolveVote('convict-only', [c('a'), c('a'), c('a')], 5).kind).toBe('convicted');
  });

  it('tre val: flest röster bland valen gäller; lika mellan valen = behåll', () => {
    expect(resolveVote('choice', [keep, keep, d('b')], 5)).toEqual({ kind: 'keep' });
    expect(resolveVote('choice', [keep, d('b')], 5)).toEqual({ kind: 'keep' });
    expect(resolveVote('choice', [d('b'), d('b'), keep], 5)).toEqual({ kind: 'detain', target: 'b', votes: 2 });
    expect(resolveVote('choice', [d('b'), d('c'), keep], 5)).toEqual({ kind: 'keep' });
    expect(resolveVote('choice', [d('b'), d('c')], 5)).toEqual({ kind: 'keep' });
    expect(resolveVote('choice', [c('a'), c('a'), c('a'), keep], 5).kind).toBe('convicted');
    expect(resolveVote('choice', [c('a'), c('a'), keep], 5).kind).toBe('acquitted');
  });
});

describe('afterVote', () => {
  const base = { round: 2, maxRounds: 4, detainedId: 'x', murdererId: 'm' };
  it('häktning leder till häktningsfasen i samma omgång', () => {
    expect(afterVote({ kind: 'detain', target: 'b', votes: 2 }, base)).toMatchObject({ phase: 'detention', round: 2, detainedId: 'b' });
  });
  it('behåll och frikänd går vidare till nästa omgång med samma häktade', () => {
    expect(afterVote({ kind: 'keep' }, base)).toMatchObject({ phase: 'play', round: 3, detainedId: 'x' });
    expect(afterVote({ kind: 'acquitted', target: 'a', votes: 1, needed: 3 }, base)).toMatchObject({ phase: 'play', round: 3 });
  });
  it('rätt dom = gruppen vinner, fel dom = mördaren vinner', () => {
    expect(afterVote({ kind: 'convicted', target: 'm', votes: 3, needed: 3 }, base)).toMatchObject({ phase: 'reveal', outcome: 'group', convictedId: 'm' });
    expect(afterVote({ kind: 'convicted', target: 'a', votes: 3, needed: 3 }, base)).toMatchObject({ phase: 'reveal', outcome: 'murderer' });
  });
  it('sista omgången utan dom: mördaren vinner', () => {
    expect(afterVote({ kind: 'acquitted', target: null, votes: 0, needed: 3 }, { ...base, round: 4 })).toMatchObject({ phase: 'reveal', outcome: 'murderer' });
  });
  it('värdens nästa-fas', () => {
    expect(nextPhase('intro')).toBe('play');
    expect(nextPhase('play')).toBe('discuss');
    expect(nextPhase('discuss')).toBe('vote');
    expect(nextPhase('detention')).toBe('play');
    expect(nextPhase('vote')).toBeNull();
    expect(nextPhase('reveal')).toBeNull();
  });
});
