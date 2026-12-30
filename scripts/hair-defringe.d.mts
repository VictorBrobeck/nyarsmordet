// Typer för hair-defringe.mjs (sync:design är ren JS; testerna i tests/hair-defringe.test.ts är TS).
export interface RgbaImage {
  width: number;
  height: number;
  data: Buffer;
}
export const GREEN_MARGIN: number;
export function decodeRgba(png: Buffer): RgbaImage | null;
export function encodeRgba(image: RgbaImage): Buffer;
export function defringe(image: RgbaImage): { image: RgbaImage; eroded: number; despilled: number };
export function defringePng(png: Buffer): { png: Buffer; eroded: number; despilled: number } | null;
