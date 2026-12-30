/*
 * Makes the ready basics of "Add basics…": textures (textures/*.png), sounds (sounds/*.wav) and models
 * (models/*.json; bird.json is written by hand). All of them are computed here, so that the repository holds nothing from anywhere else.
 *
 *   node make-basics.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { encodePng } = require('../../tools/png.js');

const out = (folder, file, content) => fs.writeFileSync(path.join(__dirname, '..', folder, file), content);

/** Random numbers that are the same at every run. */
function randomFrom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 2246822519) + 0x9e3779b9) | 0;
    return ((state ^ (state >>> 13)) >>> 0) / 4294967296;
  };
}

const soft = (t) => t * t * (3 - 2 * t);

// ---- textures ----

const SIDE = 64;

/** Smooth noise that repeats at the edges, 0 to 1, `cells` waves across the picture. */
function noise(seed, cells) {
  const random = randomFrom(seed);
  const grid = Float32Array.from({ length: cells * cells }, random);
  return (x, y) => {
    const [atX, atY] = [(x / SIDE) * cells, (y / SIDE) * cells];
    const [cellX, cellY] = [Math.floor(atX), Math.floor(atY)];
    const [u, v] = [soft(atX - cellX), soft(atY - cellY)];
    const at = (i, j) => grid[((cellX + i) % cells) + ((cellY + j) % cells) * cells];
    return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
  };
}

function texture(name, colourAt) {
  const pixels = Buffer.alloc(SIDE * SIDE * 4, 255);
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      colourAt(x, y).forEach((value, i) => (pixels[(x + y * SIDE) * 4 + i] = Math.max(0, Math.min(255, Math.round(value)))));
    }
  }
  out('textures', `${name}.png`, encodePng({ width: SIDE, height: SIDE, pixels }));
}

const shade = (colour, k) => colour.map((value) => value * k);
const coarse = noise(3, 4);
const fine = noise(7, 16);
const grain = randomFrom(11);
const tones = Array.from({ length: 64 }, randomFrom(23));

function textures() {
  texture('white', () => [240, 240, 240]);
  texture('checker', (x, y) => (((x >> 3) + (y >> 3)) % 2 ? [70, 70, 74] : [205, 205, 200]));
  // eight rows of bricks, every other one moved by half
  texture('brick', (x, y) => {
    const row = y >> 3;
    const shifted = (x + (row % 2) * 8) % SIDE;
    if (y % 8 === 0 || shifted % 16 === 0) return shade([176, 168, 156], 0.9 + 0.2 * fine(x, y));
    return shade([150, 72, 52], 0.75 + 0.35 * tones[row * 4 + (shifted >> 4)] + 0.2 * (fine(x, y) - 0.5));
  });
  texture('planks', (x, y) => {
    const board = x >> 4;
    if (x % 16 === 0 || (y + board * 23) % SIDE === 0) return [62, 44, 30];
    const line = Math.sin((x + 6 * coarse(x, y)) * 1.9);
    return shade([160, 116, 76], 0.82 + 0.25 * tones[board] + 0.07 * line + 0.1 * (fine(x, y) - 0.5));
  });
  texture('concrete', (x, y) => shade([138, 136, 132], 0.82 + 0.25 * coarse(x, y) + 0.12 * fine(x, y) + 0.08 * (grain() - 0.5)));
  texture('metal', (x, y) => shade([150, 156, 164], 0.85 + 0.2 * coarse(y, 0) + 0.08 * fine(0, y * 4 % SIDE) + 0.05 * (grain() - 0.5)));
  texture('grass', (x, y) => shade([86, 128, 58], 0.6 + 0.45 * coarse(x, y) + 0.3 * fine(x, y) + 0.3 * (grain() - 0.5)));
  texture('tiles', (x, y) => {
    if (x % 32 < 2 || y % 32 < 2) return [120, 118, 112];
    return shade([200, 206, 208], 0.93 + 0.1 * tones[(x >> 5) + (y >> 5) * 2] + 0.05 * (fine(x, y) - 0.5));
  });
}

// ---- sounds ----

const RATE = 22050;

/** A mono 16 bit WAV file of samples from -1 to 1, its loudest one at `peak`. */
function sound(name, seconds, peak, sampleAt) {
  const samples = Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => sampleAt(i / RATE, i));
  const loudest = samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0) || 1;
  const bytes = Buffer.alloc(44 + samples.length * 2);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(36 + samples.length * 2, 4);
  bytes.write('WAVEfmt ', 8);
  [[16, 16, 4], [1, 20, 2], [1, 22, 2], [RATE, 24, 4], [RATE * 2, 28, 4], [2, 32, 2], [16, 34, 2]]
    .forEach(([value, at, size]) => bytes.writeUIntLE(value, at, size));
  bytes.write('data', 36);
  bytes.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((x, i) => bytes.writeInt16LE(Math.round((x / loudest) * peak * 32767), 44 + i * 2));
  out('sounds', `${name}.wav`, bytes);
}

const wave = (hz, t) => Math.sin(2 * Math.PI * hz * t);
const decay = (t, seconds) => Math.exp(-t / seconds);

/** Noise with the high sounds taken off; `share` from 0 (none) to 1 (all of them). */
function hiss(seed) {
  const random = randomFrom(seed);
  let last = 0;
  return (share) => (last += (random() * 2 - 1 - last) * share);
}

/** A sound that goes round without a click: its end is crossed into its start. */
function looped(name, seconds, peak, sampleAt) {
  const cross = Math.round(0.25 * RATE);
  const length = Math.round(seconds * RATE);
  const long = Float32Array.from({ length: length + cross }, (_, i) => sampleAt(i / RATE));
  sound(name, seconds, peak, (_, i) => (i < cross ? long[i] * (i / cross) + long[length + i] * (1 - i / cross) : long[i]));
}

function sounds() {
  const click = hiss(1);
  sound('click', 0.05, 0.6, (t) => (click(0.9) + wave(2400, t)) * decay(t, 0.006));
  const knock = hiss(2);
  sound('knock', 0.7, 0.8, (t) => [0, 0.22, 0.44].reduce((sum, at) => {
    const since = t - at;
    return since < 0 ? sum : sum + (wave(170, since) + 0.6 * wave(95, since) + knock(0.25)) * decay(since, 0.03);
  }, 0));
  const step = hiss(3);
  sound('footstep', 0.25, 0.6, (t) => (step(0.12) * 3 + 0.5 * wave(70, t)) * Math.min(1, t / 0.005) * decay(t, 0.045));
  const creak = hiss(4);
  let turned = 0;
  sound('door_creak', 1.4, 0.55, (t) => {
    // A creak is a run of small slips, faster in the middle of the swing.
    turned += (28 + 55 * Math.sin((Math.PI * t) / 1.4) + creak(0.02) * 90) / RATE;
    const slip = Math.exp(-(turned % 1) * 9);
    return slip * (wave(620, t) + 0.6 * wave(910, t) + 0.3 * wave(1430, t)) * Math.sin((Math.PI * t) / 1.4);
  });
  // Whole numbers of waves in two seconds, so the hum meets itself.
  sound('hum_loop', 2, 0.3, (t) => wave(50, t) + 0.6 * wave(100, t) + 0.25 * wave(150, t) + 0.12 * wave(300, t));
  const wind = hiss(5);
  looped('wind_loop', 3, 0.45, (t) => wind(0.04 + 0.03 * wave(1 / 3, t)) * (0.75 + 0.25 * wave(2 / 3, t)));
  sound('bell', 1.8, 0.6, (t) => [[1, 1, 1.0], [2.0, 0.6, 0.7], [2.76, 0.45, 0.45], [5.4, 0.25, 0.2]]
    .reduce((sum, [part, loud, lasts]) => sum + loud * wave(520 * part, t) * decay(t, lasts), 0) * Math.min(1, t / 0.003));
  const whoosh = hiss(6);
  sound('whoosh', 0.8, 0.6, (t) => whoosh(0.02 + 0.3 * Math.sin((Math.PI * t) / 0.8) ** 2) * Math.sin((Math.PI * t) / 0.8) ** 2);
}

// ---- models ----

const round = (x) => Math.round(x * 1000) / 1000;

function model(name, parts) {
  const lines = parts.map((part) => `  ${JSON.stringify(part)}`).join(',\n');
  out('models', `${name}.json`, `{"imported": "basics/${name}", "parts": [\n${lines}\n]}\n`);
}

/** A box part from one corner to the other. */
const box = (name, from, to, texture, more = {}) => ({ name, box: { from, to, texture, ...more } });
const solid = { solid: 1, cover: 1 };

/** A ball of flat faces, standing on the ground. */
function ball(radius, around, up, texture) {
  const points = [];
  const uv = [];
  const triangles = [];
  for (let j = 0; j <= up; j++) {
    const down = (Math.PI * j) / up;
    for (let i = 0; i <= around; i++) {
      const turn = (2 * Math.PI * i) / around;
      points.push(round(radius * Math.sin(down) * Math.sin(turn)), round(radius + radius * Math.cos(down)), round(radius * Math.sin(down) * Math.cos(turn)));
      uv.push(round((i / around) * 2), round(j / up));
    }
  }
  for (let j = 0; j < up; j++) {
    for (let i = 0; i < around; i++) {
      const at = j * (around + 1) + i;
      const below = at + around + 1;
      if (j < up - 1) triangles.push(at, below, below + 1);
      if (j > 0) triangles.push(at, below + 1, at + 1);
    }
  }
  return { points, uv, groups: [{ texture, triangles }] };
}

function models() {
  model('cube', [box('cube', [-0.5, 0, -0.5], [0.5, 1, 0.5], 'checker', { tile: 1, ...solid })]);
  model('slab', [box('slab', [-1, 0, -1], [1, 0.1, 1], 'concrete', { solid: 1 })]);
  model('sphere', [{ name: 'sphere', mesh: ball(0.5, 16, 10, 'checker') }, { name: 'body', solid: { from: [-0.35, 0, -0.35], to: [0.35, 1, 0.35] } }]);
  const ring = (y, r) => ({ y, r });
  model('cylinder', [{ name: 'cylinder', lathe: { rings: [ring(0, 0.4), ring(1, 0.4)], sides: 16, cap: true, repeatU: 3, texture: 'metal' } },
    { name: 'body', solid: { from: [-0.35, 0, -0.35], to: [0.35, 1, 0.35] } }]);
  model('cone', [{ name: 'cone', lathe: { rings: [ring(0, 0.45), ring(1, 0.005)], sides: 16, repeatU: 3, texture: 'metal' } },
    { name: 'body', solid: { from: [-0.3, 0, -0.3], to: [0.3, 0.7, 0.3] } }]);

  // Six steps to walk up: each has a floor of its own.
  const steps = [];
  for (let i = 0; i < 6; i++) {
    const [z0, z1, top] = [round(0.9 - (i + 1) * 0.3), round(0.9 - i * 0.3), round((i + 1) * 0.18)];
    steps.push({ name: `step${i + 1}`, box: { from: [-0.6, 0, z0], to: [0.6, top, z1], texture: 'concrete', skip: 'ny', cover: 1 },
      floor: { x0: -0.6, z0, x1: 0.6, z1, y: top, ground: 'concrete' } });
  }
  model('stairs', steps);

  // Two pillars and a half ring of stones between them.
  const stones = [box('left', [-1.1, 0, -0.2], [-0.7, 1.5, 0.2], 'brick', solid), box('right', [0.7, 0, -0.2], [1.1, 1.5, 0.2], 'brick', solid)];
  const count = 9;
  for (let i = 0; i < count; i++) {
    const angle = 180 * ((i + 0.5) / count);
    const turned = (angle * Math.PI) / 180;
    const half = round((Math.PI * 1.1) / count / 2 + 0.01);
    stones.push({ name: `stone${i + 1}`, at: [round(-0.9 * Math.cos(turned)), round(1.5 + 0.9 * Math.sin(turned)), 0], roll: round(90 - angle),
      box: { from: [-half, -0.2, -0.2], to: [half, 0.2, 0.2], texture: 'brick' } });
  }
  model('arch', stones);

  const legs = (x, z, high, thick) => [[-x, -z], [x, -z], [x, z], [-x, z]].map(([atX, atZ], i) =>
    box(`leg${i + 1}`, [round(atX - thick), 0, round(atZ - thick)], [round(atX + thick), high, round(atZ + thick)], 'planks'));
  model('table', [box('top', [-0.7, 0.72, -0.4], [0.7, 0.77, 0.4], 'planks', { cover: 1 }), ...legs(0.62, 0.32, 0.72, 0.035),
    { name: 'body', solid: { from: [-0.7, 0, -0.4], to: [0.7, 0.77, 0.4] } }]);
  model('chair', [box('seat', [-0.22, 0.43, -0.22], [0.22, 0.47, 0.22], 'planks'), ...legs(0.18, 0.18, 0.43, 0.025),
    box('postLeft', [-0.2, 0.47, -0.21], [-0.16, 0.95, -0.17], 'planks'), box('postRight', [0.16, 0.47, -0.21], [0.2, 0.95, -0.17], 'planks'),
    box('back', [-0.2, 0.74, -0.21], [0.2, 0.93, -0.18], 'planks'), { name: 'body', solid: { from: [-0.22, 0, -0.22], to: [0.22, 0.95, 0.22] } }]);
}

textures();
sounds();
models();
