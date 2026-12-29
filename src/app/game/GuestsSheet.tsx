// Gästgalleriet: alla spelares selfie (eller klistermärke), karaktärsnamn och ALLA kännetecken.
// Lösaren antar att alla kännetecken är kända (Lekas punkt 3), så galleriet går att öppna under hela spelet.
import { useEffect, useRef } from 'react';
import { PlayerChip } from '../ui/PlayerChip';
import { charName, traitValue } from './format';
import { useGame } from './GameContext';

export function GuestsSheet({ onClose }: { onClose: () => void }) {
  const { t, lang, idx, snap, selfies } = useGame();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
  }, []);
  const players = snap.players.filter((p) => p.charId);
  return (
    <dialog ref={ref} className="sheet" aria-label={t.guestsTitle} onClose={onClose} onCancel={onClose}>
      <div className="sheet__body">
        <h1 className="screen__title">{t.guestsTitle}</h1>
        <p className="muted">{t.guestsHint}</p>
        <ul className="plain-list guests">
          {players.map((p) => {
            const c = p.charId ? idx.characters.get(p.charId) : undefined;
            return (
              <li key={p.id} className="nm-card guests__item">
                <PlayerChip name={charName(idx, p.charId, lang)} sub={p.name} sticker={p.sticker} selfie={selfies[p.id]} size="large" />
                {c ? (
                  <ul className="plain-list guests__traits">
                    {c.traits.map((tr) => (
                      <li key={tr.id}>
                        <span className="muted">{t.traitKind[tr.kind]}:</span> {traitValue(tr.kind, tr.label[lang], t.traitKind[tr.kind] ?? '')}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="sheet__bar">
        <button type="button" className="nm-button-secondary action-bar__secondary" onClick={onClose}>
          {t.close}
        </button>
      </div>
    </dialog>
  );
}

