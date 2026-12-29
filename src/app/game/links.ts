// Länkar inom appen. ?transport=local|bridge följer med så att provläget (flera flikar, Playwright)
// överlever navigering.
function forcedTransport(): string | null {
  const m = /[?&]transport=(local|bridge)\b/.exec(`${window.location.hash}&${window.location.search}`);
  return m?.[1] ?? null;
}

export function gamePath(code: string): string {
  const t = forcedTransport();
  return `/game/${code}${t ? `?transport=${t}` : ''}`;
}

/** Delbar länk som fyller i koden på startsidan. */
export function joinLink(code: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const t = forcedTransport();
  return `${base}#/?code=${code}${t ? `&transport=${t}` : ''}`;
}
