// Röstnedräkningen som banner högst upp (punkt 6, 31 dec): under NU-raden i den fasta toppen, så att den syns
// hela röstningen utan att täcka NU-raden eller innehållet (toppens höjd mäts som --nm-top-h). Följer serverns
// klocka och står still under värdens paus; vid 0:00 låser servern rösterna.
import { isFinalVote } from '../../game/rules';
import { formatDuration, phaseRemaining } from './format';
import { useGame } from './GameContext';
import { useNow } from './useNow';

/** Sista sekunderna markeras (text och kant), inte bara med färg. */
const URGENT_MS = 10_000;

export function VoteBanner() {
  const { t, snap, clockOffset } = useGame();
  const clock = useNow(500) + clockOffset;
  const g = snap.game;
  if (g.phase !== 'vote') return null;
  const remaining = phaseRemaining(g, clock) ?? 0;
  const paused = Boolean(g.pausedAt);
  const closed = remaining === 0;
  const urgent = !closed && !paused && remaining <= URGENT_MS;
  const label = closed ? t.voteBannerClosed : paused ? t.voteBannerPaused : isFinalVote(g) ? t.finalBanner : t.voteBanner;
  return (
    <div
      className={`vote-banner${urgent ? ' vote-banner--urgent' : ''}${closed ? ' vote-banner--closed' : ''}${isFinalVote(g) ? ' vote-banner--final' : ''}`}
      role="timer"
      aria-label={`${label} ${formatDuration(remaining)}`}
      data-testid="vote-banner"
    >
      <span className="vote-banner__label">{label}</span>
      <span className="vote-banner__time" aria-hidden="true">
        {formatDuration(remaining)}
      </span>
    </div>
  );
}
