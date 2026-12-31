// Gästgalleriet: alla spelares selfie (eller klistermärke om selfie saknas), namn (förnamn + efternamn) och ALLA kännetecken,
// med prop-klistermärket och dess signaturfärg (--kt-*) vid kännetecknet. Lösaren antar att alla kännetecken
// är kända (Lekas punkt 3), så galleriet går att öppna under hela spelet.
import { useEffect, useRef } from 'react';
import { StickerMark } from '../ui/StickerMark';
import { charTitle, playerLabel, traitValue } from './format';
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
            const selfie = selfies[p.id];
            return (
              <li key={p.id} className="nm-card guests__item">
                <div className="guests__portrait">
                  {selfie ? (
                    <img className="guests__selfie" src={selfie} alt="" width={72} height={96} />
                  ) : p.sticker ? (
                    <StickerMark stickerId={p.sticker} size={72} />
                  ) : null}
                </div>
                <div className="guests__text">
                  <h2 className="guests__name">{playerLabel(idx, p, lang)}</h2>
                  <p className="muted guests__player">{charTitle(idx, p.charId, lang)}</p>
                  {c ? (
                    <ul className="plain-list guests__traits">
                      {c.traits.map((tr) => (
                        <li key={tr.id} className="guests__trait">
                          {tr.kind === 'prop' && tr.sticker ? <StickerMark stickerId={tr.sticker} size={32} /> : null}
                          <span>
                            <span className="muted">{t.traitKind[tr.kind]}:</span> {traitValue(tr.kind, tr.label[lang], t.traitKind[tr.kind] ?? '')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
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
