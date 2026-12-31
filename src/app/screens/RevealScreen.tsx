// Avslöjandet: utfallet i en mening, mördaren och medhjälparen, hur det gick till, om gruppens tidsfönster
// var rätt, offrets kväll minut för minut (Mordet markerat med ord), hemligheterna och de falska raderna.
import { charTitle, clockOf, inRoom, playerById, playerLabel, roomName, victimName, weaponName, windowIsRight } from '../game/format';
import { GameShell } from '../game/GameShell';
import { useGame } from '../game/GameContext';
import { TimelineList } from '../game/TimelineList';
import { DecoFan } from '../ui/DecoFan';
import { PlayerChip } from '../ui/PlayerChip';
import { addressLine, placeName, storyText } from '../game/story';

export function RevealScreen() {
  const { t, lang, idx, snap, isHost, selfies, reveal, transport, session, act, busy } = useGame();
  const { game, players, timeline } = snap;
  if (!reveal) return <GameShell now={t.loading}>{null}</GameShell>;

  const nameOf = (id: string | null | undefined) => playerLabel(idx, playerById(players, id), lang);
  const convicted = game.convictedId;
  const outcome =
    game.outcome === 'group'
      ? t.outcomeGroup
      : !convicted
        ? t.outcomeNoVerdict
        : convicted === reveal.accompliceId
          ? t.outcomeAccomplice(nameOf(convicted))
          : t.outcomeWrong(nameOf(convicted));

  const story = idx.world.story;
  const storyOutcome = storyText(idx, game, lang, game.outcome === 'group' ? story?.outcome?.group : story?.outcome?.murderer);
  const address = addressLine(idx, game, lang);

  const at = clockOf(idx, reveal.murderMinute);
  const right = windowIsRight(game.window, reveal.murderMinute);
  const windowText =
    right === null || !game.window
      ? t.windowMissing
      : right
        ? t.windowRight(clockOf(idx, game.window.from), clockOf(idx, game.window.to))
        : t.windowWrong(clockOf(idx, game.window.from), clockOf(idx, game.window.to), at);

  const falseIds = new Set(reveal.falseEntryIds);
  const falseEntries = timeline.filter((e) => falseIds.has(e.id));
  const victim = victimName(idx, reveal.victimId, lang);
  const segments = reveal.victimTimeline;
  const murderSeg = segments.findIndex((s) => s.from <= reveal.murderMinute && reveal.murderMinute < s.to);

  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const jumps = [
    { id: 'reveal-murderer', label: t.revealJumps.murderer },
    { id: 'reveal-evening', label: t.revealJumps.evening },
    { id: 'reveal-solution', label: t.revealJumps.solution },
  ];

  const chip = (id: string | null) => {
    const p = playerById(players, id);
    return p ? <PlayerChip name={playerLabel(idx, p, lang)} sub={charTitle(idx, p.charId, lang)} sticker={p.sticker} selfie={selfies[p.id]} size="large" /> : null;
  };

  return (
    <GameShell
      now={t.nowReveal}
      secondary={[isHost ? { label: t.endGame, onClick: () => void act(() => transport.endGame(session)), disabled: busy } : null]}
    >
      <header className="hero hero--reveal">
        <DecoFan />
        <h1 className="hero__title">{t.revealTitle}</h1>
      </header>

      <nav className="reveal-jumps" aria-label={t.revealJumps.label}>
        {jumps.map((j) => (
          <button key={j.id} type="button" className="reveal-jumps__link" onClick={() => jump(j.id)}>
            {j.label}
          </button>
        ))}
      </nav>

      <section className="nm-card reveal-outcome story-card" data-testid="reveal-outcome">
        <p>{outcome}</p>
        {storyOutcome ? <p>{storyOutcome}</p> : null}
        <p className="story-card__address">
          {placeName(idx, game, lang)}
          {address ? ` · ${address}` : ''}
        </p>
      </section>

      <section id="reveal-murderer" className="nm-card reveal-who reveal-target">
        <h2 className="section-title">{t.murdererWas}</h2>
        {chip(reveal.murdererId)}
        <p>{t.howItHappened(weaponName(idx, reveal.weaponId, lang), inRoom(idx, reveal.murderRoom, lang), at)}</p>
        <h2 className="section-title">{t.accompliceWas}</h2>
        {reveal.accompliceId ? chip(reveal.accompliceId) : <p className="muted">{t.noAccomplice}</p>}
      </section>

      <p className={`nm-card strong ${right ? 'status-dot--ok' : ''}`}>{windowText}</p>

      <section id="reveal-evening" className="nm-card reveal-target">
        <h2 className="section-title">{t.victimEvening(victim)}</h2>
        <ol className="zebra-list">
          {segments.map((s, i) => (
            <li key={`${s.from}-${s.room}`} className="zebra-list__item victim-seg">
              <span className="line-text">
                <span className="line-text__meta">
                  {clockOf(idx, s.from)}–{clockOf(idx, s.to)} · {roomName(idx, s.room, lang)}
                </span>
                <span>{s.with.length > 0 ? t.withPeople(s.with.map((id) => nameOf(id)).join(', ')) : t.alone}</span>
              </span>
              {i === murderSeg ? <span className="tag">{t.murderMark} {at}</span> : null}
            </li>
          ))}
        </ol>
      </section>

      <section id="reveal-solution" className="nm-card reveal-target">
        <h2 className="section-title">{t.secretsTitle}</h2>
        <ul className="zebra-list">
          {players.map((p) => {
            const r = reveal.roles[p.id];
            const c = r ? idx.characters.get(r.charId) : undefined;
            return (
              <li key={p.id} className="zebra-list__item reveal-secret">
                <span className="line-text">
                  <span className="strong">
                    {nameOf(p.id)} · {r ? t.roleName[r.role] : ''}
                  </span>
                  <span>{c?.secret.revealText[lang] ?? ''}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2 className="section-title">{t.falseLinesTitle}</h2>
        <TimelineList entries={falseEntries} canMove={false} falseIds={falseIds} emptyText={t.noFalseLines} />
      </section>

      {isHost ? <p className="muted">{t.endGameNote}</p> : null}
    </GameShell>
  );
}
