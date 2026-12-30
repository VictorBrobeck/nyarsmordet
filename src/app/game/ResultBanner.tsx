// Resultatet av senaste röstningen i klartext. Visar aldrig vem som röstade på vem.
import type { VoteResult } from '../../game/types';
import type { Strings } from '../../i18n/strings';
import { playerById, playerLabel } from './format';
import { useGame } from './GameContext';

export function resultText(t: Strings, r: VoteResult, nameOf: (id: string) => string): string {
  switch (r.kind) {
    case 'detain':
      return t.resultDetain(nameOf(r.target), r.votes);
    case 'none':
      return r.reason === 'tie' ? t.resultTie : t.resultNoVotes;
    case 'keep':
      return t.resultKeep;
    case 'convicted':
      return t.resultConvicted(nameOf(r.target));
    case 'acquitted':
      return r.target ? t.resultAcquitted(nameOf(r.target), r.votes, r.needed) : t.resultAcquittedNone;
  }
}

/** `compact`: en rad på 32 px (tidslinjen, V3) i stället för ett kort. */
export function ResultBanner({ compact = false }: { compact?: boolean }) {
  const { t, snap, idx } = useGame();
  const r = snap.game.lastResult;
  if (!r) return null;
  return <p className={compact ? 'result-banner result-banner--line' : 'nm-card result-banner'}>{resultText(t, r, (id) => playerLabel(idx, playerById(snap.players, id)))}</p>;
}
