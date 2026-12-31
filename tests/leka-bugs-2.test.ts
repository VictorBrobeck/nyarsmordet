// Lekas buggar från testet av Pages (6cf3b23): start-race, {victim}, avslutat spel, presence, dubblettnamn.
import { describe, expect, it } from 'vitest';
import { isGameEnded } from '../src/app/game/session';
import { fillVictim } from '../src/app/game/format';
import { castFor } from '../src/app/game/case-builder';
import { startGame, type CaseGenerator } from '../src/app/game/start-game';
import { generateCase } from '../src/engine/generator';
import { buildWorldIndex, type World } from '../src/engine/world';
import { buildSeed } from '../src/game/seed';
import type { Session } from '../src/game/types';
import { LocalTransport } from '../src/net/local';
import { SupabaseTransport } from '../src/net/supabase';
import { GameError } from '../src/net/transport';
import silvervik from '../src/worlds/silvervik.json';

const idx = buildWorldIndex(silvervik as unknown as World);
// Punkt 8: fallet byggs för de karaktärer servern delat ut (de som saknas i listan får en ledig).
const gen: CaseGenerator = async (req) => {
  const cast = castFor(idx, req.players.length > 0 ? req.players : req.playerIds.map((id) => ({ id, name: id, charId: null })), 'leka-2');
  return buildSeed(idx, generateCase(idx, { players: cast.length, seed: 'leka-2', difficulty: req.difficulty, cast: cast.map((p) => p.charId) }), cast);
};

describe('Lekas buggar 2', () => {
  it('1: starten använder serverns aktuella spelarlista (den som gick med sist kommer med)', async () => {
    const t = new LocalTransport();
    const host = await t.createGame({ name: 'Värd', lang: 'sv', plannedPlayers: 6, worldId: 'silvervik' });
    for (let i = 1; i < 4; i++) await t.joinGame(host.code, `Gäst ${i}`, 'sv');
    const stale = await t.snapshot(host);
    await t.joinGame(host.code, 'Sist in', 'sv');
    // Gamla vägen: fallet för den visade listan nekas av servern (nm:invalid).
    await expect(t.seedCase(host, await gen({ worldId: 'silvervik', playerIds: stale.players.map((p) => p.id), players: [], difficulty: 'medium' }))).rejects.toMatchObject({ code: 'invalid' });
    await startGame(t, host, 'medium', gen);
    const snap = await t.snapshot(host);
    expect(snap.game.phase).toBe('intro');
    expect(snap.players.every((p) => p.charId)).toBe(true);
  });

  it('1: ett nytt försök om någon hann gå med under genereringen', async () => {
    const t = new LocalTransport();
    const host = await t.createGame({ name: 'Värd', lang: 'sv', plannedPlayers: 6, worldId: 'silvervik' });
    for (let i = 1; i < 4; i++) await t.joinGame(host.code, `Gäst ${i}`, 'sv');
    let calls = 0;
    const racy: CaseGenerator = async (req) => {
      calls += 1;
      if (calls === 1) await t.joinGame(host.code, 'Under genereringen', 'sv');
      return gen(req);
    };
    await startGame(t, host, 'easy', racy);
    expect(calls).toBe(2);
    expect((await t.snapshot(host)).game.phase).toBe('intro');
  });

  it('2: motivet får offrets namn i stället för {victim} (sv och en)', () => {
    const name = silvervik.victims[0]!.name.sv;
    for (const c of idx.characters.values()) {
      for (const lang of ['sv', 'en'] as const) {
        const text = fillVictim(c.motive[lang], name);
        expect(text).not.toMatch(/[{}]/);
        if (c.motive[lang].includes('{victim}')) expect(text).toContain(name);
      }
    }
  });

  it('3: forbidden eller not-found efter avslöjandet betyder att spelet är avslutat', () => {
    expect(isGameEnded(new GameError('forbidden'), 'reveal')).toBe(true);
    expect(isGameEnded(new GameError('not-found'), 'reveal')).toBe(true);
    expect(isGameEnded(new GameError('forbidden'), 'play')).toBe(false);
    expect(isGameEnded(new GameError('network'), 'reveal')).toBe(false);
  });

  it('4: gästens prenumeration får presence-nyckeln trots att join skickade en signal före', async () => {
    const t = new SupabaseTransport('http://127.0.0.1:9', 'sb_publishable_test');
    // joinGame signalerar innan prenumerationen finns; det får inte lämna kvar en kanal utan nyckel.
    await (t as unknown as { signal: (c: string, w: string) => Promise<void> }).signal('ABCD', 'state');
    expect(t.channelsFor('ABCD')).toHaveLength(0);
    const s: Session = { gameId: 'g', code: 'ABCD', playerId: 'p-gast', playerToken: 'tok' };
    const off = t.subscribe(s, () => undefined);
    const chans = t.channelsFor('ABCD');
    expect(chans).toHaveLength(1);
    expect((chans[0]!.params.config as { presence?: { key?: string } }).presence?.key).toBe('p-gast');
    off();
  });

  it('5: samma namn kan inte gå med två gånger (trim, stora/små bokstäver)', async () => {
    const t = new LocalTransport();
    const host = await t.createGame({ name: 'Värd', lang: 'sv', plannedPlayers: 8, worldId: 'silvervik' });
    await t.joinGame(host.code, 'Linn', 'sv');
    await expect(t.joinGame(host.code, 'LINN', 'sv')).rejects.toMatchObject({ code: 'name-taken' });
    await expect(t.joinGame(host.code, '  linn ', 'en')).rejects.toMatchObject({ code: 'name-taken' });
    await expect(t.joinGame(host.code, 'värd', 'sv')).rejects.toMatchObject({ code: 'name-taken' });
    await t.joinGame(host.code, 'Linn B', 'sv');
    expect((await t.snapshot(host)).players).toHaveLength(3);
  });
});

