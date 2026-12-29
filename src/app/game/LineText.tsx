// En iakttagelse som den visas överallt: tid och rum som liten rad ovanför, texten på läsarens språk.
import type { PublicLine } from '../../game/types';
import { clockOf, roomName } from './format';
import { useGame } from './GameContext';

export function LineText({ line }: { line: PublicLine }) {
  const { lang, idx } = useGame();
  const time = line.from === line.to ? clockOf(idx, line.from) : `${clockOf(idx, line.from)}–${clockOf(idx, line.to)}`;
  const rooms = [line.room, line.room2].filter((r): r is string => Boolean(r)).map((r) => roomName(idx, r, lang));
  return (
    <span className="line-text">
      <span className="line-text__meta">
        {time} · {rooms.join(' / ')}
      </span>
      <span className="line-text__body">{line.text[lang]}</span>
    </span>
  );
}
