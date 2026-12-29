import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ANCHOR_REF_RE, capitalizeFirst, Rng } from '../src/engine/core';
import { generateCase, GenerationError, pickCast } from '../src/engine/generator';
import { fillTemplate, objectName } from '../src/engine/lines';
import { buildWorldIndex, OBSERVATION_TYPES, propSticker, type Character, type World } from '../src/engine/world';
import { validateWorld } from '../src/engine/world-validate';
import { WORLDS } from './helpers';

// Bara kännetecknen ur manifestet räknas som giltiga; extra-märkena är dekor.
const manifest = JSON.parse(readFileSync(join(__dirname, '..', 'src', 'theme', 'stickers.manifest.json'), 'utf8')) as {
  traits: { id: string }[];
  extras: { id: string }[];
};
const knownStickers = manifest.traits.map((s) => s.id);

describe.each(WORLDS)('värld $name', (w) => {
  it('validerar mot schemat och de semantiska kontrollerna', () => {
    const res = validateWorld(w.data);
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.maxPlayers).toBe(16);
  });

  it('varnar (utan att krascha) om en sticker saknas bland kännetecknen', () => {
    const res = validateWorld(w.data, knownStickers);
    const missing = res.warnings.filter((x) => x.includes('saknas bland kännetecknen'));
    for (const m of missing) console.warn(`[${w.name}] ${m}`);
    expect(res.ok).toBe(true);
  });

  it('har exakt ett prop-kännetecken per karaktär och minst 16 olika prop-stickers', () => {
    const world = w.data as World;
    for (const c of world.characters) expect(c.traits.filter((t) => t.kind === 'prop')).toHaveLength(1);
    expect(new Set(world.characters.map((c) => propSticker(c))).size).toBeGreaterThanOrEqual(16);
  });

  it('väljer aldrig två karaktärer med samma prop-sticker', () => {
    const rng = new Rng(`cast-${w.name}`);
    for (let n = 4; n <= 16; n++) {
      for (let i = 0; i < 200; i++) {
        const cast = pickCast(w.idx, n, rng);
        const stickers = cast.map((id) => propSticker(w.idx.characters.get(id) as Character));
        expect(new Set(stickers).size).toBe(n);
      }
    }
  });

  it('{object} skrivs i bestämd form', () => {
    for (const weapon of (w.data as World).weapons) {
      expect(objectName(w.idx, weapon.id, 'sv')).toBe((weapon.nameDefinite ?? weapon.name).sv);
      expect(objectName(w.idx, weapon.id, 'en')).toBe((weapon.nameDefinite ?? weapon.name).en);
    }
  });
});

describe('världsregler', () => {
  it('sänker max antal spelare när det finns för få olika prop-stickers', () => {
    const world = structuredClone(WORLDS[0]?.data) as World;
    world.characters.forEach((c, i) => {
      const prop = c.traits.find((t) => t.kind === 'prop');
      if (prop && i >= 6) prop.sticker = 'hog-hatt';
    });
    const res = validateWorld(world);
    expect(res.maxPlayers).toBeLessThan(16);
    expect(res.warnings.some((x) => x.includes('olika prop-stickers'))).toBe(true);
    const idx = buildWorldIndex(world);
    expect(() => generateCase(idx, { players: 16, seed: 1 })).toThrow(GenerationError);
  });

  it('varnar för en sticker som inte finns', () => {
    const world = structuredClone(WORLDS[1]?.data) as World;
    const prop = world.characters[0]?.traits.find((t) => t.kind === 'prop');
    if (prop) prop.sticker = 'finns-inte';
    const res = validateWorld(world, knownStickers);
    expect(res.ok).toBe(true);
    expect(res.warnings.some((x) => x.includes('finns-inte'))).toBe(true);
  });

  it('tolkar ankarfönster med lat matchning av id', () => {
    const parse = (s: string) => s.match(ANCHOR_REF_RE)?.slice(1, 3);
    expect(parse('anchor:fireworks-15')).toEqual(['fireworks', '-15']);
    expect(parse('anchor:tango+10')).toEqual(['tango', '+10']);
    expect(parse('anchor:pre-show')).toEqual(['pre-show', undefined]);
    expect(parse('anchor:pre-show-5')).toEqual(['pre-show', '-5']);
    expect(parse('anchor:midnight')).toEqual(['midnight', undefined]);
  });

  it('versaliserar raden och ger rumsnamn liten bokstav mitt i meningen', () => {
    expect(fillTemplate('{time}, {room}: {person} gick ut mot {room2}.', { time: 'runt 23:00', room: 'Köket', room2: 'Entréhallen', person: 'Majoren' }))
      .toBe('Runt 23:00, köket: Majoren gick ut mot entréhallen.');
    expect(fillTemplate('{time}, {room}: I heard it.', { time: 'just before the fireworks', room: 'The kitchen' }))
      .toBe('Just before the fireworks, the kitchen: I heard it.');
    expect(capitalizeFirst('00:20 enligt min klocka')).toBe('00:20 enligt min klocka');
  });
});

describe('platshållarvärlden', () => {
  const w = WORLDS.find((x) => x.name === 'placeholder');
  const world = w?.data as World;
  it('har innehållet som fas 1 kräver', () => {
    expect(world.house.rooms).toHaveLength(10);
    expect(world.anchors).toHaveLength(5);
    expect(world.anchors.find((a) => a.id === 'fireworks')?.time).toBe('23:45');
    expect(world.anchors.find((a) => a.id === 'midnight')?.time).toBe('00:00');
    expect(world.victims.length).toBeGreaterThanOrEqual(1);
    expect(world.victims.length).toBeLessThanOrEqual(2);
    expect(world.characters).toHaveLength(20);
    expect(world.weapons).toHaveLength(6);
    expect(world.props).toHaveLength(8);
    expect(world.redHerrings).toHaveLength(8);
    for (const type of OBSERVATION_TYPES) {
      expect(world.observationTemplates.filter((t) => t.type === type).length).toBeGreaterThanOrEqual(4);
    }
    for (const c of world.characters) {
      expect(c.traits.length).toBeGreaterThanOrEqual(3);
      expect(c.traits.length).toBeLessThanOrEqual(4);
      expect(c.secret.room && c.secret.window).toBeTruthy();
    }
    const stickers = new Set(world.characters.map((c) => propSticker(c)));
    for (const s of stickers) expect(knownStickers).toContain(s);
    expect(world.forcedCardTemplates.filter((t) => t.kind === 'ambiguous').length).toBeGreaterThanOrEqual(6);
  });
});
