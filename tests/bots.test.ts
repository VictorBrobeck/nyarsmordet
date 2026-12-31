// Botar (31 dec): värden fyller ut spelet med botar i lobbyn, upp till 16 spelare totalt (3 gäster = högst 13
// botar). Botarna får karaktär och roll som alla andra, lägger sin rad automatiskt när en omgång börjar, är alltid
// klara i introt och röstar aldrig. Servern (LocalServer, samma regler som 20261231120000_bots.sql) avgör.
import { describe, expect, it } from 'vitest';
import type { OwnLine, PublicPlayer, RoleCard, SeedPayload, Session } from '../src/game/types';
import { MAX_PLAYERS } from '../src/engine/world';
import { ROUNDS } from '../src/game/types';
import { LocalTransport, memorySignals } from '../src/net/local';
import { memoryStore } from '../src/net/local-server';
import { GameError } from '../src/net/transport';
import { dealt } from './helpers';

const lines = (pid: string): OwnLine[] =>
  Array.from({ length: ROUNDS }, (_, i) => ({ id: `${pid}-l${i}`, room: 'salong', from: i * 10, to: i * 10 + 5, text: { sv: `rad ${i}`, en: `line ${i}` } }));

function seedFor(players: readonly PublicPlayer[], murdererId: string): SeedPayload {
  const role = (p: PublicPlayer): RoleCard => ({ charId: p.charId as string, role: p.id === murdererId ? 'murderer' : 'innocent', lines: lines(p.id) });
  return {
    seed: 'bots',
    victimId: 'offer',
    assignments: dealt(players),
    secrets: players.map((p) => ({ playerId: p.id, role: role(p), forced: {} })),
    murdererId,
    falseLineIds: [],
    reveal: { murdererId, accompliceId: null, weaponId: 'w', murderRoom: 'r', murderMinute: 100, solutionWindow: { from: 90, to: 110 }, victimId: 'offer', victimTimeline: [], roles: {} },
  };
}

async function lobby(humans = 3, planned = 4) {
  const t = new LocalTransport(memoryStore(), memorySignals(), () => 1_000_000);
  const host = await t.createGame({ name: 'Värd', lang: 'sv', plannedPlayers: planned, worldId: 'silvervik' });
  const guests: Session[] = [];
  for (let i = 1; i < humans; i++) guests.push(await t.joinGame(host.code, `Gäst ${i}`, 'sv'));
  return { t, host, guests };
}

describe('botar i lobbyn', () => {
  it('3 gäster kan fylla på med upp till 13 botar, men inte 14', async () => {
    const { t, host } = await lobby(3);
    await t.setBots(host, MAX_PLAYERS - 3);
    const snap = await t.snapshot(host);
    expect(snap.players).toHaveLength(MAX_PLAYERS);
    expect(snap.players.filter((p) => p.isBot)).toHaveLength(13);
    // Varje bot har en egen karaktär med ett eget kännetecken.
    expect(new Set(snap.players.map((p) => p.sticker)).size).toBe(MAX_PLAYERS);
    await expect(t.setBots(host, MAX_PLAYERS - 2)).rejects.toThrow(GameError);
  });

  it('antalet botar går att ändra; bara värden får göra det', async () => {
    const { t, host, guests } = await lobby(3);
    await t.setBots(host, 5);
    await t.setBots(host, 2);
    expect((await t.snapshot(host)).players.filter((p) => p.isBot)).toHaveLength(2);
    await expect(t.setBots(guests[0] as Session, 4)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('botar räknas inte mot antalet planerade gäster, men spelet blir aldrig fler än 16', async () => {
    const { t, host } = await lobby(2, 4);
    await t.setBots(host, 13);
    // 2 gäster + 13 botar = 15: en gäst till ryms (planerat 4 gäster), sedan är spelet fullt.
    await t.joinGame(host.code, 'Sen gäst', 'sv');
    await expect(t.joinGame(host.code, 'För sen', 'sv')).rejects.toMatchObject({ code: 'full' });
  });

  it('en bots namn går inte att ta över med återanslutning', async () => {
    const { t, host } = await lobby(3);
    await t.setBots(host, 1);
    const bot = (await t.snapshot(host)).players.find((p) => p.isBot) as PublicPlayer;
    await expect(t.requestRejoin(host.code, bot.name, 'sv')).rejects.toMatchObject({ code: 'no-player' });
  });
});

describe('botar i spelet', () => {
  async function started() {
    const g = await lobby(3);
    await g.t.setBots(g.host, 2);
    const players = (await g.t.snapshot(g.host)).players;
    const humans = players.filter((p) => !p.isBot);
    const bots = players.filter((p) => p.isBot);
    await g.t.seedCase(g.host, seedFor(players, (bots[0] as PublicPlayer).id));
    return { ...g, humans, bots };
  }

  it('botarna är klara i introt direkt', async () => {
    const g = await started();
    const snap = await g.t.snapshot(g.host);
    expect(snap.players.filter((p) => p.isBot).every((p) => p.ready)).toBe(true);
    expect(snap.players.filter((p) => !p.isBot).every((p) => !p.ready)).toBe(true);
  });

  it('botarna lägger en ny rad varje omgång, aldrig samma två gånger', async () => {
    const g = await started();
    await g.t.advance(g.host); // intro -> play, omgång 1
    let snap = await g.t.snapshot(g.host);
    for (const b of g.bots) expect(snap.timeline.filter((e) => e.playerId === b.id && e.round === 1)).toHaveLength(1);
    await g.t.advance(g.host); // discuss
    await g.t.advance(g.host); // vote
    await g.t.closeVote(g.host); // inga röster -> omgång 2
    snap = await g.t.snapshot(g.host);
    expect(snap.game).toMatchObject({ phase: 'play', round: 2 });
    for (const b of g.bots) {
      const mine = snap.timeline.filter((e) => e.playerId === b.id);
      expect(mine).toHaveLength(2);
      expect(new Set(mine.map((e) => e.line.text.sv)).size).toBe(2);
    }
  });

  it('en häktad bot lägger ingen rad i nästa omgång', async () => {
    const g = await started();
    const bot = g.bots[1] as PublicPlayer;
    await g.t.advance(g.host);
    await g.t.advance(g.host);
    await g.t.advance(g.host);
    for (const s of [g.host, ...g.guests]) await g.t.vote(s, { action: 'detain', target: bot.id });
    await g.t.closeVote(g.host);
    expect((await g.t.snapshot(g.host)).game).toMatchObject({ phase: 'detention', detainedId: bot.id });
    await g.t.advance(g.host); // omgång 2
    const snap = await g.t.snapshot(g.host);
    expect(snap.timeline.filter((e) => e.playerId === bot.id && e.round === 2)).toHaveLength(0);
    expect(snap.timeline.filter((e) => e.playerId === (g.bots[0] as PublicPlayer).id && e.round === 2)).toHaveLength(1);
  });

  it('botarna röstar inte: bara gästerna räknas som röstberättigade, och botar kan pekas ut', async () => {
    const g = await started();
    await g.t.advance(g.host);
    await g.t.advance(g.host);
    await g.t.advance(g.host);
    const snap = await g.t.snapshot(g.host);
    expect(snap.vote?.eligible).toBe(3);
    await g.t.vote(g.host, { action: 'detain', target: (g.bots[0] as PublicPlayer).id });
    expect((await g.t.snapshot(g.host)).vote?.voted).toBe(1);
  });
});
