// Karaktärsselfien: kameran (getUserMedia) med en huvudram där rollens frisyr och kännetecken redan sitter på
// plats, eller filval med capture som reserv. Lager: foto → frisyr → kännetecken (hattar vilar på frisyren). Efter bilden: det riktiga fotot i stort format, kännetecknet glider till
// ansiktet (lokal igenkänning), sedan dra och nyp för finjustering och extra märken. Hittas inget ansikte ligger
// märket kvar på ankaret i ramen och NU-raden ber spelaren dra det på plats.
// Tryck: Gör selfien, Ta bilden, Klar.
import { useEffect, useRef, useState } from 'react';
import { propSticker } from '../../engine/world';
import { hairAnchors, hairId, isHairId } from '../../theme/hair';
import type { StickerInfo } from '../../theme/stickers';
import { FaceFrame } from './FaceFrame';
import { fitToFace, type Landmark } from './face-fit';
import { detectFace, preloadFaceLandmarker } from './face-landmarks';
import { GameShell } from './GameShell';
import { crownOf, hairOnFace, hairOnOval } from './hair-fit';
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

type Crown = { x: number; y: number } | undefined;

/** Kännetecken hamnar i huvudramen (hattar på frisyrens hjässa); extrana (utan ankare) på stilguidens ankarpunkt. */
async function placeSticker(s: StickerInfo, key: string, crown: Crown): Promise<Placed> {
  return placeOnFace(s.id, key, await stickerBox(s.id), undefined, { crown }) ?? placeAtAnchor(s, key);
}

export function SelfieEditor({ onDone }: SelfieEditorProps) {
  const { t, lang, idx, role, me, snap, transport, session, act, busy } = useGame();
  const [photo, setPhoto] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [gliding, setGliding] = useState<readonly string[]>([]);
  const [face, setFace] = useState<FaceState>('pending');
  // Landmärkena i fotot, för märken som läggs till ur märkesraden.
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
  // Punkt 9: rekvisita som är någon annans kännetecken i det här spelet är reserverad och går inte att välja.
  const reserved = new Set(snap.players.filter((p) => p.id !== me.id && p.sticker && p.sticker !== own).map((p) => p.sticker as string));
  // Frisyren nycklas efter karaktärens id (Vizors hair/<characterId>.png); platshållare när bilden saknas.
  const charId = c?.id;
  const anchors = charId ? hairAnchors(charId) : undefined;
  const hairAt = (lms: readonly Landmark[] | null, unbounded: boolean): Placed | null =>
    charId && anchors ? (hairOnFace(charId, anchors, lms, undefined, { unbounded }) ?? hairOnOval(charId, anchors)) : null;
  const crownFor = (hair: Placed | null | undefined): Crown => (hair && anchors ? crownOf(hair, anchors) : undefined);

  // Frisyren och kännetecknet ligger i ramen redan i kameravyn, så de aldrig behöver läggas på från början.
  useEffect(() => {
    let alive = true;
    const hair = charId && anchors ? hairOnOval(charId, anchors) : null;
    const add = (p: Placed) => setPlaced((list) => (list.some((x) => x.key === p.key) ? list : [p, ...list]));
    if (hair) add(hair);
    if (own) {
      void stickerBox(own).then((box) => {
        const p = placeOnFace(own, `${own}-own`, box, undefined, { crown: crownFor(hair) });
        if (!alive || !p) return;
        add(p);
        setSelected((cur) => cur ?? p.key);
      });
    }
    return () => {
      alive = false;
    };
    // Placeras en gång per roll; hjälparna ovan beror bara på charId.
  }, [own, charId]);

  // Ansiktsigenkänningen förladdas medan kameran startar (egen chunk, lazy).
  useEffect(() => {
    if (photo === null) void preloadFaceLandmarker();
  }, [photo]);

  const glide = (key: string) => {
    setGliding((keys) => [...keys, key]);
    window.setTimeout(() => setGliding((keys) => keys.filter((k) => k !== key)), 300);
  };

  /** Flyttar märket till läget `to` om det fortfarande ligger där det lades automatiskt (`from`). */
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
    const hairHome = charId && anchors ? hairOnOval(charId, anchors) : null;
    const hairFit = hairAt(lms, fromFile.current);
    const anchor = own ? placeOnFace(own, `${own}-own`, full, undefined, { crown: crownFor(hairHome) }) : null;
    if (ticket !== shotTicket.current) return;
    landmarks.current = lms;
    setFace(lms ? 'found' : 'none');
    moveOwn(hairHome, hairFit);
    if (anchor) moveOwn(anchor, fitToFace(anchor, lms, full, undefined, { unbounded: fromFile.current, crown: crownFor(hairFit) }) ?? anchor);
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
    const crown = crownFor(placed.find((p) => isHairId(p.id)));
    const atAnchor = await placeSticker(s, key, crown);
    // Märken ur raden följer också ansiktet (kamerabild: högst MAX_SHIFT från ramen, som kännetecknet).
    const lms = landmarks.current;
    const p = lms ? (fitToFace(atAnchor, lms, (await stickerBox(s.id)) ?? { x0: 0, y0: 0, x1: 1, y1: 1 }, undefined, { unbounded: fromFile.current, crown }) ?? atAnchor) : atAnchor;
    setPlaced((list) => [...list, p]);
    setSelected(p.key);
    setFresh(p.key);
    // Visa scenen med det nya märket; scroll-margin-top i CSS håller den under NU-raden.
    requestAnimationFrame(() => document.querySelector('.selfie-stage')?.scrollIntoView({ block: 'nearest' }));
  };

  /** Lägger tillbaka en borttagen frisyr: på ansiktet om det hittades, annars i ramen. */
  const pickHair = () => {
    const p = hairAt(landmarks.current, fromFile.current);
    if (!p) return;
    setPlaced((list) => [p, ...list.filter((x) => x.key !== p.key)]);
    setSelected(p.key);
    setFresh(p.key);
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
      saveProfile({ selfie: data, selfieSticker: me.sticker, selfieChar: charId ?? null });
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
      // Hoppa över finns bara i kameravyn (V8), så att ett feltryck bredvid Ta om inte slänger bilden.
      secondary={[
        photo ? { label: t.retake, onClick: () => setPhoto(null) } : status !== 'failed' ? { label: t.choosePhoto, onClick: () => fileRef.current?.click() } : null,
        photo ? null : { label: t.skipSelfie, onClick: () => void skip(), disabled: busy },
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
          <StickerTray
            t={t}
            lang={lang}
            own={own}
            reserved={reserved}
            onPick={(s) => (reserved.has(s.id) ? undefined : void pick(s))}
            hair={charId && !placed.some((p) => isHairId(p.id)) ? hairId(charId) : null}
            onPickHair={pickHair}
            hasSelection={Boolean(selected && placed.some((p) => p.key === selected))}
            adjust={{
              smaller: () => editSelected((p) => scaleBy(p, 1 / SCALE_STEP)),
              bigger: () => editSelected((p) => scaleBy(p, SCALE_STEP)),
              rotateLeft: () => editSelected((p) => rotateBy(p, -ROTATE_STEP)),
              rotateRight: () => editSelected((p) => rotateBy(p, ROTATE_STEP)),
              remove: () => {
                setPlaced(placed.filter((p) => p.key !== selected));
                setSelected(null);
              },
            }}
          />
        ) : null}
      </div>
    </GameShell>
  );
}
