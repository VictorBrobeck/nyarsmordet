// Victor 13:50 (30 dec): en spelare kan alltid komma tillbaka (B21) och värden kan pausa (B22). Samma regler
// som supabase/migrations/20261230140000_rejoin_pause.sql (SQL-motsvarigheten: supabase/tests/rejoin-pause.sql).
import { dealt } from './helpers';
import { describe, expect, it } from 'vitest';
import { phaseRemaining, totalElapsed } from '../src/app/game/format';
import type { PublicPlayer, RejoinTicket, RoleCard, SeedPayload, Session } from '../src/game/types';
import { DEFAULT_DURATIONS } from '../src/game/types';
import { LocalTransport, memorySignals } from '../src/net/local';
import { memoryStore } from '../src/net/local-server';
import { CONNECTED_MS, REJOIN_TTL_MS } from '../src/net/transport';

const VOTE_MS = DEFAULT_DURATIONS.vote * 1000;

function seedFor(players: readonly PublicPlayer[]): SeedPayload {
  const ids = players.map((p) => p.id);
  const murderer = ids[ids.length - 1] as string;
  const role = (i: number): RoleCard => ({
    charId: players[i]?.charId ?? `c${i}`,
    role: ids[i] === murderer ? 'murderer' : 'innocent',
    lines: [{ id: `L${i}`, room: 'hall', from: 100, to: 110, text: { sv: `rad ${i}`, en: `line ${i}` } }],
  });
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

async function startedGame() {
  let clock = 1_000_000;
  const t = new LocalTransport(memoryStore(), memorySignals(), () => clock);
  const host = await t.createGame({ name: 'Värd', lang: 'sv', plannedPlayers: 4, worldId: 'silvervik' });
  const guests = [];
  for (const name of ['Linn', 'Grace', 'Hack']) guests.push(await t.joinGame(host.code, name, 'sv'));
  const all: Session[] = [host, ...guests];
  await t.seedCase(host, seedFor((await t.snapshot(host)).players));
  await t.advance(host); // intro -> play
  const tick = (ms: number) => (clock += ms);
  /** Alla utom `gone` hör av sig, och klockan går så länge att `gone` räknas som frånkopplad. */
  const lose = async (gone: Session) => {
    tick(CONNECTED_MS + 1);
    for (const s of all) if (s !== gone) await t.heartbeat(s);
  };
  return { t, host, guests: guests as [Session, Session, Session], all, tick, lose };
}

describe('återanslutning (B21)', () => {
  it('samma kod och namn, värden släpper in igen: rätt fas, roll och rader intakta', async () => {
    const { t, host, guests, lose } = await startedGame();
    const linn = guests[0];
    await t.addLine(linn, 'L1');
    const before = await t.myRole(linn);
    await lose(linn);

    const ticket = await t.requestRejoin(host.code, ' linn ', 'en');
    expect(ticket.playerId).toBe(linn.playerId);
    expect(ticket.hostToken).toBeUndefined();
    await expect(t.rejoinStatus(ticket)).resolves.toBe('pending');
    // Biljetten gäller inte förrän värden svarat.
    await expect(t.snapshot(ticket)).rejects.toMatchObject({ code: 'forbidden' });
    const hostView = await t.snapshot(host);
    expect(hostView.rejoins).toEqual([{ id: ticket.requestId, playerId: linn.playerId }]);

    await t.answerRejoin(host, ticket.requestId, true);
    await expect(t.rejoinStatus(ticket)).resolves.toBe('approved');
    const back = await t.snapshot(ticket);
    expect(back.game.phase).toBe('play');
    expect(back.players.find((p) => p.id === linn.playerId)?.lang).toBe('en');
    expect(back.timeline.filter((e) => e.playerId === linn.playerId)).toHaveLength(1);
    expect(back.rejoins).toEqual([]);
    expect(await t.myRole(ticket)).toEqual(before);
    // Den gamla mobilens token slutar gälla.
    await expect(t.snapshot(linn)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('en ansluten spelare kan inte kapas', async () => {
    const { t, host, guests, tick } = await startedGame();
    const linn = guests[0];
    tick(CONNECTED_MS - 1000);
    await expect(t.requestRejoin(host.code, 'Linn', 'sv')).rejects.toMatchObject({ code: 'connected' });
    await t.heartbeat(linn);
    tick(CONNECTED_MS - 1000);
    await expect(t.requestRejoin(host.code, 'Linn', 'sv')).rejects.toMatchObject({ code: 'connected' });
  });

  it('kommer den riktiga spelaren tillbaka innan värden svarat går platsen inte att ta', async () => {
    const { t, host, guests, lose } = await startedGame();
    const linn = guests[0];
    await lose(linn);
    const ticket = await t.requestRejoin(host.code, 'Linn', 'sv');
    await t.heartbeat(linn);
    await expect(t.answerRejoin(host, ticket.requestId, true)).rejects.toMatchObject({ code: 'connected' });
    await expect(t.snapshot(linn)).resolves.toBeTruthy();
  });

  it('värdens godkännande krävs: en gäst kan inte släppa in, och nekad biljett slutar gälla', async () => {
    const { t, host, guests, lose } = await startedGame();
    const [linn, grace] = guests;
    await lose(linn);
    const ticket = await t.requestRejoin(host.code, 'Linn', 'sv');
    await expect(t.answerRejoin(grace, ticket.requestId, true)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(t.answerRejoin(ticket as Session, ticket.requestId, true)).rejects.toMatchObject({ code: 'forbidden' });
    await t.answerRejoin(host, ticket.requestId, false);
    await expect(t.rejoinStatus(ticket)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(t.answerRejoin(host, ticket.requestId, true)).rejects.toMatchObject({ code: 'not-found' });
  });

  it('värden själv kommer tillbaka när en gäst släpper in, med ny värdtoken', async () => {
    const { t, host, guests, lose } = await startedGame();
    const [linn] = guests;
    await lose(host);
    const ticket: RejoinTicket = await t.requestRejoin(host.code, 'Värd', 'sv');
    expect(ticket.hostToken).toBeTruthy();
    await t.answerRejoin(linn, ticket.requestId, true);
    await t.advance(ticket); // nya värdtoken fungerar
    await expect(t.advance(host)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('okänt namn i ett startat spel ger no-player, och en gammal begäran går ut', async () => {
    const { t, host, guests, lose, tick } = await startedGame();
    await expect(t.requestRejoin(host.code, 'Okänd', 'sv')).rejects.toMatchObject({ code: 'no-player' });
    await lose(guests[0]);
    const ticket = await t.requestRejoin(host.code, 'Linn', 'sv');
    tick(REJOIN_TTL_MS);
    await expect(t.rejoinStatus(ticket)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(t.answerRejoin(host, ticket.requestId, true)).rejects.toMatchObject({ code: 'not-found' });
  });
});

describe('paus (B22)', () => {
  async function inVote() {
    const g = await startedGame();
    await g.t.advance(g.host); // play -> discuss
    await g.t.advance(g.host); // discuss -> vote
    return g;
  }

  it('bara värden får pausa och återuppta, och inte i lobbyn', async () => {
    const { t, host, guests } = await startedGame();
    await expect(t.setPaused(guests[0], true)).rejects.toMatchObject({ code: 'forbidden' });
    await t.setPaused(host, true);
    await expect(t.setPaused(guests[0], false)).rejects.toMatchObject({ code: 'forbidden' });
    expect((await t.snapshot(guests[1])).game.pausedAt).not.toBeNull();
    const lobby = new LocalTransport();
    const h = await lobby.createGame({ name: 'V', lang: 'sv', plannedPlayers: 4, worldId: 'silvervik' });
    await expect(lobby.setPaused(h, true)).rejects.toMatchObject({ code: 'bad-phase' });
  });

  it('röstningen fryser: ingen röst och ingen stängning under pausen, sedan exakt samma tid kvar', async () => {
    const { t, host, guests, tick } = await inVote();
    const [linn, grace] = guests;
    tick(VOTE_MS - 20_000); // 20 s kvar
    await t.setPaused(host, true);
    const paused = await t.snapshot(linn);
    expect(phaseRemaining(paused.game, (paused.serverNow ?? 0) + 5 * 60_000)).toBe(20_000);

    tick(5 * 60_000); // långt efter den ursprungliga 0:00
    await expect(t.vote(linn, { action: 'detain', target: grace.playerId })).rejects.toMatchObject({ code: 'paused' });
    await expect(t.closeVoteIfDue(linn)).resolves.toBe(false);
    expect((await t.snapshot(linn)).game.phase).toBe('vote');

    await t.setPaused(host, false);
    const resumed = await t.snapshot(linn);
    expect(resumed.game.pausedAt).toBeNull();
    expect(phaseRemaining(resumed.game, resumed.serverNow ?? 0)).toBe(20_000);
    tick(19_999);
    await t.vote(linn, { action: 'detain', target: grace.playerId });
    await expect(t.closeVoteIfDue(linn)).resolves.toBe(false);
    tick(1); // 0:00 i den förlängda tiden: varken mer eller mindre än 20 s
    await expect(t.vote(grace, { action: 'detain', target: linn.playerId })).rejects.toMatchObject({ code: 'vote-closed' });
    await expect(t.closeVoteIfDue(grace)).resolves.toBe(true);
  });

  it('totalklockan står still under pausen, och nästa fas tar bort pausen', async () => {
    const { t, host, tick } = await startedGame();
    tick(10_000);
    const before = await t.snapshot(host);
    const elapsed = totalElapsed(before.game, before.serverNow ?? 0);
    await t.setPaused(host, true);
    tick(60_000);
    await t.setPaused(host, false);
    const after = await t.snapshot(host);
    expect(totalElapsed(after.game, after.serverNow ?? 0)).toBe(elapsed);
    await t.setPaused(host, true);
    await t.advance(host);
    expect((await t.snapshot(host)).game.pausedAt).toBeNull();
  });
});
