// Karaktärsselfien: kameran (getUserMedia) med en huvudram där rollens kännetecken redan sitter på plats,
// eller filval med capture som reserv. Efter bilden: kännetecknet glider till ansiktet (lokal igenkänning),
// växel Foto/Karikatyr (karikatyr förvald), flytta/skala för finjustering och extra märken.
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
import { caricatureFromPhoto, composeSelfie, photoFromFile, photoFromVideo } from './selfie-image';
import { SelfieStage } from './SelfieStage';
import { placeOnFace } from './sticker-anchors';
import { stickerBox } from './sticker-box';
import { StickerTray } from './StickerTray';
import { useCamera } from './useCamera';

type Look = 'photo' | 'caricature';

/** Kännetecknets automatiska läge i respektive bild (ansiktet i fotot, de förvrängda landmärkena i karikatyren). */
type AutoOwn = Record<Look, Placed | null>;

/** Landmärkena i respektive bild, för märken som läggs till ur brickan på en uppladdad bild. */
type LooksLandmarks = Record<Look, Landmark[] | null>;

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
  const [look, setLook] = useState<Look>('caricature');
  const [cari, setCari] = useState<string | null>(null);
  const [noFace, setNoFace] = useState(false);
  const autoOwn = useRef<AutoOwn>({ photo: null, caricature: null });
  const landmarks = useRef<LooksLandmarks>({ photo: null, caricature: null });
  // Uppladdad bild: ansiktet ligger sällan i ramen, så märkena följer landmärkena utan flyttgräns.
  const fromFile = useRef(false);
  const lookRef = useRef<Look>('caricature');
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
   * Kör igenkänningen en gång på bilden, bygger karikatyren (förvrängd om ett ansikte hittas, annars bara
   * filtret) och låter kännetecknet glida till ansiktet i den bild som visas. Annars ligger det på ankaret,
   * och på en uppladdad bild ber vi spelaren dra det till ansiktet.
   */
  const autoFit = async (shot: string, startedAt: number) => {
    const [lms, box] = await Promise.all([detectFace(shot, startedAt, { search: fromFile.current }), own ? stickerBox(own) : Promise.resolve(undefined)]);
    const full = box ?? { x0: 0, y0: 0, x1: 1, y1: 1 };
    const anchor = own ? placeOnFace(own, `${own}-own`, full) : null;
    const opts = { unbounded: fromFile.current };
    const fitIn = (l: Landmark[] | null) => (anchor ? (fitToFace(anchor, l, full, undefined, opts) ?? anchor) : null);
    landmarks.current = { photo: lms, caricature: null };
    setNoFace(fromFile.current && !lms);
    autoOwn.current = { photo: fitIn(lms), caricature: anchor };
    if (lookRef.current === 'photo') moveOwn(anchor, autoOwn.current.photo);
    let c: { url: string; landmarks: Landmark[] | null } | null = null;
    try {
      c = await caricatureFromPhoto(shot, lms);
    } catch {
      c = null;
    }
    if (!c) {
      // Karikatyren gick inte att göra: visa fotot.
      lookRef.current = 'photo';
      setLook('photo');
      moveOwn(anchor, autoOwn.current.photo);
      return;
    }
    autoOwn.current = { ...autoOwn.current, caricature: fitIn(c.landmarks) };
    landmarks.current = { ...landmarks.current, caricature: c.landmarks };
    setCari(c.url);
    if (lookRef.current === 'caricature') moveOwn(anchor, autoOwn.current.caricature);
  };

  const chooseLook = (next: Look) => {
    if (next === look) return;
    moveOwn(autoOwn.current[look], autoOwn.current[next]);
    lookRef.current = next;
    setLook(next);
  };

  const takePhoto = (shot: string, file = false) => {
    const startedAt = performance.now();
    fromFile.current = file;
    landmarks.current = { photo: null, caricature: null };
    setNoFace(false);
    setCari(null);
    lookRef.current = 'caricature';
    setLook('caricature');
    autoOwn.current = { photo: null, caricature: null };
    setPhoto(shot);
    void autoFit(shot, startedAt);
  };

  const pick = async (s: StickerInfo) => {
    counter.current += 1;
    const key = `${s.id}-${counter.current}`;
    const atAnchor = await placeSticker(s, key);
    const lms = fromFile.current ? landmarks.current[lookRef.current] : null;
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

  const shown = photo && look === 'caricature' && cari ? cari : photo;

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

  const now = problem ?? (photo ? (noFace ? t.dragToFace : t.nowSelfieStickers) : status === 'failed' ? t.cameraFailed : t.nowSelfiePhoto);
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
            <div className="selfie-look" role="radiogroup" aria-label={t.lookLabel}>
              {(['photo', 'caricature'] as const).map((l) => (
                <button key={l} type="button" role="radio" aria-checked={look === l} className="nm-choice" onClick={() => chooseLook(l)}>
                  {l === 'photo' ? t.lookPhoto : t.lookCaricature}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      {photo ? <StickerTray t={t} lang={lang} own={own} onPick={(s) => void pick(s)} /> : null}
    </GameShell>
  );
}
