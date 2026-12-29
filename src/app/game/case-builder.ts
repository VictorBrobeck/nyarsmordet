// Bygger uppladdningspaketet ur ett nytt fall. Körs i en Web Worker (case.worker.ts) så att UI:t inte hackar,
// eller direkt om Worker saknas. Anroparen laddar upp paketet och släpper det sedan ur minnet.
import { generateCase } from '../../engine/generator';
import type { Difficulty } from '../../engine/types';
import type { SeedPayload } from '../../game/types';
import { buildSeed, randomId } from '../../game/seed';
import { worldIndex } from './world-cache';

export interface CaseRequest {
  worldId: string;
  playerIds: string[];
  seed?: string;
  /** Värdens val i lobbyn; medel om inget valts. */
  difficulty?: Difficulty;
}

export async function buildCase(req: CaseRequest): Promise<SeedPayload> {
  const idx = await worldIndex(req.worldId);
  const c = generateCase(idx, { players: req.playerIds.length, seed: req.seed ?? randomId(), difficulty: req.difficulty ?? 'medium' });
  return buildSeed(idx, c, req.playerIds);
}
