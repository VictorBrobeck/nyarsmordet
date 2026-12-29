// Klistermärkena: manifestet läses ur design/ och extra-märkena får aldrig bli karaktärskännetecken.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/engine/core';
import { generateCase, pickCast } from '../src/engine/generator';
import { buildWorldIndex, isExtraSticker, propSticker, type Character, type World } from '../src/engine/world';
import { validateWorld } from '../src/engine/world-validate';
import { WORLDS } from './helpers';

interface Entry {
  id: string;
  file: string;
  color?: string;
}
const root = join(__dirname, '..');
const manifest = JSON.parse(readFileSync(join(root, 'src', 'theme', 'stickers.manifest.json'), 'utf8')) as {
  traits: Entry[];
  extras: Entry[];
};

describe('stickers-manifestet', () => {
  it('har 16 kännetecken som PNG med signaturfärg och 5 extra', () => {
    expect(manifest.traits).toHaveLength(16);
    expect(manifest.extras).toHaveLength(5);
    for (const t of manifest.traits) {
      expect(t.file).toBe(`stickers/${t.id}.png`);
      expect(t.color).toBe(`--kt-${t.id}`);
      expect(existsSync(join(root, 'public', t.file))).toBe(true);
    }
    for (const e of manifest.extras) {
      expect(isExtraSticker(e.id)).toBe(true);
      expect(e.file).toBe(`stickers/extra/${e.id}.png`);
      expect(existsSync(join(root, 'public', e.file))).toBe(true);
    }
  });

  it('håller kännetecken och extra åtskilda', () => {
    const traitIds = new Set(manifest.traits.map((t) => t.id));
    for (const e of manifest.extras) expect(traitIds.has(e.id)).toBe(false);
    for (const t of manifest.traits) expect(isExtraSticker(t.id)).toBe(false);
  });
});

describe.each(WORLDS)('extra-märken i värld $name', (w) => {
  /** Kopia av världen där några karaktärer fått ett extra-märke som kännetecken. */
  function withExtras(count: number): World {
    const world = structuredClone(w.data) as World;
    world.characters.slice(0, count).forEach((c, i) => {
      const prop = c.traits.find((t) => t.kind === 'prop');
      if (prop) prop.sticker = manifest.extras[i % manifest.extras.length]?.id;
    });
    return world;
  }

  it('valideringen avvisar ett extra-märke som kännetecken', () => {
    const res = validateWorld(withExtras(1), manifest.traits.map((t) => t.id));
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.includes('extra-klistermärke'))).toBe(true);
  });

  it('världens egna kännetecken är aldrig extra-märken', () => {
    for (const c of (w.data as World).characters) expect(isExtraSticker(propSticker(c))).toBe(false);
  });

  it('generatorn väljer aldrig en karaktär med extra-märke', () => {
    const world = withExtras(3);
    const idx = buildWorldIndex(world);
    const n = Math.min(idx.maxPlayers, 12);
    for (let seed = 0; seed < 40; seed++) {
      const cast = pickCast(idx, n, new Rng(`extra-${seed}`));
      for (const id of cast) expect(isExtraSticker(propSticker(idx.characters.get(id) as Character))).toBe(false);
    }
    const c = generateCase(idx, { players: 6, seed: 'extra-case' });
    for (const m of c.cast) expect(isExtraSticker(propSticker(idx.characters.get(m.charId) as Character))).toBe(false);
  });
});
