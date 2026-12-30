// Uppladdningspaketet: allt är färdigrenderat på båda språken, id:n är slumpade och inget som spelarna ser
// avslöjar roller eller falska rader.
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, generateCase, observationsFor } from '../src/engine/generator';
import { queryWindows } from '../src/game/queries';
import { buildSeed } from '../src/game/seed';
import { WORLDS } from './helpers';

describe.each(WORLDS)('buildSeed i $name', (w) => {
  for (const n of [4, 9, 16]) {
    it(`${n} spelare`, () => {
      const c = generateCase(w.idx, { players: n, seed: `seed-${n}` });
      const players = Array.from({ length: n }, (_, i) => `p${i}`);
      const p = buildSeed(w.idx, c, players);

      expect(new Set(p.assignments.map((a) => a.playerId))).toEqual(new Set(players));
      expect(new Set(p.assignments.map((a) => a.sticker)).size).toBe(n);
      expect(p.secrets).toHaveLength(n);
      const murderer = p.secrets.find((s) => s.role.role === 'murderer');
      expect(murderer?.playerId).toBe(p.murdererId);
      expect(murderer?.role.murder).toBeDefined();
      if (n >= 9) expect(murderer?.role.partnerId).toBe(p.reveal.accompliceId);

      const allLines = p.secrets.flatMap((s) => s.role.lines);
      expect(allLines).toHaveLength(n * observationsFor(DEFAULT_CONFIG, n));
      for (const l of allLines) {
        expect(l.id).toMatch(/^[0-9a-f]{24}$/);
        expect(l.text.sv).not.toMatch(/[{}]/);
        expect(l.text.en).not.toMatch(/[{}]/);
        expect(l.from).toBeLessThanOrEqual(l.to);
      }
      // Oskyldigas rader bär aldrig isFalse; falska id:n finns bara hos mördaren/medhjälparen.
      for (const s of p.secrets.filter((x) => x.role.role === 'innocent')) {
        for (const l of s.role.lines) expect(l.isFalse).toBeUndefined();
      }
      const own = new Set(p.secrets.filter((x) => x.role.role !== 'innocent').flatMap((x) => x.role.lines.map((l) => l.id)));
      for (const id of p.falseLineIds) expect(own.has(id)).toBe(true);

      // Tvingade kort för varje rum och fönster, olika mallar mellan kandidaterna.
      const keys = w.idx.roomIds.length * queryWindows(w.idx).length;
      for (const s of p.secrets) {
        expect(Object.keys(s.forced)).toHaveLength(keys);
        for (const list of Object.values(s.forced)) {
          expect(list.length).toBe(2);
          for (const card of list) expect(card.text.sv).not.toMatch(/[{}]/);
        }
      }
      // Rimlig storlek per spelare för uppladdning.
      const size = Math.max(...p.secrets.map((s) => JSON.stringify(s).length));
      expect(size).toBeLessThan(400_000);
    });
  }
});
