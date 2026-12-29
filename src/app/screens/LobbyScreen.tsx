// Lobbyn: stor spelkod, delbar länk, de anslutna med det namn de skrev, språkval. Värden startar spelet:
// klienten skriver fallet i en Worker, laddar upp det och släpper det sedan ur minnet (PLAN 2).
import { useState } from 'react';
import { DIFFICULTIES, type Difficulty } from '../../engine/types';
import { MIN_PLAYERS } from '../../engine/world';
import { GameShell } from '../game/GameShell';
import { useGame } from '../game/GameContext';
import { generateInWorker } from '../game/host-case';
import { joinLink } from '../game/links';
import { LangSwitch } from '../ui/LangSwitch';
import { PlayerChip } from '../ui/PlayerChip';

export function LobbyScreen() {
  const { t, lang, setLang, snap, me, isHost, online, transport, session, act, busy } = useGame();
  const [generating, setGenerating] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const { game, players } = snap;
  const enough = players.length >= MIN_PLAYERS;

  const start = async () => {
    setGenerating(true);
    setFailed(false);
    const ok = await act(async () => {
      // Paketet lever bara i den här funktionen; inget sparas i state.
      const payload = await generateInWorker({ worldId: game.worldId, playerIds: players.map((p) => p.id), difficulty });
      await transport.seedCase(session, payload);
    });
    if (!ok) setFailed(true);
    setGenerating(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(joinLink(game.code));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const now = generating
    ? t.nowGenerating
    : failed
      ? t.startFailed
      : isHost
        ? enough
          ? t.nowLobbyHostReady
          : t.nowLobbyHostFew(players.length)
        : t.nowLobbyPlayer;

  return (
    <GameShell
      now={now}
      primary={isHost ? { label: generating ? t.generating : t.start, onClick: () => void start(), disabled: !enough || busy || generating } : null}
      secondary={[isHost ? { label: copied ? t.linkCopied : t.copyLink, onClick: () => void copy() } : null]}
    >
      <section className="nm-card code-card" aria-label={t.lobbyCode}>
        <span className="code-card__label">{t.lobbyCode}</span>
        <span className="code-card__code" aria-label={game.code.split('').join(' ')}>
          {game.code}
        </span>
        <span className="muted">{t.lobbyShare}</span>
      </section>

      <LangSwitch lang={lang} label={t.langLabel} onChange={setLang} />

      {isHost ? (
        <section className="nm-card">
          <h2 className="section-title">{t.difficultyLabel}</h2>
          <div role="radiogroup" aria-label={t.difficultyLabel} className="segmented">
            {DIFFICULTIES.map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={difficulty === d}
                className="nm-choice segmented__option"
                disabled={generating}
                onClick={() => setDifficulty(d)}
              >
                {t.difficultyName[d]}
              </button>
            ))}
          </div>
          <p className="muted">{t.difficultyHint[difficulty]}</p>
        </section>
      ) : null}

      <section className="nm-card">
        <h2 className="section-title">{t.joinedCount(players.length, game.plannedPlayers)}</h2>
        {players.length <= 1 ? <p className="muted">{t.emptyLobby}</p> : null}
        <ul className="zebra-list">
          {players.map((p) => (
            <li key={p.id} className="zebra-list__item">
              <PlayerChip
                name={p.name}
                sub={[p.id === me.id ? t.you : null, p.isHost ? t.hostTag : null].filter(Boolean).join(' · ') || undefined}
                sticker={null}
                status={online.has(p.id) || p.id === me.id ? { text: t.connected, tone: 'ok' } : { text: t.away, tone: 'muted' }}
              />
            </li>
          ))}
        </ul>
      </section>
    </GameShell>
  );
}
