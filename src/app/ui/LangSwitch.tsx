// Språkvalet Svenska / English: den enda platsen där båda språken står i samma vy.
import type { Lang } from '../../engine/world';

const OPTIONS: { lang: Lang; label: string }[] = [
  { lang: 'sv', label: 'Svenska' },
  { lang: 'en', label: 'English' },
];

interface LangSwitchProps {
  lang: Lang;
  label: string;
  onChange: (l: Lang) => void;
}

export function LangSwitch({ lang, label, onChange }: LangSwitchProps) {
  return (
    <div role="radiogroup" aria-label={label} className="segmented">
      {OPTIONS.map((o) => (
        <button
          key={o.lang}
          type="button"
          role="radio"
          aria-checked={lang === o.lang}
          className="nm-choice segmented__option"
          lang={o.lang}
          onClick={() => onChange(o.lang)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
