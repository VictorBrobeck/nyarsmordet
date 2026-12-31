// Anonym röstning. Omgång 1: bara häktning. Omgång 2–5: häkta annan / behåll. Efter omgång 5: slutröstningen,
// där alla som inte sitter häktade pekar ut mördaren (flest röster döms, lika = mördaren vinner).
// Röstningen är tidsbegränsad: rösten går att ändra till 0:00, sedan låser servern rösterna (vote-closed) och
// röstningen stängs automatiskt (nm_close_vote_if_due, från vilken mobil som helst). Värden kan stänga tidigare.
import { useEffect, useState } from 'react';
import type { BallotAction } from '../../game/types';
import { actionsFor, buildBallot, charTitle, playerById, playerLabel, sameBallot, targetsFor } from '../game/format';
import { GameShell, type Action } from '../game/GameShell';
import { useGame } from '../game/GameContext';
import { phaseRemaining } from '../game/format';
import { useNow } from '../game/useNow';
import { PlayerChip } from '../ui/PlayerChip';
import { storyText } from '../game/story';

export function VoteScreen() {
  const { t, lang, idx, snap, me, isHost, selfies, transport, session, act, busy, clockOffset, refresh } = useGame();
  const clock = useNow(500) + clockOffset;
  const { game, players, vote } = snap;
  const kind = vote?.kind ?? 'detain-only';
  const actions = actionsFor(kind);
  const mine = vote?.mine ?? null;
  const [action, setAction] = useState<BallotAction | null>(mine?.action ?? (actions.length === 1 ? (actions[0] as BallotAction) : null));
  const [target, setTarget] = useState<string | null>(mine?.target ?? null);
  const mineKey = `${mine?.action ?? ''}|${mine?.target ?? ''}`;
  useEffect(() => {
    if (mine) {
      setAction(mine.action);
      setTarget(mine.target ?? null);
    }
    // Bara när den sparade rösten ändras, inte vid varje ny hämtning.
  }, [mineKey]);

  const closed = phaseRemaining(game, clock) === 0;
  // Vid 0:00 stänger vilken mobil som helst röstningen (servern gör det bara om tiden verkligen är ute).
  // Liten slumpad fördröjning så att inte alla tolv anropar samtidigt; försöker igen tills fasen bytts.
  useEffect(() => {
    if (!closed) return;
    let alive = true;
    const tryClose = () =>
      void transport
        .closeVoteIfDue(session)
        .then((done) => (done ? refresh() : undefined))
        .catch(() => undefined);
    const first = window.setTimeout(tryClose, 300 + Math.random() * 1200);
    const again = window.setInterval(() => alive && tryClose(), 3000);
    return () => {
      alive = false;
      window.clearTimeout(first);
      window.clearInterval(again);
    };
  }, [closed, transport, session, refresh]);

  const detained = playerById(players, game.detainedId);
  const iAmDetained = game.detainedId === me.id;
  const ballot = buildBallot(action, target);
  const eligible = vote?.eligible ?? players.length;
  const targets = action ? targetsFor(action, players, game.detainedId) : [];
  const story = idx.world.story;

  const title = kind === 'detain-only' ? t.voteTitleDetain : kind === 'final' ? t.voteTitleFinal : t.voteTitleChoice;
  const voted = Boolean(mine) && sameBallot(mine, ballot);
  const allVoted = vote !== null && vote.eligible > 0 && vote.voted >= vote.eligible;
  const hasBots = players.some((p) => p.isBot);
  const now = closed
    ? t.nowVoteClosed
    : isHost && allVoted
    ? t.nowVoteAllIn
    : iAmDetained
    ? t.nowVoteDetained
    : voted
      ? t.nowVoted
      : kind === 'detain-only'
        ? t.nowVoteDetain
        : kind === 'final'
          ? t.nowVoteFinal
          : t.nowVoteChoice;

  const cast: Action | null = !closed && !iAmDetained && ballot && !voted
    ? { label: t.vote, onClick: () => void act(() => transport.vote(session, ballot)), disabled: busy || Boolean(game.pausedAt) }
    : null;
  const close: Action | null = isHost ? { label: t.hostCloseVote, onClick: () => void act(() => transport.closeVote(session)), disabled: busy } : null;
  const pending = !closed && !iAmDetained && !mine;
  const primary = cast ?? (pending ? { label: t.vote, onClick: () => undefined, disabled: true } : close);
  const secondary = [primary === close ? null : close];

  const pickAction = (a: BallotAction) => {
    setAction(a);
    if (a === 'keep' || (target && !targetsFor(a, players, game.detainedId).some((p) => p.id === target))) setTarget(null);
  };

  return (
    <GameShell now={now} title={title} primary={primary} secondary={secondary}>
      <p className="muted">
        {t.votedCount(vote?.voted ?? 0, eligible)}
        {hasBots ? ` ${t.botsDontVote}` : ''}
      </p>
      {mine && !closed ? <p className="nm-card strong">{t.voteIn}</p> : null}
      {closed ? (
        <p className="nm-card strong" role="status">
          {mine ? t.voteClosedCounted : t.voteClosedMissed}
          <span className="muted vote-soon">{t.resultSoon}</span>
        </p>
      ) : null}
      {kind === 'final' && story ? (
        <section className="nm-card story-card" data-testid="final-story">
          <h2 className="section-title">{storyText(idx, game, lang, story.finalVote.title)}</h2>
          <p>{storyText(idx, game, lang, story.finalVote.text)}</p>
        </section>
      ) : null}
      {kind === 'final' ? <p className="muted">{t.finalRule}</p> : <p className="muted">{t.noVerdictMidGame}</p>}

      {iAmDetained || closed ? null : (
        <>
          {actions.length > 1 ? (
            <div role="radiogroup" aria-label={title} className="action-choices">
              {actions.map((a) => (
                <button key={a} type="button" role="radio" aria-checked={action === a} className="nm-choice" onClick={() => pickAction(a)}>
                  {a === 'detain' ? t.actionDetain : a === 'keep' ? t.actionKeep : t.actionConvict}
                </button>
              ))}
            </div>
          ) : null}

          {action === 'keep' ? <p className="nm-card">{detained ? t.keepWho(playerLabel(idx, detained, lang)) : t.keepNobody}</p> : null}

          {targets.length > 0 ? (
            <div role="radiogroup" aria-label={t.pickPerson} className="person-choices">
              {targets.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={target === p.id} className="nm-choice person-choices__item" onClick={() => setTarget(p.id)}>
                  <PlayerChip
                    name={p.id === me.id ? `${playerLabel(idx, p, lang)} (${t.you})` : playerLabel(idx, p, lang)}
                    sub={charTitle(idx, p.charId, lang)}
                    sticker={p.sticker}
                    selfie={selfies[p.id]}
                    inButton
                  />
                  {p.id === game.detainedId ? <span className="person-choices__note">{t.detained}</span> : null}
                </button>
              ))}
            </div>
          ) : null}
        </>
      )}
    </GameShell>
  );
}
