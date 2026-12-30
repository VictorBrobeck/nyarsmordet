// Victors testspel 1, P3.10–11: spelaren väljer kännetecken i lobbyn (först till kvarn), varje kännetecken hör
// till en fast karaktär, fallet genereras för de valda karaktärerna och namnet blir förnamn + karaktärens efternamn.
import { describe, expect, it } from 'vitest';
import { castFor } from '../src/app/game/case-builder';
import { startGame, type CaseGenerator } from '../src/app/game/start-game';
import { generateCase } from '../src/engine/generator';
import { renderPerson } from '../src/engine/lines';
import { buildWorldIndex, characterSurname, firstName, playerDisplayName, selectableCharacters, type World } from '../src/engine/world';
import { buildSeed, withPlayerNames } from '../src/game/seed';
import type { Session } from '../src/game/types';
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

describe('lobbyval', () => {
  async function lobby(n = 4) {
    const t = new LocalTransport();
    const host = await t.createGame({ name: 'Victor', lang: 'sv', plannedPlayers: n, maxRounds: 3, worldId: 'silvervik' });
    const others: Session[] = [];
    for (let i = 1; i < n; i++) others.push(await t.joinGame(host.code, ['Linn', 'Hack', 'Leka', 'Vizor'][i - 1] as string, 'sv'));
    return { t, host, all: [host, ...others] };
  }

  it('först till kvarn, ångra, och tagna syns för alla', async () => {
    const { t, all } = await lobby();
    const [a, b, c] = all as [Session, Session, Session];
    await t.pickSticker(a, 'hog-hatt');
    await expect(t.pickSticker(b, 'hog-hatt')).rejects.toMatchObject({ code: 'sticker-taken' });
    await t.pickSticker(b, 'pipa');
    await t.pickSticker(b, null);
    await t.pickSticker(c, 'pipa');
    const snap = await t.snapshot(b);
    expect(snap.players.map((p) => p.sticker)).toEqual(['hog-hatt', null, 'pipa', null]);
  });

  it('samtidiga val av samma kännetecken: exakt en vinner', async () => {
    const { t, all } = await lobby();
    const results = await Promise.allSettled(all.map((s) => t.pickSticker(s, 'fjadermask')));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('starten ger varje spelare karaktären bakom sitt kännetecken; den som inte valt får ett ledigt', async () => {
    const { t, host, all } = await lobby();
    const picks = ['hog-hatt', 'djavulsglasogon', 'pipa'];
    for (const [i, s] of picks.entries()) await t.pickSticker(all[i] as Session, s);
    const gen: CaseGenerator = async (req) => {
      const cast = castFor(idx, req.players, 'lobby-1');
      return buildSeed(idx, generateCase(idx, { players: cast.length, seed: 'lobby-1', cast: cast.map((p) => p.charId) }), cast);
    };
    await startGame(t, host, 'medium', gen);
    const snap = await t.snapshot(host);
    expect(snap.game.phase).toBe('intro');
    expect(snap.players.slice(0, 3).map((p) => p.charId)).toEqual(['baron-fredrik', 'madame-zelda', 'doctor-elsa']);
    expect(snap.players.slice(0, 3).map((p) => p.sticker)).toEqual(picks);
    const last = snap.players[3];
    expect(last?.sticker && !picks.includes(last.sticker)).toBe(true);
    const role = await t.myRole(all[1] as Session);
    expect(role?.charId).toBe('madame-zelda');
  });
});
