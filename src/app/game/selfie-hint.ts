// Selfiens NU-rad. "Märket sitter på ansiktet" bara när igenkänningen faktiskt hittade ett ansikte; utan träff,
// utan modell eller utan stöd (ingen wasm-SIMD) ber vi spelaren dra märket på plats.
import type { Strings } from '../../i18n/strings';
import type { CameraStatus } from './useCamera';

/** Igenkänningen på den tagna bilden: pågår, hittade ett ansikte, eller gav inget (av vilket skäl som helst). */
export type FaceState = 'pending' | 'found' | 'none';

export interface SelfieHintState {
  hasPhoto: boolean;
  face: FaceState;
  camera: CameraStatus;
  problem: string | null;
}

export function selfieNowText(t: Strings, s: SelfieHintState): string {
  if (s.problem) return s.problem;
  if (!s.hasPhoto) return s.camera === 'failed' ? t.cameraFailed : t.nowSelfiePhoto;
  if (s.face === 'found') return t.nowSelfieStickers;
  return s.face === 'none' ? t.dragToFace : t.findingFace;
}
