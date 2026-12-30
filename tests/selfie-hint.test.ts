// Selfiens NU-rad: "Märket sitter på ansiktet" bara när ett ansikte faktiskt hittades, annars uppmaningen att dra.
import { describe, expect, it } from 'vitest';
import { selfieNowText } from '../src/app/game/selfie-hint';
import { STRINGS } from '../src/i18n/strings';

const sv = STRINGS.sv;
const en = STRINGS.en;

describe('selfieNowText', () => {
  it('hittat ansikte: märket sitter på ansiktet', () => {
    expect(selfieNowText(sv, { hasPhoto: true, face: 'found', camera: 'live', problem: null })).toBe(sv.nowSelfieStickers);
    expect(sv.nowSelfieStickers).toMatch(/^Märket sitter på ansiktet/);
    expect(selfieNowText(en, { hasPhoto: true, face: 'found', camera: 'live', problem: null })).toMatch(/^The sticker is on your face/);
  });

  it('inget ansikte (ingen träff, modellen laddas inte eller stöds inte): dra märket på plats', () => {
    expect(selfieNowText(sv, { hasPhoto: true, face: 'none', camera: 'live', problem: null })).toBe('Hittade inget ansikte – dra märket på plats');
    expect(selfieNowText(en, { hasPhoto: true, face: 'none', camera: 'live', problem: null })).toBe('No face found – drag the sticker into place');
  });

  it('medan igenkänningen pågår påstås inget om ansiktet', () => {
    const text = selfieNowText(sv, { hasPhoto: true, face: 'pending', camera: 'live', problem: null });
    expect(text).toBe(sv.findingFace);
    expect(text).not.toMatch(/sitter på ansiktet/);
  });

  it('före bilden: kamerans text, och ett problem går alltid först', () => {
    expect(selfieNowText(sv, { hasPhoto: false, face: 'pending', camera: 'live', problem: null })).toBe(sv.nowSelfiePhoto);
    expect(selfieNowText(sv, { hasPhoto: false, face: 'pending', camera: 'failed', problem: null })).toBe(sv.cameraFailed);
    expect(selfieNowText(sv, { hasPhoto: true, face: 'found', camera: 'live', problem: sv.selfieTooBig })).toBe(sv.selfieTooBig);
  });
});
