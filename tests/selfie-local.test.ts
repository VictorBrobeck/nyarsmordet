// Victor 13:50: "Bilden sparas bara lokalt." Selfien finns i profilen på enheten (tests/profile.test.ts) och
// skickas bara in för att de andra ska se den under spelet. När spelet är slut (avslöjandet) raderar
// servern den (B23); samma regel i SQL: supabase/migrations/20261230150000_selfies_gone_at_reveal.sql.
import { dealt } from './helpers';
import { describe, expect, it } from 'vitest';
import type { PublicPlayer, RoleCard, SeedPayload, Session } from '../src/game/types';
import { LocalTransport } from '../src/net/local';

const JPEG = 'data:image/jpeg;base64,AAAA';

function seedFor(players: readonly PublicPlayer[]): SeedPayload {
  const ids = players.map((p) => p.id);
  const murderer = ids[ids.length - 1] as string;
  const role = (i: number): RoleCard => ({ charId: players[i]?.charId ?? `c${i}`, role: ids[i] === murderer ? 'murderer' : 'innocent', lines: [] });
  return {
    seed: 's',
    victimId: 'offer',
    assignments: dealt(players),
    secrets: ids.map((playerId, i) => ({ playerId, role: role(i), forced: {} })),
    murdererId: murderer,
    falseLineIds: [],
    reveal: { murdererId: murderer, accompliceId: null, weaponId: 'w', murderRoom: 'r', murderMinute: 100, solutionWindow: { from: 90, to: 110 }, victimId: 'offer', victimTimeline: [], roles: {} },
  };
}

describe('selfien finns inte kvar på servern efter spelet (B23)', () => {
  it('avslöjandet raderar alla selfies, och inga nya går att ladda upp', async () => {
    const t = new LocalTransport();
    const host = await t.createGame({ name: 'Värd', lang: 'sv', plannedPlayers: 4, worldId: 'silvervik' });
    const all: Session[] = [host];
    for (const n of ['A', 'B', 'C']) all.push(await t.joinGame(host.code, n, 'sv'));
    await t.seedCase(host, seedFor((await t.snapshot(host)).players));
    for (const s of all) await t.uploadSelfie(s, JPEG);
    expect(Object.keys(await t.selfies(host))).toHaveLength(4);

    for (let round = 1; round <= 5; round++) {
      // Omgång 1: intro -> play -> discuss -> vote. Omgång 2–5 börjar i play: -> discuss -> vote.
      for (let i = 0; i < (round === 1 ? 3 : 2); i++) await t.advance(host);
      expect((await t.selfies(host))[host.playerId]).toBe(JPEG);
      await t.closeVote(host); // inga röster: nästa omgång, efter omgång 5 slutröstningen
    }
    expect((await t.selfies(host))[host.playerId]).toBe(JPEG);
    await t.closeVote(host); // slutröstningen utan röster: mördaren vinner, avslöjandet
    const snap = await t.snapshot(host);
    expect(snap.game.phase).toBe('reveal');
    expect(await t.selfies(host)).toEqual({});
    expect(snap.players.every((p) => !p.hasSelfie)).toBe(true);
    await expect(t.uploadSelfie(host, JPEG)).rejects.toMatchObject({ code: 'bad-phase' });
  });
});
