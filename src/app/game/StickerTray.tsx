// Märkesraden: först "Ditt kännetecken" (rollens prop), sedan övriga kännetecken i stilguidens ordning,
// sist extrana. Knapparna är klickbara och bär därför ingen signaturfärg; märket och namnet syns.
import type { Lang } from '../../engine/world';
import type { Strings } from '../../i18n/strings';
import { EXTRA_STICKERS, selfieOrder, stickerFallbackUrl, stickerUrl, type StickerInfo } from '../../theme/stickers';

interface StickerTrayProps {
  t: Strings;
  lang: Lang;
  own: string | undefined;
  onPick: (s: StickerInfo) => void;
}

function TrayButton({ s, lang, onPick }: { s: StickerInfo; lang: Lang; onPick: (s: StickerInfo) => void }) {
  return (
    <button type="button" className="tray__btn" aria-label={s.label?.[lang]} title={s.label?.[lang]} onClick={() => onPick(s)}>
      <img
        src={stickerUrl(s.id)}
        alt=""
        width={48}
        height={48}
        draggable={false}
        loading="lazy"
        onError={(e) => {
          const fb = stickerFallbackUrl(s.id);
          if (fb && !e.currentTarget.src.endsWith('.svg')) e.currentTarget.src = fb;
        }}
      />
    </button>
  );
}

export function StickerTray({ t, lang, own, onPick }: StickerTrayProps) {
  const order = selfieOrder(own);
  const extraIds = new Set(EXTRA_STICKERS.map((s) => s.id));
  const ownInfo = own ? order.find((s) => s.id === own) : undefined;
  const traits = order.filter((s) => s.id !== own && !extraIds.has(s.id));
  const extras = order.filter((s) => extraIds.has(s.id));

  return (
    <div className="tray">
      {ownInfo ? (
        <div className="tray__group tray__group--own">
          <span className="tray__label">{t.yourTrait}</span>
          <div className="tray__row">
            <TrayButton s={ownInfo} lang={lang} onPick={onPick} />
            <span className="tray__own-name">{ownInfo.label?.[lang]}</span>
          </div>
        </div>
      ) : null}
      <div className="tray__group">
        <span className="tray__label">{t.otherTraits}</span>
        <div className="tray__row tray__row--scroll">
          {traits.map((s) => (
            <TrayButton key={s.id} s={s} lang={lang} onPick={onPick} />
          ))}
        </div>
      </div>
      <div className="tray__group">
        <span className="tray__label">{t.extras}</span>
        <div className="tray__row tray__row--scroll">
          {extras.map((s) => (
            <TrayButton key={s.id} s={s} lang={lang} onPick={onPick} />
          ))}
        </div>
      </div>
    </div>
  );
}
