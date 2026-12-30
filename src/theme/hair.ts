// Frisyr-/peruklagret i selfien (1c). Vizors bilder nycklas efter karaktärens id i världen:
// design/hair/<characterId>.png + design/hair/anchors.json, som `npm run sync:design` lägger i public/hair/ och
// src/theme/hair.manifest.json. Saknas en bild används platshållaren public/hair/placeholder.svg med
// standardankarna nedan. Offren har ingen frisyr (de spelas inte).
import manifest from './hair.manifest.json';

/** En punkt i andelar av frisyrbildens sida (bilderna är kvadratiska). */
export interface HairPoint {
  x: number;
  y: number;
}

/** Ankarformatet i anchors.json (stilguiden §11). */
export interface HairAnchors {
  /** Hårfästets mitt, där pannan börjar. */
  forehead: HairPoint;
  /** Hjässans topp, frisyrens överkant. Hattar vilar här. */
  crown: HairPoint;
  /** Ansiktsöppningens bredd vid tinningarna, i andelar av bildens sida. */
  faceWidth: number;
}

export interface HairInfo extends HairAnchors {
  /** Relativ sökväg under public/, t.ex. "hair/baron-fredrik.png". */
  file: string;
  style: { sv: string; en: string } | null;
  color: { sv: string; en: string } | null;
}

/** Platshållarens ankare (ritad efter dem) och standardankarna när anchors.json saknar en karaktär. */
export const DEFAULT_HAIR_ANCHORS: HairAnchors = { forehead: { x: 0.5, y: 0.42 }, crown: { x: 0.5, y: 0.08 }, faceWidth: 0.45 };
export const HAIR_PLACEHOLDER_FILE = 'hair/placeholder.svg';

const HAIR_PREFIX = 'hair/';
const data = manifest as Record<string, HairInfo>;

/** Märkes-id för frisyren i selfiens lager: "hair/<characterId>". */
export function hairId(charId: string): string {
  return `${HAIR_PREFIX}${charId}`;
}

export function isHairId(id: string): boolean {
  return id.startsWith(HAIR_PREFIX);
}

export function hairCharId(id: string): string {
  return id.slice(HAIR_PREFIX.length);
}

/** Vizors frisyr för karaktären, eller undefined (då används platshållaren). */
export function hairInfo(charId: string): HairInfo | undefined {
  return Object.hasOwn(data, charId) ? data[charId] : undefined;
}

export function hairAnchors(charId: string): HairAnchors {
  return hairInfo(charId) ?? DEFAULT_HAIR_ANCHORS;
}

/** Relativ fil under public/ för frisyrlagret "hair/<characterId>". */
export function hairFile(id: string): string {
  return hairInfo(hairCharId(id))?.file ?? HAIR_PLACEHOLDER_FILE;
}

/** Ritordningen i selfien: foto → frisyr → kännetecken (hattar ovanpå frisyren). Ny lista, stabil ordning. */
export function hairFirst<T extends { id: string }>(list: readonly T[]): T[] {
  return [...list.filter((p) => isHairId(p.id)), ...list.filter((p) => !isHairId(p.id))];
}
