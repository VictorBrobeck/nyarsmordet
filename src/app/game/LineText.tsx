// En iakttagelse som den visas överallt: bara den löpande texten på läsarens språk. Tid och rum står redan i
// texten, så ingen överrad (Victors testspel 1: tidsspann och plats stod två gånger).
import type { PublicLine } from '../../game/types';
import { useGame } from './GameContext';

export function LineText({ line }: { line: PublicLine }) {
  const { lang } = useGame();
  return (
    <span className="line-text">
      <span className="line-text__body">{line.text[lang]}</span>
    </span>
  );
}
