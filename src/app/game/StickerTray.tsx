// Märkesraden under fotot (V1): en horisontell rad på 64 px direkt ovanför foten. Först frisyren (om den tagits
// bort) och "Ditt kännetecken", sedan övriga kännetecken och extrana i stilguidens ordning. Rekvisita som är
// någon annans kännetecken i spelet är reserverad (punkt 9, 31 dec): den ligger sist, avstängd. Sist knappen
// Justera som fäller upp Mindre, Större, ↺, ↻ och Ta bort över fotots nederkant. Dra och nyp på fotot finns kvar.
// Knapparna är klickbara och bär därför ingen signaturfärg; märket syns.
import { useState } from 'react';
import type { Lang } from '../../engine/world';
import type { Strings } from '../../i18n/strings';
import { EXTRA_STICKERS, selfieOrder, stickerFallbackUrl, stickerUrl, type StickerInfo } from '../../theme/stickers';

export interface AdjustActions {
  smaller: () => void;
  bigger: () => void;
  rotateLeft: () => void;
  rotateRight: () => void;
  remove: () => void;
}

interface StickerTrayProps {
  t: Strings;
  lang: Lang;
  own: string | undefined;
  /** Andra spelares kännetecken i det här spelet: visas avstängda och går inte att välja. */
  reserved?: ReadonlySet<string>;
  onPick: (s: StickerInfo) => void;
  /** Frisyrlagrets id ("hair/<characterId>") när frisyren är borttagen och kan läggas tillbaka. */
  hair?: string | null;
  onPickHair?: () => void;
  /** Justera gäller det valda märket; utan val är knapparna avstängda. */
  hasSelection: boolean;
  adjust: AdjustActions;
}

type Group = 'hair' | 'own' | 'trait' | 'extra' | 'reserved';

function TrayButton({ id, label, group, onClick }: { id: string; label: string; group: Group; onClick: () => void }) {
  const reserved = group === 'reserved';
  return (
    <button
      type="button"
      className={`tray__btn tray__btn--${group}`}
      data-group={group}
      data-sticker={id}
      aria-label={label}
      title={label}
      disabled={reserved}
      onClick={onClick}
    >
      <img
        src={stickerUrl(id)}
        alt=""
        width={48}
        height={48}
        draggable={false}
        loading="lazy"
        onError={(e) => {
          const fb = stickerFallbackUrl(id);
          if (fb && !e.currentTarget.src.endsWith('.svg')) e.currentTarget.src = fb;
        }}
      />
    </button>
  );
}

export function StickerTray({ t, lang, own, reserved = new Set(), onPick, hair, onPickHair, hasSelection, adjust }: StickerTrayProps) {
  const [open, setOpen] = useState(false);
  const extraIds = new Set(EXTRA_STICKERS.map((s) => s.id));
  const groupOf = (s: StickerInfo): Group =>
    s.id === own ? 'own' : reserved.has(s.id) ? 'reserved' : extraIds.has(s.id) ? 'extra' : 'trait';
  const prefix = (g: Group) => (g === 'own' ? `${t.yourTrait}: ` : g === 'reserved' ? `${t.reservedSticker}: ` : '');
  const label = (s: StickerInfo) => `${prefix(groupOf(s))}${s.label?.[lang] ?? s.id}`;
  // Reserverade sist, så att det som går att välja kommer först.
  const ordered = selfieOrder(own);
  const list = [...ordered.filter((s) => !reserved.has(s.id)), ...ordered.filter((s) => reserved.has(s.id))];

  return (
    <div className="tray">
      <div className="tray__row" role="group" aria-label={t.addStickers}>
        {hair && onPickHair ? <TrayButton id={hair} label={t.hairStyle} group="hair" onClick={onPickHair} /> : null}
        {list.map((s) => (
          <TrayButton key={s.id} id={s.id} label={label(s)} group={groupOf(s)} onClick={() => onPick(s)} />
        ))}
      </div>
      <button type="button" className="nm-button-secondary tray__adjust" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {t.adjust}
      </button>
      {open ? (
        <div className="tray__tools" role="group" aria-label={t.selfieHint}>
          <button type="button" className="nm-button-secondary" disabled={!hasSelection} onClick={adjust.smaller}>{t.smaller}</button>
          <button type="button" className="nm-button-secondary" disabled={!hasSelection} onClick={adjust.bigger}>{t.bigger}</button>
          <button type="button" className="nm-button-secondary" disabled={!hasSelection} aria-label={t.rotateLeft} onClick={adjust.rotateLeft}>↺</button>
          <button type="button" className="nm-button-secondary" disabled={!hasSelection} aria-label={t.rotateRight} onClick={adjust.rotateRight}>↻</button>
          <button type="button" className="nm-button-secondary" disabled={!hasSelection} onClick={adjust.remove}>{t.removeSticker}</button>
        </div>
      ) : null}
    </div>
  );
}
