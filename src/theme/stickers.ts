// Klistermärken läses från manifestet som `npm run sync:design` genererar ur design/stickers-png/*.png
// (SVG-reserv), design/stickers-png/extra/ och tokens.css. Inga id:n eller färger är hårdkodade här.
//
// Två sorter: `traits` är de 16 karaktärskännetecknen (ett per spelare); `extras` är valfri dekor i selfien
// och får ALDRIG användas som någons kännetecken (generatorn och valideringen ser bara traits).
import { HAIR_PLACEHOLDER_FILE, hairFile, isHairId } from './hair';
import manifest from './stickers.manifest.json';

export interface StickerInfo {
  id: string;
  /** Relativ sökväg under public/, t.ex. "stickers/hog-hatt.png". */
  file: string;
  /** Reservfil (SVG) om PNG:n inte kan laddas. */
  fallback?: string;
  /** CSS-variabeln med signaturfärgen, t.ex. "--kt-hog-hatt". */
  color: string;
  colorValue: string | null;
  label: { sv: string; en: string } | null;
  category: string;
  /** Ankarpunkt som andel av selfiens bredd/höjd (stilguidens tabell). */
  anchor: { x: number; y: number };
  /** Standardbredd i procent av selfiens bredd. */
  widthPct: number;
}

interface Manifest {
  traits: StickerInfo[];
  extras: StickerInfo[];
}

const data = manifest as Manifest;

/** De 16 karaktärskännetecknen i stilguidens ordning. */
export const TRAIT_STICKERS: readonly StickerInfo[] = data.traits;
/** Extra-dekor, aldrig kännetecken. */
export const EXTRA_STICKERS: readonly StickerInfo[] = data.extras;

const byId = new Map([...TRAIT_STICKERS, ...EXTRA_STICKERS].map((s) => [s.id, s]));

export function sticker(id: string): StickerInfo | undefined {
  return byId.get(id);
}

export function isTraitSticker(id: string): boolean {
  return TRAIT_STICKERS.some((s) => s.id === id);
}

/** URL under appens base (roten på newyear.brobeck.it). Frisyrlagret ("hair/<characterId>") har egna filer, se hair.ts. */
export function stickerUrl(id: string): string {
  if (isHairId(id)) return `${import.meta.env.BASE_URL}${hairFile(id)}`;
  return `${import.meta.env.BASE_URL}${byId.get(id)?.file ?? `stickers/${id}.png`}`;
}

export function stickerFallbackUrl(id: string): string | null {
  const f = isHairId(id) ? HAIR_PLACEHOLDER_FILE : byId.get(id)?.fallback;
  return f ? `${import.meta.env.BASE_URL}${f}` : null;
}

/** Signaturfärgen som CSS-värde. Används bara som markering, aldrig på klickbart. */
export function stickerColor(id: string): string {
  const s = byId.get(id);
  return s?.colorValue ? `var(${s.color}, ${s.colorValue})` : 'var(--nm-text-muted)';
}

/** Märkesraden i selfien: rollens eget kännetecken först, sedan övriga kännetecken, sist extrana. */
export function selfieOrder(ownSticker: string | undefined): StickerInfo[] {
  const own = ownSticker ? TRAIT_STICKERS.find((s) => s.id === ownSticker) : undefined;
  const rest = TRAIT_STICKERS.filter((s) => s.id !== own?.id);
  return [...(own ? [own] : []), ...rest, ...EXTRA_STICKERS];
}
