// Spelarens profil sparas lokalt på enheten (Victors testspel 1, P3.9) så att karaktären går att återanvända
// mellan spel: förnamn, valt kännetecken och selfie. Förifylls nästa gång och går att ändra. Bara på enheten
// (localStorage), aldrig på servern; selfien laddas upp först när spelaren själv väljer att använda den.
import { NAME_MAX, SELFIE_MAX_CHARS } from '../../net/transport';

export interface SavedProfile {
  name: string;
  sticker: string | null;
  /** Selfien som JPEG-data-URL, och kännetecknet den togs med (märket sitter i bilden). */
  selfie: string | null;
  selfieSticker: string | null;
  /** Karaktären (och därmed frisyren, 1c) som selfien togs med. */
  selfieChar: string | null;
}

const KEY = 'nm.profile';
const EMPTY: SavedProfile = { name: '', sticker: null, selfie: null, selfieSticker: null, selfieChar: null };
const STICKER_RE = /^[a-z0-9-]{1,40}$/;
const SELFIE_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

function store(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

const str = (v: unknown, ok: (s: string) => boolean): string | null => (typeof v === 'string' && ok(v) ? v : null);

/** Tolkar sparad data defensivt: allt som inte ser rätt ut ignoreras. */
export function parseProfile(raw: string | null): SavedProfile {
  if (!raw) return EMPTY;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const selfie = str(v.selfie, (s) => s.length <= SELFIE_MAX_CHARS && SELFIE_RE.test(s));
    return {
      name: str(v.name, (s) => s.trim().length > 0 && s.length <= NAME_MAX) ?? '',
      sticker: str(v.sticker, (s) => STICKER_RE.test(s)),
      selfie,
      selfieSticker: selfie ? str(v.selfieSticker, (s) => STICKER_RE.test(s)) : null,
      selfieChar: selfie ? str(v.selfieChar, (s) => STICKER_RE.test(s)) : null,
    };
  } catch {
    return EMPTY;
  }
}

export function loadProfile(): SavedProfile {
  return parseProfile(store()?.getItem(KEY) ?? null);
}

/** Sparar ändringen ovanpå det som redan finns. Fel (fullt lagringsutrymme, privat läge) ignoreras: profilen är en bekvämlighet. */
export function saveProfile(change: Partial<SavedProfile>): SavedProfile {
  const next = { ...loadProfile(), ...change };
  try {
    store()?.setItem(KEY, JSON.stringify(next));
  } catch {
    // Inget sparat; nästa spel börjar bara utan förifyllning.
  }
  return next;
}
