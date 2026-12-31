// Klockan i spelet (punkt 3): flyttas fram en gång per omgång enligt world.story.clock. Sista omgången och
// slutröstningen signaleras med ångbåtsvisslan. All text kommer ur världen; utan story visas ingenting.
// Ligger i flödet under omgångsraden, så den täcker aldrig NU-raden eller innehållet. Visas från omgång 1: i
// introt står storyn i rollkortet, och selfien ska rymmas utan scroll (B25).
import { SteamWhistle } from '../ui/SteamWhistle';
import { useGame } from './GameContext';
import { placeName, storyClock, storyText } from './story';

export function StoryClockBar() {
  const { lang, idx, snap } = useGame();
  const story = idx.world.story;
  const g = snap.game;
  if (!story || g.round < 1 || g.phase === 'lobby' || g.phase === 'reveal') return null;
  const clock = storyClock(story, g, lang);
  const label = storyText(idx, g, lang, story.clockLabel);
  const note = clock.signal ? storyText(idx, g, lang, clock.final ? story.finalVote.title : story.lastRound) : storyText(idx, g, lang, story.arrival);
  return (
    <section className={`story-clock${clock.signal ? ' story-clock--signal' : ''}`} aria-label={label} data-place={placeName(idx, g, lang)}>
      <span className="story-clock__label">{label}</span>
      <span className="story-clock__time" data-testid="story-time">
        {clock.time}
      </span>
      <span className="story-clock__note">
        {clock.signal ? (
          <span className="story-clock__signal" role="img" aria-label={story.signal[lang]} key={`${g.round}-${g.phase}`}>
            <SteamWhistle size={36} />
          </span>
        ) : null}
        <span>{note}</span>
      </span>
    </section>
  );
}
