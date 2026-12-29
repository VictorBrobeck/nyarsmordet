// Språkval per spelare: förval är telefonens språk om det är svenska eller engelska, annars svenska.
import { useCallback, useEffect, useState } from 'react';
import type { Lang } from '../engine/world';
import { STRINGS, type Strings } from './strings';

const STORAGE_KEY = 'nm.lang';

export function detectLang(languages: readonly string[]): Lang {
  for (const l of languages) {
    const code = l.toLowerCase().slice(0, 2);
    if (code === 'sv' || code === 'en') return code;
  }
  return 'sv';
}

function initialLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'sv' || stored === 'en') return stored;
  } catch {
    // Privat läge eller blockerad lagring: falla tillbaka på telefonens språk.
  }
  return detectLang(typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]);
}

export function useLang(): { lang: Lang; t: Strings; setLang: (l: Lang) => void } {
  const [lang, setLangState] = useState<Lang>(initialLang);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      // Inget att göra: språket gäller ändå för den här sessionen.
    }
  }, []);
  return { lang, t: STRINGS[lang], setLang };
}
