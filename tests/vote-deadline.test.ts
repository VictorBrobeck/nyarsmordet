// Victors testspel 1: tolv spelare röstar samtidigt, alla röster räknas, och vid 0:00 låser servern
// rösterna och vem som helst kan stänga röstningen. Samma semantik som supabase/migrations/*_vote_deadline.sql
// (SQL-motsvarigheten: supabase/tests/concurrent-votes.sh).
import { dealt } from './helpers';
import { describe, expect, it } from 'vitest';
import type { PublicPlayer, RoleCard, SeedPayload, Session } from '../src/game/types';
import { DEFAULT_DURATIONS } from '../src/game/types';
import { LocalTransport, memorySignals } from '../src/net/local';
import { memoryStore } from '../src/net/local-server';

const VOTE_MS = DEFAULT_DURATIONS.vote * 1000;

function syntheticSeed(players: readonly PublicPlayer[]): SeedPayload {
  const ids = players.map((p) => p.id);
  const murderer = ids[ids.length - 1] as string;
  const role = (i: number): RoleCard => ({ charId: players[i]?.charId ?? `c${i}`, role: ids[i] === murderer ? 'murderer' : 'innocent', lines: [] });
  return {
    seed: 'syntetisk',
    victimId: 'offer',
    assignments: dealt(players),
    secrets: ids.map((playerId, i) => ({ playerId, role: role(i), forced: {} })),
    murdererId: murderer,
    falseLineIds: [],
    reveal: {
      murdererId: murderer,
      accompliceId: null,
      weaponId: 'w',
      murderRoom: 'r',
      murderMinute: 100,
      solutionWindow: { from: 90, to: 110 },
      victimId: 'offer',
      victimTimeline: [],
      roles: {},
    },
  };
}

async function twelveInVote() {
  let clock = 1_000_000;
  const t = new LocalTransport(memoryStore(), memorySignals(), () => clock);
  const host = await t.createGame({ name: 'Värd', lang: 'sv', plannedPlayers: 12, worldId: 'silvervik' });
  const others = await Promise.all(Array.from({ length: 11 }, (_, i) => t.joinGame(host.code, `Gäst ${i + 1}`, 'sv')));
  const all: Session[] = [host, ...others];
  await t.seedCase(host, syntheticSeed((await t.snapshot(host)).players));
  for (let i = 0; i < 3; i++) await t.advance(host); // intro -> play -> discuss -> vote
  return { t, host, all, advanceClock: (ms: number) => (clock += ms) };
}

describe('tidsbegränsad röstning', () => {
  it('12 samtidiga röster räknas alla, och alla ser 12 av 12', async () => {
    const { t, all } = await twelveInVote();
    const target = (all[1] as Session).playerId;
    await Promise.all(all.map((s) => t.vote(s, { action: 'detain', target })));
    const views = await Promise.all(all.map((s) => t.snapshot(s)));
    for (const v of views) {
      expect(v.vote).toMatchObject({ voted: 12, eligible: 12 });
      expect(v.vote?.mine).toEqual({ action: 'detain', target });
    }
  });

  it('en ändrad röst räknas en gång', async () => {
    const { t, all } = await twelveInVote();
    const [a, b, c] = all as [Session, Session, Session];
    await Promise.all([t.vote(a, { action: 'detain', target: b.playerId }), t.vote(a, { action: 'detain', target: c.playerId })]);
    expect((await t.snapshot(a)).vote?.voted).toBe(1);
  });

  it('vid 0:00 låser servern rösterna och vem som helst stänger röstningen', async () => {
    const { t, all, advanceClock } = await twelveInVote();
    const [host, p1, p2] = all as [Session, Session, Session];
    await t.vote(p1, { action: 'detain', target: p2.playerId });
    await t.vote(host, { action: 'detain', target: p2.playerId });

    // Före 0:00 händer ingenting.
    advanceClock(VOTE_MS - 1);
    await expect(t.closeVoteIfDue(p1)).resolves.toBe(false);
    expect((await t.snapshot(p1)).game.phase).toBe('vote');

    // 0:00: ingen ny röst och ingen ändring.
    advanceClock(1);
    await expect(t.vote(p2, { action: 'detain', target: p1.playerId })).rejects.toMatchObject({ code: 'vote-closed' });
    await expect(t.vote(p1, { action: 'detain', target: host.playerId })).rejects.toMatchObject({ code: 'vote-closed' });

    // En vanlig spelare stänger; ett andra anrop gör ingenting.
    const results = await Promise.all([t.closeVoteIfDue(p2), t.closeVoteIfDue(p1)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    const after = await t.snapshot(host);
    expect(after.game.phase).toBe('detention');
    expect(after.game.detainedId).toBe(p2.playerId);
    expect(after.game.lastResult).toMatchObject({ kind: 'detain', votes: 2 });
  });

  it('snapshot har serverns klocka', async () => {
    const { t, host } = await twelveInVote();
    expect((await t.snapshot(host)).serverNow).toBe(1_000_000);
  });
});
