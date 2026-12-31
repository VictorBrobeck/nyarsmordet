// Tidslinjen (faserna play och discuss): lägg en rad per omgång. Den delade vyn visar bara senaste raden per
// spelare; hela historiken öppnas med en knapp. Korten sorterar sig själva efter tidsspann och kan flyttas
// inom överlapp. Filter på rum och tid, och tidsfönstret för mordet.
import { useState } from 'react';
import { matchesFilter, type TimelineFilter as Filter } from '../game/format';
import { GameShell, type Action } from '../game/GameShell';
import { useGame } from '../game/GameContext';
import { LineText } from '../game/LineText';
import { ResultBanner } from '../game/ResultBanner';
import { TimelineFilter } from '../game/TimelineFilter';
import { TimelineList } from '../game/TimelineList';
import { latestPerPlayer, sortBySpan } from '../game/timeline-order';
import { WindowEditor } from '../game/WindowEditor';

export function TimelineScreen() {
  const { t, lang, snap, me, role, isHost, transport, session, act, busy } = useGame();
  const [chosen, setChosen] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>({ room: null, slot: null });
  const [showAll, setShowAll] = useState(false);
  const { game, timeline, players } = snap;

  const detained = game.detainedId === me.id;
  const mine = timeline.find((e) => e.playerId === me.id && e.round === game.round);
  const canAdd = !detained && !mine && Boolean(role);
  const activePlayers = players.filter((p) => p.id !== game.detainedId);
  const placed = activePlayers.filter((p) => timeline.some((e) => e.playerId === p.id && e.round === game.round)).length;
  const usedTexts = new Set(timeline.filter((e) => e.playerId === me.id).map((e) => e.line.text[lang]));
  const sorted = sortBySpan(timeline);
  const latest = latestPerPlayer(sorted);
  const hidden = sorted.length - latest.length;
  const filtered = (showAll ? sorted : latest).filter((e) => matchesFilter(e, filter));
  const filterOn = filter.room !== null || filter.slot !== null;

  const add: Action = {
    label: t.addLine,
    onClick: () => void act(async () => {
      if (chosen) await transport.addLine(session, chosen);
      setChosen(null);
    }),
    disabled: !chosen || busy,
  };
  const undo: Action | null = mine ? { label: t.undo, onClick: () => void act(() => transport.undoLine(session)), disabled: busy } : null;
  const hostNext: Action | null = isHost
    ? { label: game.phase === 'play' ? t.hostToDiscuss : t.hostToVote, onClick: () => void act(() => transport.advance(session)), disabled: busy }
    : null;
  // En guldfylld handling: den egna raden först, sedan värdens fasbyte.
  const primary = canAdd ? add : hostNext;
  const secondary = [undo, canAdd ? hostNext : null];

  // När alla rader ligger ute ser värden att det är dags att gå vidare (botarnas rader ligger ute direkt).
  const allIn = game.phase === 'play' && placed === activePlayers.length;
  const now = detained
    ? t.nowDetainedNoLine
    : canAdd
      ? t.nowPlay
      : game.phase === 'discuss'
        ? t.nowDiscuss
        : isHost && allIn
          ? t.nowPlayAllIn
          : t.nowPlayDone;

  return (
    <GameShell now={now} title={t.timelineTitle} primary={primary} secondary={secondary}>
      {game.phase === 'play' && game.round > 1 ? <ResultBanner compact /> : null}

      {canAdd && role ? (
        <section className="nm-card" aria-label={t.chooseLine}>
          <h2 className="section-title">{t.chooseLine}</h2>
          <div role="radiogroup" aria-label={t.chooseLine} className="choice-list">
            {role.lines.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={chosen === l.id} className="nm-choice choice-list__item" onClick={() => setChosen(l.id)}>
                <LineText line={l} />
                {usedTexts.has(l.text[lang]) ? <span className="choice-list__note">{t.usedBefore}</span> : null}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <TimelineFilter value={filter} onChange={setFilter} />
      {/* V3: räknaren och växlingsknappen på en rad; vad som visas står i knappen och i listans etikett. */}
      <div className="timeline-view">
        <p className="muted timeline-view__note">{t.linesCount(placed, activePlayers.length)}</p>
        {hidden > 0 || showAll ? (
          <button type="button" className="nm-button-secondary timeline-view__toggle" aria-pressed={showAll} onClick={() => setShowAll((v) => !v)}>
            {showAll ? t.timelineShowLatest : t.timelineShowAll(sorted.length)}
          </button>
        ) : null}
      </div>
      <TimelineList label={showAll ? t.timelineAllNote(sorted.length) : t.timelineLatestNote} entries={filtered} full={sorted} canMove={!filterOn} emptyText={filterOn ? t.emptyFilter : t.emptyTimeline} />
      <WindowEditor />
    </GameShell>
  );
}
