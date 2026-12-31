// Punkt 2 (Victor 30 dec): alltid 5 omgångar med bara häktning, sedan en obligatorisk slutröstning. Alla som inte
// sitter häktade röstar; flest röster döms (ingen majoritet krävs); lika eller inga röster = mördaren vinner.
// Servern (LocalServer, samma regler som 20261231100000_final_vote.sql) låser vid 0:00 och fryser under paus.
import { describe, expect, it } from 'vitest';
import type { PublicPlayer, RoleCard, SeedPayload, Session } from '../src/game/types';
import { DEFAULT_DURATIONS, ROUNDS } from '../src/game/types';
import { LocalTransport, memorySignals } from '../src/net/local';
import { memoryStore } from '../src/net/local-server';
import { dealt } from './helpers';

function seedFor(players: readonly PublicPlayer[], murdererAt: number): SeedPayload {
  const ids = players.map((p) => p.id);
  const murderer = ids[murdererAt] as string;
  const role = (i: number): RoleCard => ({ charId: players[i]?.charId as string, role: ids[i] === murderer ? 'murderer' : 'innocent', lines: [] });
  return {
    seed: 'final',
    victimId: 'offer',
    assignments: dealt(players),
    secrets: ids.map((playerId, i) => ({ playerId, role: role(i), forced: {} })),
    murdererId: murderer,
    falseLineIds: [],
    reveal: { murdererId: murderer, accompliceId: null, weaponId: 'w', murderRoom: 'r', murderMinute: 100, solutionWindow: { from: 90, to: 110 }, victimId: 'offer', victimTimeline: [], roles: {} },
  };
}

async function game(n = 8) {
  let clock = 2_000_000;
  const t = new LocalTransport(memoryStore(), memorySignals(), () => clock);
  const host = await t.createGame({ name: 'Värd', lang: 'sv', plannedPlayers: n, worldId: 'silvervik' });
  const all: Session[] = [host];
  for (let i = 1; i < n; i++) all.push(await t.joinGame(host.code, `Gäst ${i}`, 'sv'));
  await t.seedCase(host, seedFor((await t.snapshot(host)).players, n - 1));
  const murderer = all[n - 1] as Session;
  const id = (i: number) => (all[i] as Session).playerId;
  /** Spelar omgång 1–5; `detain` = vem som häktas i omgång 1 (annars ingen). Slutar i slutröstningen. */
  const toFinal = async (detain?: number) => {
    await t.advance(host); // intro -> play, omgång 1
    for (let round = 1; round <= ROUNDS; round++) {
      await t.advance(host); // discuss
      await t.advance(host); // vote
      const snap = await t.snapshot(host);
      expect(snap.game.phase).toBe('vote');
      expect(snap.vote?.kind).toBe(round === 1 ? 'detain-only' : 'choice');
      if (round === 1 && detain !== undefined) {
        for (const s of all) if (s.playerId !== id(detain)) await t.vote(s, { action: 'detain', target: id(detain) });
      }
      await t.closeVote(host);
      const after = await t.snapshot(host);
      expect(after.game.phase).not.toBe('reveal');
      if (after.game.phase === 'detention') await t.advance(host);
    }
    const fin = await t.snapshot(host);
    expect(fin.game).toMatchObject({ phase: 'vote', round: ROUNDS + 1 });
    expect(fin.vote?.kind).toBe('final');
  };
  return { t, host, all, murderer, id, toFinal, tick: (ms: number) => (clock += ms) };
}

describe('slutröstningen efter omgång 5', () => {
  it('spelet spelar alla 5 omgångar och går sedan till slutröstningen', async () => {
    const g = await game(4);
    expect((await g.t.snapshot(g.host)).game.maxRounds).toBe(5);
    await g.toFinal();
  });

  it('flest röster döms även utan majoritet: rätt person = gruppen vinner', async () => {
    const g = await game(8);
    await g.toFinal();
    // 3 av 8 på mördaren, resten utspridda: 2, 1, 1, 1.
    const votes = [7, 7, 7, 1, 1, 2, 3, 4];
    for (const [i, s] of g.all.entries()) await g.t.vote(s, { action: 'convict', target: g.id(votes[i] as number) });
    await g.t.closeVote(g.host);
    const snap = await g.t.snapshot(g.host);
    expect(snap.game).toMatchObject({ phase: 'reveal', outcome: 'group', convictedId: g.murderer.playerId });
    expect(snap.game.lastResult).toEqual({ kind: 'convicted', target: g.murderer.playerId, votes: 3 });
  });

  it('fel person döms = mördaren vinner', async () => {
    const g = await game(4);
    await g.toFinal();
    for (const s of g.all) await g.t.vote(s, { action: 'convict', target: g.id(0) });
    await g.t.closeVote(g.host);
    expect((await g.t.snapshot(g.host)).game).toMatchObject({ phase: 'reveal', outcome: 'murderer', convictedId: g.id(0) });
  });

  it('lika röster ger mördarens vinst, och ingen döms', async () => {
    const g = await game(4);
    await g.toFinal();
    const votes = [3, 3, 1, 1];
    for (const [i, s] of g.all.entries()) await g.t.vote(s, { action: 'convict', target: g.id(votes[i] as number) });
    await g.t.closeVote(g.host);
    const snap = await g.t.snapshot(g.host);
    expect(snap.game).toMatchObject({ phase: 'reveal', outcome: 'murderer', convictedId: null });
    expect(snap.game.lastResult).toEqual({ kind: 'undecided', reason: 'tie' });
  });

  it('inga röster i slutröstningen: mördaren vinner', async () => {
    const g = await game(4);
    await g.toFinal();
    await g.t.closeVote(g.host);
    expect((await g.t.snapshot(g.host)).game).toMatchObject({ phase: 'reveal', outcome: 'murderer', convictedId: null });
  });

  it('den häktade röstar inte i slutröstningen men kan pekas ut', async () => {
    const g = await game(5);
    await g.toFinal(4); // mördaren häktas i omgång 1 och sitter kvar
    const snap = await g.t.snapshot(g.all[1] as Session);
    expect(snap.game.detainedId).toBe(g.murderer.playerId);
    expect(snap.vote).toMatchObject({ kind: 'final', eligible: 4 });
    await expect(g.t.vote(g.murderer, { action: 'convict', target: g.id(0) })).rejects.toMatchObject({ code: 'forbidden' });
    for (const s of g.all.slice(0, 4)) await g.t.vote(s, { action: 'convict', target: g.murderer.playerId });
    await g.t.closeVote(g.host);
    expect((await g.t.snapshot(g.host)).game).toMatchObject({ outcome: 'group', convictedId: g.murderer.playerId });
  });

  it('ingen väg till avslut utan dom: döm nekas i omgångarna, och omgångarna slutar aldrig i avslöjandet', async () => {
    const g = await game(4);
    await g.t.advance(g.host);
    for (let round = 1; round <= ROUNDS; round++) {
      await g.t.advance(g.host);
      await g.t.advance(g.host);
      await expect(g.t.vote(g.host, { action: 'convict', target: g.murderer.playerId })).rejects.toMatchObject({ code: 'invalid' });
      // Även om alla häktar i sista omgången kommer slutröstningen efter häktningen.
      if (round === ROUNDS) for (const s of g.all.slice(0, 3)) await g.t.vote(s, { action: 'detain', target: g.murderer.playerId });
      await g.t.closeVote(g.host);
      const snap = await g.t.snapshot(g.host);
      expect(snap.game.phase).not.toBe('reveal');
      if (snap.game.phase === 'detention') {
        expect(snap.game.round).toBe(ROUNDS);
        await g.t.advance(g.host); // Till slutröstningen
      }
    }
    expect((await g.t.snapshot(g.host)).game).toMatchObject({ phase: 'vote', round: ROUNDS + 1 });
    await expect(g.t.advance(g.host)).rejects.toMatchObject({ code: 'bad-phase' });
  });

  it('0:00 låser slutröstningen, och den stängs av vem som helst', async () => {
    const g = await game(4);
    await g.toFinal();
    await g.t.vote(g.all[0] as Session, { action: 'convict', target: g.murderer.playerId });
    expect(await g.t.closeVoteIfDue(g.all[1] as Session)).toBe(false);
    g.tick(DEFAULT_DURATIONS.vote * 1000);
    await expect(g.t.vote(g.all[1] as Session, { action: 'convict', target: g.id(0) })).rejects.toMatchObject({ code: 'vote-closed' });
    expect(await g.t.closeVoteIfDue(g.all[2] as Session)).toBe(true);
    expect((await g.t.snapshot(g.host)).game).toMatchObject({ phase: 'reveal', outcome: 'group', convictedId: g.murderer.playerId });
  });

  it('värdens paus fryser slutröstningen: ingen röst, ingen stängning, sedan samma tid kvar', async () => {
    const g = await game(4);
    await g.toFinal();
    g.tick(20_000);
    await g.t.setPaused(g.host, true);
    g.tick(5 * 60_000);
    await expect(g.t.vote(g.all[0] as Session, { action: 'convict', target: g.murderer.playerId })).rejects.toMatchObject({ code: 'paused' });
    expect(await g.t.closeVoteIfDue(g.all[1] as Session)).toBe(false);
    await g.t.setPaused(g.host, false);
    await g.t.vote(g.all[0] as Session, { action: 'convict', target: g.murderer.playerId });
    g.tick(DEFAULT_DURATIONS.vote * 1000 - 20_000 - 1);
    await g.t.vote(g.all[1] as Session, { action: 'convict', target: g.murderer.playerId });
    expect(await g.t.closeVoteIfDue(g.all[1] as Session)).toBe(false);
    g.tick(1);
    expect(await g.t.closeVoteIfDue(g.all[1] as Session)).toBe(true);
    expect((await g.t.snapshot(g.host)).game).toMatchObject({ phase: 'reveal', outcome: 'group' });
  });
});
