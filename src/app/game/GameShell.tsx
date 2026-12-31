// Ramen runt varje spelskärm: raden "Nu" (under röstningen med röstbannern), omgång, klockan i storyn,
// fasens nedräkning (stannar på 0:00; röstningen låses av servern),
// totalklockan, en fast knapp Min profil (alla vyer) och en handlingsrad längst ner med högst en guldfylld
// primärhandling. Värden kan pausa (B22): då står klockorna still och alla ser "Pausat". Väntande
// återanslutningar (B21) visas för den som får släppa in.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NowRow } from '../ui/NowRow';
import { formatDuration, phaseRemaining, totalElapsed } from './format';
import { useGame } from './GameContext';
import { GuestsSheet } from './GuestsSheet';
import { ProfileSheet } from './ProfileSheet';
import { RejoinPrompt } from './RejoinPrompt';
import { StoryClockBar } from './StoryClockBar';
import { useNow } from './useNow';
import { VoteBanner } from './VoteBanner';

export interface Action {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** Ser inaktiv ut men går att trycka (öppnar en bekräftelse); därför inte aria-disabled. */
  inactive?: boolean;
}

interface GameShellProps {
  now: string;
  title?: string;
  primary?: Action | null;
  secondary?: (Action | null)[];
  /** Kort status under knapparna i foten. */
  barNote?: string | null;
  children: ReactNode;
}

export function GameShell({ now, title, primary, secondary = [], barNote, children }: GameShellProps) {
  const { t, snap, notice, clockOffset, isHost, transport, session, act, busy } = useGame();
  const clock = useNow() + clockOffset;
  const [profileOpen, setProfileOpen] = useState(false);
  const [guestsOpen, setGuestsOpen] = useState(false);
  const g = snap.game;
  const remaining = phaseRemaining(g, clock);
  const total = totalElapsed(g, clock);
  const showMeta = g.phase !== 'lobby' && g.phase !== 'reveal';
  const paused = Boolean(g.pausedAt);
  const extra = secondary.filter((a): a is Action => a !== null);
  const hasBar = Boolean(primary || extra.length > 0 || barNote);
  const barRef = useRef<HTMLElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  // Fotens höjd som --nm-action-bar-h, så att listor kan lämna plats för den (sista raden under foten).
  useEffect(() => {
    const bar = barRef.current;
    const root = document.documentElement;
    if (!bar || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => root.style.setProperty('--nm-action-bar-h', `${Math.ceil(bar.getBoundingClientRect().height)}px`));
    ro.observe(bar);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--nm-action-bar-h');
    };
  }, [hasBar]);

  // NU-radens höjd som --nm-top-h (V4): scroll-margin-top och scroll-padding-top håller det som scrollas fram under den.
  useEffect(() => {
    const top = topRef.current;
    const root = document.documentElement;
    if (!top || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => root.style.setProperty('--nm-top-h', `${Math.ceil(top.getBoundingClientRect().height)}px`));
    ro.observe(top);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--nm-top-h');
    };
  }, []);

  return (
    <div className="screen">
      <div ref={topRef} className="screen__top">
        <NowRow label={t.nowLabel} text={notice ?? (paused ? t.paused : now)} isError={Boolean(notice)} />
        <button type="button" className="nm-button-secondary profile-button" onClick={() => setProfileOpen(true)}>
          {t.myRole}
        </button>
        <VoteBanner />
      </div>
      <RejoinPrompt />
      {showMeta ? (
        <div className={`game-meta${paused ? ' game-meta--paused' : ''}`}>
          <span className="game-meta__round">
            {g.round > g.maxRounds ? t.finalRound : g.round > 0 ? t.round(g.round, g.maxRounds) : t.phaseName[g.phase]}
          </span>
          {remaining !== null ? (
            <span className={`game-meta__clock${remaining === 0 ? ' game-meta__clock--zero' : ''}`}>
              <span className="game-meta__label">{t.phaseClock}</span>
              <span className="game-meta__value" aria-live="off">{formatDuration(remaining)}</span>
            </span>
          ) : null}
          {total !== null ? (
            <span className="game-meta__clock">
              <span className="game-meta__label">{t.totalClock}</span>
              <span className="game-meta__value" aria-live="off">{formatDuration(total)}</span>
            </span>
          ) : null}
          <button type="button" className="nm-button-secondary game-meta__role" onClick={() => setGuestsOpen(true)}>
            {t.guests}
          </button>
          {isHost ? (
            <button
              type="button"
              className="nm-button-secondary game-meta__role game-meta__pause"
              aria-pressed={paused}
              disabled={busy}
              onClick={() => void act(() => transport.setPaused(session, !paused))}
            >
              {paused ? t.resume : t.pause}
            </button>
          ) : null}
        </div>
      ) : null}

      {showMeta ? <StoryClockBar /> : null}

      <main className="screen__body">
        {title ? <h1 className="screen__title">{title}</h1> : null}
        {children}
      </main>

      {hasBar ? (
        <footer ref={barRef} className="action-bar">
          {extra.length > 0 ? (
            <div className="action-bar__row">
              {extra.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  className={`nm-button-secondary action-bar__secondary${a.inactive ? ' is-inactive' : ''}`}
                  onClick={a.onClick}
                  disabled={a.disabled}
                >
                  {a.label}
                </button>
              ))}
            </div>
          ) : null}
          {primary ? (
            <button
              type="button"
              className={`nm-button-primary action-bar__primary${primary.inactive ? ' is-inactive' : ''}`}
              onClick={primary.onClick}
              disabled={primary.disabled}
            >
              {primary.label}
            </button>
          ) : null}
          {barNote ? <p className="action-bar__note">{barNote}</p> : null}
        </footer>
      ) : null}

      {profileOpen ? <ProfileSheet onClose={() => setProfileOpen(false)} /> : null}
      {guestsOpen ? <GuestsSheet onClose={() => setGuestsOpen(false)} /> : null}
    </div>
  );
}
