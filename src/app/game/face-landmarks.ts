// Lokal ansiktsigenkänning för selfien: MediaPipe Face Landmarker (wasm + modell under public/mediapipe/,
// ingen uppladdning, ingen CDN). Modulen laddas lazy (egen chunk) när kameran startar och körs EN gång på
// den tagna bilden. Allt som går fel ger null, så att märket ligger kvar på sitt ankare.
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import type { Landmark } from './face-fit';

/** Tar igenkänningen längre än så från bilden togs används ankarläget. */
export const FACE_TIMEOUT_MS = 1500;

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
export async function detectFace(src: string, startedAt: number, limitMs = FACE_TIMEOUT_MS): Promise<Landmark[] | null> {
  const left = () => Math.max(0, limitMs - (performance.now() - startedAt));
  const run = async (): Promise<Landmark[] | null> => {
    const lm = await preloadFaceLandmarker();
    if (!lm) return null;
    const img = new Image();
    img.src = src;
    await img.decode();
    const res = lm.detect(img);
    const face = res.faceLandmarks[0];
    return face ? face.map((p) => ({ x: p.x, y: p.y })) : null;
  };
  try {
    return await Promise.race([run(), timeout(left())]);
  } catch {
    return null;
  }
}
