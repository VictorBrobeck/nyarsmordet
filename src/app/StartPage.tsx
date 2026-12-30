// Startsidan: titel, språkval, raden "Nu" och anslutningen med kod + namn. Koden fylls i från länken.
import { useEffect, useId, useState, type FormEvent } from 'react';
import { loadProfile, saveProfile } from './game/profile';
import { useNavigate } from 'react-router-dom';
import type { Localized } from '../engine/world';
import { useLang } from '../i18n/lang';
import { getTransport } from '../net/select';
import { CODE_RE, cleanName, NAME_MAX, validName } from '../net/transport';
import { TRAIT_STICKERS } from '../theme/stickers';
import { loadWorld } from '../worlds';
import { errorText } from './game/GameContext';
import { gamePath } from './game/links';
import { rememberSession } from './game/session';
import { DecoFan } from './ui/DecoFan';
import { LangSwitch } from './ui/LangSwitch';
import { NowRow } from './ui/NowRow';
import { StickerMark } from './ui/StickerMark';

function codeFromLink(): string {
  const query = window.location.hash.split('?')[1] ?? '';
  return cleanCode(new URLSearchParams(query).get('code') ?? '');
}

export function cleanCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

export function StartPage() {
  const { lang, t, setLang } = useLang();
  const navigate = useNavigate();
  const [code, setCode] = useState(codeFromLink);
  // Förifyllt från förra spelet på den här enheten (Min profil sparas lokalt), går att ändra.
  const [name, setName] = useState(() => loadProfile().name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!CODE_RE.test(code)) return setError(t.codeError);
    if (!validName(name)) return setError(t.nameError);
    setBusy(true);
    setError(null);
    try {
      const transport = await getTransport();
      const s = await transport.joinGame(code, name, lang);
      rememberSession(s, transport.kind === 'supabase');
      saveProfile({ name: cleanName(name) });
      navigate(gamePath(s.code));
    } catch (err) {
      setError(errorText(t, err));
      setBusy(false);
    }
  };

  return (
    <div className="screen">
      <NowRow label={t.nowLabel} text={error ?? (busy ? t.joining : t.nowJoin)} isError={Boolean(error)} />

      <main className="screen__body">
        <header className="hero">
          <DecoFan />
          <h1 className="hero__title">{t.title}</h1>
          {worldTitle && <p className="hero__place">{worldTitle[lang]}</p>}
          <p className="hero__tagline">{t.tagline}</p>
        </header>

        <LangSwitch lang={lang} label={t.langLabel} onChange={setLang} />

        <form id={formId} className="nm-card join-form" onSubmit={submit} noValidate>
          <label htmlFor={codeId}>{t.codeLabel}</label>
          <input
            id={codeId}
            className="field field--code"
            value={code}
            onChange={(e) => setCode(cleanCode(e.target.value))}
            placeholder={t.codePlaceholder}
            autoComplete="off"
            autoCapitalize="characters"
            inputMode="text"
            maxLength={4}
            aria-invalid={Boolean(error) && !CODE_RE.test(code)}
          />
          <label htmlFor={nameId}>{t.nameLabel}</label>
          <input
            id={nameId}
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, NAME_MAX))}
            placeholder={t.namePlaceholder}
            autoComplete="nickname"
            maxLength={NAME_MAX}
            aria-invalid={Boolean(error) && CODE_RE.test(code) && !validName(name)}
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
        <button type="button" className="nm-button-secondary action-bar__secondary" onClick={() => navigate('/new')}>
          {t.host}
        </button>
        <button type="submit" form={formId} className="nm-button-primary action-bar__primary" disabled={busy}>
          {busy ? t.joining : t.join}
        </button>
      </footer>
    </div>
  );
}
