// "Min profil" som ark ovanpå valfri skärm (fast knapp i GameShell): namn, intro, kännetecken, selfie och
// den hemliga rollen. Innan spelet startat visas karaktären som servern delat ut (punkt 8). Stängs med Stäng
// eller Escape.
import { useEffect, useRef } from 'react';
import { playerCharacter, playerLabel } from './format';
import { useGame } from './GameContext';
import { CharacterHead, RoleCardView } from './RoleCard';

function LobbyProfile() {
  const { t, lang, idx, me, selfies } = useGame();
  const c = playerCharacter(idx, me);
  if (!c) return <p className="nm-card">{t.profileNoPick}</p>;
  return (
    <>
      <CharacterHead c={c} name={playerLabel(idx, me)} selfie={selfies[me.id]} />
      <section className="nm-card">
        <h3 className="section-title">{t.traits}</h3>
        <ul className="plain-list">
          {c.traits.map((tr) => (
            <li key={tr.id}>{tr.label[lang]}</li>
          ))}
        </ul>
      </section>
      <p className="nm-card muted">{t.profileNoRole}</p>
    </>
  );
}

export function ProfileSheet({ onClose }: { onClose: () => void }) {
  const { t, role } = useGame();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
  }, []);
  return (
    <dialog ref={ref} className="sheet" aria-label={t.profileTitle} onClose={onClose} onCancel={onClose}>
      <div className="sheet__body">
        <h1 className="screen__title">{t.profileTitle}</h1>
        {role ? <RoleCardView /> : <LobbyProfile />}
      </div>
      <div className="sheet__bar">
        <button type="button" className="nm-button-secondary action-bar__secondary" onClick={onClose}>
          {t.close}
        </button>
      </div>
    </dialog>
  );
}
