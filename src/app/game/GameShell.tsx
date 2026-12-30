// Ramen runt varje spelskärm: raden "Nu", omgång, fasens nedräkning (stannar på 0:00, låser inget),
// totalklockan, Min roll och en handlingsrad längst ner med högst en guldfylld primärhandling.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NowRow } from '../ui/NowRow';
import { formatDuration, phaseRemaining, totalElapsed } from './format';
import { useGame } from './GameContext';
import { GuestsSheet } from './GuestsSheet';
import { RoleSheet } from './RoleSheet';
import { useNow } from './useNow';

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
  /** Rollsidan visar redan rollen: ingen Min roll-knapp. */
  hideRoleButton?: boolean;
  children: ReactNode;
}

export function GameShell({ now, title, primary, secondary = [], barNote, hideRoleButton = false, children }: GameShellProps) {
  const { t, snap, notice, role, clockOffset } = useGame();
  const clock = useNow() + clockOffset;
  const [roleOpen, setRoleOpen] = useState(false);
  const [guestsOpen, setGuestsOpen] = useState(false);
  const g = snap.game;
  const remaining = phaseRemaining(g, clock);
  const total = totalElapsed(g, clock);
  const showMeta = g.phase !== 'lobby' && g.phase !== 'reveal';
  const extra = secondary.filter((a): a is Action => a !== null);
  const hasBar = Boolean(primary || extra.length > 0 || barNote);
  const barRef = useRef<HTMLElement>(null);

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

  return (
    <div className="screen">
      <NowRow label={t.nowLabel} text={notice ?? now} isError={Boolean(notice)} />
      {showMeta ? (
        <div className="game-meta">
          <span className="game-meta__round">
            {g.round > 0 ? t.round(g.round, g.maxRounds) : t.phaseName[g.phase]}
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
          {role && !hideRoleButton ? (
            <button type="button" className="nm-button-secondary game-meta__role" onClick={() => setRoleOpen(true)}>
              {t.myRole}
            </button>
          ) : null}
        </div>
      ) : null}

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

      {roleOpen && role ? <RoleSheet onClose={() => setRoleOpen(false)} /> : null}
      {guestsOpen ? <GuestsSheet onClose={() => setGuestsOpen(false)} /> : null}
    </div>
  );
}
