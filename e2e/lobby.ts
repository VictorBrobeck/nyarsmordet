// Lobbyhjälp för e2e. Punkt 8 (31 dec): spelarna väljer inte karaktär, servern delar ut en på måfå när man går
// med. Test som behöver en viss karaktär (baronens frisyr, en viss sticker) byter den direkt i serverns lagring
// med forceLocalCharacter / BridgeServer.forceCharacter; det finns ingen sådan väg i appen.
import { type Page } from '@playwright/test';

/** Värden startar spelet (ingen fråga längre: alla har redan en karaktär). */
export async function startFromLobby(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Starta spelet' }).click();
}

interface RawPlayer {
  name: string;
  charId: string | null;
  sticker: string | null;
}

/** Ger spelaren `name` karaktären; den som hade samma kännetecken får spelarens gamla (inga dubbletter). */
export function swapCharacter<T extends { players: RawPlayer[] }>(game: T, name: string, charId: string, sticker: string): T {
  const me = game.players.find((p) => p.name === name);
  if (!me) throw new Error(`Ingen spelare som heter ${name}`);
  const old = { charId: me.charId, sticker: me.sticker };
  return {
    ...game,
    players: game.players.map((p) =>
      p === me ? { ...p, charId, sticker } : p.sticker === sticker || p.charId === charId ? { ...p, ...old } : p,
    ),
  };
}

/** LocalTransport i webbläsaren (?transport=local): ändrar spelet i localStorage och signalerar flikarna. */
export async function forceLocalCharacter(page: Page, code: string, name: string, charId: string, sticker: string): Promise<void> {
  const key = `nm.local.${code}.game`;
  const raw = await page.evaluate((k) => localStorage.getItem(k), key);
  if (!raw) throw new Error(`Inget spel ${code}`);
  const next = JSON.stringify(swapCharacter(JSON.parse(raw) as { players: RawPlayer[] }, name, charId, sticker));
  await page.evaluate(
    ({ k, v, c }) => {
      localStorage.setItem(k, v);
      const s = { type: 'changed', what: 'state' };
      const ch = new BroadcastChannel(`nm-local-${c}`);
      ch.postMessage(s);
      ch.close();
      window.dispatchEvent(new CustomEvent(`nm-local-${c}`, { detail: s }));
    },
    { k: key, v: next, c: code },
  );
}
