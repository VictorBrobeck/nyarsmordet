// Grönkant på frisyrerna (1c): Vizors bilder är frilagda från grön bakgrund, och på mörka frisyrer kan en svag
// grön rand ligga kvar i kanten. Efter nedskalningen gör sync:design här, utan beroenden (node:zlib):
// - 1 px alpha-erodering: en grönstickig pixel som gränsar till genomskinligt blir genomskinlig,
// - despill: kvarvarande halvgenomskinliga grönstickiga pixlar får grönt = max(rött, blått).
// Bara PNG med 8 bitar RGBA utan interlace (sips och ImageMagick ger det); annat lämnas orört.
import { deflateSync, inflateSync } from 'node:zlib';

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
/** Grönt så här mycket över både rött och blått räknas som grönstick. */
export const GREEN_MARGIN = 25;

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** { width, height, data } (RGBA, ny buffert), eller null om formatet inte stöds. */
export function decodeRgba(png) {
  if (!png.subarray(0, 8).equals(SIG)) return null;
  let width = 0;
  let height = 0;
  const idat = [];
  for (let at = 8; at < png.length; ) {
    const len = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const [depth, color, , , interlace] = body.subarray(8, 13);
      if (depth !== 8 || color !== 6 || interlace !== 0) return null;
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (!width || !height) return null;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? data[row + i - 4] : 0;
      const b = y > 0 ? data[row - stride + i] : 0;
      const c = i >= 4 && y > 0 ? data[row - stride + i - 4] : 0;
      const x = raw[src + i];
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c);
      data[row + i] = v & 0xff;
    }
  }
  return { width, height, data };
}

function chunk(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

/** RGBA → PNG (Paeth-filter på varje rad). */
export function encodeRgba({ width, height, data }) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    const dst = y * (stride + 1);
    raw[dst] = 4;
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? data[row + i - 4] : 0;
      const b = y > 0 ? data[row - stride + i] : 0;
      const c = i >= 4 && y > 0 ? data[row - stride + i - 4] : 0;
      raw[dst + 1 + i] = (data[row + i] - paeth(a, b, c)) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** Ny bild utan grönkant; räknar eroderade och avfärgade pixlar. */
export function defringe({ width, height, data }) {
  const out = Buffer.from(data);
  const alpha = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : data[(y * width + x) * 4 + 3]);
  const greenish = (i) => data[i + 1] > data[i] + GREEN_MARGIN && data[i + 1] > data[i + 2] + GREEN_MARGIN;
  let eroded = 0;
  let despilled = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] === 0 || !greenish(i)) continue;
      if (alpha(x - 1, y) === 0 || alpha(x + 1, y) === 0 || alpha(x, y - 1) === 0 || alpha(x, y + 1) === 0) {
        out[i + 3] = 0;
        eroded++;
      } else if (data[i + 3] < 255) {
        out[i + 1] = Math.max(data[i], data[i + 2]);
        despilled++;
      }
    }
  }
  return { image: { width, height, data: out }, eroded, despilled };
}

/** PNG in, PNG ut utan grönkant, eller null om formatet inte stöds. */
export function defringePng(png) {
  const img = decodeRgba(png);
  if (!img) return null;
  const { image, eroded, despilled } = defringe(img);
  return { png: encodeRgba(image), eroded, despilled };
}
