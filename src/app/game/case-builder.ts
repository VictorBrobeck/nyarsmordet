// Bygger uppladdningspaketet ur ett nytt fall. Körs i en Web Worker (case.worker.ts) så att UI:t inte hackar,
// eller direkt om Worker saknas. Anroparen laddar upp paketet och släpper det sedan ur minnet.
// Fallet genereras för de karaktärer spelarna valt i lobbyn (Victors testspel 1); den som inte valt får ett
// ledigt kännetecken på måfå.
import { Rng } from '../../engine/core';
import { generateCase } from '../../engine/generator';
import type { Difficulty } from '../../engine/types';
import { selectableCharacters, type WorldIndex } from '../../engine/world';
import type { SeedPayload } from '../../game/types';
import { buildSeed, randomId, type SeedPlayer } from '../../game/seed';
import { worldIndex } from './world-cache';

export interface LobbyPlayer {
  id: string;
  name: string;
  /** Valt kännetecken (prop-sticker), eller null. */
  sticker: string | null;
}

export interface CaseRequest {
  worldId: string;
  playerIds: string[];
  /** Spelarna med namn och valt kännetecken. Utan dem slumpas karaktärerna (tester). */
  players?: LobbyPlayer[];
  seed?: string;
  /** Värdens val i lobbyn; medel om inget valts. */
  difficulty?: Difficulty;
}

/** Varje spelare får karaktären bakom sitt kännetecken; de som inte valt får lediga på måfå. */
export function castFor(idx: WorldIndex, players: readonly LobbyPlayer[], seed: string): SeedPlayer[] {
  const byS = selectableCharacters(idx);
  const taken = new Set(players.map((p) => p.sticker).filter((s): s is string => s !== null && byS.has(s)));
  const free = new Rng(`${seed}:free`).shuffle([...byS.keys()].filter((s) => !taken.has(s)));
  return players.map((p) => {
    const sticker = p.sticker && byS.has(p.sticker) ? p.sticker : free.shift();
    const ch = sticker ? byS.get(sticker) : undefined;
    if (!ch) throw new Error('Det finns inte kännetecken till alla spelare');
    return { id: p.id, name: p.name, charId: ch.id };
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
