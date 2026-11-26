// @ts-check

import { crc32 } from 'node:zlib';

const SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const GREYSCALE = 0;
const INDEXED = 3;

/** @typedef {{ red: number; green: number; blue: number; alpha: number }} PaletteEntry */

/**
 * Recolours an 8-bit greyscale PNG through a 256-entry palette: every grey level becomes the
 * palette entry of the same index, with its alpha. The image data is reused byte for byte (an
 * 8-bit indexed row has the same layout and filters as an 8-bit greyscale row), so the output
 * needs no compression and is identical on every runtime. Ancillary chunks are dropped.
 *
 * @param {Uint8Array} png a non-interlaced 8-bit greyscale PNG
 * @param {ReadonlyArray<PaletteEntry>} palette one entry per grey level, channels 0-255
 * @returns {Uint8Array}
 */
export function recolourGreyscalePng(png, palette) {
  if (palette.length !== 256) {
    throw new Error(`A greyscale palette needs 256 entries, not ${palette.length}.`);
  }
  const chunks = readChunks(png);
  const header = chunks[0];
  if (header?.type !== 'IHDR' || header.data.length !== 13) {
    throw new Error('PNG must start with a 13-byte IHDR chunk.');
  }
  const [bitDepth, colourType, , , interlace] = header.data.subarray(8);
  if (bitDepth !== 8 || colourType !== GREYSCALE || interlace !== 0) {
    throw new Error(
      `PNG must be 8-bit greyscale without interlace (bit depth ${bitDepth}, colour type ${colourType}, interlace ${interlace}).`
    );
  }
  const imageData = chunks.filter(({ type }) => type === 'IDAT').map(({ data }) => data);
  if (imageData.length === 0) throw new Error('PNG has no IDAT chunk.');

  const indexedHeader = Uint8Array.from(header.data);
  indexedHeader[9] = INDEXED;
  const colours = new Uint8Array(palette.length * 3);
  const alphas = new Uint8Array(palette.length);
  palette.forEach(({ red, green, blue, alpha }, index) => {
    colours.set([red, green, blue].map(requireByte), index * 3);
    alphas[index] = requireByte(alpha);
  });

  return concat([
    SIGNATURE,
    chunk('IHDR', indexedHeader),
    chunk('PLTE', colours),
    chunk('tRNS', alphas),
    chunk('IDAT', concat(imageData)),
    chunk('IEND', new Uint8Array()),
  ]);
}

/**
 * @param {Uint8Array} png
 * @returns {{ type: string; data: Uint8Array }[]}
 */
function readChunks(png) {
  if (!SIGNATURE.every((byte, index) => png[index] === byte)) {
    throw new Error('Not a PNG file.');
  }
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const chunks = [];
  for (let offset = SIGNATURE.length; offset < png.length; ) {
    if (offset + 12 > png.length) throw new Error('PNG ends inside a chunk header.');
    const length = view.getUint32(offset);
    const end = offset + 12 + length;
    if (end > png.length) throw new Error('PNG ends inside a chunk.');
    const typeAndData = png.subarray(offset + 4, offset + 8 + length);
    if (crc32(typeAndData) !== view.getUint32(offset + 8 + length)) {
      throw new Error('PNG chunk CRC mismatch.');
    }
    const type = String.fromCharCode(...typeAndData.subarray(0, 4));
    chunks.push({ type, data: typeAndData.subarray(4) });
    offset = end;
    if (type === 'IEND') break;
  }
  return chunks;
}

/**
 * @param {string} type
 * @param {Uint8Array} data
 * @returns {Uint8Array}
 */
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(
    [...type].map((character) => character.charCodeAt(0)),
    4
  );
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/**
 * @param {Uint8Array[]} parts
 * @returns {Uint8Array}
 */
function concat(parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/**
 * @param {number} value
 * @returns {number}
 */
function requireByte(value) {
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    throw new Error(`Palette channel must be an integer 0-255, not ${value}.`);
  }
  return value;
}
