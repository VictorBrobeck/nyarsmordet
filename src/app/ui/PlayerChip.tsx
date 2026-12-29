// En spelare i listor och på tidslinjen: selfie (om den finns), klistermärket (minst 32 px) med
// signaturfärgen som liten markering, namnet och en statustext med prick. Aldrig klickbar i sig.
import { StickerMark } from './StickerMark';

interface PlayerChipProps {
  name: string;
  sub?: string;
  sticker: string | null;
  selfie?: string;
  status?: { text: string; tone: 'ok' | 'muted' | 'detained' };
  size?: 'small' | 'large';
  /** Inne i en klickbar knapp: ingen signaturfärg. */
  inButton?: boolean;
}

export function PlayerChip({ name, sub, sticker, selfie, status, size = 'small', inButton = false }: PlayerChipProps) {
  return (
    <span className={`player-chip player-chip--${size}`}>
      {selfie ? <img className="player-chip__selfie" src={selfie} alt="" width={40} height={40} /> : null}
      {sticker ? <StickerMark stickerId={sticker} size={size === 'large' ? 40 : 32} tick={!inButton} /> : null}
      <span className="player-chip__text">
        <span className="player-chip__name">{name}</span>
        {sub ? <span className="player-chip__sub">{sub}</span> : null}
      </span>
      {status ? <span className={`status-dot status-dot--${status.tone}`}>{status.text}</span> : null}
    </span>
  );
}
