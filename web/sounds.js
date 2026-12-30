/*
 * Changed sounds (see "Changed sounds" in docs/ARCHITECTURE.md). A recording is never overwritten: data/soundEdits.json keeps,
 * for a name in the packs, the steps done to it, and for a variant also the name of the recording it is made from. The
 * work on samples is done by the engine (bleed-engine.wasm, engine/sound/); this file only moves bytes, so that the game and
 * the preview of the editor get the very same samples.
 *
 *   await SoundEdits.open(module)        the compiled bleed-engine.wasm
 *   SoundEdits.read(text)                the content of data/soundEdits.json
 *   SoundEdits.list(folder), .info(name)  what the game sees: new names, new lengths
 *   await SoundEdits.bytes(name)         a WAV of the changed sound, or the file of the packs when nothing changes it
 *
 * The same file is the worker that does the sums, so that a long recording does not stop the page.
 */
'use strict';

/** Calls the sound functions of the engine. */
class SoundDesk {
  static stubs = new Proxy({}, { get: (_, name) => (name.startsWith('js_address') ? (at) => at : () => 0) });

  /** A desk of a module of any size: a page may not start one above 8 MB without waiting for it. */
  static async start(module) {
    return new SoundDesk(module, await WebAssembly.instantiate(module, { env: SoundDesk.stubs }));
  }

  constructor(module, instance) {
    this.wasm = (instance ?? new WebAssembly.Instance(module, { env: SoundDesk.stubs })).exports;
    const stack = 1 << 20;
    this.wasm.stack.value = ((this.wasm.blood_alloc(stack, 16) + stack) & ~15) >>> 0;
    this.desk = this.wasm.bleed_engine_sound_new();
  }

  room(recipe, samples) {
    const text = new TextEncoder().encode(JSON.stringify(recipe));
    const from = Math.ceil(text.length / 2) * 2;
    const at = this.wasm.bleed_engine_sound_room(this.desk, from + (samples ? samples.length * 2 : 0)) >>> 0;
    new Uint8Array(this.wasm.memory.buffer).set(text, at);
    if (samples) new Uint8Array(this.wasm.memory.buffer).set(new Uint8Array(samples.buffer, samples.byteOffset, samples.length * 2), at + from);
    return text.length;
  }

  /** How many samples the steps make of `frames` samples. */
  length(steps, rate, frames) {
    const length = this.room(steps);
    return this.wasm.bleed_engine_sound_length(this.desk, length, rate, frames) >>> 0;
  }

  /** One channel after the steps: { samples: Int16Array, peak } (a peak above 1 was clipped). */
  render(steps, rate, samples) {
    const length = this.room(steps, samples);
    const count = this.wasm.bleed_engine_sound_render(this.desk, length, rate, samples.length) >>> 0;
    const at = this.wasm.bleed_engine_sound_answer(this.desk) >>> 0;
    const out = new Int16Array(this.wasm.memory.buffer.slice(at, at + count * 2));
    return { samples: out, peak: this.wasm.bleed_engine_sound_peak(this.desk) };
  }
}

/** A WAV file of 16 bit samples; `channels` are Int16Arrays of one length, `lead` silent samples go before them. */
function waveFile(channels, rate, lead = 0) {
  const frames = channels[0].length + lead;
  const size = frames * channels.length * 2;
  const bytes = new ArrayBuffer(44 + size);
  const view = new DataView(bytes);
  const word = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF');
  view.setUint32(4, 36 + size, true);
  word(8, 'WAVE');
  word(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels.length * 2, true);
  view.setUint16(32, channels.length * 2, true);
  view.setUint16(34, 16, true);
  word(36, 'data');
  view.setUint32(40, size, true);
  const data = new Int16Array(bytes, 44);
  channels.forEach((channel, c) => {
    for (let i = 0; i < channel.length; i++) data[(i + lead) * channels.length + c] = channel[i];
  });
  return bytes;
}

/** Floats from -1 to 1 as 16 bit samples. */
function shortsOf(floats) {
  const out = new Int16Array(floats.length);
  for (let i = 0; i < floats.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(floats[i] * 32768)));
  return out;
}

const SoundEdits = (() => {
  /** Samples a second of every sound of the game (PSR in the scripts). */
  const RATE = 24000;
  const FILE = 'data/soundEdits.json';
  /** A loop of the recordings has this many overlap samples on both sides (PLANT in sound/recordings.bleed). */
  const PLANT = 2400;

  let desk = null;
  let module = null;
  let worker = null;
  let waiting = new Map();
  let number = 0;
  /** name → { sound, title?, source?, frames?, steps } */
  let records = new Map();

  async function open(engine) {
    if (module === engine) return;
    desk = await SoundDesk.start(engine);
    module = engine;
    worker?.terminate();
    worker = null;
  }

  /** Takes the content of data/soundEdits.json; "" or nothing means no changes. */
  function read(text) {
    const list = text ? (JSON.parse(text).sounds ?? []) : [];
    records = new Map(list.filter((record) => record.sound).map((record) => [record.sound, record]));
    return records.size > 0;
  }

  /** The text of the file as the game has it: given in place of the served one, or in the packs. */
  async function load(given) {
    const text = given ?? (Packs.info(FILE) ? new TextDecoder().decode(await Packs.bytes(FILE)) : '');
    return read(text);
  }

  const stepsOf = (record) => (record?.steps ?? []).filter((step) => !step.off);

  /** Whether the game has to compute this sound. */
  function changes(name) {
    const record = records.get(name);
    return !!record && (!!record.source || stepsOf(record).length > 0);
  }

  const effect = (name) => name.startsWith('sounds/effects/') || name.startsWith('sounds/music/');

  /**
   * What the players know of a sound: the entry of the packs, and for a changed effect its new length. A changed
   * effect starts with one sample to skip, so that the game neither trims its silence nor looks for loop overlap.
   */
  function info(name) {
    const record = records.get(name);
    const source = record?.source ?? name;
    const entry = Packs.info(source);
    if (!record || !changes(name)) return record?.source ? undefined : entry;
    if (record.source && !entry) return undefined;
    if (!record.source && !effect(name)) return entry;
    const frames = record.frames ?? entry.samples ?? Math.round((entry.size / 6000) * RATE);
    const samples = desk.length(record.steps ?? [], RATE, frames);
    const looping = entry.loop || stepsOf(record).some((step) => step.do === 'loop');
    const result = { name, size: entry.size, samples, skip: 1, gain: entry.gain ?? 1, sound: entry.sound, variant: entry.variant ?? 0 };
    if (record.source) Object.assign(result, { sound: record.title, variant: 0 });
    if (looping) result.loop = true;
    return result;
  }

  /** Names of a folder, variants included. */
  function list(folder = '') {
    const prefix = folder === '' || folder.endsWith('/') ? folder : `${folder}/`;
    const names = Packs.list(folder);
    for (const [name, record] of records) {
      if (record.source && name.startsWith(prefix) && !Packs.info(name) && Packs.info(record.source)) names.push(name);
    }
    return names;
  }

  function decoder() {
    return new (globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext)(1, 1, RATE);
  }

  /**
   * The samples the game plays of a file when nothing is changed, one Int16Array per channel: effects and music are
   * cut as sound/recordings.bleed cuts them, everything else is the whole file.
   */
  async function original(name) {
    const entry = Packs.info(name);
    const decoded = await decoder().decodeAudioData(await Packs.bytes(name));
    const channels = [];
    for (let c = 0; c < decoded.numberOfChannels; c++) channels.push(decoded.getChannelData(c));
    if (!effect(name) || !entry.samples) return channels.map(shortsOf);
    const x = channels[0];
    let start = entry.skip ?? 0;
    // Only a loop has overlap on both sides of it.
    if (!start && entry.loop && x.length >= entry.samples + PLANT * 1.5) start = PLANT;
    else if (!start) {
      while (start < x.length && Math.abs(x[start]) < 0.004) start++;
      start = Math.max(0, start - 48);
    }
    const length = entry.loop ? Math.min(entry.samples, x.length - start) : entry.samples;
    return channels.map((channel) => {
      const out = new Float32Array(length);
      out.set(channel.subarray(start, start + length));
      return shortsOf(out);
    });
  }

  function inWorker(steps, channel) {
    if (worker === null) {
      try {
        worker = new Worker('sounds.js');
        worker.postMessage({ module });
        worker.onmessage = ({ data }) => {
          waiting.get(data.id)?.done(data);
          waiting.delete(data.id);
        };
        worker.onerror = () => {
          for (const job of waiting.values()) job.again();
          waiting = new Map();
          worker = false;
        };
      } catch {
        worker = false;
      }
    }
    if (!worker) return Promise.resolve(desk.render(steps, RATE, channel));
    return new Promise((done) => {
      const id = ++number;
      waiting.set(id, { done, again: () => done(desk.render(steps, RATE, channel)) });
      worker.postMessage({ id, steps, channel });
    });
  }

  /** The steps done on every channel: { channels, peak, rate }. */
  async function render(steps, channels) {
    if (!steps.some((step) => !step.off)) return { channels, peak: 0, rate: RATE };
    const done = [];
    for (const channel of channels) done.push(await inWorker(steps, channel));
    return { channels: done.map((one) => one.samples), peak: Math.max(...done.map((one) => one.peak)), rate: RATE };
  }

  /** A changed sound as a WAV file; effects carry the one sample that the game skips. */
  async function wave(name) {
    const record = records.get(name);
    const { channels } = await render(record.steps ?? [], await original(record.source ?? name));
    return waveFile(channels, RATE, record.source || effect(name) ? 1 : 0);
  }

  /** What the game reads as the file `name`. A change that cannot be computed leaves the recording as it is. */
  async function bytes(name) {
    if (!changes(name)) return Packs.bytes(name);
    try {
      return await wave(name);
    } catch (error) {
      console.warn(`Could not change the sound ${name}: ${error.message}`);
      if (Packs.info(name)) return Packs.bytes(name);
      return waveFile([new Int16Array(RATE / 10)], RATE);
    }
  }

  /** A decoded sound as the game would play it. */
  async function sound(name, audioContext) {
    return audioContext.decodeAudioData(await bytes(name));
  }

  return {
    RATE,
    FILE,
    open,
    read,
    load,
    changes,
    info,
    list,
    original,
    render,
    bytes,
    sound,
    record: (name) => records.get(name),
    records: () => records,
    any: () => records.size > 0,
  };
})();

// As a worker: the engine first, then one job a message.
if (typeof window === 'undefined' && typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  let worked = null;
  self.onmessage = ({ data }) => {
    if (data.module) worked = new SoundDesk(data.module);
    else {
      const { samples, peak } = worked.render(data.steps, 24000, data.channel);
      self.postMessage({ id: data.id, samples, peak }, [samples.buffer]);
    }
  };
}

if (typeof module === 'object') module.exports = { SoundDesk, SoundEdits, waveFile, shortsOf };
