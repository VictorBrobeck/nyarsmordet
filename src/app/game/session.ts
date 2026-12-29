// Var spelarens session (spel-id, token) sparas på enheten. Tokens är hemliga för spelaren själv och lämnar
// aldrig enheten utom i RPC-anrop. Lokalt läge: sessionStorage per flik, så att flera flikar kan vara olika
// spelare. Supabase: även localStorage, så att en omladdad mobil kommer tillbaka in i spelet.
import type { Session } from '../../game/types';
import { GameError } from '../../net/transport';

/**
 * Spelet är avslutat (värden raderade det) om tillståndet inte längre går att hämta efter avslöjandet.
 * Supabase svarar nm:forbidden (spelarens token finns inte längre), LocalTransport not-found.
 */
export function isGameEnded(e: unknown, phase: string | null): boolean {
  return phase === 'reveal' && e instanceof GameError && (e.code === 'not-found' || e.code === 'forbidden');
}

const key = (code: string) => `nm.session.${code}`;

function isSession(v: unknown): v is Session {
  if (!v || typeof v !== 'object') return false;
  const s = v as Record<string, unknown>;
  return ['gameId', 'code', 'playerId', 'playerToken'].every((k) => typeof s[k] === 'string');
}

function read(store: Storage | undefined, code: string): Session | null {
  try {
    const raw = store?.getItem(key(code));
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    return isSession(v) ? v : null;
  } catch {
    return null;
  }
}

export function saveSession(s: Session, persistent: boolean): void {
  try {
    sessionStorage.setItem(key(s.code), JSON.stringify(s));
    if (persistent) localStorage.setItem(key(s.code), JSON.stringify(s));
  } catch {
    // Blockerad lagring: sessionen gäller tills sidan laddas om.
  }
}

export function loadSession(code: string): Session | null {
  return read(globalThis.sessionStorage, code) ?? read(globalThis.localStorage, code);
}

export function forgetSession(code: string): void {
  try {
    sessionStorage.removeItem(key(code));
    localStorage.removeItem(key(code));
  } catch {
    // Inget att städa.
  }
}

/** Sessionen hålls också i minnet, så att den överlever navigeringen direkt efter att den skapats. */
const memory = new Map<string, Session>();
export function rememberSession(s: Session, persistent: boolean): void {
  memory.set(s.code, s);
  saveSession(s, persistent);
}
export function findSession(code: string): Session | null {
  return memory.get(code) ?? loadSession(code);
}
