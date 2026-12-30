/*
 * Paints the textures of the example (textures/*.png), so that the repository holds no pictures from anywhere else.
 *
 *   node make-textures.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { encodePng } = require('../../../tools/png.js');

const SIDE = 128;

/** Random numbers that are the same at every run. */
function randomFrom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 2246822519) + 0x9e3779b9) | 0;
    return ((state ^ (state >>> 13)) >>> 0) / 4294967296;
  };
}

/** Smooth noise that repeats at the edges, 0 to 1; `cells` waves across the picture, with finer ones on top. */
function noise(seed, cells) {
  const random = randomFrom(seed);
  const layers = [cells, cells * 2, cells * 4].map((count) => ({ count, grid: Float32Array.from({ length: count * count }, random) }));
  return (x, y) => {
    let sum = 0;
    let weight = 0.57;
    for (const { count, grid } of layers) {
      const [atX, atY] = [(x / SIDE) * count, (y / SIDE) * count];
      const [cellX, cellY] = [Math.floor(atX), Math.floor(atY)];
      const soft = (t) => t * t * (3 - 2 * t);
      const [u, v] = [soft(atX - cellX), soft(atY - cellY)];
      const at = (i, j) => grid[((cellX + i) % count) + ((cellY + j) % count) * count];
      sum += weight * ((at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v);
      weight /= 2;
    }
    return sum;
  };
}

function paint(name, colourAt) {
  const pixels = Buffer.alloc(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const [r, g, b, a = 255] = colourAt(x, y);
      [r, g, b, a].forEach((value, i) => (pixels[(x + y * SIDE) * 4 + i] = Math.max(0, Math.min(255, Math.round(value)))));
    }
  }
  fs.writeFileSync(path.join(__dirname, '../textures', `${name}.png`), encodePng({ width: SIDE, height: SIDE, pixels }));
}

const shade = (colour, k) => colour.map((value) => value * k);

const coarse = noise(3, 4);
const fine = noise(7, 16);
const grain = randomFrom(11);

// eight rows of bricks, every other one moved by half
const tones = Array.from({ length: 64 }, randomFrom(23));
paint('brick', (x, y) => {
  const row = Math.floor(y / 16);
  const along = (x + (row % 2) * 16) % SIDE;
  const mortar = y % 16 < 2 || along % 32 < 2;
  const k = 0.62 + 0.5 * fine(x, y) + 0.12 * (grain() - 0.5);
  if (mortar) return shade([112, 104, 94], k * 0.9);
  const tone = tones[row * 4 + Math.floor(along / 32)];
  const lit = y % 16 === 2 || along % 32 === 2 ? 1.14 : y % 16 === 15 ? 0.8 : 1;
  return shade([148 + tone * 34, 74 + tone * 26, 54 + tone * 16], k * lit * (0.75 + 0.35 * coarse(x, y)));
});
paint('concrete', (x, y) => {
  const crack = Math.abs(coarse(x, y) - 0.5) < 0.006 ? 0.62 : 1;
  return shade([134, 130, 122], (0.58 + 0.42 * coarse(x, y) + 0.24 * fine(x, y)) * crack + 0.06 * (grain() - 0.5));
});
paint('plaster', (x, y) => shade([188, 178, 156], 0.62 + 0.3 * coarse(x, y) + 0.2 * fine(x, y) + 0.05 * (grain() - 0.5)));
paint('planks', (x, y) => {
  const board = Math.floor(y / 32);
  const seam = y % 32 < 2 ? 0.45 : y % 32 === 2 ? 1.12 : 1;
  const nail = Math.hypot((x % 64) - 6, (y % 32) - 17) < 1.8 ? 0.4 : 1;
  const lines = 0.86 + 0.14 * Math.sin(y * 1.9 + fine(x, y) * 9 + board * 3);
  return shade([150 + board * 5, 106 + board * 3, 64], (0.6 + 0.5 * coarse((x + board * 37) % SIDE, y)) * lines * seam * nail);
});
paint('metal', (x, y) => {
  const rust = Math.max(0, coarse(x, y) - 0.55) * 4;
  const k = 0.75 + 0.4 * fine(x, y) + 0.06 * (grain() - 0.5);
  return [118, 124, 128].map((value, i) => k * (value * (1 - Math.min(1, rust)) + [128, 68, 36][i] * Math.min(1, rust)));
});
paint('enamel', (x, y) => {
  const chip = fine(x, y) > 0.76;
  return chip ? shade([58, 52, 50], 0.8 + 0.4 * coarse(x, y)) : shade([64, 116, 108], 0.86 + 0.25 * coarse(x, y));
});
paint('paper', (x, y) => {
  const line = y % 12 === 6 && x > 14 && x < 114 - (Math.floor(y / 12) % 4) * 18;
  return shade(line ? [92, 84, 80] : [226, 214, 184], 0.85 + 0.2 * coarse(x, y));
});
paint('wax', (x, y) => shade([232, 220, 190], 0.9 + 0.12 * fine(x, y)));
paint('bulb', () => [255, 244, 214]);
// the soft round spot that glows are made of
paint('glow', (x, y) => {
  const k = Math.max(0, 1 - Math.hypot(x - 63.5, y - 63.5) / 63);
  return shade([255, 255, 255], k * k * (0.35 + 0.65 * k));
});
