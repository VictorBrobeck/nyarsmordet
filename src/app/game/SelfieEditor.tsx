// Karaktärsselfien: kameran (getUserMedia) med en huvudram där rollens kännetecken redan sitter på plats,
// eller filval med capture som reserv. Efter bilden: flytta/skala för finjustering och lägg till extra märken.
// Tryck: Gör selfien, Ta bilden, Klar.
import { useEffect, useRef, useState } from 'react';
import { propSticker } from '../../engine/world';
import type { StickerInfo } from '../../theme/stickers';
import { FaceFrame } from './FaceFrame';
import { fitToFace, type Landmark } from './face-fit';
import { detectFace, preloadFaceLandmarker } from './face-landmarks';
import { GameShell } from './GameShell';
import { useGame } from './GameContext';
import { placeAtAnchor, replacePlaced, rotateBy, ROTATE_STEP, scaleBy, SCALE_STEP, type Placed } from './selfie-geometry';
import { composeSelfie, photoFromFile, photoFromVideo } from './selfie-image';
import { SelfieStage } from './SelfieStage';
import { placeOnFace } from './sticker-anchors';
import { stickerBox } from './sticker-box';
import { StickerTray } from './StickerTray';
import { useCamera } from './useCamera';

interface SelfieEditorProps {
  onDone: () => void;
}

/** Kännetecken hamnar i huvudramen; extrana (utan ankare) på stilguidens ankarpunkt. */
async function placeSticker(s: StickerInfo, key: string): Promise<Placed> {
  return placeOnFace(s.id, key, await stickerBox(s.id)) ?? placeAtAnchor(s, key);
}

export function SelfieEditor({ onDone }: SelfieEditorProps) {
  const { t, lang, idx, role, transport, session, act, busy } = useGame();
  const [photo, setPhoto] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [gliding, setGliding] = useState<string | null>(null);
  const [, setLandmarks] = useState<Landmark[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const counter = useRef(0);
  const { videoRef, status } = useCamera(photo === null);
  const c = role ? idx.characters.get(role.charId) : undefined;
  const own = c ? propSticker(c) : undefined;

  // Kännetecknet ligger i ramen redan i kameravyn, så det aldrig behöver läggas på från början.
  useEffect(() => {
    if (!own) return;
    let alive = true;
    void stickerBox(own).then((box) => {
      const p = placeOnFace(own, `${own}-own`, box);
      if (!alive || !p) return;
      setPlaced((list) => (list.some((x) => x.key === p.key) ? list : [p, ...list]));
      setSelected((cur) => cur ?? p.key);
    });
    return () => {
      alive = false;
    };
  }, [own]);

  // Ansiktsigenkänningen förladdas medan kameran startar (egen chunk, lazy).
  useEffect(() => {
    if (photo === null) void preloadFaceLandmarker();
  }, [photo]);

  /** Kör igenkänningen en gång på bilden och låter kännetecknet glida till ansiktet (annars ankaret). */
  const autoFit = async (shot: string, startedAt: number) => {
    if (!own) return;
    const [lms, box] = await Promise.all([detectFace(shot, startedAt), stickerBox(own)]);
    setLandmarks(lms);
    const key = `${own}-own`;
    let moved = false;
    setPlaced((list) => {
      const cur = list.find((x) => x.key === key);
      const next = cur ? fitToFace(cur, lms, box ?? { x0: 0, y0: 0, x1: 1, y1: 1 }) : null;
      if (!cur || !next) return list;
      moved = true;
      return replacePlaced(list, next);
    });
    if (moved) {
      setGliding(key);
      window.setTimeout(() => setGliding(null), 300);
    }
  };

  const takePhoto = (shot: string) => {
    const startedAt = performance.now();
    setPhoto(shot);
    void autoFit(shot, startedAt);
  };

  const pick = async (s: StickerInfo) => {
    counter.current += 1;
    const p = await placeSticker(s, `${s.id}-${counter.current}`);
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
    if (v && status === 'live') takePhoto(photoFromVideo(v));
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      takePhoto(await photoFromFile(file));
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
        photo ? { label: t.retake, onClick: () => setPhoto(null) } : status !== 'failed' ? { label: t.choosePhoto, onClick: () => fileRef.current?.click() } : null,
        { label: t.skipSelfie, onClick: () => void skip(), disabled: busy },
      ]}
    >
      <input ref={fileRef} className="visually-hidden" type="file" accept="image/*" capture="user" tabIndex={-1} aria-hidden="true" onChange={(e) => void onFile(e.target.files?.[0])} />

      {photo ? null : <p className="selfie-fit">{t.fitFace}</p>}
      <div className={photo ? 'selfie-edit' : undefined}>
        <SelfieStage photo={photo} placed={placed} selected={photo ? selected : null} fresh={fresh} gliding={gliding} onSelect={setSelected} onChange={setPlaced}>
          <video ref={videoRef} className="selfie-stage__video" playsInline muted aria-label={t.selfieTitle} />
          <FaceFrame />
          {status !== 'live' ? <p className="selfie-stage__status">{status === 'failed' ? t.cameraFailed : t.cameraStarting}</p> : null}
        </SelfieStage>
        {photo ? (
          <div className="selfie-tools" role="group" aria-label={t.selfieHint}>
            <button type="button" className="nm-button-secondary" disabled={!selected} onClick={() => editSelected((p) => scaleBy(p, 1 / SCALE_STEP))}>{t.smaller}</button>
            <button type="button" className="nm-button-secondary" disabled={!selected} onClick={() => editSelected((p) => scaleBy(p, SCALE_STEP))}>{t.bigger}</button>
            <button type="button" className="nm-button-secondary" disabled={!selected} aria-label={t.rotateLeft} onClick={() => editSelected((p) => rotateBy(p, -ROTATE_STEP))}>↺</button>
            <button type="button" className="nm-button-secondary" disabled={!selected} aria-label={t.rotateRight} onClick={() => editSelected((p) => rotateBy(p, ROTATE_STEP))}>↻</button>
            <button type="button" className="nm-button-secondary" disabled={!selected} onClick={() => { setPlaced(placed.filter((p) => p.key !== selected)); setSelected(null); }}>{t.removeSticker}</button>
          </div>
        ) : null}
      </div>
      {photo ? <StickerTray t={t} lang={lang} own={own} onPick={(s) => void pick(s)} /> : null}
    </GameShell>
  );
}
