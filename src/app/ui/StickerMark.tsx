// En spelares kännetecken i listor och på tidslinjen: själva märket (minst 32 px) plus en liten markering
// i signaturfärgen. Komponenten är aldrig klickbar; signaturfärger används inte på klickbart.
import type { CSSProperties } from 'react';
import { stickerColor, stickerFallbackUrl, stickerUrl } from '../../theme/stickers';

export const STICKER_MIN_PX = 32;

interface StickerMarkProps {
  stickerId: string;
  /** Kantlängd i px, minst 32. */
  size?: number;
  /** Tillgänglig text, t.ex. "Svart hög hatt". Utelämnas när märket bara är dekor. */
  label?: string;
  /** Signaturfärgens prick. Av inne i klickbara element (signaturfärger aldrig på klickbart). */
  tick?: boolean;
}

export function StickerMark({ stickerId, size = STICKER_MIN_PX, label, tick = true }: StickerMarkProps) {
  const px = Math.max(STICKER_MIN_PX, size);
  const style = { '--sticker-color': stickerColor(stickerId), '--sticker-size': `${px}px` } as CSSProperties;
  return (
    <span className="sticker-mark" style={style} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {/* Filen ritas orörd så att märkenas ljusa konturer (t.ex. lappar-glans) alltid syns. */}
      <img
        src={stickerUrl(stickerId)}
        width={px}
        height={px}
        alt=""
        draggable={false}
        decoding="async"
        loading="lazy"
        onError={(e) => {
          const fb = stickerFallbackUrl(stickerId);
          if (fb && !e.currentTarget.src.endsWith('.svg')) e.currentTarget.src = fb;
        }}
      />
      {tick ? <span className="sticker-mark__tick" /> : null}
    </span>
  );
}
