// Länkar inom appen. ?transport=local följer med så att provläget (flera flikar) överlever navigering.
function forcedLocal(): boolean {
  return /[?&]transport=local\b/.test(window.location.hash) || /[?&]transport=local\b/.test(window.location.search);
}

export function gamePath(code: string): string {
  return `/game/${code}${forcedLocal() ? '?transport=local' : ''}`;
}

/** Delbar länk som fyller i koden på startsidan. */
export function joinLink(code: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/?code=${code}${forcedLocal() ? '&transport=local' : ''}`;
}
