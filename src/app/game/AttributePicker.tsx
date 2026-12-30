// Lobbyn: spelaren väljer själv sitt kännetecken (Victors testspel 1). Först till kvarn: servern låser valet,
// tagna kännetecken visar vem som har dem och går inte att välja. Varje kännetecken hör till en fast
// karaktär (selectableCharacters), så knappen visar också efternamnet spelaren får och karaktärens titel.
import { characterSurname, firstName, selectableCharacters } from '../../engine/world';
import { StickerMark } from '../ui/StickerMark';
import { useGame } from './GameContext';
import { saveProfile } from './profile';

export function AttributePicker() {
  const { t, lang, idx, snap, me, transport, session, act, busy } = useGame();
  const choices = [...selectableCharacters(idx)];
  const takenBy = new Map(snap.players.filter((p) => p.sticker).map((p) => [p.sticker as string, p]));
  const pick = (sticker: string) => {
    const next = me.sticker === sticker ? null : sticker;
    void act(async () => {
      await transport.pickSticker(session, next);
      saveProfile({ sticker: next });
    });
  };

  return (
    <section className="nm-card" aria-labelledby="pick-title">
      <h2 id="pick-title" className="section-title">
        {t.pickTraitTitle}
      </h2>
      <p className="muted">{t.pickTraitHint}</p>
      <div role="radiogroup" aria-labelledby="pick-title" className="attribute-grid">
        {choices.map(([sticker, c]) => {
          const owner = takenBy.get(sticker);
          const mine = owner?.id === me.id;
          const taken = Boolean(owner) && !mine;
          const label = c.traits.find((tr) => tr.sticker === sticker)?.label[lang] ?? sticker;
          return (
            <button
              key={sticker}
              type="button"
              role="radio"
              aria-checked={mine}
              disabled={busy || taken}
              className={`nm-choice attribute-grid__item${taken ? ' is-taken' : ''}`}
              onClick={() => pick(sticker)}
            >
              <StickerMark stickerId={sticker} size={44} tick={false} />
              <span className="attribute-grid__text">
                <span className="attribute-grid__label">{label}</span>
                <span className="attribute-grid__sub">
                  {taken && owner ? t.takenBy(firstName(owner.name)) : `${characterSurname(c)} · ${c.title?.[lang] ?? ''}`}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
