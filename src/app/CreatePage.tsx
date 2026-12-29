// Värden skapar ett spel: namn, antal spelare (4–16), antal omgångar (förvalt enligt docs/SIMULATION.md)
// och världen (Villa Silvervik som standard).
import { useEffect, useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { MAX_PLAYERS, MIN_PLAYERS, type Localized } from '../engine/world';
import { DEFAULT_MAX_ROUNDS, MAX_ROUNDS, MIN_ROUNDS } from '../game/types';
import { useLang } from '../i18n/lang';
import { getTransport } from '../net/select';
import { NAME_MAX, validName } from '../net/transport';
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
  const [name, setName] = useState('');
  const [players, setPlayers] = useState(DEFAULT_PLAYERS);
  const [rounds, setRounds] = useState(DEFAULT_MAX_ROUNDS);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [place, setPlace] = useState<Localized | null>(null);
  const formId = useId();
  const nameId = useId();

  useEffect(() => {
    let alive = true;
    loadWorld(DEFAULT_WORLD)
      .then((w) => alive && setPlace(w.house.name))
      .catch(() => alive && setPlace(null));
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
      const s = await transport.createGame({ name, lang, plannedPlayers: players, maxRounds: rounds, worldId: DEFAULT_WORLD });
      rememberSession(s, transport.kind === 'supabase');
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
          <Stepper label={t.roundsLabel} hint={t.roundsHint(DEFAULT_MAX_ROUNDS)} value={rounds} min={MIN_ROUNDS} max={MAX_ROUNDS} lessLabel={t.fewer} moreLabel={t.more} onChange={setRounds} />
          {place ? (
            <p className="create-place">
              <span className="muted">{t.worldLabel}</span> <span className="strong">{place[lang]}</span>
            </p>
          ) : null}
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
