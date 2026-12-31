// Häktningen: gruppen väljer muntligt ett rum och ett tidsfönster, värden ställer frågan och den häktades
// förberäknade tvingade kort visas för alla, i samma kortstil oavsett roll.
import { useId, useState } from 'react';
import { queryWindows } from '../../game/queries';
import { charTitle, clockOf, inRoom, playerById, playerLabel, roomName } from '../game/format';
import { GameShell, type Action } from '../game/GameShell';
import { useGame } from '../game/GameContext';
import { ResultBanner } from '../game/ResultBanner';
import { PlayerChip } from '../ui/PlayerChip';

export function DetentionScreen() {
  const { t, lang, idx, snap, me, isHost, selfies, transport, session, act, busy } = useGame();
  const { game, players } = snap;
  const windows = queryWindows(idx);
  const [room, setRoom] = useState(idx.roomIds[0] ?? '');
  const [win, setWin] = useState(0);
  const roomId = useId();
  const winId = useId();

  const detained = playerById(players, game.detainedId);
  const d = game.detention;
  const asked = Boolean(d?.question);
  const w = windows[win];

  const ask: Action | null =
    isHost && !asked && w ? { label: t.ask, onClick: () => void act(() => transport.askDetention(session, room, w.from, w.to)), disabled: busy } : null;
  // Efter häktningen i sista omgången kommer slutröstningen, inte en ny omgång.
  const nextLabel = game.round >= game.maxRounds ? t.hostToFinal : t.hostNextRound;
  const next: Action | null = isHost ? { label: nextLabel, onClick: () => void act(() => transport.advance(session)), disabled: busy } : null;
  const primary = ask ?? next;
  // Nästa omgång syns men går inte att trycka förrän frågan är ställd.
  const secondary = [ask && next ? { ...next, disabled: true } : null];

  const name = playerLabel(idx, detained, lang);
  const now =
    me.id === game.detainedId
      ? t.nowDetentionMe
      : asked
        ? detained?.isBot
          ? t.nowDetentionCardBot(name)
          : t.nowDetentionCard
        : isHost
          ? t.nowDetentionHost
          : t.nowDetentionWait(name);

  return (
    <GameShell now={now} title={t.detentionTitle} primary={primary} secondary={secondary}>
      <ResultBanner />
      {detained ? (
        <section className="nm-card">
          <PlayerChip
            name={playerLabel(idx, detained, lang)}
            sub={charTitle(idx, detained.charId, lang)}
            sticker={detained.sticker}
            selfie={selfies[detained.id]}
            status={{ text: t.detained, tone: 'detained' }}
            size="large"
          />
        </section>
      ) : null}

      {isHost && !asked ? (
        <section className="nm-card ask-form">
          <label htmlFor={roomId} className="filter__label">
            {t.askRoom}
          </label>
          <select id={roomId} className="field" value={room} onChange={(e) => setRoom(e.target.value)}>
            {idx.roomIds.map((r) => (
              <option key={r} value={r}>
                {roomName(idx, r, lang)}
              </option>
            ))}
          </select>
          <label htmlFor={winId} className="filter__label">
            {t.askWindow}
          </label>
          <select id={winId} className="field" value={win} onChange={(e) => setWin(Number(e.target.value))}>
            {windows.map((x, i) => (
              <option key={`${x.from}-${x.to}`} value={i}>
                {clockOf(idx, x.from)}–{clockOf(idx, x.to)}
              </option>
            ))}
          </select>
        </section>
      ) : null}

      {d?.question ? (
        <section className="forced-card" aria-label={t.forcedCard}>
          <p className="forced-card__question">{t.question(inRoom(idx, d.question.room, lang), clockOf(idx, d.question.from), clockOf(idx, d.question.to))}</p>
          <span className="forced-card__label">{t.forcedCard}</span>
          <p className="forced-card__text">{d.card ? d.card[lang] : ''}</p>
        </section>
      ) : null}
    </GameShell>
  );
}
