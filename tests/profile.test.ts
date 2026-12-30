// Lokal profil (Victors testspel 1, P3.9): sparad data tolkas defensivt.
import { describe, expect, it } from 'vitest';
import { parseProfile } from '../src/app/game/profile';

describe('parseProfile', () => {
  it('läser en giltig profil', () => {
    const raw = JSON.stringify({ name: 'Victor', sticker: 'hog-hatt', selfie: 'data:image/jpeg;base64,AAAA', selfieSticker: 'hog-hatt' });
    expect(parseProfile(raw)).toEqual({ name: 'Victor', sticker: 'hog-hatt', selfie: 'data:image/jpeg;base64,AAAA', selfieSticker: 'hog-hatt' });
  });

  it('ignorerar trasig eller främmande data', () => {
    expect(parseProfile(null).name).toBe('');
    expect(parseProfile('{inte json').sticker).toBeNull();
    const bad = parseProfile(JSON.stringify({ name: 'x'.repeat(40), sticker: '<script>', selfie: 'javascript:alert(1)', selfieSticker: 'pipa' }));
    expect(bad).toEqual({ name: '', sticker: null, selfie: null, selfieSticker: null });
  });
});
