import { expect, test } from 'bun:test';
import zlib from 'node:zlib';

import { recolourGreyscalePng } from '../../scripts/indexedPng.mjs';

const ramp = Array.from({ length: 256 }, (_, grey) => ({
  red: grey,
  green: 255 - grey,
  blue: (grey * 7) % 256,
  alpha: grey,
}));

test('a greyscale PNG becomes an indexed PNG whose palette entry is each grey level', () => {
  // Two rows with different filters (none, sub), so the data must be reused as filtered bytes.
  const rows = Uint8Array.of(0, 0, 128, 255, 1, 10, 20, 30);
  const output = recolourGreyscalePng(png({ width: 3, height: 2, colourType: 0 }, rows), ramp);
  const chunks = readChunks(output);

  expect(chunks.map(({ type }) => type)).toEqual(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
  expect([...chunks[0]!.data]).toEqual([0, 0, 0, 3, 0, 0, 0, 2, 8, 3, 0, 0, 0]);
  expect([...chunks[1]!.data.subarray(128 * 3, 129 * 3)]).toEqual([128, 127, (128 * 7) % 256]);
  expect(chunks[2]!.data[200]).toBe(200);
  expect([...zlib.inflateSync(chunks[3]!.data)]).toEqual([...rows]);
});

test('image data split over several IDAT chunks is joined in order', () => {
  const rows = Uint8Array.of(0, 1, 2, 3, 4);
  const compressed = zlib.deflateSync(rows);
  const split = [compressed.subarray(0, 4), compressed.subarray(4)];
  const output = recolourGreyscalePng(
    assemble([
      chunk('IHDR', header(4, 1, 0)),
      ...split.map((part) => chunk('IDAT', part)),
      chunk('IEND', new Uint8Array()),
    ]),
    ramp
  );

  expect([...zlib.inflateSync(readChunks(output)[3]!.data)]).toEqual([...rows]);
});

test('anything but an 8-bit, non-interlaced greyscale PNG is refused', () => {
  const rows = Uint8Array.of(0, 0, 0, 0);
  expect(() =>
    recolourGreyscalePng(png({ width: 1, height: 1, colourType: 2 }, rows), ramp)
  ).toThrow('colour type 2');
  expect(() =>
    recolourGreyscalePng(png({ width: 1, height: 1, colourType: 0, bitDepth: 16 }, rows), ramp)
  ).toThrow('bit depth 16');
  expect(() =>
    recolourGreyscalePng(png({ width: 1, height: 1, colourType: 0, interlace: 1 }, rows), ramp)
  ).toThrow('interlace 1');
  expect(() => recolourGreyscalePng(Uint8Array.of(1, 2, 3), ramp)).toThrow('Not a PNG');

  const corrupt = png({ width: 1, height: 1, colourType: 0 }, Uint8Array.of(0, 9));
  corrupt[corrupt.length - 20] ^= 0xff;
  expect(() => recolourGreyscalePng(corrupt, ramp)).toThrow('CRC mismatch');
});

test('a palette must give every grey level one entry of bytes', () => {
  const image = png({ width: 1, height: 1, colourType: 0 }, Uint8Array.of(0, 9));
  expect(() => recolourGreyscalePng(image, ramp.slice(1))).toThrow('256 entries, not 255');
  expect(() =>
    recolourGreyscalePng(
      image,
      ramp.map((entry, grey) => (grey === 9 ? { ...entry, alpha: 256 } : entry))
    )
  ).toThrow('not 256');
});

function png(
  {
    width,
    height,
    colourType,
    bitDepth = 8,
    interlace = 0,
  }: { width: number; height: number; colourType: number; bitDepth?: number; interlace?: number },
  rows: Uint8Array
): Uint8Array {
  return assemble([
    chunk('IHDR', header(width, height, colourType, bitDepth, interlace)),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', new Uint8Array()),
  ]);
}

function header(width: number, height: number, colourType: number, bitDepth = 8, interlace = 0) {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  data.set([bitDepth, colourType, 0, 0, interlace], 8);
  return data;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, zlib.crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function assemble(chunks: Uint8Array[]): Uint8Array {
  return new Uint8Array(
    Buffer.concat([Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), ...chunks])
  );
}

function readChunks(file: Uint8Array): { type: string; data: Uint8Array }[] {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const chunks = [];
  for (let offset = 8; offset < file.length; ) {
    const length = view.getUint32(offset);
    expect(view.getUint32(offset + 8 + length)).toBe(
      zlib.crc32(file.subarray(offset + 4, offset + 8 + length))
    );
    chunks.push({
      type: new TextDecoder().decode(file.subarray(offset + 4, offset + 8)),
      data: file.subarray(offset + 8, offset + 8 + length),
    });
    offset += 12 + length;
  }
  return chunks;
}
