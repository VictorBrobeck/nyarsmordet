// Platshållare tills skärmen är byggd.
import { GameShell } from '../game/GameShell';
import { useGame } from '../game/GameContext';

export function TimelineScreen() {
  const { t, snap } = useGame();
  return <GameShell now={t.phaseName[snap.game.phase]}>{null}</GameShell>;
}
