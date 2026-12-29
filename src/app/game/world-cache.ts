// Världsindex per värld-id, byggt en gång. Världarna laddas lazy (src/worlds/index.ts).
import { buildWorldIndex, type WorldIndex } from '../../engine/world';
import { DEFAULT_WORLD, WORLD_LOADERS, type WorldKey } from '../../worlds';

const cache = new Map<string, Promise<WorldIndex>>();

export function isWorldKey(id: string): id is WorldKey {
  return Object.hasOwn(WORLD_LOADERS, id);
}

export function worldIndex(id: string): Promise<WorldIndex> {
  const key: WorldKey = isWorldKey(id) ? id : DEFAULT_WORLD;
  let p = cache.get(key);
  if (!p) {
    p = WORLD_LOADERS[key]().then(buildWorldIndex);
    cache.set(key, p);
  }
  return p;
}
