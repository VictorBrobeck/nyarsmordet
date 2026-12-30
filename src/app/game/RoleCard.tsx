// Den hemliga rollen: namn, roll och mål, motiv, kännetecken, hemlighet och de egna iakttagelserna.
// Bara spelarens egen RoleCard (från transporten) visas; falska rader märks bara för mördare/medhjälpare.
import { propSticker } from '../../engine/world';
import { StickerMark } from '../ui/StickerMark';
import { charName, clockOf, fillVictim, inRoom, playerById, playerLabel, victimName, weaponName } from './format';
import { useGame } from './GameContext';
import { LineText } from './LineText';

export function RoleCardView() {
  const { t, lang, idx, role, snap } = useGame();
  if (!role) return null;
  const c = idx.characters.get(role.charId);
  if (!c) return null;
  const partner = playerLabel(idx, playerById(snap.players, role.partnerId), lang);
  const victim = idx.world.victims.find((v) => v.id === snap.game.victimId);
  const sticker = propSticker(c);
  const roleLine = role.role === 'murderer' ? t.roleMurderer : role.role === 'accomplice' ? t.roleAccomplice : t.roleInnocent;
  const goal = role.role === 'murderer' ? t.roleMurdererGoal : role.role === 'accomplice' ? t.roleAccompliceGoal : t.roleInnocentGoal;
  const hasFalse = role.lines.some((l) => l.isFalse);

  return (
    <article className="role-card">
      <header className="nm-card role-card__head">
        <StickerMark stickerId={sticker} size={64} />
        <div>
          <h2 className="role-card__name">{charName(idx, role.charId, lang)}</h2>
          {c.title ? <p className="muted">{c.title[lang]}</p> : null}
        </div>
      </header>

      <section className={`nm-card role-card__role role-card__role--${role.role}`}>
        <p className="role-card__verdict">{roleLine}</p>
        <p>{goal}</p>
        {role.partnerId && role.role === 'murderer' ? <p>{t.partnerOfMurderer(partner)}</p> : null}
        {role.partnerId && role.role === 'accomplice' ? <p>{t.partnerOfAccomplice(partner)}</p> : null}
        {role.murder ? (
          <p>{t.murderDetails(weaponName(idx, role.murder.weaponId, lang), inRoom(idx, role.murder.room, lang), clockOf(idx, role.murder.minute))}</p>
        ) : null}
      </section>

      {victim ? (
        <section className="nm-card">
          <h3 className="section-title">{t.victimLabel}</h3>
          <p className="strong">{victimName(idx, victim.id, lang)}</p>
          <p className="muted">{victim.bio[lang]}</p>
        </section>
      ) : null}

      <section className="nm-card">
        <h3 className="section-title">{t.motive}</h3>
        <p>{fillVictim(c.motive[lang], victimName(idx, snap.game.victimId, lang))}</p>
        <h3 className="section-title">{t.traits}</h3>
        <ul className="plain-list">
          {c.traits.map((tr) => (
            <li key={tr.id}>{tr.label[lang]}</li>
          ))}
        </ul>
        <h3 className="section-title">{t.secret}</h3>
        <p>{c.secret.text[lang]}</p>
      </section>

      <section className="nm-card">
        <h3 className="section-title">{t.observations}</h3>
        {hasFalse ? <p className="muted">{t.falseHint}</p> : null}
        <ol className="zebra-list">
          {role.lines.map((l) => (
            <li key={l.id} className="zebra-list__item">
              <LineText line={l} />
              {l.isFalse ? <span className="tag">{t.falseTag}</span> : null}
            </li>
          ))}
        </ol>
      </section>
    </article>
  );
}
