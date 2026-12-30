// Lobbyn: stor spelkod, delbar länk, språkval, val av kännetecken (först till kvarn) och de anslutna med sitt
// kännetecken och namn. Värden startar spelet: klienten genererar fallet för de valda karaktärerna i en Worker,
// laddar upp det och släpper det sedan ur minnet (PLAN 2). Den som inte valt får ett ledigt kännetecken.
import { useEffect, useRef, useState } from 'react';
import { DIFFICULTIES, type Difficulty } from '../../engine/types';
import { MIN_PLAYERS } from '../../engine/world';
import { AttributePicker } from '../game/AttributePicker';
import { ConfirmSheet } from '../game/ConfirmSheet';
import { playerLabel } from '../game/format';
import { GameShell } from '../game/GameShell';
import { useGame } from '../game/GameContext';
import { generateInWorker } from '../game/host-case';
import { startGame } from '../game/start-game';
import { joinLink } from '../game/links';
import { loadProfile } from '../game/profile';
import { LangSwitch } from '../ui/LangSwitch';
import { PlayerChip } from '../ui/PlayerChip';

export function LobbyScreen() {
  const { t, lang, setLang, snap, me, idx, isHost, online, transport, session, act, busy } = useGame();
  const [confirming, setConfirming] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const { game, players } = snap;
  const enough = players.length >= MIN_PLAYERS;
  const unpicked = players.filter((p) => !p.sticker).length;

  // Förra spelets kännetecken väljs en gång när lobbyn öppnas, om det är ledigt (går att byta).
  const autoPicked = useRef(false);
  useEffect(() => {
    if (autoPicked.current) return;
    autoPicked.current = true;
    const saved = loadProfile().sticker;
    if (!saved || me.sticker || players.some((p) => p.sticker === saved)) return;
    void transport.pickSticker(session, saved).catch(() => undefined);
  }, [me.sticker, players, transport, session]);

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
        : me.sticker
          ? t.nowLobbyPlayer
          : t.nowLobbyPick;

  return (
    <GameShell
      now={now}
      primary={
        isHost
          ? { label: generating ? t.generating : t.start, onClick: () => (unpicked > 0 ? setConfirming(true) : void start()), disabled: !enough || busy || generating }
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

      <AttributePicker />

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
        <ul className="zebra-list list-above-bar">
          {players.map((p) => (
            <li key={p.id} className="zebra-list__item">
              <PlayerChip
                name={playerLabel(idx, p)}
                sub={[p.id === me.id ? t.you : null, p.isHost ? t.hostTag : null].filter(Boolean).join(' · ') || undefined}
                sticker={p.sticker}
                status={online.has(p.id) || p.id === me.id ? { text: t.connected, tone: 'ok' } : { text: t.away, tone: 'muted' }}
              />
            </li>
          ))}
        </ul>
      </section>
      {confirming ? (
        <ConfirmSheet
          question={t.unpickedQuestion(unpicked)}
          confirmLabel={t.startAnywayLobby}
          cancelLabel={t.wait}
          onConfirm={() => {
            setConfirming(false);
            void start();
          }}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </GameShell>
  );
}
