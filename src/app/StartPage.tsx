// Startsidan: titel, språkval, raden "vad du ska göra nu" och anslutningsformuläret.
// Anslutningen till ett riktigt spel byggs i fas 2 (GameTransport); här valideras bara fälten.
import { useEffect, useId, useState, type FormEvent } from 'react';
import type { Lang, Localized } from '../engine/world';
import { useLang } from '../i18n/lang';
import { TRAIT_STICKERS } from '../theme/stickers';
import { loadWorld } from '../worlds';
import { DecoFan } from './ui/DecoFan';
import { StickerMark } from './ui/StickerMark';

/** Spelkoder är fyra versaler A–Z, lätta att läsa högt. */
const CODE_RE = /^[A-Z]{4}$/;
const LANG_OPTIONS: { lang: Lang; label: string }[] = [
  { lang: 'sv', label: 'Svenska' },
  { lang: 'en', label: 'English' },
];

type Status = { kind: 'now' } | { kind: 'error'; message: string } | { kind: 'waiting' };

function codeFromLink(): string {
  const query = window.location.hash.split('?')[1] ?? '';
  return (new URLSearchParams(query).get('code') ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

export function StartPage() {
  const { lang, t, setLang } = useLang();
  const [code, setCode] = useState(codeFromLink);
  const [name, setName] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'now' });
  const [worldTitle, setWorldTitle] = useState<Localized | null>(null);
  useEffect(() => {
    let alive = true;
    loadWorld()
      .then((w) => alive && setWorldTitle(w.house.name))
      .catch(() => alive && setWorldTitle(null));
    return () => {
      alive = false;
    };
  }, []);
  const formId = useId();
  const codeId = useId();
  const nameId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!CODE_RE.test(code.trim())) return setStatus({ kind: 'error', message: t.codeError });
    if (name.trim().length === 0) return setStatus({ kind: 'error', message: t.nameError });
    setStatus({ kind: 'waiting' });
  };

  const nowText = status.kind === 'error' ? status.message : status.kind === 'waiting' ? t.comingSoon : t.nowJoin;

  return (
    <div className="screen">
      <p className={`now-row${status.kind === 'error' ? ' now-row--error' : ''}`} role="status" aria-live="polite">
        <span className="now-row__label">{t.nowLabel}</span>
        <span>{nowText}</span>
      </p>

      <main className="screen__body">
        <header className="hero">
          <DecoFan />
          <h1 className="hero__title">{t.title}</h1>
          {worldTitle && <p className="hero__place">{worldTitle[lang]}</p>}
          <p className="hero__tagline">{t.tagline}</p>
        </header>

        <div role="radiogroup" aria-label={t.langLabel} className="segmented">
          {LANG_OPTIONS.map((o) => (
            <button
              key={o.lang}
              type="button"
              role="radio"
              aria-checked={lang === o.lang}
              className="nm-choice segmented__option"
              lang={o.lang}
              onClick={() => setLang(o.lang)}
            >
              {o.label}
            </button>
          ))}
        </div>

        <form id={formId} className="nm-card join-form" onSubmit={submit} noValidate>
          <label htmlFor={codeId}>{t.codeLabel}</label>
          <input
            id={codeId}
            className="field field--code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))}
            placeholder={t.codePlaceholder}
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={4}
            aria-invalid={status.kind === 'error' && !CODE_RE.test(code)}
          />
          <label htmlFor={nameId}>{t.nameLabel}</label>
          <input
            id={nameId}
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 24))}
            placeholder={t.namePlaceholder}
            autoComplete="nickname"
            maxLength={24}
          />
        </form>

        <section className="sticker-parade" aria-label={t.stickerRow}>
          <h2 className="sticker-parade__title">{t.stickerRow}</h2>
          <div className="sticker-parade__row">
            {TRAIT_STICKERS.map((s) => (
              <StickerMark key={s.id} stickerId={s.id} size={40} label={s.label?.[lang]} />
            ))}
          </div>
        </section>
      </main>

      <footer className="action-bar">
        <button type="button" className="nm-button-secondary action-bar__secondary" onClick={() => setStatus({ kind: 'waiting' })}>
          {t.host}
        </button>
        <button type="submit" form={formId} className="nm-button-primary action-bar__primary">
          {t.join}
        </button>
      </footer>
    </div>
  );
}
