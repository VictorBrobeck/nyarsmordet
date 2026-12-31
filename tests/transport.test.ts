// Hela spelflödet mot LocalTransport (samma semantik som Supabase-RPC:erna), med ett riktigt fall.
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, generateCase, observationsFor } from '../src/engine/generator';
import { buildWorldIndex, type World } from '../src/engine/world';
import { queryWindows } from '../src/game/queries';
import { buildSeed } from '../src/game/seed';
import type { Session } from '../src/game/types';
import { LocalTransport } from '../src/net/local';
import { GameError } from '../src/net/transport';
import silvervik from '../src/worlds/silvervik.json';

const idx = buildWorldIndex(silvervik as unknown as World);
const tick = () => new Promise((r) => setTimeout(r, 0));

async function setup(n = 4) {
  const t = new LocalTransport();
  const host = await t.createGame({ name: 'Värd', lang: 'sv', plannedPlayers: n, worldId: 'silvervik' });
  const others: Session[] = [];
  for (let i = 1; i < n; i++) others.push(await t.joinGame(host.code, `Gäst ${i}`, i % 2 ? 'en' : 'sv'));
  return { t, host, all: [host, ...others] };
}

async function seeded(n = 4) {
  const s = await setup(n);
  const snap = await s.t.snapshot(s.host);
  // Punkt 8: fallet byggs för de karaktärer servern delat ut.
  const cast = snap.players.map((p) => ({ id: p.id, name: p.name, charId: p.charId as string }));
  const c = generateCase(idx, { players: n, seed: 'flow-1', cast: cast.map((p) => p.charId) });
  await s.t.seedCase(s.host, buildSeed(idx, c, cast));
  return s;
}

describe('LocalTransport', () => {
  it('lobby: anslutning, validering och full lobby', async () => {
    const { t, host, all } = await setup(4);
    const snap = await t.snapshot(host);
    expect(snap.players.map((p) => p.name)).toEqual(['Värd', 'Gäst 1', 'Gäst 2', 'Gäst 3']);
    expect(snap.players.filter((p) => p.isHost)).toHaveLength(1);
    await expect(t.joinGame(host.code, 'För mycket', 'sv')).rejects.toMatchObject({ code: 'full' });
    await expect(t.joinGame('ZZZZ', 'Ingen', 'sv')).rejects.toMatchObject({ code: 'not-found' });
    await expect(t.joinGame('ab', 'Ingen', 'sv')).rejects.toMatchObject({ code: 'bad-code' });
    await expect(t.myRole(all[1] as Session)).resolves.toBeNull();
    await expect(t.advance(all[1] as Session)).rejects.toBeInstanceOf(GameError);
  });

  it('varje spelare får bara sin egen roll, och tillståndet läcker inte lösningen', async () => {
    const { t, all } = await seeded(4);
    const roles = await Promise.all(all.map((s) => t.myRole(s)));
    expect(new Set(roles.map((r) => r?.charId)).size).toBe(4);
    expect(roles.filter((r) => r?.role === 'murderer')).toHaveLength(1);
    for (const r of roles) expect(r?.lines).toHaveLength(observationsFor(DEFAULT_CONFIG, 4));
    // Fel token = ingen roll.
    await expect(t.myRole({ ...(all[1] as Session), playerToken: 'fel' })).rejects.toMatchObject({ code: 'forbidden' });
    const snap = JSON.stringify(await t.snapshot(all[1] as Session));
    expect(snap).not.toMatch(/murderer|accomplice|isFalse|solution/);
    await expect(t.reveal(all[0] as Session)).rejects.toMatchObject({ code: 'bad-phase' });
  });

  it('spelar en hel omgång: rader, ordning, fönster, röst, häktning, tvingat kort, dom och avslöjande', async () => {
    const { t, host, all } = await seeded(4);
    const changes: string[] = [];
    const off = t.subscribe(host, (w) => changes.push(w));
    await t.advance(host); // intro -> play, omgång 1
    let snap = await t.snapshot(host);
    expect(snap.game).toMatchObject({ phase: 'play', round: 1 });

    for (const s of all) {
      const role = await t.myRole(s);
      await t.addLine(s, role?.lines[0]?.id as string);
    }
    await expect(t.addLine(host, ((await t.myRole(host))?.lines[1]?.id) as string)).rejects.toMatchObject({ code: 'invalid' });
    await t.undoLine(host);
    await t.addLine(host, ((await t.myRole(host))?.lines[1]?.id) as string);
    snap = await t.snapshot(host);
    expect(snap.timeline).toHaveLength(4);
    expect(JSON.stringify(snap.timeline)).not.toMatch(/isFalse|lineId/);
    const reversed = snap.timeline.map((e) => e.id).reverse();
    await t.reorder(all[2] as Session, reversed);
    expect((await t.snapshot(host)).timeline.map((e) => e.id)).toEqual(reversed);
    await t.setWindow(all[1] as Session, idx.murderWindow.from, idx.murderWindow.from + 30);

    await t.advance(host); // discuss
    await t.advance(host); // vote
    const target = (all[3] as Session).playerId;
    for (const s of all.slice(0, 3)) await t.vote(s, { action: 'detain', target });
    await expect(t.vote(host, { action: 'convict', target })).rejects.toMatchObject({ code: 'invalid' });
    snap = await t.snapshot(all[1] as Session);
    expect(snap.vote).toMatchObject({ voted: 3, eligible: 4, kind: 'detain-only', mine: { action: 'detain', target } });
    await t.closeVote(host);
    snap = await t.snapshot(host);
    expect(snap.game).toMatchObject({ phase: 'detention', detainedId: target });
    expect(snap.game.lastResult).toEqual({ kind: 'detain', target, votes: 3 });

    const w = queryWindows(idx)[0];
    await t.askDetention(host, idx.roomIds[0] as string, w?.from as number, w?.to as number);
    snap = await t.snapshot(all[1] as Session);
    expect(snap.game.detention?.card?.sv.length).toBeGreaterThan(5);
    expect(snap.game.detention?.card?.en.length).toBeGreaterThan(5);

    await t.advance(host); // omgång 2
    snap = await t.snapshot(host);
    expect(snap.game).toMatchObject({ phase: 'play', round: 2 });
    await expect(t.addLine(all[3] as Session, ((await t.myRole(all[3] as Session))?.lines[2]?.id) as string)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await t.advance(host);
    await t.advance(host); // vote, omgång 2: häkta annan eller behåll (ingen dom mitt i spelet)
    await expect(t.vote(all[3] as Session, { action: 'keep' })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(t.vote(host, { action: 'convict', target })).rejects.toMatchObject({ code: 'invalid' });
    for (const s of all.slice(0, 3)) await t.vote(s, { action: 'keep' });
    await t.closeVote(host);
    snap = await t.snapshot(host);
    expect(snap.game).toMatchObject({ phase: 'play', round: 3, detainedId: target });

    for (let round = 3; round <= 5; round++) {
      await t.advance(host);
      await t.advance(host); // vote
      await t.closeVote(host); // inga röster: behåll
    }
    snap = await t.snapshot(host);
    // Efter omgång 5: slutröstningen, inte avslöjandet.
    expect(snap.game).toMatchObject({ phase: 'vote', round: 6 });
    expect(snap.vote).toMatchObject({ kind: 'final', eligible: 3 });
    await expect(t.vote(host, { action: 'detain', target })).rejects.toMatchObject({ code: 'invalid' });
    await expect(t.vote(all[3] as Session, { action: 'convict', target })).rejects.toMatchObject({ code: 'forbidden' });
    const roles = await Promise.all(all.map((s) => t.myRole(s)));
    const murderer = all[roles.findIndex((r) => r?.role === 'murderer')] as Session;
    for (const s of all.filter((x) => x.playerId !== target)) await t.vote(s, { action: 'convict', target: murderer.playerId });
    await t.closeVote(host);
    snap = await t.snapshot(host);
    expect(snap.game).toMatchObject({ phase: 'reveal', outcome: 'group', convictedId: murderer.playerId });

    const reveal = await t.reveal(all[1] as Session);
    expect(reveal.murdererId).toBe(murderer.playerId);
    expect(reveal.victimTimeline.length).toBeGreaterThan(0);
    await tick();
    expect(changes.length).toBeGreaterThan(5);
    off();

    await t.endGame(host);
    await expect(t.snapshot(host)).rejects.toMatchObject({ code: 'not-found' });
  });

  it('selfies: bara JPEG-data-URL, läsbara för spelare i samma spel', async () => {
    const { t, all } = await seeded(4);
    await expect(t.uploadSelfie(all[1] as Session, 'data:image/png;base64,AAAA')).rejects.toMatchObject({ code: 'invalid' });
    await t.uploadSelfie(all[1] as Session, 'data:image/jpeg;base64,/9j/AAAA');
    const sel = await t.selfies(all[2] as Session);
    expect(Object.keys(sel)).toEqual([(all[1] as Session).playerId]);
    expect((await t.snapshot(all[0] as Session)).players.find((p) => p.id === (all[1] as Session).playerId)?.hasSelfie).toBe(true);
  });

  it('presence: anslutna spelare syns för varandra', async () => {
    const { t, all } = await setup(4);
    let seen: string[] = [];
    const off1 = t.subscribe(all[0] as Session, () => {}, (ids) => (seen = ids));
    const off2 = t.subscribe(all[1] as Session, () => {});
    await tick();
    await tick();
    expect(seen.sort()).toEqual([(all[0] as Session).playerId, (all[1] as Session).playerId].sort());
    off2();
    await tick();
    expect(seen).toEqual([(all[0] as Session).playerId]);
    off1();
  });
});
