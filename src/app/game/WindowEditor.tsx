// Gruppens gemensamma tidsfönster för mordet. Alla kan justera; senaste ändringen gäller (OPEN-QUESTIONS 13).
import { useEffect, useId, useState } from 'react';
import { clockOf, windowMinutes } from './format';
import { useGame } from './GameContext';

export function WindowEditor() {
  const { t, idx, snap, transport, session, act, busy } = useGame();
  const shared = snap.game.window;
  const options = windowMinutes(idx);
  const [from, setFrom] = useState(shared?.from ?? idx.murderWindow.from);
  const [to, setTo] = useState(shared?.to ?? idx.murderWindow.from + 30);
  const fromId = useId();
  const toId = useId();
  // Följ gruppens fönster när någon annan ändrar det (inte vid varje ny hämtning av tillståndet).
  const sharedFrom = shared?.from;
  const sharedTo = shared?.to;
  useEffect(() => {
    if (sharedFrom !== undefined && sharedTo !== undefined) {
      setFrom(sharedFrom);
      setTo(sharedTo);
    }
  }, [sharedFrom, sharedTo]);
  const changed = !shared || shared.from !== from || shared.to !== to;

  return (
    <section className="nm-card window-editor" aria-label={t.windowTitle}>
      <h2 className="section-title">{t.windowTitle}</h2>
      <p className="strong">{shared ? t.windowShared(clockOf(idx, shared.from), clockOf(idx, shared.to)) : t.windowNone}</p>
      <div className="window-editor__row">
        <label htmlFor={fromId} className="filter__label">
          {t.windowFrom}
        </label>
        <select id={fromId} className="field" value={from} onChange={(e) => setFrom(Number(e.target.value))}>
          {options.filter((m) => m < to).map((m) => (
            <option key={m} value={m}>
              {clockOf(idx, m)}
            </option>
          ))}
        </select>
        <label htmlFor={toId} className="filter__label">
          {t.windowTo}
        </label>
        <select id={toId} className="field" value={to} onChange={(e) => setTo(Number(e.target.value))}>
          {options.filter((m) => m > from).map((m) => (
            <option key={m} value={m}>
              {clockOf(idx, m)}
            </option>
          ))}
        </select>
      </div>
      <button type="button" className="nm-button-secondary window-editor__save" disabled={busy || !changed} onClick={() => void act(() => transport.setWindow(session, from, to))}>
        {t.windowSave}
      </button>
    </section>
  );
}
