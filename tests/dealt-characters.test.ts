// Punkt 8 (31 dec, upphäver lobbyvalet från 30 dec): spelarna väljer inte karaktär. Servern delar ut en på måfå
// när spelaren går med, unikt per spel och aldrig två med samma kännetecken (16 fysiska rekvisita). Fallet
// genereras för de utdelade karaktärerna och namnet blir förnamn + karaktärens efternamn.
import { describe, expect, it } from 'vitest';
import { castFor } from '../src/app/game/case-builder';
import { startGame, type CaseGenerator } from '../src/app/game/start-game';
import { generateCase } from '../src/engine/generator';
import { renderPerson } from '../src/engine/lines';
import { buildWorldIndex, castPool, characterSurname, firstName, playerDisplayName, propSticker, selectableCharacters, type Character, type World } from '../src/engine/world';
import { buildSeed, withPlayerNames } from '../src/game/seed';
import type { CastSlot, Session } from '../src/game/types';
import { LocalServer, memoryStore } from '../src/net/local-server';
import { LocalTransport } from '../src/net/local';
import placeholder from '../src/worlds/placeholder.json';
import silvervik from '../src/worlds/silvervik.json';

const idx = buildWorldIndex(silvervik as unknown as World);

describe('valbara kännetecken', () => {
  it('Silvervik: 16 kännetecken, en fast karaktär var (den första i världen), 8 han och 8 hon', () => {
    const sel = selectableCharacters(idx);
    expect(sel.size).toBe(16);
    expect(sel.get('hog-hatt')?.id).toBe('baron-fredrik');
    expect(sel.get('mustasch')?.id).toBe('major-gustaf');
    expect(sel.get('cigarr')?.id).toBe('harald-stahlberg');
    expect(sel.get('partyhatt-fjader')?.id).toBe('lilly-bergh');
    const pronouns = [...sel.values()].map((c) => c.pronoun.sv);
    expect(pronouns.filter((p) => p === 'han')).toHaveLength(8);
    expect(pronouns.filter((p) => p === 'hon')).toHaveLength(8);
  });

  it('platshållarvärlden har också ett kännetecken per spelare upp till max', () => {
    const p = buildWorldIndex(placeholder as unknown as World);
    expect(selectableCharacters(p).size).toBeGreaterThanOrEqual(p.maxPlayers);
  });
});

describe('namn', () => {
  it('förnamn + karaktärens efternamn', () => {
    const baron = idx.characters.get('baron-fredrik');
    const zelda = idx.characters.get('madame-zelda');
    const elsa = idx.characters.get('doctor-elsa');
    expect(baron && playerDisplayName('Victor', baron)).toBe('Victor af Lejonklo');
    expect(zelda && playerDisplayName(' Linn  Andersson', zelda)).toBe('Linn Morell');
    expect(elsa && characterSurname(elsa)).toBe('Nordin');
    expect(firstName('Anna-Karin Ek')).toBe('Anna-Karin');
  });

  it('rader som nämner en spelare med namn använder spelarens namn', () => {
    const renamed = withPlayerNames(idx, [{ id: 'p1', name: 'Victor', charId: 'baron-fredrik' }]);
    expect(renderPerson({ charId: 'baron-fredrik', via: 'name' }, renamed, 'sv')).toBe('Victor af Lejonklo');
    expect(renderPerson({ charId: 'baron-fredrik', via: 'name' }, renamed, 'en')).toBe('Victor af Lejonklo');
  });
});

describe('karaktären delas ut av servern', () => {
  async function lobby(n: number, cast?: CastSlot[]) {
    const t = new LocalTransport();
    const host = await t.createGame({ name: 'Victor', lang: 'sv', plannedPlayers: n, worldId: 'silvervik', ...(cast ? { cast } : {}) });
    const all: Session[] = [host];
    for (let i = 1; i < n; i++) all.push(await t.joinGame(host.code, `Gäst ${i}`, 'sv'));
    return { t, host, all };
  }

  it('världens karaktärslista: 20 karaktärer, 16 olika kännetecken, inga extra-märken', () => {
    const pool = castPool(silvervik as unknown as World);
    expect(pool).toHaveLength(20);
    expect(new Set(pool.map((c) => c.sticker)).size).toBe(16);
    expect(pool.every((c) => !c.sticker.startsWith('extra-'))).toBe(true);
  });

  it('16 spelare: alla får en karaktär direkt när de går med, alla kännetecken olika', async () => {
    for (let round = 0; round < 5; round++) {
      const { t, host } = await lobby(16);
      const snap = await t.snapshot(host);
      expect(snap.players.every((p) => p.charId && p.sticker)).toBe(true);
      expect(new Set(snap.players.map((p) => p.charId)).size).toBe(16);
      expect(new Set(snap.players.map((p) => p.sticker)).size).toBe(16);
      for (const p of snap.players) expect(propSticker(idx.characters.get(p.charId as string) as Character)).toBe(p.sticker);
    }
  });

  it('utdelningen varierar mellan spel (inte samma fasta lista)', async () => {
    const firsts = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const { t, host } = await lobby(4);
      firsts.add((await t.snapshot(host)).players.map((p) => p.charId).join(','));
    }
    expect(firsts.size).toBeGreaterThan(1);
  });

  it('servern kontrollerar karaktärslistan: för få kännetecken eller dubbletter nekas', async () => {
    const t = new LocalTransport();
    const few: CastSlot[] = [
      { charId: 'a', sticker: 's1' },
      { charId: 'b', sticker: 's1' },
      { charId: 'c', sticker: 's2' },
      { charId: 'd', sticker: 's3' },
    ];
    await expect(t.createGame({ name: 'V', lang: 'sv', plannedPlayers: 4, worldId: 'silvervik', cast: few })).rejects.toMatchObject({ code: 'invalid' });
    const dup: CastSlot[] = [...few.slice(0, 1), { charId: 'a', sticker: 's9' }, ...few.slice(2), { charId: 'e', sticker: 's4' }];
    await expect(t.createGame({ name: 'V', lang: 'sv', plannedPlayers: 4, worldId: 'silvervik', cast: dup })).rejects.toMatchObject({ code: 'invalid' });
    const bad: CastSlot[] = [{ charId: '<b>', sticker: 's1' }, ...few.slice(2), { charId: 'e', sticker: 's4' }, { charId: 'f', sticker: 's5' }];
    await expect(t.createGame({ name: 'V', lang: 'sv', plannedPlayers: 4, worldId: 'silvervik', cast: bad })).rejects.toMatchObject({ code: 'invalid' });
  });

  it('rekvisitan räcker inte till fler: med 4 kännetecken går en femte inte med (full)', async () => {
    const server = new LocalServer(memoryStore());
    const cast: CastSlot[] = ['a', 'b', 'c', 'd', 'e'].map((c, i) => ({ charId: c, sticker: `s${i % 4}` }));
    const host = server.createGame({ name: 'V', lang: 'sv', plannedPlayers: 4, worldId: 'silvervik', cast });
    for (const n of ['B', 'C', 'D']) server.joinGame(host.code, n, 'sv');
    const stickers = server.snapshot(host).players.map((p) => p.sticker);
    expect(new Set(stickers).size).toBe(4);
  });

  it('värden kan inte byta en utdelad karaktär vid starten', async () => {
    const { t, host } = await lobby(4);
    const snap = await t.snapshot(host);
    const mine = new Set(snap.players.map((p) => p.charId));
    // Byteskaraktären är inte utdelad och delar inget kännetecken med de andra utdelade, så det enda som
    // stoppar bytet är serverns regel och inte validCast i generatorn.
    const keptStickers = new Set(snap.players.slice(1).map((p) => propSticker(idx.characters.get(p.charId as string) as Character)));
    const other = [...selectableCharacters(idx)].find(([s, c]) => !mine.has(c.id) && !keptStickers.has(s))?.[1] as Character;
    expect(other).toBeDefined();
    const swapped = snap.players.map((p, i) => ({ id: p.id, name: p.name, charId: i === 0 ? other.id : (p.charId as string) }));
    const c = generateCase(idx, { players: 4, seed: 'swap', cast: swapped.map((p) => p.charId) });
    await expect(t.seedCase(host, buildSeed(idx, c, swapped))).rejects.toMatchObject({ code: 'invalid' });
  });

  it('starten genererar fallet för de utdelade karaktärerna', async () => {
    const { t, host, all } = await lobby(4);
    const before = (await t.snapshot(host)).players.map((p) => p.charId);
    const gen: CaseGenerator = async (req) => {
      const cast = castFor(idx, req.players, 'lobby-1');
      return buildSeed(idx, generateCase(idx, { players: cast.length, seed: 'lobby-1', cast: cast.map((p) => p.charId) }), cast);
    };
    await startGame(t, host, 'medium', gen);
    const snap = await t.snapshot(host);
    expect(snap.game.phase).toBe('intro');
    expect(snap.players.map((p) => p.charId)).toEqual(before);
    const role = await t.myRole(all[1] as Session);
    expect(role?.charId).toBe(before[1]);
    expect(role?.lines).toHaveLength(5);
  });
});
