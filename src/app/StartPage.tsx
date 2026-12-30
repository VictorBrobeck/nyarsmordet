// Startsidan: titel, språkval, raden "Nu" och anslutningen med kod + namn. Koden fylls i från länken.
// Finns namnet redan i spelet (sessionen borta: annan webbläsare, privat läge, lånad mobil) ber appen om
// att få komma tillbaka och väntar tills värden släppt in spelaren igen (B21).
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { loadProfile, saveProfile } from './game/profile';
import { useNavigate } from 'react-router-dom';
import type { Localized } from '../engine/world';
import type { RejoinTicket } from '../game/types';
import { useLang } from '../i18n/lang';
import { getTransport } from '../net/select';
import { CODE_RE, cleanName, GameError, NAME_MAX, validName, type GameTransport } from '../net/transport';
import { TRAIT_STICKERS } from '../theme/stickers';
import { loadWorld } from '../worlds';
import { errorText } from './game/GameContext';
import { gamePath } from './game/links';
import { rememberSession } from './game/session';
import { DecoFan } from './ui/DecoFan';
import { LangSwitch } from './ui/LangSwitch';
import { NowRow } from './ui/NowRow';
import { StickerMark } from './ui/StickerMark';

/** Så ofta den som väntar på att släppas in frågar servern. */
const REJOIN_POLL_MS = 2000;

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
  // Väntande återanslutning: frågar servern tills värden svarat.
  const [ticket, setTicket] = useState<RejoinTicket | null>(null);
  const ticketTransport = useRef<GameTransport | null>(null);
  useEffect(() => {
    const tr = ticketTransport.current;
    if (!ticket || !tr) return;
    let alive = true;
    const check = async () => {
      try {
        if ((await tr.rejoinStatus(ticket)) !== 'approved' || !alive) return;
        alive = false;
        const { requestId: _r, ...s } = ticket;
        rememberSession(s, tr.kind === 'supabase');
        saveProfile({ name: cleanName(name) });
        navigate(gamePath(s.code));
      } catch (err) {
        if (!alive) return;
        alive = false;
        setTicket(null);
        setBusy(false);
        setError(err instanceof GameError && err.code === 'forbidden' ? t.rejoinDenied : errorText(t, err));
      }
    };
    const timer = window.setInterval(() => void check(), REJOIN_POLL_MS);
    void check();
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [ticket, name, navigate, t]);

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
      if (err instanceof GameError && (err.code === 'name-taken' || err.code === 'started')) return askToRejoin();
      setError(errorText(t, err));
      setBusy(false);
    }
  };

  const askToRejoin = async () => {
    try {
      const transport = await getTransport();
      ticketTransport.current = transport;
      setTicket(await transport.requestRejoin(code, name, lang));
    } catch (err) {
      setError(errorText(t, err));
      setBusy(false);
    }
  };

  const cancelRejoin = () => {
    setTicket(null);
    setBusy(false);
  };

  const nowText = error ?? (ticket ? (ticket.hostToken ? t.rejoinWaitingForGuests : t.rejoinWaiting) : busy ? t.joining : t.nowJoin);

  return (
    <div className="screen">
      <NowRow label={t.nowLabel} text={nowText} isError={Boolean(error)} />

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
        {ticket ? (
          <button type="button" className="nm-button-secondary action-bar__secondary" onClick={cancelRejoin}>
            {t.rejoinCancel}
          </button>
        ) : (
          <button type="button" className="nm-button-secondary action-bar__secondary" onClick={() => navigate('/new')}>
            {t.host}
          </button>
        )}
        <button type="submit" form={formId} className="nm-button-primary action-bar__primary" disabled={busy}>
          {busy ? t.joining : t.join}
        </button>
      </footer>
    </div>
  );
}
