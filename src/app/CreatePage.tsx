// Värden skapar ett spel: namn, antal spelare (4–16) och valfritt platsnamn och adress (punkt 5, 31 dec).
// Antalet omgångar går inte att välja: alltid 5, sedan slutröstningen (Victor 30 dec; väljaren är borttagen).
// Världen är Villa Silvervik; servern får världens karaktärer och delar ut dem (punkt 8).
import { useEffect, useId, useState, type FormEvent } from 'react';
import { loadProfile, saveProfile } from './game/profile';
import { useNavigate } from 'react-router-dom';
import { castPool, MAX_PLAYERS, MIN_PLAYERS, type World } from '../engine/world';
import { ADDRESS_MAX, PLACE_MAX, ROUNDS } from '../game/types';
import { useLang } from '../i18n/lang';
import { getTransport } from '../net/select';
import { cleanName, NAME_MAX, validName } from '../net/transport';
import { DEFAULT_WORLD, loadWorld } from '../worlds';
import { errorText } from './game/GameContext';
import { gamePath } from './game/links';
import { rememberSession } from './game/session';
import { LangSwitch } from './ui/LangSwitch';
import { NowRow } from './ui/NowRow';
import { Stepper } from './ui/Stepper';

const DEFAULT_PLAYERS = 8;

export function CreatePage() {
  const { lang, t, setLang } = useLang();
  const navigate = useNavigate();
  // Förifyllt från förra spelet på den här enheten (Min profil sparas lokalt), går att ändra.
  const [name, setName] = useState(() => loadProfile().name);
  const [players, setPlayers] = useState(DEFAULT_PLAYERS);
  const [placeText, setPlaceText] = useState('');
  const [addressText, setAddressText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [world, setWorld] = useState<World | null>(null);
  const formId = useId();
  const nameId = useId();
  const placeId = useId();
  const addressId = useId();

  useEffect(() => {
    let alive = true;
    loadWorld(DEFAULT_WORLD)
      .then((w) => alive && setWorld(w))
      .catch(() => alive && setWorld(null));
    return () => {
      alive = false;
    };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validName(name)) return setError(t.nameError);
    setBusy(true);
    setError(null);
    try {
      const transport = await getTransport();
      const s = await transport.createGame({
        name,
        lang,
        plannedPlayers: players,
        worldId: DEFAULT_WORLD,
        place: placeText,
        address: addressText,
        ...(world ? { cast: castPool(world) } : {}),
      });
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
      <NowRow label={t.nowLabel} text={error ?? (busy ? t.creating : t.nowCreate)} isError={Boolean(error)} />
      <main className="screen__body">
        <h1 className="screen__title">{t.createTitle}</h1>
        <LangSwitch lang={lang} label={t.langLabel} onChange={setLang} />
        <form id={formId} className="nm-card join-form" onSubmit={submit} noValidate>
          <label htmlFor={nameId}>{t.nameLabel}</label>
          <input
            id={nameId}
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, NAME_MAX))}
            placeholder={t.namePlaceholder}
            autoComplete="nickname"
            maxLength={NAME_MAX}
            aria-invalid={Boolean(error) && !validName(name)}
          />
          <Stepper label={t.playersLabel} hint={t.playersHint} value={players} min={MIN_PLAYERS} max={MAX_PLAYERS} lessLabel={t.fewer} moreLabel={t.more} onChange={setPlayers} />
          <p className="muted" data-testid="rounds-fixed">{t.roundsFixed(ROUNDS)}</p>
          <label htmlFor={placeId}>{t.placeLabel}</label>
          <input
            id={placeId}
            className="field"
            value={placeText}
            onChange={(e) => setPlaceText(e.target.value.slice(0, PLACE_MAX))}
            placeholder={world?.house.name[lang] ?? ''}
            maxLength={PLACE_MAX}
            autoComplete="off"
          />
          <p className="field-hint">{t.placeHint(world?.house.name[lang] ?? '', PLACE_MAX)}</p>
          <label htmlFor={addressId}>{t.addressLabel}</label>
          <input
            id={addressId}
            className="field"
            value={addressText}
            onChange={(e) => setAddressText(e.target.value.slice(0, ADDRESS_MAX))}
            maxLength={ADDRESS_MAX}
            autoComplete="off"
          />
          <p className="field-hint">{t.addressHint(ADDRESS_MAX)}</p>
        </form>
      </main>
      <footer className="action-bar">
        <button type="button" className="nm-button-secondary action-bar__secondary" onClick={() => navigate('/')}>
          {t.toStart}
        </button>
        <button type="submit" form={formId} className="nm-button-primary action-bar__primary" disabled={busy}>
          {busy ? t.creating : t.create}
        </button>
      </footer>
    </div>
  );
}
