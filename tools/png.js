/*
 * PNG with 8 bits per channel, RGB or RGBA: reads what the browser writes and writes it again smaller (the browser
 * packs fast, not well; the pixels stay the same).
 */
'use strict';
const zlib = require('zlib');

/** { width, height, pixels } with 4 bytes per pixel. */
function decodePng(png) {
  let at = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const data = [];
  while (at < png.length) {
    const length = png.readUInt32BE(at);
    const kind = png.toString('latin1', at + 4, at + 8);
    const chunk = png.subarray(at + 8, at + 8 + length);
    if (kind === 'IHDR') {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      channels = { 2: 3, 6: 4 }[chunk[9]];
      if (chunk[8] !== 8 || !channels || chunk[12]) throw new Error('Nieobsługiwany rodzaj PNG');
    }
    if (kind === 'IDAT') data.push(chunk);
    at += length + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(data));
  const row = width * channels;
  const lines = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const left = x >= channels ? lines[y * row + x - channels] : 0;
      const up = y ? lines[(y - 1) * row + x] : 0;
      const corner = y && x >= channels ? lines[(y - 1) * row + x - channels] : 0;
      const guess = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter];
      lines[y * row + x] = raw[y * (row + 1) + 1 + x] + guess;
    }
  }
  const pixels = Buffer.alloc(width * height * 4, 255);
  for (let i = 0; i < width * height; i++) lines.copy(pixels, i * 4, i * channels, (i + 1) * channels);
  return { width, height, pixels };
}

function paeth(left, up, corner) {
  const p = left + up - corner;
  const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

/** The bytes of one row after filtering, and how well they are likely to pack (smaller is better). */
function filtered(lines, y, row, channels, filter) {
  const out = Buffer.alloc(row);
  let score = 0;
  for (let x = 0; x < row; x++) {
    const left = x >= channels ? lines[y * row + x - channels] : 0;
    const up = y ? lines[(y - 1) * row + x] : 0;
    const corner = y && x >= channels ? lines[(y - 1) * row + x - channels] : 0;
    const guess = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter];
    out[x] = lines[y * row + x] - guess;
    score += out[x] < 128 ? out[x] : 256 - out[x];
  }
  return { out, score, filter };
}

function chunk(kind, data) {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0);
  out.write(kind, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(zlib.crc32(out.subarray(4, data.length + 8)), data.length + 8);
  return out;
}

/** A PNG of pixels with 4 bytes each; an opaque picture is written without alpha. */
function encodePng({ width, height, pixels }) {
  let channels = 3;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) channels = 4;
  const row = width * channels;
  const lines = Buffer.alloc(row * height);
  for (let i = 0; i < width * height; i++) pixels.copy(lines, i * channels, i * 4, i * 4 + channels);
  const raw = Buffer.alloc((row + 1) * height);
  for (let y = 0; y < height; y++) {
    const tries = [0, 1, 2, 3, 4].map((filter) => filtered(lines, y, row, channels, filter));
    const best = tries.reduce((a, b) => (b.score < a.score ? b : a));
    raw[y * (row + 1)] = best.filter;
    best.out.copy(raw, y * (row + 1) + 1);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, channels === 3 ? 2 : 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

module.exports = { decodePng, encodePng };
