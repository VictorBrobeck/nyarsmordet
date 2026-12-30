// Lokal ansiktsigenkänning för selfien: MediaPipe Face Landmarker (wasm + modell under public/mediapipe/,
// ingen uppladdning, ingen CDN). Modulen laddas lazy (egen chunk) när kameran startar och körs EN gång på
// den tagna bilden. Allt som går fel ger null, så att märket ligger kvar på sitt ankare.
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import type { Landmark } from './face-fit';

/** Tar igenkänningen längre än så från bilden togs används ankarläget. */
export const FACE_TIMEOUT_MS = 1500;

/** Uppladdad bild: sökningen i utsnitt får ta längre tid (allt sker lokalt). */
export const FACE_SEARCH_TIMEOUT_MS = 4000;

/** Ett utsnitt av bilden i andelar av bredd/höjd (samma bildformat som hela bilden). */
export interface Crop {
  x0: number;
  y0: number;
  size: number;
}

/**
 * Utsnitt att söka i när hela bilden inte ger något ansikte (överkroppsbild: litet ansikte högt upp).
 * Detektorn ser bara ansikten som fyller en rimlig del av bilden, så vi zoomar in, övre mitten först.
 */
export const SEARCH_CROPS: readonly Crop[] = [
  { x0: 0.2, y0: 0, size: 0.6 },
  { x0: 0.25, y0: 0, size: 0.5 },
  { x0: 0, y0: 0, size: 0.5 },
  { x0: 0.5, y0: 0, size: 0.5 },
  { x0: 0.25, y0: 0.2, size: 0.5 },
  { x0: 0.3, y0: 0, size: 0.4 },
  { x0: 0.3, y0: 0.15, size: 0.4 },
];

/** Landmärken i ett utsnitt tillbaka till hela bildens normaliserade koordinater. */
export function fromCrop(lms: readonly Landmark[], c: Crop): Landmark[] {
  return lms.map((p) => ({ x: c.x0 + p.x * c.size, y: c.y0 + p.y * c.size }));
}

export interface DetectOptions {
  limitMs?: number;
  /** Sök även i inzoomade utsnitt om hela bilden inte ger något ansikte (uppladdad bild). */
  search?: boolean;
}

let loading: Promise<FaceLandmarker | null> | null = null;

/** Börjar ladda modulen, wasm och modellen (anropas när kameran startar). */
export function preloadFaceLandmarker(): Promise<FaceLandmarker | null> {
  if (!loading) {
    const base = `${import.meta.env.BASE_URL}mediapipe`;
    loading = import('@mediapipe/tasks-vision')
      .then(async ({ FaceLandmarker, FilesetResolver }) => {
        const files = await FilesetResolver.forVisionTasks(base);
        return FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: `${base}/face_landmarker.task`, delegate: 'CPU' },
          runningMode: 'IMAGE',
          numFaces: 1,
        });
      })
      .catch(() => null);
  }
  return loading;
}

const timeout = (ms: number) => new Promise<null>((resolve) => window.setTimeout(() => resolve(null), ms));

/** Landmärken för ansiktet i bilden (normaliserade), eller null om inget ansikte hittas i tid. */
export async function detectFace(src: string, startedAt: number, opts: DetectOptions = {}): Promise<Landmark[] | null> {
  const limitMs = opts.limitMs ?? (opts.search ? FACE_SEARCH_TIMEOUT_MS : FACE_TIMEOUT_MS);
  const left = () => Math.max(0, limitMs - (performance.now() - startedAt));
  const run = async (): Promise<Landmark[] | null> => {
    const lm = await preloadFaceLandmarker();
    if (!lm) return null;
    const img = new Image();
    img.src = src;
    await img.decode();
    const first = lm.detect(img).faceLandmarks[0];
    if (first) return first.map((p) => ({ x: p.x, y: p.y }));
    if (!opts.search) return null;
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    for (const crop of SEARCH_CROPS) {
      if (left() <= 0) return null;
      const sw = img.naturalWidth * crop.size;
      const sh = img.naturalHeight * crop.size;
      // Uppskalat så att detektorn får samma upplösning som för hela bilden.
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      ctx.drawImage(img, crop.x0 * img.naturalWidth, crop.y0 * img.naturalHeight, sw, sh, 0, 0, c.width, c.height);
      const face = lm.detect(c).faceLandmarks[0];
      if (face) return fromCrop(face, crop);
    }
    return null;
  };
  try {
    return await Promise.race([run(), timeout(left())]);
  } catch {
    return null;
  }
}
