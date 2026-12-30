// Väntande återanslutningar (B21): "Linn vill komma tillbaka in i spelet." med Släpp in igen / Neka.
// Värden svarar för gästerna; när värden själv återansluter kan vilken annan spelare som helst svara.
// Servern avgör (nm_answer_rejoin): en ansluten spelare går aldrig att ta över.
import { useGame } from './GameContext';

export function RejoinPrompt() {
  const { t, snap, me, transport, session, act, busy } = useGame();
  const asks = (snap.rejoins ?? []).flatMap((r) => {
    const p = snap.players.find((x) => x.id === r.playerId);
    return p && p.id !== me.id && (me.isHost || p.isHost) ? [{ id: r.id, name: p.name }] : [];
  });
  if (asks.length === 0) return null;
  return (
    <section className="rejoin-prompt" aria-live="polite">
      {asks.map((a) => (
        <div key={a.id} className="nm-card rejoin-prompt__item">
          <p>{t.rejoinAsk(a.name)}</p>
          <div className="rejoin-prompt__actions">
            <button type="button" className="nm-button-secondary rejoin-prompt__accept" disabled={busy} onClick={() => void act(() => transport.answerRejoin(session, a.id, true))}>
              {t.rejoinAccept}
            </button>
            <button type="button" className="nm-button-secondary" disabled={busy} onClick={() => void act(() => transport.answerRejoin(session, a.id, false))}>
              {t.rejoinDeny}
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
