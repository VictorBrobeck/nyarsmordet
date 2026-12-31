// Bygger uppladdningspaketet ur ett nytt fall. Körs i en Web Worker (case.worker.ts) så att UI:t inte hackar,
// eller direkt om Worker saknas. Anroparen laddar upp paketet och släpper det sedan ur minnet.
// Fallet genereras för de karaktärer servern delat ut när spelarna gick med (punkt 8, 31 dec). Saknar någon
// karaktär (tester utan karaktärslista) får hen en ledig på måfå.
import { Rng } from '../../engine/core';
import { generateCase } from '../../engine/generator';
import type { Difficulty } from '../../engine/types';
import { propSticker, selectableCharacters, type Character, type WorldIndex } from '../../engine/world';
import type { SeedPayload } from '../../game/types';
import { buildSeed, randomId, type SeedPlayer } from '../../game/seed';
import { worldIndex } from './world-cache';

export interface LobbyPlayer {
  id: string;
  name: string;
  /** Karaktären servern delat ut, eller null. */
  charId: string | null;
  isBot?: boolean;
}

export interface CaseRequest {
  worldId: string;
  playerIds: string[];
  /** Spelarna med namn och utdelad karaktär. Utan dem slumpas karaktärerna (tester). */
  players?: LobbyPlayer[];
  seed?: string;
  /** Värdens val i lobbyn; medel om inget valts. */
  difficulty?: Difficulty;
}

/** Varje spelare behåller den utdelade karaktären; den som saknar en får en ledig (inget kännetecken två gånger). */
export function castFor(idx: WorldIndex, players: readonly LobbyPlayer[], seed: string): SeedPlayer[] {
  const taken = new Set(players.map((p) => p.charId).filter((c): c is string => c !== null && idx.characters.has(c)).map((c) => propSticker(idx.characters.get(c) as Character)));
  const free = new Rng(`${seed}:free`).shuffle([...selectableCharacters(idx)].filter(([s]) => !taken.has(s)).map(([, c]) => c));
  return players.map((p) => {
    const ch = p.charId && idx.characters.has(p.charId) ? idx.characters.get(p.charId) : free.shift();
    if (!ch) throw new Error('Det finns inte kännetecken till alla spelare');
    return { id: p.id, name: p.name, charId: ch.id, ...(p.isBot ? { isBot: true } : {}) };
  });
}

export async function buildCase(req: CaseRequest): Promise<SeedPayload> {
  const idx = await worldIndex(req.worldId);
  const seed = req.seed ?? randomId();
  const difficulty = req.difficulty ?? 'medium';
  if (!req.players) {
    return buildSeed(idx, generateCase(idx, { players: req.playerIds.length, seed, difficulty }), req.playerIds);
  }
  const cast = castFor(idx, req.players, seed);
  const c = generateCase(idx, { players: cast.length, seed, difficulty, cast: cast.map((p) => p.charId) });
  return buildSeed(idx, c, cast);
}
