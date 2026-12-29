// Världsregister. Villa Silvervik (Lekas värld) är standard; platshållarvärlden finns för tester.
// Världarna laddas lazy så att startsidan inte bär med sig hela världsfilen.
import type { World } from '../engine/world';

export const WORLD_LOADERS = {
  silvervik: () => import('./silvervik.json').then((m) => m.default as unknown as World),
  placeholder: () => import('./placeholder.json').then((m) => m.default as unknown as World),
} as const;

export type WorldKey = keyof typeof WORLD_LOADERS;

export const DEFAULT_WORLD: WorldKey = 'silvervik';

export function loadWorld(key: WorldKey = DEFAULT_WORLD): Promise<World> {
  return WORLD_LOADERS[key]();
}
