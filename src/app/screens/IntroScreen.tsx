// Intro: den hemliga rollen och karaktärsselfien. Värden ser bara hur många som är klara, inte rollerna,
// och startar omgång 1. Knappen ser inaktiv ut tills alla är klara; värden kan starta ändå efter en fråga.
import { useState } from 'react';
import { ConfirmSheet } from '../game/ConfirmSheet';
import { GameShell } from '../game/GameShell';
import { useGame } from '../game/GameContext';
import { RoleCardView } from '../game/RoleCard';
import { loadProfile } from '../game/profile';
import { SelfieEditor } from '../game/SelfieEditor';

export function IntroScreen() {
  const { t, snap, me, role, isHost, transport, session, act, busy } = useGame();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  if (editing) return <SelfieEditor onDone={() => setEditing(false)} />;

  // Botarna är alltid klara; räkningen gäller gästerna, som läser sin roll och gör selfien.
  const guests = snap.players.filter((p) => !p.isBot);
  const readyN = guests.filter((p) => p.ready).length;
  const total = guests.length;
  const allReady = readyN === total;
  const advance = () => void act(() => transport.advance(session));
  // Selfien från förra spelet går att återanvända om den togs med samma kännetecken och karaktär (märket och
  // frisyren sitter i bilden).
  const saved = loadProfile();
  const sameLook = saved.selfieSticker === me.sticker && saved.selfieChar === (role?.charId ?? null);
  const savedSelfie = saved.selfie && sameLook && !me.hasSelfie ? saved.selfie : null;
  const useSaved = savedSelfie
    ? {
        label: t.useSavedSelfie,
        onClick: () =>
          void act(async () => {
            await transport.uploadSelfie(session, savedSelfie);
            await transport.setReady(session, true);
          }),
        disabled: busy,
      }
    : null;
  const startRound = {
    label: t.hostStartRound,
    onClick: allReady ? advance : () => setConfirming(true),
    disabled: busy,
    inactive: !allReady,
  };
  const openSelfie = { label: me.hasSelfie ? t.retake : t.openSelfie, onClick: () => setEditing(true) };

  const now = isHost && me.ready ? (allReady ? t.nowIntroHostAll : t.nowIntroHost(readyN, total)) : me.ready ? t.nowIntroDone : t.nowIntro;
  // En guldfylld handling: först spelarens egen selfie, sedan värdens start.
  const primary = !me.ready ? openSelfie : isHost ? startRound : null;
  const secondary = [!me.ready ? useSaved : null, !me.ready && isHost ? startRound : null, me.ready ? openSelfie : null];

  return (
    <GameShell
      now={now}
      title={t.roleTitle}
      primary={primary}
      secondary={secondary}
      barNote={isHost && !allReady ? t.waitingSelfies(readyN, total) : null}
    >
      {isHost ? null : <p className="muted">{t.readyCount(readyN, total)}</p>}
      <RoleCardView />
      {confirming ? (
        <ConfirmSheet
          question={t.startAnywayQuestion(total - readyN)}
          confirmLabel={t.startAnyway}
          cancelLabel={t.wait}
          onConfirm={() => {
            setConfirming(false);
            advance();
          }}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </GameShell>
  );
}
