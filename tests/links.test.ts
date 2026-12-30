// Delbar inbjudningslänk (punkt 6): bygger på aktuell origin, så på newyear.brobeck.it blir den
// https://newyear.brobeck.it/#/?code=…, utan github.io- eller /nyarsmordet/-sökvägar.
import { afterEach, describe, expect, it } from 'vitest';
import { gamePath, joinLink } from '../src/app/game/links';

const withLocation = (href: string) => {
  const u = new URL(href);
  (globalThis as { window?: unknown }).window = { location: { origin: u.origin, pathname: u.pathname, hash: u.hash, search: u.search } };
};

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('inbjudningslänken', () => {
  it('på newyear.brobeck.it', () => {
    withLocation('https://newyear.brobeck.it/#/game/ABCD');
    expect(joinLink('ABCD')).toBe('https://newyear.brobeck.it/#/?code=ABCD');
    expect(joinLink('ABCD')).not.toMatch(/github\.io|nyarsmordet/);
  });

  it('lokalt följer porten och provläget med', () => {
    withLocation('http://localhost:5181/#/game/ABCD?transport=bridge');
    expect(joinLink('ABCD')).toBe('http://localhost:5181/#/?code=ABCD&transport=bridge');
    expect(gamePath('ABCD')).toBe('/game/ABCD?transport=bridge');
  });
});
