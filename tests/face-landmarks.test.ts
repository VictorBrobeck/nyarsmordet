// Sökningen i utsnitt (uppladdad bild): landmärken i utsnittet räknas tillbaka till hela bilden.
import { describe, expect, it } from 'vitest';
import { fromCrop, SEARCH_CROPS, wasmSimdSupported } from '../src/app/game/face-landmarks';

describe('ansiktssökning i utsnitt', () => {
  it('utsnittets hörn och mitt hamnar rätt i hela bilden', () => {
    const c = { x0: 0.25, y0: 0.1, size: 0.5 };
    expect(fromCrop([{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }], c)).toEqual([
      { x: 0.25, y: 0.1 },
      { x: 0.5, y: 0.35 },
      { x: 0.75, y: 0.6 },
    ]);
  });

  it('alla utsnitt ligger inom bilden och börjar i övre mitten', () => {
    for (const c of SEARCH_CROPS) {
      expect(c.x0 + c.size).toBeLessThanOrEqual(1);
      expect(c.y0 + c.size).toBeLessThanOrEqual(1);
    }
    const first = SEARCH_CROPS[0];
    expect(first ? first.x0 + first.size / 2 : 0).toBeCloseTo(0.5);
    expect(first?.y0).toBe(0);
  });
});

describe('WebAssembly SIMD (iOS Safari-reserv)', () => {
  it('provmodulen validerar där SIMD finns (Node) och avvisas annars', () => {
    expect(wasmSimdSupported()).toBe(true);
    expect(wasmSimdSupported({ validate: () => false })).toBe(false);
    expect(wasmSimdSupported(null)).toBe(false);
    expect(wasmSimdSupported({ validate: () => { throw new Error('gammal motor'); } })).toBe(false);
  });
});
