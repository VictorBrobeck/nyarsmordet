// Karaktärerna servern får dela ut i en värld (punkt 8, 31 dec): alla vars kännetecken inte är ett extra-märke.
// Värlsfilen laddas lazy (samma som src/worlds/index.ts), så att transporten inte bär med sig den.
import { castPool } from '../engine/world';
import type { CastSlot } from '../game/types';
import { loadWorld, WORLD_LOADERS, type WorldKey } from '../worlds';

export async function worldCastPool(worldId: string): Promise<CastSlot[]> {
  if (!(worldId in WORLD_LOADERS)) return [];
  return castPool(await loadWorld(worldId as WorldKey));
}
