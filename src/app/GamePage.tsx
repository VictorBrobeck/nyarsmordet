// /game/:code – hittar spelarens session på enheten, ansluter transporten och visar skärmen för fasen.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { GameSnapshot, Session } from '../game/types';
import { useLang } from '../i18n/lang';
import { getTransport } from '../net/select';
import type { GameTransport } from '../net/transport';
import { GameProvider, useGame } from './game/GameContext';
import { findSession } from './game/session';
import { DetentionScreen } from './screens/DetentionScreen';
import { IntroScreen } from './screens/IntroScreen';
import { LobbyScreen } from './screens/LobbyScreen';
import { RevealScreen } from './screens/RevealScreen';
import { TimelineScreen } from './screens/TimelineScreen';
import { VoteScreen } from './screens/VoteScreen';
import { NowRow } from './ui/NowRow';
import { cleanCode } from './StartPage';

function PhaseScreen() {
  const { snap } = useGame();
  const phase: GameSnapshot['game']['phase'] = snap.game.phase;
  switch (phase) {
    case 'lobby':
      return <LobbyScreen />;
    case 'intro':
      return <IntroScreen />;
    case 'play':
    case 'discuss':
      return <TimelineScreen />;
    case 'vote':
      // Ny omgång = ny röstning (också från omgång 5 direkt till slutröstningen): valen nollställs.
      return <VoteScreen key={snap.game.round} />;
    case 'detention':
      return <DetentionScreen />;
    case 'reveal':
      return <RevealScreen />;
  }
}

/** Laddar, eller spelet går inte att nå. Ett avslutat spel är ingen felstatus, bara ett tack. */
function Waiting({ message, code }: { message: string | null; code: string }) {
  const { t } = useLang();
  return (
    <div className="screen">
      <NowRow label={t.nowLabel} text={message ?? t.loading} isError={Boolean(message) && message !== t.ended} />
      <main className="screen__body screen__body--center">
        <h1 className="screen__title">{t.title}</h1>
      </main>
      {message ? (
        <footer className="action-bar">
          <Link className="nm-button-primary action-bar__primary link-button" to={`/?code=${code}`}>
            {t.toStart}
          </Link>
        </footer>
      ) : null}
    </div>
  );
}

export function GamePage() {
  const { t } = useLang();
  const code = cleanCode(useParams().code ?? '');
  const [session] = useState<Session | null>(() => findSession(code));
  const [transport, setTransport] = useState<GameTransport | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    getTransport()
      .then((tr) => alive && setTransport(tr))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  if (!session) return <Waiting message={t.noSession} code={code} />;
  if (failed) return <Waiting message={t.errors.network} code={code} />;
  if (!transport) return <Waiting message={null} code={code} />;
  return (
    <GameProvider transport={transport} session={session} fallback={(m) => <Waiting message={m} code={code} />}>
      <PhaseScreen />
    </GameProvider>
  );
}
