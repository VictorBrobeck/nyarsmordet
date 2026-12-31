// Värdens klient bygger uppladdningspaketet ur ett genererat fall (docs/PLAN.md "Värden genererar fallet").
// Allt som spelarna ser renderas här på båda språken och får slumpade id:n, så att varken rad-id,
// ordning eller personreferenser (kännetecken) avslöjar vem som avses eller vilka rader som är falska.
// Efter uppladdningen ska anroparen släppa både fallet och paketet ur minnet.
import { contextFor } from '../engine/checks';
import { Rng } from '../engine/core';
import { forcedCard, renderForcedCard } from '../engine/forced-cards';
import { DEFAULT_CONFIG } from '../engine/generator';
import { renderObservation, timeInterval } from '../engine/lines';
import type { EngineConfig, GeneratedCase } from '../engine/types';
import { LANGS, playerDisplayName, propSticker, type Character, type Localized, type WorldIndex } from '../engine/world';
import { queryKey, queryWindows } from './queries';
import type { ForcedCardTable, OwnLine, RoleCard, SeedPayload } from './types';

/** Antal förberäknade kort per fråga (olika mallar), så att en dubbelhäktning inte upprepar ett mönster. */
export const FORCED_CANDIDATES = 2;

export function randomId(bytes = 12): string {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

function localized(fn: (lang: 'sv' | 'en') => string): Localized {
  const out = {} as Localized;
  for (const l of LANGS) out[l] = fn(l);
  return out;
}

/** Spelarna i lobbyn: vald karaktär och det namn de skrev (Victors testspel 1). */
export interface SeedPlayer {
  id: string;
  name: string;
  charId: string;
  /** En bot behåller karaktärens namn i världen (playerLabel visar samma). */
  isBot?: boolean;
}

/**
 * Kopia av världsindexet där varje karaktär i spelet heter som spelaren ("Victor af Lejonklo"), så att
 * rader och tvingade kort (som renderas här) använder samma namn som UI:t. Titeln (honorific) hör till det
 * gamla namnet och tas bort.
 */
export function withPlayerNames(idx: WorldIndex, players: readonly SeedPlayer[]): WorldIndex {
  const characters = new Map(idx.characters);
  for (const p of players) {
    const ch = idx.characters.get(p.charId);
    if (!ch || p.isBot) continue;
    const name = playerDisplayName(p.name, ch);
    characters.set(p.charId, { ...ch, name: { sv: name, en: name }, honorific: undefined });
  }
  return { ...idx, characters };
}

/**
 * Uppladdningspaketet. Med valda karaktärer (SeedPlayer) får varje spelare sin karaktär och raderna spelarens namn;
 * med bara id:n (tester, äldre flöde) slumpas tilldelningen.
 */
export function buildSeed(
  baseIdx: WorldIndex,
  c: GeneratedCase,
  players: readonly string[] | readonly SeedPlayer[],
  cfg: EngineConfig = DEFAULT_CONFIG,
): SeedPayload {
  if (players.length !== c.cast.length) throw new Error(`Fallet har ${c.cast.length} roller men ${players.length} spelare`);
  const rng = new Rng(`${c.seed}:seed`);
  const chosen = players.filter((p): p is SeedPlayer => typeof p !== 'string');
  const idx = chosen.length > 0 ? withPlayerNames(baseIdx, chosen) : baseIdx;
  let playerOf: Map<string, string>;
  if (chosen.length === players.length) {
    playerOf = new Map(chosen.map((p) => [p.charId, p.id]));
    if (c.cast.some((m) => !playerOf.has(m.charId))) throw new Error('Fallets karaktärer stämmer inte med spelarnas val');
  } else {
    // Slumpa vilken spelare som får vilken karaktär; castens ordning får inte följa med.
    const shuffled = rng.shuffle(players.map((p) => (typeof p === 'string' ? p : p.id)));
    playerOf = new Map(c.cast.map((m, i) => [m.charId, shuffled[i] as string]));
  }
  const lc = contextFor(idx, c);
  const murderer = c.solution.murdererId;
  const accomplice = c.solution.accompliceId;

  const lineIds = new Map(c.observations.map((o) => [o.id, randomId()]));
  const falseLineIds = c.observations.filter((o) => c.meta[o.id]?.isFalse).map((o) => lineIds.get(o.id) as string);

  const windows = queryWindows(idx);
  const rooms = idx.roomIds;

  const secrets = c.cast.map((m) => {
    const playerId = playerOf.get(m.charId) as string;
    const knowsFalse = m.role !== 'innocent';
    const lines: OwnLine[] = c.observations
      .filter((o) => o.ownerId === m.charId)
      .map((o) => {
        const iv = timeInterval(o.time, idx);
        return {
          id: lineIds.get(o.id) as string,
          room: o.room,
          ...(o.room2 ? { room2: o.room2 } : {}),
          from: iv.from,
          to: iv.to,
          text: localized((l) => renderObservation(o, lc, l)),
          ...(knowsFalse && c.meta[o.id]?.isFalse ? { isFalse: true } : {}),
        };
      });
    const role: RoleCard = { charId: m.charId, role: m.role, lines };
    if (m.role === 'murderer' && accomplice) role.partnerId = playerOf.get(accomplice);
    if (m.role === 'accomplice') role.partnerId = playerOf.get(murderer);
    if (m.role === 'murderer') {
      role.murder = { weaponId: c.solution.weaponId, room: c.solution.murderRoom, minute: c.solution.murderMinute };
    }

    const forced: ForcedCardTable = {};
    const cardRng = new Rng(`${c.seed}:forced:${m.charId}`);
    for (const room of rooms) {
      for (const w of windows) {
        const used: string[] = [];
        const list: ForcedCardTable[string] = [];
        for (let k = 0; k < FORCED_CANDIDATES; k++) {
          const card = forcedCard(idx, c, lc, cfg, m.charId, { room, window: w }, used, cardRng);
          used.push(card.templateId);
          list.push({ t: card.templateId, text: localized((l) => renderForcedCard(idx, c, card, l)) });
        }
        forced[queryKey(room, w)] = list;
      }
    }
    return { playerId, role, forced };
  });

  const toPlayers = (ids: readonly string[]) => ids.map((id) => playerOf.get(id)).filter((x): x is string => Boolean(x));
  return {
    seed: c.seed,
    victimId: c.victimId,
    assignments: c.cast.map((m) => ({
      playerId: playerOf.get(m.charId) as string,
      charId: m.charId,
      sticker: propSticker(idx.characters.get(m.charId) as Character),
    })),
    secrets,
    murdererId: playerOf.get(murderer) as string,
    falseLineIds,
    reveal: {
      murdererId: playerOf.get(murderer) as string,
      accompliceId: accomplice ? (playerOf.get(accomplice) ?? null) : null,
      weaponId: c.solution.weaponId,
      murderRoom: c.solution.murderRoom,
      murderMinute: c.solution.murderMinute,
      solutionWindow: { from: c.solution.window.from, to: c.solution.window.to },
      victimId: c.victimId,
      victimTimeline: c.victimTimeline.map((s) => ({ room: s.room, from: s.from, to: s.to, with: toPlayers(s.with) })),
      roles: Object.fromEntries(c.cast.map((m) => [playerOf.get(m.charId) as string, { charId: m.charId, role: m.role }])),
    },
  };
}
