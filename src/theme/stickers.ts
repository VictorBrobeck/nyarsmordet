// Klistermärken läses från manifestet som `npm run sync:design` genererar ur design/stickers/*.svg och
// tokens.css. Inga id:n eller färger är hårdkodade här: byter Vizor ut ett märke räcker det att synka om.
import manifest from './stickers.manifest.json';

export interface StickerInfo {
  id: string;
  /** Relativ sökväg under public/, t.ex. "stickers/hog-hatt.svg". */
  file: string;
  /** CSS-variabeln med signaturfärgen, t.ex. "--kt-hog-hatt". */
  colorVar: string;
  color: string | null;
  label: { sv: string; en: string } | null;
  category: string;
  /** Ankarpunkt som andel av selfiens bredd/höjd (stilguidens tabell). */
  anchor: { x: number; y: number };
  /** Standardbredd i procent av selfiens bredd. */
  widthPct: number;
}

export const STICKERS: readonly StickerInfo[] = manifest as StickerInfo[];

const byId = new Map(STICKERS.map((s) => [s.id, s]));

export function sticker(id: string): StickerInfo | undefined {
  return byId.get(id);
}

/** URL som fungerar med relativ base (GitHub Pages, Capacitor). */
export function stickerUrl(id: string): string {
  return `${import.meta.env.BASE_URL}${byId.get(id)?.file ?? `stickers/${id}.svg`}`;
}

/** Signaturfärgen som CSS-värde. Används bara som markering, aldrig på klickbart. */
export function stickerColor(id: string): string {
  const s = byId.get(id);
  return s?.color ? `var(${s.colorVar}, ${s.color})` : 'var(--nm-text-muted)';
}

/** Märkesraden i selfien: rollens eget kännetecken först, sedan resten i manifestets ordning. */
export function selfieOrder(ownSticker: string | undefined): StickerInfo[] {
  const own = ownSticker ? byId.get(ownSticker) : undefined;
  return own ? [own, ...STICKERS.filter((s) => s.id !== own.id)] : [...STICKERS];
}
