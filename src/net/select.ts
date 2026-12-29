// Väljer transport: Supabase om projektets URL och publicerbara nyckel finns i miljön, annars lokal
// (flera flikar på samma enhet). ?transport=local tvingar lokal, t.ex. för Playwright.
import { LocalTransport } from './local';
import type { GameTransport } from './transport';

export interface TransportEnv {
  url?: string;
  key?: string;
  search?: string;
}

export function chooseTransport(env: TransportEnv): 'supabase' | 'local' {
  const forced = new URLSearchParams(env.search ?? '').get('transport');
  if (forced === 'local') return 'local';
  return env.url && env.key ? 'supabase' : 'local';
}

/** Hash-routern lägger parametrar efter '#/...?'; båda platserna räknas. */
function searchParams(): string {
  const hashQuery = window.location.hash.split('?')[1] ?? '';
  return [window.location.search.replace(/^\?/, ''), hashQuery].filter(Boolean).join('&');
}

let instance: Promise<GameTransport> | null = null;

export function getTransport(): Promise<GameTransport> {
  if (instance) return instance;
  const env = {
    url: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined,
    search: searchParams(),
  };
  instance =
    chooseTransport(env) === 'supabase'
      ? import('./supabase').then((m) => new m.SupabaseTransport(env.url as string, env.key as string))
      : Promise.resolve(LocalTransport.forBrowser());
  return instance;
}
