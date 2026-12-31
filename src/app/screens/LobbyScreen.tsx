// Lobbyn: stor spelkod, delbar länk, språkval, karaktären servern delat ut (punkt 8, 31 dec: spelarna väljer
// inte själva) och de anslutna med sitt kännetecken och namn. Värden kan fylla på med botar (31 dec), upp till 16
// spelare totalt. Värden startar spelet: klienten genererar fallet för de utdelade karaktärerna (botarnas också)
// i en Worker, laddar upp det och släpper det sedan ur minnet (PLAN 2).
import { useState } from 'react';
import { DIFFICULTIES, type Difficulty } from '../../engine/types';
import { MAX_PLAYERS, MIN_PLAYERS } from '../../engine/world';
import { charTitle, playerCharacter, playerLabel } from '../game/format';
import { GameShell } from '../game/GameShell';
import { useGame } from '../game/GameContext';
import { generateInWorker } from '../game/host-case';
import { startGame } from '../game/start-game';
import { joinLink } from '../game/links';
import { LangSwitch } from '../ui/LangSwitch';
import { PlayerChip } from '../ui/PlayerChip';
import { Stepper } from '../ui/Stepper';

export function LobbyScreen() {
  const { t, lang, setLang, snap, me, idx, isHost, online, transport, session, act, busy } = useGame();
  const [generating, setGenerating] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const { game, players } = snap;
  const enough = players.length >= MIN_PLAYERS;
  const humans = players.filter((p) => !p.isBot).length;
  const bots = players.length - humans;
  const maxBots = MAX_PLAYERS - humans;
  const mine = playerCharacter(idx, me);

  const start = async () => {
    setGenerating(true);
    setFailed(false);
    // Paketet lever bara i startGame; inget sparas i state. Spelarlistan hämtas färsk från servern.
    const ok = await act(() => startGame(transport, session, difficulty, generateInWorker));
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
      primary={
        isHost
          ? { label: generating ? t.generating : t.start, onClick: () => void start(), disabled: !enough || busy || generating }
          : null
      }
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

      {mine ? (
        <section className="nm-card dealt-card" aria-labelledby="dealt-title" data-testid="dealt-character">
          <h2 id="dealt-title" className="section-title">
            {t.dealtTitle}
          </h2>
          <PlayerChip name={playerLabel(idx, me, lang)} sub={charTitle(idx, me.charId, lang)} sticker={me.sticker} />
          <p className="muted">{t.dealtHint}</p>
        </section>
      ) : null}

      {isHost ? (
        <section className="nm-card" data-testid="bots">
          <Stepper
            label={t.botsLabel}
            hint={bots >= maxBots ? t.botsFull : t.botsHint(maxBots - bots)}
            value={bots}
            min={0}
            max={maxBots}
            lessLabel={t.fewer}
            moreLabel={t.more}
            disabled={busy || generating}
            onChange={(n) => void act(() => transport.setBots(session, n))}
          />
        </section>
      ) : null}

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
        <h2 className="section-title">
          {t.joinedCount(humans, game.plannedPlayers)}
          {bots > 0 ? t.withBots(bots) : ''}
        </h2>
        {players.length <= 1 ? <p className="muted">{t.emptyLobby}</p> : null}
        <ul className="zebra-list list-above-bar">
          {players.map((p) => (
            <li key={p.id} className="zebra-list__item">
              <PlayerChip
                name={playerLabel(idx, p, lang)}
                sub={[p.id === me.id ? t.you : null, p.isHost ? t.hostTag : null, p.isBot ? t.botTag : null].filter(Boolean).join(' · ') || undefined}
                sticker={p.sticker}
                status={
                  p.isBot
                    ? undefined
                    : online.has(p.id) || p.id === me.id
                      ? { text: t.connected, tone: 'ok' }
                      : { text: t.away, tone: 'muted' }
                }
              />
            </li>
          ))}
        </ul>
      </section>
    </GameShell>
  );
}
