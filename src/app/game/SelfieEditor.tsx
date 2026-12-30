// Karaktärsselfien: kameran (getUserMedia) med en huvudram där rollens kännetecken redan sitter på plats,
// eller filval med capture som reserv. Efter bilden: det riktiga fotot i stort format, kännetecknet glider till
// ansiktet (lokal igenkänning), sedan dra och nyp för finjustering och extra märken. Hittas inget ansikte ligger
// märket kvar på ankaret i ramen och NU-raden ber spelaren dra det på plats.
// Tryck: Gör selfien, Ta bilden, Klar.
import { useEffect, useRef, useState } from 'react';
import { propSticker } from '../../engine/world';
import type { StickerInfo } from '../../theme/stickers';
import { FaceFrame } from './FaceFrame';
import { fitToFace, type Landmark } from './face-fit';
import { detectFace, preloadFaceLandmarker } from './face-landmarks';
import { GameShell } from './GameShell';
import { useGame } from './GameContext';
import { saveProfile } from './profile';
import { placeAtAnchor, replacePlaced, rotateBy, ROTATE_STEP, scaleBy, SCALE_STEP, type Placed } from './selfie-geometry';
import { composeSelfie, photoFromFile, photoFromVideo } from './selfie-image';
import { selfieNowText, type FaceState } from './selfie-hint';
import { SelfieStage } from './SelfieStage';
import { placeOnFace } from './sticker-anchors';
import { stickerBox } from './sticker-box';
import { StickerTray } from './StickerTray';
import { useCamera } from './useCamera';

const samePlace = (a: Placed | undefined, b: Placed | null) =>
  Boolean(a && b && a.x === b.x && a.y === b.y && a.w === b.w && a.rot === b.rot);

interface SelfieEditorProps {
  onDone: () => void;
}

/** Kännetecken hamnar i huvudramen; extrana (utan ankare) på stilguidens ankarpunkt. */
async function placeSticker(s: StickerInfo, key: string): Promise<Placed> {
  return placeOnFace(s.id, key, await stickerBox(s.id)) ?? placeAtAnchor(s, key);
}

export function SelfieEditor({ onDone }: SelfieEditorProps) {
  const { t, lang, idx, role, me, transport, session, act, busy } = useGame();
  const [photo, setPhoto] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [gliding, setGliding] = useState<string | null>(null);
  const [face, setFace] = useState<FaceState>('pending');
  // Landmärkena i fotot, för märken som läggs till ur brickan på en uppladdad bild.
  const landmarks = useRef<Landmark[] | null>(null);
  // Uppladdad bild: ansiktet ligger sällan i ramen, så märkena följer landmärkena utan flyttgräns.
  const fromFile = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const counter = useRef(0);
  // Biljett per tagen bild: ett sent svar för en tidigare bild får inte ändra NU-raden.
  const shotTicket = useRef(0);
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

  const glide = (key: string) => {
    setGliding(key);
    window.setTimeout(() => setGliding(null), 300);
  };

  /** Flyttar kännetecknet till läget `to` om det fortfarande ligger där det lades automatiskt (`from`). */
  const moveOwn = (from: Placed | null, to: Placed | null) => {
    if (!to) return;
    let moved = false;
    setPlaced((list) => {
      const cur = list.find((x) => x.key === to.key);
      if (!cur || (from && !samePlace(cur, from))) return list;
      moved = true;
      return replacePlaced(list, to);
    });
    if (moved) glide(to.key);
  };

  /**
   * Kör igenkänningen en gång på det riktiga fotot och låter kännetecknet glida till ansiktet (MediaPipe Face
   * Landmarker, lokalt). Hittas inget ansikte (eller laddas/stöds inte modellen) ligger det kvar på ankaret
   * och NU-raden ber spelaren dra det på plats. Ett sent svar flyttar bara märket om spelaren inte redan har rört det.
   */
  const autoFit = async (shot: string, startedAt: number, ticket: number) => {
    const [lms, box] = await Promise.all([detectFace(shot, startedAt, { search: fromFile.current }), own ? stickerBox(own) : Promise.resolve(undefined)]);
    const full = box ?? { x0: 0, y0: 0, x1: 1, y1: 1 };
    const anchor = own ? placeOnFace(own, `${own}-own`, full) : null;
    if (ticket !== shotTicket.current) return;
    landmarks.current = lms;
    setFace(lms ? 'found' : 'none');
    if (anchor) moveOwn(anchor, fitToFace(anchor, lms, full, undefined, { unbounded: fromFile.current }) ?? anchor);
  };

  const takePhoto = (shot: string, file = false) => {
    const startedAt = performance.now();
    fromFile.current = file;
    landmarks.current = null;
    setFace('pending');
    setPhoto(shot);
    shotTicket.current += 1;
    void autoFit(shot, startedAt, shotTicket.current);
  };

  const pick = async (s: StickerInfo) => {
    counter.current += 1;
    const key = `${s.id}-${counter.current}`;
    const atAnchor = await placeSticker(s, key);
    const lms = fromFile.current ? landmarks.current : null;
    const p = lms ? (fitToFace(atAnchor, lms, (await stickerBox(s.id)) ?? { x0: 0, y0: 0, x1: 1, y1: 1 }, undefined, { unbounded: true }) ?? atAnchor) : atAnchor;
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
      takePhoto(await photoFromFile(file), true);
      setProblem(null);
    } catch {
      setProblem(t.cameraFailed);
    }
  };

  const shown = photo;

  const save = async () => {
    if (!shown) return;
    let data: string;
    try {
      data = await composeSelfie(shown, placed);
    } catch {
      setProblem(t.selfieTooBig);
      return;
    }
    const ok = await act(async () => {
      await transport.uploadSelfie(session, data);
      await transport.setReady(session, true);
      saveProfile({ selfie: data, selfieSticker: me.sticker });
    });
    if (ok) onDone();
  };

  const skip = async () => {
    if (await act(() => transport.setReady(session, true))) onDone();
  };

  const now = selfieNowText(t, { hasPhoto: photo !== null, face, camera: status, problem });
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
        <SelfieStage photo={shown} placed={placed} selected={photo ? selected : null} fresh={fresh} gliding={gliding} onSelect={setSelected} onChange={setPlaced}>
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
