// Den gemensamma tidslinjen i gruppens ordning. Varje rad: tid, rum, text på läsarens språk och avsändaren
// (selfie, klistermärke med signaturfärg, namn). Den häktades rader grånar och får ordet Häktad.
import type { TimelineEntry } from '../../game/types';
import { PlayerChip } from '../ui/PlayerChip';
import { charName, moveEntry, playerById } from './format';
import { useGame } from './GameContext';
import { LineText } from './LineText';

interface TimelineListProps {
  entries: readonly TimelineEntry[];
  /** Flyttknappar visas bara när hela listan syns (utan filter). */
  canMove: boolean;
  /** Rad-id som var falska (bara i avslöjandet). */
  falseIds?: ReadonlySet<string>;
  emptyText: string;
}

export function TimelineList({ entries, canMove, falseIds, emptyText }: TimelineListProps) {
  const { t, lang, idx, snap, selfies, transport, session, act, busy } = useGame();
  const ids = snap.timeline.map((e) => e.id);
  const move = (id: string, delta: -1 | 1) => void act(() => transport.reorder(session, moveEntry(ids, id, delta)));

  if (entries.length === 0) return <p className="nm-card muted">{emptyText}</p>;
  return (
    <ol className="timeline list-above-bar">
      {entries.map((e) => {
        const p = playerById(snap.players, e.playerId);
        const detained = snap.game.detainedId === e.playerId && snap.game.phase !== 'reveal';
        const i = ids.indexOf(e.id);
        return (
          <li key={e.id} className={`timeline__item${detained ? ' nm-row-detained' : ''}`}>
            <div className="timeline__who">
              <PlayerChip
                name={p?.name ?? ''}
                sub={charName(idx, p?.charId ?? null, lang)}
                sticker={p?.sticker ?? null}
                selfie={p ? selfies[p.id] : undefined}
                status={detained ? { text: t.detained, tone: 'detained' } : undefined}
              />
            </div>
            <LineText line={e.line} />
            {falseIds?.has(e.id) ? <span className="tag timeline__false">{t.falseTag}</span> : null}
            {canMove ? (
              <div className="timeline__move">
                <button type="button" className="nm-button-secondary" aria-label={t.moveUp} disabled={busy || i <= 0} onClick={() => move(e.id, -1)}>
                  ↑
                </button>
                <button type="button" className="nm-button-secondary" aria-label={t.moveDown} disabled={busy || i >= ids.length - 1} onClick={() => move(e.id, 1)}>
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
