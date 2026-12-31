// Den gemensamma tidslinjen, sorterad efter tidsspann (timeline-order.ts). Varje rad: texten på läsarens språk
// och avsändaren (selfie, klistermärke med signaturfärg, namn). Den häktades rader grånar och får ordet Häktad.
// Flyttknapparna fungerar bara mot ett grannkort vars spann överlappar.
import type { TimelineEntry } from '../../game/types';
import { PlayerChip } from '../ui/PlayerChip';
import { charTitle, playerById, playerLabel } from './format';
import { useGame } from './GameContext';
import { LineText } from './LineText';
import { moveWithinOverlap } from './timeline-order';

interface TimelineListProps {
  entries: readonly TimelineEntry[];
  /** Hela den sorterade tidslinjen (för flyttningar när entries bara är en del). Standard: entries. */
  full?: readonly TimelineEntry[];
  /** Flyttknappar visas bara när hela listan syns (utan filter). */
  canMove: boolean;
  /** Rad-id som var falska (bara i avslöjandet). */
  falseIds?: ReadonlySet<string>;
  emptyText: string;
  /** Listans tillgängliga namn, t.ex. "Senaste raden från varje spelare". */
  label?: string;
}

export function TimelineList({ entries, full = entries, canMove, falseIds, emptyText, label }: TimelineListProps) {
  const { t, lang, idx, snap, selfies, transport, session, act, busy } = useGame();
  const moveTo = (id: string, delta: -1 | 1) => moveWithinOverlap(full, entries, id, delta);
  const move = (order: string[] | null) => {
    if (order) void act(() => transport.reorder(session, order));
  };

  if (entries.length === 0) return <p className="nm-card muted">{emptyText}</p>;
  return (
    // V6: ingen list-above-bar här; .timeline lämnar själv plats för foten (--nm-action-bar-h).
    <ol className="timeline" aria-label={label}>
      {entries.map((e) => {
        const p = playerById(snap.players, e.playerId);
        const detained = snap.game.detainedId === e.playerId && snap.game.phase !== 'reveal';
        const up = canMove ? moveTo(e.id, -1) : null;
        const down = canMove ? moveTo(e.id, 1) : null;
        return (
          <li key={e.id} className={`timeline__item${detained ? ' nm-row-detained' : ''}`}>
            <div className="timeline__who">
              <PlayerChip
                name={playerLabel(idx, p, lang)}
                sub={charTitle(idx, p?.charId ?? null, lang)}
                sticker={p?.sticker ?? null}
                selfie={p ? selfies[p.id] : undefined}
                status={detained ? { text: t.detained, tone: 'detained' } : undefined}
              />
            </div>
            <LineText line={e.line} />
            {falseIds?.has(e.id) ? <span className="tag timeline__false">{t.falseTag}</span> : null}
            {up || down ? (
              <div className="timeline__move">
                <button type="button" className="nm-button-secondary" aria-label={t.moveUp} disabled={busy || !up} onClick={() => move(up)}>
                  ↑
                </button>
                <button type="button" className="nm-button-secondary" aria-label={t.moveDown} disabled={busy || !down} onClick={() => move(down)}>
                  ↓
                </button>
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
