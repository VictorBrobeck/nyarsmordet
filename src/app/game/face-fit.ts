// Autojustering av kännetecknet efter ansiktet i den tagna bilden (MediaPipe Face Landmarker, se
// face-landmarks.ts). Rena funktioner: landmärken in, nytt läge ut (tests/face-fit.test.ts).
// Kamerabild: flyttar märket mer än 25 % av ramens bredd, eller saknas ansiktet, ligger det kvar på ankaret.
// Uppladdad bild (`unbounded`): ansiktet kan ligga var som helst, så märket följer landmärkena utan gräns.
import { FACE_OVAL, solveContent, stickerAnchors, toPlaced, type ContentBox, type ContentTarget } from './sticker-anchors';
import { SELFIE_ASPECT, type Placed } from './selfie-geometry';

/** Normaliserade landmärken (0–1 av bildens bredd/höjd), samma spegelvända bild som förhandsvisningen. */
export interface Landmark {
  x: number;
  y: number;
}

/** MediaPipes ansiktsnät (478 punkter med iris). */
export const LM = {
  irisA: 468,
  irisB: 473,
  noseBottom: 2,
  upperLip: 0,
  innerLipTop: 13,
  innerLipBottom: 14,
  mouthA: 61,
  mouthB: 291,
  chin: 152,
  forehead: 10,
  cheekA: 234,
  cheekB: 454,
} as const;

/** Längsta tillåtna flytt från ankaret, i andelar av ramens bredd W. */
export const MAX_SHIFT = 0.25;

type FitKind = 'eyes' | 'moustache' | 'lips' | 'mouthCorner' | 'hat' | 'chin' | 'beside';

/** Vilken mätning varje kännetecken följer; `dy` flyttar innehållets mitt nedåt i andelar av dess bredd. */
const FIT: Readonly<Record<string, { kind: FitKind; dy?: number }>> = {
  djavulsglasogon: { kind: 'eyes' },
  'partyglasogon-randiga': { kind: 'eyes' },
  fjadermask: { kind: 'eyes' },
  // Glasen sitter ovanför innehållets mitt (glas vid 0,42 H, mitt vid 0,50 H, bredd 0,95 W).
  'glasogon-bryn-mustasch': { kind: 'eyes', dy: (0.08 * FACE_OVAL.heightRatio) / 0.95 },
  mustasch: { kind: 'moustache' },
  'lappar-tander': { kind: 'lips' },
  'lappar-glans': { kind: 'lips' },
  'lappar-rod': { kind: 'lips' },
  cigarr: { kind: 'mouthCorner' },
  pipa: { kind: 'mouthCorner' },
  'hog-hatt': { kind: 'hat' },
  'partyhatt-fjader': { kind: 'hat' },
  'prickig-fluga': { kind: 'chin' },
  filmklappa: { kind: 'beside' },
  'skylt-not-drunk': { kind: 'beside' },
  'skylt-drama-queen': { kind: 'beside' },
};

interface P {
  x: number;
  y: number;
}

/** Minsta antal landmärken (irisen börjar på 468). */
const MIN_LANDMARKS = 474;

/** Minsta luft mellan hattens topp och bildens överkant, i andelar av bildens bredd. */
const HAT_TOP_MARGIN = 0.01;

export interface FitOptions {
  /** Ingen gräns för flytten (uppladdad bild, där ansiktet inte ligger i ramen). */
  unbounded?: boolean;
}

/** Krymper en hatt (underkanten fast) tills toppen ryms i bilden, i stället för att den klipps. */
function fitHatInView(t: ContentTarget, box: ContentBox): { t: ContentTarget; r: ReturnType<typeof solveContent> } {
  let target = t;
  let r = solveContent(target, box);
  // Två varv räcker även med lätt vridning (skalningen är linjär runt underkanten).
  for (let i = 0; i < 2 && r.bounds.y0 < HAT_TOP_MARGIN; i++) {
    const room = Math.max(0.05, target.ty - HAT_TOP_MARGIN);
    target = { ...target, width: target.width * (room / (target.ty - r.bounds.y0)) };
    r = solveContent(target, box);
  }
  return { t: target, r };
}

/**
 * Nytt läge för märket `current` (som ligger på sitt ankare) efter ansiktet, eller null om det ska ligga kvar.
 * `aspect` = bildens höjd/bredd.
 */
export function fitToFace(current: Placed, lms: readonly Landmark[] | null, box: ContentBox, aspect = SELFIE_ASPECT, opts: FitOptions = {}): Placed | null {
  const fit = FIT[current.id];
  const anchor = stickerAnchors[current.id];
  if (!fit || !anchor || !lms || lms.length < MIN_LANDMARKS) return null;
  // Allt i vybredder: x och y i andelar av bildens bredd (höjden = aspect).
  const at = (i: number): P => {
    const l = lms[i] as Landmark;
    return { x: l.x, y: l.y * aspect };
  };
  const mid = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const dist = (a: P, b: P) => Math.hypot(b.x - a.x, b.y - a.y);
  const [eyeL, eyeR] = [at(LM.irisA), at(LM.irisB)].sort((a, b) => a.x - b.x) as [P, P];
  const eyes = dist(eyeL, eyeR);
  const angle = (Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x) * 180) / Math.PI;
  const faceW = dist(at(LM.cheekA), at(LM.cheekB));
  const [mouthL, mouthR] = [at(LM.mouthA), at(LM.mouthB)].sort((a, b) => a.x - b.x) as [P, P];
  const mouthW = dist(mouthL, mouthR);
  if (eyes <= 0 || faceW <= 0) return null;
  // Ankarets bredd är i andelar av ramens bredd W; här i andelar av ansiktets bredd.
  const byFace = anchor.width * faceW;
  const rot = angle + (anchor.rot ?? 0);
  const base = { ref: anchor.ref, grip: anchor.grip, flip: anchor.flip };

  let t: ContentTarget;
  switch (fit.kind) {
    case 'eyes': {
      const c = mid(eyeL, eyeR);
      const w = 2.2 * eyes;
      const dy = (fit.dy ?? 0) * w;
      const rad = (angle * Math.PI) / 180;
      t = { ...base, ref: 'center', tx: c.x - Math.sin(rad) * dy, ty: c.y + Math.cos(rad) * dy, width: w, rot: angle };
      break;
    }
    case 'moustache': {
      // Mitten 60 % av vägen från näsbotten mot överläppen, så att munnen syns.
      const nb = at(LM.noseBottom);
      const ul = at(LM.upperLip);
      t = { ...base, ref: 'center', tx: nb.x + 0.6 * (ul.x - nb.x), ty: nb.y + 0.6 * (ul.y - nb.y), width: byFace, rot: angle };
      break;
    }
    case 'lips': {
      const c = mid(at(LM.innerLipTop), at(LM.innerLipBottom));
      t = { ...base, ref: 'center', tx: c.x, ty: c.y, width: 1.3 * mouthW, rot: angle };
      break;
    }
    case 'mouthCorner':
      // Greppunkten (munstycket) på högra mungipan i bilden (som spelaren ser den), utan förskjutning.
      t = { ...base, tx: mouthR.x, ty: mouthR.y, width: byFace, rot };
      break;
    case 'hat': {
      const f = at(LM.forehead);
      // Underkanten strax ovanför pannan; krymps om toppen annars hamnar ovanför bilden.
      t = { ...base, ref: 'bottom', tx: f.x, ty: f.y - 0.02 * faceW, width: 1.0 * faceW, rot };
      break;
    }
    case 'chin': {
      const ch = at(LM.chin);
      t = { ...base, ref: 'center', tx: ch.x, ty: ch.y + 0.12 * faceW, width: byFace, rot: angle };
      break;
    }
    case 'beside': {
      // Skyltarna ligger kvar bredvid ansiktet; bara storleken följer ansiktets bredd. På en uppladdad bild
      // flyttas de med ansiktet: samma läge mot ansiktets mitt som mot ovalens mitt, skalat.
      const scale = faceW / FACE_OVAL.widthPct;
      const keep = { rot: current.rot, flip: current.flip };
      if (!opts.unbounded) return toPlaced(current.id, current.key, keep, { cx: current.x, cy: current.y * aspect, side: current.w * scale }, aspect);
      const c = mid(at(LM.forehead), at(LM.chin));
      const cx = c.x + (current.x - 0.5) * scale;
      const cy = c.y + (current.y - FACE_OVAL.centerYPct) * aspect * scale;
      return toPlaced(current.id, current.key, keep, { cx, cy, side: current.w * scale }, aspect);
    }
  }
  const solved = fit.kind === 'hat' ? fitHatInView(t, box) : { t, r: solveContent(t, box) };
  const shift = Math.hypot(solved.r.cx - current.x, solved.r.cy - current.y * aspect);
  if (!opts.unbounded && shift > MAX_SHIFT * FACE_OVAL.widthPct) return null;
  return toPlaced(current.id, current.key, solved.t, solved.r, aspect);
}
