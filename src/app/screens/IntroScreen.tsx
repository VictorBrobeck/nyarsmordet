// Intro: den hemliga rollen och karaktärsselfien. Värden ser bara hur många som är klara, inte rollerna,
// och startar omgång 1.
import { useState } from 'react';
import { GameShell } from '../game/GameShell';
import { useGame } from '../game/GameContext';
import { RoleCardView } from '../game/RoleCard';
import { SelfieEditor } from '../game/SelfieEditor';

export function IntroScreen() {
  const { t, snap, me, isHost, transport, session, act, busy } = useGame();
  const [editing, setEditing] = useState(false);
  if (editing) return <SelfieEditor onDone={() => setEditing(false)} />;

  const readyN = snap.players.filter((p) => p.ready).length;
  const total = snap.players.length;
  const startRound = { label: t.hostStartRound, onClick: () => void act(() => transport.advance(session)), disabled: busy };
  const openSelfie = { label: me.hasSelfie ? t.retake : t.openSelfie, onClick: () => setEditing(true) };

  const now = isHost && me.ready ? t.nowIntroHost(readyN, total) : me.ready ? t.nowIntroDone : t.nowIntro;
  // En guldfylld handling: först spelarens egen selfie, sedan värdens start.
  const primary = !me.ready ? openSelfie : isHost ? startRound : null;
  const secondary = [!me.ready && isHost ? startRound : null, me.ready ? openSelfie : null];

  return (
    <GameShell now={now} title={t.roleTitle} primary={primary} secondary={secondary}>
      <p className="muted">{t.readyCount(readyN, total)}</p>
      <RoleCardView />
    </GameShell>
  );
}
