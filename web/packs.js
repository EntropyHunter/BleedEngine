/*
 * The page's store of packs: the containers with textures, sounds and other files (see "The .pak container" in docs/ARCHITECTURE.md).
 * Everything about the format is done by the engine (bleed-engine.wasm, engine/pack/); this file only moves bytes.
 *
 *   await Packs.open('packs/packs.json');            the list of what lies where
 *   Packs.info(name), Packs.list(folder)             known without loading any pack
 *   await Packs.bytes(name) / image(name) / sound(name, audioContext)
 *   await Packs.load(folder)                         loads ahead
 *   Packs.put / remove / rename, await Packs.save()  for the editor; saved changes stay in IndexedDB
 *   await Packs.exportProject() / importProject(file)  the whole project as one file
 *   await Packs.exportChanges() / importChanges(file)  only what differs from the published game
 *   await Packs.reset()                                back to the published game
 *
 * What the person changes is never lost when the game gets a new version: their changes are laid on it, and files
 * changed on both sides are in Packs.conflicts() until Packs.resolve(name, 'mine' | 'theirs').
 *
 * Data files (data/….json) lie in published packs in the compact form of engine/data/binary.blood. `bytes` gives
 * their text, as for every other file; `raw` gives what is stored, which the engine reads directly.
 *
 * The tools in node use `PackDesk` from here too.
 */
'use strict';

/** Calls the pack functions of the engine. */
class PackDesk {
  static stubs = new Proxy({}, { get: (_, name) => (name.startsWith('js_address') ? (at) => at : () => 0) });

  /** A desk of a module of any size: a page may not start one above 8 MB without waiting for it. */
  static async start(module, idle) {
    return new PackDesk(module, await WebAssembly.instantiate(module, { env: PackDesk.stubs }), idle);
  }

  /** Lets the instance and its memory go until the next call. */
  rest() {
    clearTimeout(this.timer);
    this.wasm = null;
  }

  /**
   * `module` is the compiled bleed-engine.wasm, `instance` what was started from it already. With `idle` the instance
   * is let go after so many ms without a call, and the next call starts another: only for a module small enough to be
   * started without waiting.
   */
  constructor(module, instance, idle = 0) {
    this.module = module;
    this.idle = idle;
    this.start(instance);
  }

  start(instance) {
    this.wasm = (instance ?? new WebAssembly.Instance(this.module, { env: PackDesk.stubs })).exports;
    const stack = 1 << 20;
    this.wasm.stack.value = ((this.wasm.blood_alloc(stack, 16) + stack) & ~15) >>> 0;
    this.desk = this.wasm.bleed_engine_pack_new();
  }

  /** Writes a request, calls, and gives a copy of the answer; a refusal is thrown with the engine's message. */
  call(name, request, ...args) {
    if (!this.wasm) this.start();
    if (this.idle) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.rest(), this.idle);
      this.timer.unref?.();
    }
    const at = this.wasm.bleed_engine_pack_room(this.desk, request.length) >>> 0;
    new Uint8Array(this.wasm.memory.buffer).set(request, at);
    const result = this.wasm[name](this.desk, ...args);
    const length = result >= 0 ? result : -1 - result;
    const from = this.wasm.bleed_engine_pack_answer(this.desk) >>> 0;
    const answer = new Uint8Array(this.wasm.memory.buffer).slice(from, from + length);
    if (result < 0) throw new Error(new TextDecoder().decode(answer));
    return answer;
  }

  json(name, value, ...args) {
    const request = new TextEncoder().encode(JSON.stringify(value));
    return JSON.parse(new TextDecoder().decode(this.call(name, request, ...args)));
  }

  /** The compact form of a data file given as JSON text (bytes); a broken file is refused with what is wrong. */
  compact(text) {
    return this.call('bleed_engine_pack_binary', text);
  }

  /** The JSON text (bytes) of a data file in the compact form. */
  expand(compact) {
    return this.call('bleed_engine_pack_text', compact);
  }

  /** Where the data of a container starts, from its first 12 bytes. */
  static dataStart(head) {
    const length = new DataView(head.buffer, head.byteOffset, head.byteLength).getUint32(8, true);
    return Math.ceil((12 + length) / 16) * 16;
  }

  /** The index of a container: [{ name, start, size, …extra }]. Its beginning is enough when `size` tells the whole. */
  index(pack, call = 'bleed_engine_pack_index', size = pack.length) {
    const head = pack.length < 12 ? pack : pack.subarray(0, Math.min(pack.length, PackDesk.dataStart(pack)));
    const answer = this.call(call, head, size);
    return JSON.parse(new TextDecoder().decode(answer));
  }

  /** Splits entries [{ name, size, …extra }] into containers: lists of their numbers. */
  split(entries) {
    return this.json('bleed_engine_pack_split', entries);
  }

  /** Applies ['put', entry], ['remove', name] and ['rename', old, new] to entries [{ name, size, from, …extra }]. */
  change(entries, changes) {
    return this.json('bleed_engine_pack_change', [entries, changes]);
  }

  /**
   * The parts of one container, in order. `entries` are [{ name, size, …extra }] and `data` gives the bytes of an
   * entry. `new Blob(parts)` or `Buffer.concat(parts)` is the file.
   */
  build(entries, data, header = 'bleed_engine_pack_header') {
    const request = new TextEncoder().encode(JSON.stringify(entries));
    const parts = [this.call(header, request)];
    let written = 0;
    entries.forEach((entry, i) => {
      const gap = (16 - (written % 16)) % 16;
      if (gap) parts.push(new Uint8Array(gap));
      const bytes = data(entry, i);
      if (bytes.byteLength !== entry.size) throw new Error(`The file “${entry.name}” has another length than the list says`);
      parts.push(new Uint8Array(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, bytes.byteLength));
      written += gap + entry.size;
    });
    return parts;
  }

  /** The line of packs.json for one container. */
  static manifestLine(file, size, entries) {
    const folders = [...new Set(entries.map((entry) => folderOf(entry.name)))];
    return { file, size, folders, entries: entries.map(plainEntry) };
  }
}

/** The folder of a name, with its final `/`. */
function folderOf(name) {
  return name.slice(0, name.lastIndexOf('/') + 1);
}

/** An entry without the members that only say where the bytes are. */
function plainEntry(entry) {
  const { name, size, from, start, ...rest } = entry;
  return { name, size, ...rest };
}

/**
 * The bytes of a published container. Containers of texts (data, scripts) lie gzipped on the server; what the person
 * changes is stored plain.
 */
async function unpacked(buffer) {
  return isZipped(buffer) ? unzipped(new Blob([buffer])) : buffer;
}

function isZipped(buffer) {
  const [first, second] = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  return first === 0x1f && second === 0x8b;
}

function unzipped(blob) {
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/**
 * A container that stays where the browser keeps it (its store on the disk, or its memory when there is no store). The
 * page holds only the pieces it has read lately; a zipped container is one piece.
 */
class OpenPack {
  static PIECE = 1 << 18;
  /** A piece nobody has asked for this long (ms) is let go. */
  static UNUSED = 15000;
  /** The containers that hold pieces now. */
  static holding = new Set();
  static timer = null;

  /** `places`: name → [start, size]. */
  static async of(blob, desk) {
    const pack = new OpenPack();
    pack.blob = blob;
    pack.pieces = new Map();
    pack.zipped = isZipped(await blob.slice(0, 2).arrayBuffer());
    pack.size = pack.zipped ? (await pack.piece(0)).byteLength : blob.size;
    let head = new Uint8Array(await pack.bytes(0, Math.min(12, pack.size)));
    if (head.length === 12) head = new Uint8Array(await pack.bytes(0, Math.min(PackDesk.dataStart(head), pack.size)));
    pack.places = new Map(desk.index(head, undefined, pack.size).map((entry) => [entry.name, [entry.start, entry.size]]));
    return pack;
  }

  piece(number) {
    let held = this.pieces.get(number);
    if (!held) {
      const at = number * OpenPack.PIECE;
      held = { bytes: this.zipped ? unzipped(this.blob) : this.blob.slice(at, at + OpenPack.PIECE).arrayBuffer() };
      held.bytes.catch(() => this.pieces.delete(number));
      this.pieces.set(number, held);
      OpenPack.holding.add(this);
      OpenPack.timer ??= setInterval(OpenPack.letGo, OpenPack.UNUSED / 3);
      OpenPack.timer.unref?.();
    }
    held.used = performance.now();
    return held.bytes;
  }

  /** Lets go the pieces unused for `unused` ms. */
  static letGo(unused = OpenPack.UNUSED) {
    const now = performance.now();
    for (const pack of OpenPack.holding) {
      for (const [number, held] of pack.pieces) if (now - held.used >= unused) pack.pieces.delete(number);
      if (!pack.pieces.size) OpenPack.holding.delete(pack);
    }
    if (OpenPack.holding.size) return;
    clearInterval(OpenPack.timer);
    OpenPack.timer = null;
  }

  /** A fresh copy of the bytes from `start` to `end`. */
  async bytes(start, end) {
    if (this.zipped) return (await this.piece(0)).slice(start, end);
    if (end - start >= OpenPack.PIECE) return this.blob.slice(start, end).arrayBuffer();
    const first = Math.floor(start / OpenPack.PIECE);
    const from = start - first * OpenPack.PIECE;
    if (from + end - start <= OpenPack.PIECE) return (await this.piece(first)).slice(from, from + end - start);
    const [one, two] = await Promise.all([this.piece(first), this.piece(first + 1)]);
    const both = new Uint8Array(end - start);
    both.set(new Uint8Array(one, from));
    both.set(new Uint8Array(two, 0, both.length - (one.byteLength - from)), one.byteLength - from);
    return both.buffer;
  }

  /** A fresh copy of one file. */
  file(name) {
    const [start, size] = this.places.get(name);
    return this.bytes(start, start + size);
  }

  /** The whole container, unzipped; nothing of it is held. */
  whole() {
    return this.zipped ? this.bytes(0, this.size) : this.blob.arrayBuffer();
  }
}

/** A folder as a prefix of names: "a/b" and "a/b/" are the same, "" is everything. */
function prefixOf(folder) {
  return folder === '' || folder.endsWith('/') ? folder : `${folder}/`;
}

/** A check sum (FNV-1a) that tells a damaged file. */
function sumOf(bytes) {
  let value = 2166136261;
  for (let i = 0; i < bytes.length; i++) value = Math.imul(value ^ bytes[i], 16777619);
  return value >>> 0;
}

function sameBytes(a, b) {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

/** Whether the bytes are a data file in the compact form. */
function isCompact(bytes) {
  return bytes.length >= 4 && bytes[0] === 0 && bytes[1] === 66 && bytes[2] === 68;
}

/** Whether two JSON texts say the same, however they are laid out. */
function sameData(a, b) {
  const plain = (bytes) => JSON.stringify(JSON.parse(new TextDecoder().decode(bytes)));
  try {
    return plain(a) === plain(b);
  } catch {
    return false;
  }
}

/** The members of an entry in one order, so that two entries can be compared as texts. */
function plainValues(entry) {
  return Object.keys(entry).sort().map((key) => [key, entry[key]]);
}

/**
 * The name of something kept in the browser, for this folder alone: games that stand side by side on one site share
 * the browser's storage, and the changes made to one must not get into another.
 */
const placeOf = (name) => `${name} ${new URL('.', globalThis.document?.baseURI ?? 'file:///').pathname}`;

const Packs = (() => {
  const DATABASE = placeOf('bleed-engine-packs');

  let desk = null;
  let base = '';
  let url = '';
  let signature = '';
  let manifest = { packs: [] };
  /** The list as the server has it, without the changes made on this computer. */
  let published = { packs: [] };
  /** name → { file, entry } as saved in the packs. */
  let entries = new Map();
  /** name → { bytes, entry } for a file that was put, or null for a removed one; not saved yet. */
  let changes = new Map();
  /** file → promise of its OpenPack. */
  let loaded = new Map();
  /** Containers changed on this computer: file → Blob. */
  let local = new Map();
  /** For every file the person changed: name → { base }, the version their change was made on (null: a new file). */
  let ledger = new Map();
  /** Files changed both by the person and by a new version of the game: name → { base, theirs }. */
  let conflicts = new Map();
  /** Why the person's changes could not be laid on this version; while it is set nothing is written over them. */
  let problem = null;
  /** file → the container as the server has it. */
  let originals = new Map();

  // ---- what stays on this computer ----

  function database() {
    return new Promise((done, fail) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('saved');
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error);
    });
  }

  async function stored(mode, work) {
    const db = await database();
    try {
      return await new Promise((done, fail) => {
        const transaction = db.transaction('saved', mode);
        const request = work(transaction.objectStore('saved'));
        transaction.oncomplete = () => done(request?.result);
        transaction.onerror = () => fail(transaction.error);
      });
    } finally {
      db.close();
    }
  }

  function hash(text) {
    let value = 2166136261;
    for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619) >>> 0;
    return value.toString(36);
  }

  // ---- versions of one file: { entry, bytes }, or null when there is no such file ----

  function same(a, b) {
    if (!a || !b) return a === b;
    // A data file is laid out anew when its text is made from the compact form: what it says counts.
    if (a.entry.name.endsWith('.json')) {
      const without = ({ size, ...entry }) => JSON.stringify(plainValues(entry));
      return without(a.entry) === without(b.entry) && (sameBytes(a.bytes, b.bytes) || sameData(a.bytes, b.bytes));
    }
    return JSON.stringify(plainValues(a.entry)) === JSON.stringify(plainValues(b.entry)) && sameBytes(a.bytes, b.bytes);
  }

  /** A file as text: the stored bytes of a compact data file are turned back into it. */
  function textOf(buffer) {
    const bytes = new Uint8Array(buffer);
    return isCompact(bytes) ? desk.expand(bytes).buffer : buffer;
  }

  /** One version of a file, with the size of what it holds. */
  function version(entry, buffer) {
    const bytes = new Uint8Array(buffer);
    return { entry: { ...plainEntry(entry), size: bytes.length }, bytes };
  }

  function cut(buffer, entry) {
    const found = desk.index(new Uint8Array(buffer)).find((other) => other.name === entry.name);
    return version(entry, textOf(buffer.slice(found.start, found.start + found.size)));
  }

  /** The file as it is now, unsaved changes included. */
  async function current(name) {
    const known = info(name);
    return known ? version(known, await bytes(name)) : null;
  }

  /** The file as it was last saved. */
  async function committed(name) {
    const known = entries.get(name);
    return known ? version(known.entry, textOf(await (await pack(known.file)).file(name))) : null;
  }

  /** The file as the game on the server has it. */
  async function publishedVersion(name) {
    for (const line of published.packs) {
      const entry = line.entries.find((other) => other.name === name);
      if (!entry) continue;
      if (!originals.has(line.file)) {
        const answer = await fetch(base + line.file);
        if (!answer.ok) throw new Error(`There is no container ${line.file} (${answer.status})`);
        originals.set(line.file, await unpacked(await answer.arrayBuffer()));
      }
      return cut(originals.get(line.file), entry);
    }
    return null;
  }

  // ---- what stays on this computer, laid on each new version of the game ----

  /** Takes what was kept; after a new version of the game, lays the person's changes on it. */
  async function restore() {
    if (typeof indexedDB === 'undefined') return;
    const record = await stored('readonly', (store) => store.get(url)).catch(() => undefined);
    if (!record) return;
    if (record.signature === signature && record.ledger) {
      ({ manifest, files: local, ledger, conflicts } = record);
      return;
    }
    try {
      await layOn(await changesOf(record), record);
    } catch (error) {
      manifest = published;
      local = new Map();
      loaded = new Map();
      changes = new Map();
      ledger = new Map();
      conflicts = new Map();
      problem = `Could not carry your changes over to the new version of the game (${error.message}). They are kept; open the game again with a network connection.`;
      console.warn(problem);
    }
  }

  /** The person's changes in a kept record: [{ name, base, mine }]. */
  async function changesOf(record) {
    const lines = record.manifest.packs;
    const mine = async (name) => {
      const line = lines.find((other) => other.entries.some((entry) => entry.name === name));
      const kept = line && record.files.get(line.file);
      return kept ? cut(await kept.arrayBuffer(), line.entries.find((entry) => entry.name === name)) : null;
    };
    if (record.ledger) {
      const list = [];
      for (const [name, { base }] of record.ledger) list.push({ name, base, mine: await mine(name) });
      return list;
    }
    // A record from before changes were written down: nobody knows what a file was based on.
    const names = new Set();
    for (const line of lines) if (record.files.has(line.file)) line.entries.forEach((entry) => names.add(entry.name));
    const known = new Set(lines.flatMap((line) => line.entries.map((entry) => entry.name)));
    for (const line of published.packs) line.entries.forEach((e) => known.has(e.name) || names.add(e.name));
    const sameGame = record.signature === signature;
    const list = [];
    for (const name of names) {
      const base = sameGame ? await publishedVersion(name) : undefined;
      list.push({ name, base, mine: await mine(name) });
    }
    return list;
  }

  /**
   * Lays changes on the published game: a file only the person changed stays theirs, a file only the game changed
   * comes new, a file both changed stays theirs and is noted in the conflicts with the other versions. `record` is what
   * was kept before; with conflicts a copy of it stays until they are resolved.
   */
  async function layOn(list, record) {
    const plan = [];
    for (const change of list) plan.push({ ...change, theirs: await publishedVersion(change.name) });
    const before = record?.conflicts ?? new Map();
    manifest = published;
    local = new Map();
    loaded = new Map();
    changes = new Map();
    ledger = new Map();
    conflicts = new Map();
    read();
    for (const { name, base, mine, theirs } of plan) {
      if (same(mine, theirs) || (base !== undefined && same(mine, base))) continue;
      const old = before.get(name);
      const both = base === undefined || !same(theirs, base);
      if (both || old) conflicts.set(name, { base: old ? old.base : (base ?? null), theirs });
      ledger.set(name, { base: theirs });
      if (mine) put(name, mine.bytes, mine.entry);
      else if (info(name)) remove(name);
    }
    if (record && conflicts.size) await backUp(record, record.signature);
    const { files, packs } = await written();
    await keep({ packs }, new Map(Object.entries(files)), ledger, conflicts);
  }

  /** Keeps a copy of a record beside the one in use; `label` says what it was kept before. */
  async function backUp(record, label) {
    const name = `${url}#before-${label}`;
    await stored('readwrite', (store) => store.put(record, name));
  }

  /** Once nothing is left to resolve, the copies are not needed any more. */
  async function dropBackUps() {
    const names = await stored('readonly', (store) => store.getAllKeys());
    for (const name of names) {
      if (String(name).startsWith(`${url}#before-`)) await stored('readwrite', (store) => store.delete(name));
    }
  }

  // ---- reading ----

  function read() {
    entries = new Map();
    for (const pack of manifest.packs) {
      for (const entry of pack.entries) entries.set(entry.name, { file: pack.file, entry });
    }
  }

  async function engineModule(engine) {
    if (engine instanceof WebAssembly.Module) return engine;
    const answer = await fetch(engine);
    if (!answer.ok) throw new Error(`There is no engine ${engine} (${answer.status})`);
    return WebAssembly.compile(await answer.arrayBuffer());
  }

  /** Reads packs.json. `engine` is bleed-engine.wasm: its address or the compiled module. */
  async function open(address, { engine = 'bleed-engine.wasm', idle = 0 } = {}) {
    url = new URL(address, document.baseURI).href;
    base = url.slice(0, url.lastIndexOf('/') + 1);
    const [module, answer] = await Promise.all([engineModule(engine), fetch(url)]);
    if (!answer.ok) throw new Error(`There is no list of containers ${address} (${answer.status})`);
    const text = await answer.text();
    desk = await PackDesk.start(module, idle);
    signature = hash(text);
    manifest = JSON.parse(text);
    published = manifest;
    changes = new Map();
    loaded = new Map();
    local = new Map();
    ledger = new Map();
    conflicts = new Map();
    originals = new Map();
    problem = null;
    await restore();
    read();
  }

  async function fetchPack(file) {
    const saved = local.get(file);
    if (saved) return OpenPack.of(saved, desk);
    const answer = await fetch(base + file);
    if (!answer.ok) throw new Error(`There is no container ${file} (${answer.status})`);
    return OpenPack.of(await answer.blob(), desk);
  }

  /** Loads one container once; a failed load can be tried again. */
  function pack(file) {
    let promise = loaded.get(file);
    if (!promise) {
      promise = fetchPack(file);
      loaded.set(file, promise);
      promise.catch(() => loaded.delete(file));
    }
    return promise;
  }

  /** What is known about a file: { name, size, …extra }, or undefined. */
  function info(name) {
    const change = changes.get(name);
    if (change !== undefined) return change ? { ...change.entry } : undefined;
    const known = entries.get(name);
    return known ? { ...known.entry } : undefined;
  }

  /** Whether a file lies in a container that is to be there before the page shows anything (`first` in packs.json). */
  function isFirst(name) {
    if (changes.get(name)) return true;
    const file = entries.get(name)?.file;
    return Boolean(manifest.packs.find((line) => line.file === file)?.first);
  }

  /** Names of all files in a folder and the folders inside it, in the order of the packs. */
  function list(folder = '') {
    const prefix = prefixOf(folder);
    const names = [...entries.keys()].filter((name) => name.startsWith(prefix) && changes.get(name) !== null);
    for (const [name, change] of changes) {
      if (change && !entries.has(name) && name.startsWith(prefix)) names.push(name);
    }
    return names;
  }

  /** Loads the containers that hold files of a folder. */
  async function load(folder = '') {
    const prefix = prefixOf(folder);
    const files = new Set();
    for (const [name, { file }] of entries) if (name.startsWith(prefix)) files.add(file);
    await Promise.all([...files].map(pack));
  }

  /** A fresh copy of the bytes of a file; a data file as its text. */
  async function bytes(name) {
    const stored = await raw(name);
    return name.endsWith('.json') ? textOf(stored) : stored;
  }

  /** A fresh copy of the bytes of a file as they are stored. */
  async function raw(name) {
    const change = changes.get(name);
    if (change) return change.bytes.slice(0);
    const known = change === undefined && entries.get(name);
    if (!known) throw new Error(`The packs have no file “${name}”`);
    return (await pack(known.file)).file(name);
  }

  /** A picture with exactly the pixels of the file. */
  async function image(name) {
    const type = name.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
    const blob = new Blob([await bytes(name)], { type });
    return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  }

  /** A decoded sound. */
  async function sound(name, audioContext) {
    return audioContext.decodeAudioData(await bytes(name));
  }

  // ---- changing ----

  /** Adds or replaces a file; `extra` is its extra data. */
  function put(name, data, extra = {}) {
    const copy = ArrayBuffer.isView(data)
      ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
      : data.slice(0);
    const { name: _n, size: _s, at: _a, from: _f, start: _t, ...rest } = extra;
    const entry = { name, size: copy.byteLength, ...rest };
    desk.change([], [['put', entry]]); // the engine refuses bad names and sizes
    changes.set(name, { bytes: copy, entry });
  }

  function remove(name) {
    if (!info(name)) throw new Error(`The packs have no file “${name}”`);
    if (entries.has(name)) changes.set(name, null);
    else changes.delete(name);
  }

  async function rename(old, name) {
    if (info(name)) throw new Error(`The file “${name}” is already in the packs`);
    const extra = info(old);
    put(name, await bytes(old), extra);
    remove(old);
  }

  /** The container that takes new files of a folder: the last one that has the folder. */
  function packFor(name) {
    const folder = folderOf(name);
    const having = manifest.packs.filter((line) => line.folders.includes(folder));
    if (having.length) return having[having.length - 1].file;
    return 'added.pak';
  }

  /** name of a container that is not taken yet, made from `file`. */
  function freeName(file, taken) {
    for (let k = 2; ; k++) {
      const name = file.replace(/(-\d+)?\.pak$/, `-${k}.pak`);
      if (!taken.has(name)) return name;
    }
  }

  /** Writes one changed container anew; it may become several, when it grew too large. */
  async function rewrite(file, edits, taken) {
    const line = manifest.packs.find((other) => other.file === file);
    const old = line && (await pack(file));
    const bytes = await old?.whole();
    const sources = [];
    const start = (line?.entries ?? []).map((entry) => {
      const [at, size] = old.places.get(entry.name);
      return { ...entry, size, from: sources.push(new Uint8Array(bytes, at, size)) - 1 };
    });
    const steps = edits.map(([name, change]) =>
      change ? ['put', { ...change.entry, from: sources.push(new Uint8Array(change.bytes)) - 1 }] : ['remove', name],
    );
    const result = desk.change(start, steps);
    if (!result.length) return [];
    return desk.split(result).map((group, i) => {
      const part = group.map((k) => result[k]);
      const name = i ? freeName(file, taken) : file;
      taken.add(name);
      const blob = new Blob(desk.build(part.map(plainEntry), (_, k) => sources[part[k].from]));
      const { first } = manifest.packs.find((line) => line.file === file) ?? {};
      return { file: name, blob, line: { ...PackDesk.manifestLine(name, blob.size, part), ...(first && { first }) } };
    });
  }

  /** The containers as they would be with the changes written in: { files: { name: Blob }, removed, packs }. */
  async function written() {
    const byFile = new Map();
    for (const [name, change] of changes) {
      const file = entries.get(name)?.file ?? packFor(name);
      if (!byFile.has(file)) byFile.set(file, []);
      byFile.get(file).push([name, change]);
    }
    const taken = new Set(manifest.packs.map((line) => line.file));
    const files = {};
    const removed = [];
    const packs = [...manifest.packs];
    for (const [file, edits] of byFile) {
      const parts = await rewrite(file, edits, taken);
      const at = packs.findIndex((line) => line.file === file);
      packs.splice(at < 0 ? packs.length : at, at < 0 ? 0 : 1, ...parts.map((part) => part.line));
      if (!parts.length) removed.push(file);
      for (const part of parts) files[part.file] = part.blob;
    }
    return { files, removed, packs };
  }

  /** Keeps a list, its changed containers and the notes on them on this computer, and only then uses them. */
  async function keep(next, files, nextLedger, nextConflicts) {
    if (problem) throw new Error(problem);
    if (typeof indexedDB !== 'undefined') {
      const record = { signature, manifest: next, files, ledger: nextLedger, conflicts: nextConflicts };
      await stored('readwrite', (store) => store.put(record, url));
    }
    manifest = next;
    local = files;
    ledger = nextLedger;
    conflicts = nextConflicts;
    loaded = new Map();
    changes = new Map();
    read();
  }

  /**
   * Writes the changed containers. Gives { files: { name: Blob }, removed: [names], manifest } and keeps them on this
   * computer, so that the changes are there after a reload.
   */
  async function save() {
    if (problem) throw new Error(problem);
    const notes = new Map(ledger);
    for (const name of changes.keys()) {
      if (!notes.has(name)) notes.set(name, { base: await committed(name) });
      // back to what it was made from: no change of the person's any more
      if (!conflicts.has(name) && same(await current(name), notes.get(name).base)) notes.delete(name);
    }
    const { files, removed, packs } = await written();
    const next = new Map(local);
    for (const [name, blob] of Object.entries(files)) next.set(name, blob);
    for (const name of removed) next.delete(name);
    await keep({ packs }, next, notes, conflicts);
    return { files, removed, manifest };
  }

  /** The container in which a saved file lies. */
  function fileOf(name) {
    return entries.get(name)?.file;
  }

  /** A whole container as a file. */
  async function blob(file) {
    return local.get(file) ?? new Blob([await (await pack(file)).whole()]);
  }

  /** Forgets all changes made on this computer. With conflicts unresolved a copy of them stays. */
  async function reset() {
    const record = await stored('readonly', (store) => store.get(url));
    if (record && (conflicts.size || problem)) await backUp(record, 'reset');
    await stored('readwrite', (store) => store.delete(url));
    await open(url, { engine: desk.module, idle: desk.idle });
  }

  // ---- conflicts ----

  /** Files changed on both sides: [{ name, base, mine, theirs }], each version an entry or null. */
  function conflictList() {
    return [...conflicts].map(([name, { base, theirs }]) => ({
      name,
      base: base?.entry ?? null,
      theirs: theirs?.entry ?? null,
      mine: info(name) ?? null,
    }));
  }

  /** The bytes of one side of a conflict: 'base', 'theirs' or 'mine'; null when that side has no file. */
  async function conflictBytes(name, side) {
    if (!conflicts.has(name)) throw new Error(`“${name}” has no conflicting changes`);
    if (side === 'mine') return info(name) ? bytes(name) : null;
    return conflicts.get(name)[side]?.bytes.slice().buffer ?? null;
  }

  /** Settles a conflict with 'mine' or 'theirs', and saves. */
  async function resolve(name, side) {
    const conflict = conflicts.get(name);
    if (!conflict) throw new Error(`“${name}” has no conflicting changes`);
    if (side === 'theirs') {
      if (conflict.theirs) put(name, conflict.theirs.bytes, conflict.theirs.entry);
      else if (info(name)) remove(name);
    }
    conflicts.delete(name);
    await save();
    if (!conflicts.size) await dropBackUps();
  }

  // ---- the project in one file ----

  /** Puts files into one project file; `header` is what its first entry, project.json, says. */
  async function box(header, files) {
    const sums = Object.fromEntries(files.map(([name, bytes]) => [name, sumOf(bytes)]));
    const about = new TextEncoder().encode(JSON.stringify({ ...header, sums }));
    const contents = [['project.json', about], ...files];
    const list = contents.map(([name, bytes]) => ({ name, size: bytes.length }));
    return new Blob(desk.build(list, (_, i) => contents[i][1], 'bleed_engine_pack_project_header'));
  }

  /** Opens a project file of one kind and checks that nothing in it is damaged: { about, files: name → bytes }. */
  async function unbox(file, format) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const files = new Map();
    let inside;
    try {
      inside = desk.index(bytes, 'bleed_engine_pack_project_index');
    } catch (error) {
      throw new Error(`Cannot read the project file. ${error.message}`);
    }
    for (const entry of inside) files.set(entry.name, bytes.subarray(entry.start, entry.start + entry.size));
    let about;
    try {
      about = JSON.parse(new TextDecoder().decode(files.get('project.json')));
    } catch {
      throw new Error('This is not a project file: it has no project.json');
    }
    if (about?.format !== format) {
      const wanted = format === 'bleed-engine-project' ? 'a whole project' : 'changes of a project';
      throw new Error(`This is not a file with ${wanted}`);
    }
    if (about.version !== 2) throw new Error('This file was made by another version of the editor and cannot be read');
    files.delete('project.json');
    for (const [name, sum] of Object.entries(about.sums)) {
      if (!files.has(name) || sumOf(files.get(name)) !== sum) throw new Error(`The file is damaged: “${name}”`);
    }
    return { about, files };
  }

  /** Writes versions of files into a project: their entries for project.json, their bytes under `folder`. */
  function describeVersions(folder, versions, contents) {
    const described = {};
    for (const [name, version] of versions) {
      described[name] = version?.entry ?? null;
      if (version) contents.push([`${folder}/${name}`, version.bytes]);
    }
    return described;
  }

  /** Reads them back: name → version or null. */
  function readVersions(folder, described, files) {
    return new Map(
      Object.entries(described).map(([name, entry]) => {
        if (!entry) return [name, null];
        const data = files.get(`${folder}/${name}`);
        if (!data || data.length !== entry.size) throw new Error(`The file lacks “${name}”`);
        return [name, { entry, bytes: data.slice() }];
      }),
    );
  }

  /** The person's changed files with what each was made from: name → base. */
  async function basesOfChanges() {
    const bases = new Map();
    for (const [name, { base }] of ledger) bases.set(name, base);
    for (const name of changes.keys()) if (!bases.has(name)) bases.set(name, await committed(name));
    return new Map([...bases].sort(([a], [b]) => (a < b ? -1 : 1)));
  }

  /** What both kinds of project files say about the person's changes and the unresolved conflicts. */
  async function notesInto(contents) {
    return {
      changed: describeVersions('base', await basesOfChanges(), contents),
      conflictBases: describeVersions('was', [...conflicts].map(([name, c]) => [name, c.base]), contents),
      conflictTheirs: describeVersions('theirs', [...conflicts].map(([name, c]) => [name, c.theirs]), contents),
    };
  }

  function conflictsFrom(about, files) {
    const was = readVersions('was', about.conflictBases, files);
    const theirs = readVersions('theirs', about.conflictTheirs, files);
    return new Map([...was].map(([name, base]) => [name, { base, theirs: theirs.get(name) }]));
  }

  /** The whole project, with the changes made here, as one Blob. */
  async function exportProject() {
    const { files, packs } = await written();
    const contents = [];
    for (const line of packs) {
      const container = files[line.file] ?? (await blob(line.file));
      contents.push([`packs/${line.file}`, new Uint8Array(await container.arrayBuffer())]);
    }
    const notes = await notesInto(contents);
    return box({ format: 'bleed-engine-project', version: 2, from: signature, manifest: { packs }, ...notes }, contents);
  }

  /**
   * Takes a whole project from a file: from now on the page reads it, after a reload too. A project made over another
   * version of the game brings only its own changes, laid on this one.
   */
  async function importProject(file) {
    const { about, files } = await unbox(file, 'bleed-engine-project');
    const containers = new Map();
    for (const line of about.manifest.packs) {
      const bytes = files.get(`packs/${line.file}`);
      if (!bytes) throw new Error(`The project file lacks the container “${line.file}”`);
      const inside = new Map(desk.index(bytes).map((entry) => [entry.name, entry.size]));
      const agrees = line.entries.length === inside.size && line.entries.every((e) => inside.get(e.name) === e.size);
      if (!agrees) throw new Error(`The container “${line.file}” does not agree with the list of the project`);
      containers.set(line.file, new Blob([bytes]));
    }
    const bases = readVersions('base', about.changed, files);
    const theirs = conflictsFrom(about, files);
    const previous = await stored('readonly', (store) => store.get(url));
    if (previous?.ledger?.size || previous?.conflicts?.size) await backUp(previous, 'import');
    if (about.from === signature) {
      const notes = new Map([...bases].map(([name, base]) => [name, { base }]));
      await keep(about.manifest, containers, notes, theirs);
      return;
    }
    const record = { manifest: about.manifest, files: containers, ledger: new Map(), conflicts: theirs };
    for (const [name, base] of bases) record.ledger.set(name, { base });
    await layOn(await changesOf(record), { ...record, signature: about.from });
  }

  /** Only what the person changed, with what it was made from, as a small project file. */
  /** Names of the files that differ from the published game on this computer. */
  async function changed() {
    const out = [];
    for (const [name, base] of await basesOfChanges()) {
      if (!same(await current(name), base)) out.push(name);
    }
    return out;
  }

  async function exportChanges() {
    const contents = [];
    const mine = [];
    for (const [name, base] of await basesOfChanges()) {
      const now = await current(name);
      if (!same(now, base)) mine.push([name, now]);
    }
    const described = describeVersions('files', mine, contents);
    const bases = describeVersions('base', await basesOfChanges(), contents);
    return box({ format: 'bleed-engine-changes', version: 2, from: signature, files: described, changed: bases }, contents);
  }

  /**
   * Puts the changes of a file over what is here and saves. A file changed here and there stays as in the file and is
   * noted as a conflict. Gives { put, removed, conflicts, otherGame }.
   */
  async function importChanges(file) {
    const { about, files } = await unbox(file, 'bleed-engine-changes');
    const mine = readVersions('files', about.files, files);
    const bases = readVersions('base', about.changed, files);
    const puts = [...mine].filter(([, version]) => version);
    desk.change([], puts.map(([, v]) => ['put', v.entry])); // refuses bad names and sizes before anything changes
    const unsaved = new Map(changes);
    const known = new Map(conflicts);
    const result = { put: 0, removed: 0, conflicts: 0, otherGame: about.from !== signature };
    try {
      for (const [name, version] of mine) {
        const here = await current(name);
        if (same(here, version)) continue;
        if (!same(here, bases.get(name))) {
          conflicts.set(name, { base: bases.get(name), theirs: here });
          result.conflicts++;
        }
        if (version) put(name, version.bytes, version.entry);
        else remove(name);
        result[version ? 'put' : 'removed']++;
      }
      await save();
    } catch (error) {
      changes = unsaved;
      conflicts = known;
      throw error;
    }
    return result;
  }

  /** Lets go of what reading has left behind: the pieces of the containers and an engine that can be started again. */
  function rest() {
    OpenPack.letGo(0);
    if (desk?.idle) desk.rest();
  }

  return {
    open,
    rest,
    info,
    isFirst,
    list,
    load,
    bytes,
    raw,
    textOf,
    image,
    sound,
    put,
    remove,
    rename,
    save,
    fileOf,
    blob,
    reset,
    conflicts: conflictList,
    conflictBytes,
    resolve,
    exportProject,
    importProject,
    exportChanges,
    importChanges,
    changed,
    get problem() {
      return problem;
    },
    get manifest() {
      return manifest;
    },
  };
})();

if (typeof module !== 'undefined') module.exports = { PackDesk, folderOf, sumOf, Packs };
