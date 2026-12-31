// Testerna ska inte bero på slump: Math.random (bl.a. serverns utdelning av karaktärer och spelkoder) får ett
// fast frö som återställs före varje test, så att samma test alltid ser samma utdelning.
import { afterAll, beforeEach } from 'vitest';

const SEED = 0x6e796172; // "nyar"
const original = Math.random;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

beforeEach(() => {
  Math.random = mulberry32(SEED);
});

afterAll(() => {
  Math.random = original;
});
