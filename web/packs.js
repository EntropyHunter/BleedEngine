/*
 * The page's store of packs: the containers with textures, sounds and other files (see "Kontener .pak" in PLAN.md).
 * Everything about the format is done by the engine (krew.wasm, engine/pack/); this file only moves bytes.
 *
 *   await Packs.open('packs/packs.json');            the list of what lies where
 *   Packs.info(name), Packs.list(folder)             known without loading any pack
 *   await Packs.bytes(name) / image(name) / sound(name, audioContext)
 *   await Packs.load(folder)                         loads ahead
 *   Packs.put / remove / rename, await Packs.save()  for the editor; saved changes stay in IndexedDB
 *
 * The tools in node use `PackDesk` from here too.
 */
'use strict';

/** Calls the pack functions of the engine. */
class PackDesk {
  /** `module` is the compiled krew.wasm. */
  constructor(module) {
    this.module = module;
    const stubs = new Proxy({}, { get: (_, name) => (name.startsWith('js_address') ? (at) => at : () => 0) });
    this.wasm = new WebAssembly.Instance(module, { env: stubs }).exports;
    const stack = 1 << 20;
    this.wasm.stack.value = ((this.wasm.blood_alloc(stack, 16) + stack) & ~15) >>> 0;
    this.desk = this.wasm.krew_pack_new();
  }

  /** Writes a request, calls, and gives a copy of the answer; a refusal is thrown with the engine's message. */
  call(name, request, ...args) {
    const at = this.wasm.krew_pack_room(this.desk, request.length) >>> 0;
    new Uint8Array(this.wasm.memory.buffer).set(request, at);
    const result = this.wasm[name](this.desk, ...args);
    const length = result >= 0 ? result : -1 - result;
    const from = this.wasm.krew_pack_answer(this.desk) >>> 0;
    const answer = new Uint8Array(this.wasm.memory.buffer).slice(from, from + length);
    if (result < 0) throw new Error(new TextDecoder().decode(answer));
    return answer;
  }

  json(name, value, ...args) {
    const request = new TextEncoder().encode(JSON.stringify(value));
    return JSON.parse(new TextDecoder().decode(this.call(name, request, ...args)));
  }

  /** Where the data of a container starts, from its first 12 bytes. */
  static dataStart(head) {
    const length = new DataView(head.buffer, head.byteOffset, head.byteLength).getUint32(8, true);
    return Math.ceil((12 + length) / 16) * 16;
  }

  /** The index of a whole container: [{ name, start, size, …extra }]. */
  index(pack) {
    const head = pack.length < 12 ? pack : pack.subarray(0, Math.min(pack.length, PackDesk.dataStart(pack)));
    const answer = this.call('krew_pack_index', head, pack.length);
    return JSON.parse(new TextDecoder().decode(answer));
  }

  /** Splits entries [{ name, size, …extra }] into containers: lists of their numbers. */
  split(entries) {
    return this.json('krew_pack_split', entries);
  }

  /** Applies ['put', entry], ['remove', name] and ['rename', old, new] to entries [{ name, size, from, …extra }]. */
  change(entries, changes) {
    return this.json('krew_pack_change', [entries, changes]);
  }

  /**
   * The parts of one container, in order. `entries` are [{ name, size, …extra }] and `data` gives the bytes of an
   * entry. `new Blob(parts)` or `Buffer.concat(parts)` is the file.
   */
  build(entries, data) {
    const request = new TextEncoder().encode(JSON.stringify(entries));
    const parts = [this.call('krew_pack_header', request)];
    let written = 0;
    entries.forEach((entry, i) => {
      const gap = (16 - (written % 16)) % 16;
      if (gap) parts.push(new Uint8Array(gap));
      const bytes = data(entry, i);
      if (bytes.byteLength !== entry.size) throw new Error(`Plik „${entry.name}” ma inną długość niż w spisie`);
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

/** A folder as a prefix of names: "a/b" and "a/b/" are the same, "" is everything. */
function prefixOf(folder) {
  return folder === '' || folder.endsWith('/') ? folder : `${folder}/`;
}

const Packs = (() => {
  const DATABASE = 'krew-packs';

  let desk = null;
  let base = '';
  let url = '';
  let signature = '';
  let manifest = { packs: [] };
  /** name → { file, entry } as saved in the packs. */
  let entries = new Map();
  /** name → { bytes, entry } for a file that was put, or null for a removed one; not saved yet. */
  let changes = new Map();
  /** file → promise of { buffer, places: name → [start, size] }. */
  let loaded = new Map();
  /** Containers changed on this computer: file → Blob. */
  let local = new Map();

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

  /** Saved changes are used only while the packs on the server are the ones they were made from. */
  async function restore() {
    if (typeof indexedDB === 'undefined') return;
    const saved = await stored('readonly', (store) => store.get(url)).catch(() => undefined);
    if (!saved || saved.signature !== signature) return;
    manifest = saved.manifest;
    local = saved.files;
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
    if (!answer.ok) throw new Error(`Nie ma silnika ${engine} (${answer.status})`);
    return WebAssembly.compile(await answer.arrayBuffer());
  }

  /** Reads packs.json. `engine` is krew.wasm: its address or the compiled module. */
  async function open(address, { engine = 'krew.wasm' } = {}) {
    url = new URL(address, document.baseURI).href;
    base = url.slice(0, url.lastIndexOf('/') + 1);
    const [module, answer] = await Promise.all([engineModule(engine), fetch(url)]);
    if (!answer.ok) throw new Error(`Nie ma spisu kontenerów ${address} (${answer.status})`);
    const text = await answer.text();
    desk = new PackDesk(module);
    signature = hash(text);
    manifest = JSON.parse(text);
    changes = new Map();
    loaded = new Map();
    local = new Map();
    await restore();
    read();
  }

  async function fetchPack(file) {
    const saved = local.get(file);
    const answer = saved ? new Response(saved) : await fetch(base + file);
    if (!answer.ok) throw new Error(`Nie ma kontenera ${file} (${answer.status})`);
    const buffer = await answer.arrayBuffer();
    const places = new Map();
    for (const entry of desk.index(new Uint8Array(buffer))) places.set(entry.name, [entry.start, entry.size]);
    return { buffer, places };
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

  /** A fresh copy of the bytes of a file. */
  async function bytes(name) {
    const change = changes.get(name);
    if (change) return change.bytes.slice(0);
    const known = change === undefined && entries.get(name);
    if (!known) throw new Error(`W kontenerach nie ma pliku „${name}”`);
    const { buffer, places } = await pack(known.file);
    const [start, size] = places.get(name);
    return buffer.slice(start, start + size);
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
    if (!info(name)) throw new Error(`W kontenerach nie ma pliku „${name}”`);
    if (entries.has(name)) changes.set(name, null);
    else changes.delete(name);
  }

  async function rename(old, name) {
    if (info(name)) throw new Error(`Plik „${name}” już jest w kontenerach`);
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
    const old = line ? await pack(file) : { buffer: new ArrayBuffer(0), places: new Map() };
    const sources = [];
    const start = (line?.entries ?? []).map((entry) => {
      const [at, size] = old.places.get(entry.name);
      return { ...entry, size, from: sources.push(new Uint8Array(old.buffer, at, size)) - 1 };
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
      return { file: name, blob, line: PackDesk.manifestLine(name, blob.size, part) };
    });
  }

  /**
   * Writes the changed containers. Gives { files: { name: Blob }, removed: [names], manifest } and keeps them on this
   * computer, so that the changes are there after a reload.
   */
  async function save() {
    const byFile = new Map();
    for (const [name, change] of changes) {
      const file = entries.get(name)?.file ?? packFor(name);
      if (!byFile.has(file)) byFile.set(file, []);
      byFile.get(file).push([name, change]);
    }
    const taken = new Set(manifest.packs.map((line) => line.file));
    const files = {};
    const removed = [];
    const lines = [...manifest.packs];
    for (const [file, edits] of byFile) {
      const written = await rewrite(file, edits, taken);
      const at = lines.findIndex((line) => line.file === file);
      lines.splice(at < 0 ? lines.length : at, at < 0 ? 0 : 1, ...written.map((w) => w.line));
      if (!written.length) removed.push(file);
      for (const w of written) files[w.file] = w.blob;
    }
    manifest = { packs: lines };
    for (const [name, blob] of Object.entries(files)) {
      local.set(name, blob);
      loaded.delete(name);
    }
    for (const name of removed) {
      local.delete(name);
      loaded.delete(name);
    }
    changes = new Map();
    read();
    if (typeof indexedDB !== 'undefined') {
      await stored('readwrite', (store) => store.put({ signature, manifest, files: local }, url));
    }
    return { files, removed, manifest };
  }

  /** The container in which a saved file lies. */
  function fileOf(name) {
    return entries.get(name)?.file;
  }

  /** A whole container as a file. */
  async function blob(file) {
    return local.get(file) ?? new Blob([(await pack(file)).buffer]);
  }

  /** Forgets all changes made on this computer. */
  async function reset() {
    await stored('readwrite', (store) => store.delete(url));
    await open(url, { engine: desk.module });
  }

  return {
    open,
    info,
    list,
    load,
    bytes,
    image,
    sound,
    put,
    remove,
    rename,
    save,
    fileOf,
    blob,
    reset,
    get manifest() {
      return manifest;
    },
  };
})();

if (typeof module !== 'undefined') module.exports = { PackDesk, folderOf };
