// Karaktärsselfien: kamera (getUserMedia) eller filval med capture som reserv, sedan märkesraden.
// Ett tryck lägger märket på sin ankarpunkt; dra/nyp/vrid på scenen; knappar för den som inte kan nypa.
import { useRef, useState } from 'react';
import { propSticker } from '../../engine/world';
import type { StickerInfo } from '../../theme/stickers';
import { GameShell } from './GameShell';
import { useGame } from './GameContext';
import { placeAtAnchor, replacePlaced, rotateBy, ROTATE_STEP, scaleBy, SCALE_STEP, type Placed } from './selfie-geometry';
import { composeSelfie, photoFromFile, photoFromVideo } from './selfie-image';
import { SelfieStage } from './SelfieStage';
import { StickerTray } from './StickerTray';
import { useCamera } from './useCamera';

interface SelfieEditorProps {
  onDone: () => void;
}

export function SelfieEditor({ onDone }: SelfieEditorProps) {
  const { t, lang, idx, role, transport, session, act, busy } = useGame();
  const [photo, setPhoto] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const counter = useRef(0);
  const { videoRef, status } = useCamera(photo === null);
  const c = role ? idx.characters.get(role.charId) : undefined;
  const own = c ? propSticker(c) : undefined;

  const pick = (s: StickerInfo) => {
    counter.current += 1;
    const p = placeAtAnchor(s, `${s.id}-${counter.current}`);
    setPlaced((list) => [...list, p]);
    setSelected(p.key);
    setFresh(p.key);
    // Visa scenen med det nya märket; scroll-margin-top i CSS håller den under NU-raden.
    requestAnimationFrame(() => document.querySelector('.selfie-stage')?.scrollIntoView({ block: 'nearest' }));
  };

  const editSelected = (fn: (p: Placed) => Placed) => {
    const cur = placed.find((p) => p.key === selected);
    if (cur) setPlaced(replacePlaced(placed, fn(cur)));
  };

  const capture = () => {
    const v = videoRef.current;
    if (v && status === 'live') setPhoto(photoFromVideo(v));
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPhoto(await photoFromFile(file));
      setProblem(null);
    } catch {
      setProblem(t.cameraFailed);
    }
  };

  const save = async () => {
    if (!photo) return;
    let data: string;
    try {
      data = await composeSelfie(photo, placed);
    } catch {
      setProblem(t.selfieTooBig);
      return;
    }
    const ok = await act(async () => {
      await transport.uploadSelfie(session, data);
      await transport.setReady(session, true);
    });
    if (ok) onDone();
  };

  const skip = async () => {
    if (await act(() => transport.setReady(session, true))) onDone();
  };

  const now = problem ?? (photo ? t.nowSelfieStickers : status === 'failed' ? t.cameraFailed : t.nowSelfiePhoto);
  const primary = photo
    ? { label: busy ? t.saving : t.selfieDone, onClick: () => void save(), disabled: busy }
    : status === 'failed'
      ? { label: t.choosePhoto, onClick: () => fileRef.current?.click() }
      : { label: t.takePhoto, onClick: capture, disabled: status !== 'live' };

  return (
    <GameShell
      now={now}
      title={t.selfieTitle}
      primary={primary}
      secondary={[
        photo ? { label: t.retake, onClick: () => { setPhoto(null); setSelected(null); } } : status !== 'failed' ? { label: t.choosePhoto, onClick: () => fileRef.current?.click() } : null,
        { label: t.skipSelfie, onClick: () => void skip(), disabled: busy },
      ]}
    >
      <input ref={fileRef} className="visually-hidden" type="file" accept="image/*" capture="user" tabIndex={-1} aria-hidden="true" onChange={(e) => void onFile(e.target.files?.[0])} />

      {photo ? (
        <>
          <SelfieStage photo={photo} placed={placed} selected={selected} fresh={fresh} onSelect={setSelected} onChange={setPlaced} />
          <p className="muted">{t.selfieHint}</p>
          <div className="selfie-tools" role="group">
            <button type="button" className="nm-button-secondary" disabled={!selected} onClick={() => editSelected((p) => scaleBy(p, 1 / SCALE_STEP))}>{t.smaller}</button>
            <button type="button" className="nm-button-secondary" disabled={!selected} onClick={() => editSelected((p) => scaleBy(p, SCALE_STEP))}>{t.bigger}</button>
            <button type="button" className="nm-button-secondary" disabled={!selected} aria-label={t.rotateLeft} onClick={() => editSelected((p) => rotateBy(p, -ROTATE_STEP))}>↺</button>
            <button type="button" className="nm-button-secondary" disabled={!selected} aria-label={t.rotateRight} onClick={() => editSelected((p) => rotateBy(p, ROTATE_STEP))}>↻</button>
            <button type="button" className="nm-button-secondary" disabled={!selected} onClick={() => { setPlaced(placed.filter((p) => p.key !== selected)); setSelected(null); }}>{t.removeSticker}</button>
          </div>
          <StickerTray t={t} lang={lang} own={own} onPick={pick} />
        </>
      ) : (
        <div className="selfie-stage selfie-stage--camera">
          <video ref={videoRef} className="selfie-stage__video" playsInline muted aria-label={t.selfieTitle} />
          {status !== 'live' ? <p className="selfie-stage__status">{status === 'failed' ? t.cameraFailed : t.cameraStarting}</p> : null}
        </div>
      )}
    </GameShell>
  );
}
