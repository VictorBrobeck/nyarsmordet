// Gemensamt för testerna: båda världarna, seeds och ett minne för genererade fall.
import placeholder from '../src/worlds/placeholder.json';
import silvervik from '../src/worlds/silvervik.json';
import { generateCase } from '../src/engine/generator';
import type { GeneratedCase } from '../src/engine/types';
import { buildWorldIndex, MIN_PLAYERS, type World, type WorldIndex } from '../src/engine/world';

export interface TestWorld {
  name: string;
  data: unknown;
  idx: WorldIndex;
}

export const WORLDS: TestWorld[] = [
  { name: 'silvervik', data: silvervik, idx: buildWorldIndex(silvervik as World) },
  { name: 'placeholder', data: placeholder, idx: buildWorldIndex(placeholder as World) },
];

/** Antal seeds per spelarantal och värld. Minst 300 enligt kraven; kan höjas med NM_SEEDS. */
export const SEEDS = Math.max(300, Number(process.env.NM_SEEDS ?? 300));

export function playerCounts(idx: WorldIndex): number[] {
  const out: number[] = [];
  for (let n = MIN_PLAYERS; n <= idx.maxPlayers; n++) out.push(n);
  return out;
}

const cache = new Map<string, GeneratedCase>();
export function caseFor(w: TestWorld, players: number, seed: number): GeneratedCase {
  const key = `${w.name}:${players}:${seed}`;
  let c = cache.get(key);
  if (!c) {
    c = generateCase(w.idx, { players, seed });
    cache.set(key, c);
  }
  return c;
}

/** Punkt 8: servern har delat ut karaktärerna; syntetiska fall i testerna måste använda just dem. */
export function dealt(players: readonly { id: string; charId: string | null; sticker: string | null }[]): { playerId: string; charId: string; sticker: string }[] {
  return players.map((p) => ({ playerId: p.id, charId: p.charId as string, sticker: p.sticker as string }));
}
