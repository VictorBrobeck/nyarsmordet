// Start av spelet (värden): fallet genereras för den AKTUELLA spelarlistan på servern, inte den som råkar
// visas i lobbyn. Annars kan den som gick med sist saknas (nm_host_seed svarar då nm:invalid, eftersom antalet
// roller inte stämmer med antalet spelare). Om någon hinner gå med under genereringen görs ett nytt försök.
import type { Difficulty } from '../../engine/types';
import type { SeedPayload, Session } from '../../game/types';
import { GameError, type GameTransport } from '../../net/transport';

import type { LobbyPlayer } from './case-builder';

export type CaseGenerator = (req: { worldId: string; playerIds: string[]; players: LobbyPlayer[]; difficulty: Difficulty }) => Promise<SeedPayload>;

export async function startGame(
  transport: GameTransport,
  session: Session,
  difficulty: Difficulty,
  generate: CaseGenerator,
  attempts = 2,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const fresh = await transport.snapshot(session);
    const payload = await generate({
      worldId: fresh.game.worldId,
      playerIds: fresh.players.map((p) => p.id),
      players: fresh.players.map((p) => ({ id: p.id, name: p.name, charId: p.charId, ...(p.isBot ? { isBot: true } : {}) })),
      difficulty,
    });
    try {
      await transport.seedCase(session, payload);
      return;
    } catch (e) {
      if (attempt >= attempts || !(e instanceof GameError && e.code === 'invalid')) throw e;
    }
  }
}
