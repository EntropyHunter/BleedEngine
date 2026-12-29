/* What only a browser can do with files: the packs, a folder on the disk, downloads, pictures and sounds. */
const encoder = new TextEncoder();

export class Files {
  constructor() {
    /** Everything saved here since the page was opened: these files can be taken out. */
    this.saved = new Set();
    this.pending = new Set();
    this.textures = [];
    this.pictures = [];
  }

  async open(packs, module) {
    await Packs.open(packs, { engine: module });
  }

  /** Reads all textures; gives what the window wants to know about them. */
  async readTextures() {
    const list = Packs.list('textures/').map((file) => ({ file, ...Packs.info(file) })).sort((a, b) => a.layer - b.layer);
    const images = await Promise.all(list.map(({ file }) => Packs.image(file)));
    const textures = list.map(({ file, layer, texture, coverage }, i) => {
      const name = texture ?? file.slice('textures/'.length, -'.png'.length);
      this.pictures[layer] = images[i];
      return { name, layer, coverage: coverage ?? 1, file };
    });
    for (let i = 0; i < this.pictures.length; i++) this.pictures[i] ??= images[0];
    this.side = images[0]?.width ?? 128;
    return textures;
  }

  list() {
    return Packs.list('').map((file) => ({ file, size: Packs.info(file)?.size ?? 0 }));
  }

  read(name) {
    return Packs.bytes(name);
  }

  write(name, text) {
    Packs.put(name, encoder.encode(text), Packs.info(name));
    this.pending.add(name);
  }

  async save() {
    await Packs.save();
    for (const name of this.pending) this.saved.add(name);
    const changed = new Set([...(await this.changedBefore()), ...this.pending]);
    (await this.store('readwrite')).put([...changed], 'changed');
    this.pending.clear();
  }

  /** Writes the saved files into a folder that the person points at; says how many. */
  async toFolder() {
    const root = await window.showDirectoryPicker({ mode: 'readwrite' });
    for (const name of this.saved) {
      const steps = name.split('/');
      const file = steps.pop();
      let folder = root;
      for (const step of steps) folder = await folder.getDirectoryHandle(step, { create: true });
      const out = await (await folder.getFileHandle(file, { create: true })).createWritable();
      await out.write(await Packs.bytes(name));
      await out.close();
    }
    return this.saved.size;
  }

  /** Downloads the changed containers and the list of them; says how many. */
  async download() {
    const files = new Set([...this.saved].map((name) => Packs.fileOf(name)).filter(Boolean));
    if (!files.size) return 0;
    const link = (name, blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    };
    for (const file of files) link(file, await Packs.blob(file));
    link('packs.json', new Blob([JSON.stringify(Packs.manifest)], { type: 'application/json' }));
    return files.size + 1;
  }

  /** Names of the files that were ever saved in this browser. */
  async changedBefore() {
    const store = await this.store('readonly');
    return new Promise((done) => {
      const get = store.get('changed');
      get.onsuccess = () => done(get.result ?? []);
      get.onerror = () => done([]);
    });
  }

  /** Saved changes as the game wants them: the served files are replaced by these. */
  async forGame() {
    const texts = {};
    for (const name of await this.changedBefore()) {
      if ((name.endsWith('.json') || name.endsWith('.krew')) && Packs.info(name)) texts[name] = new TextDecoder().decode(await this.read(name));
    }
    return inGame(texts);
  }

  /** A text of the editor itself, kept in this browser and not among the game's files. */
  async keep(text) {
    const store = await this.store('readwrite');
    store.put(text, 'history');
  }

  async recall() {
    const store = await this.store('readonly');
    return new Promise((done) => {
      const get = store.get('history');
      get.onsuccess = () => done(get.result ?? '');
      get.onerror = () => done('');
    });
  }

  async store(mode) {
    this.base ??= await new Promise((done, fail) => {
      const open = indexedDB.open('krew-editor', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('texts');
      open.onsuccess = () => done(open.result);
      open.onerror = () => fail(open.error);
    });
    return this.base.transaction('texts', mode).objectStore('texts');
  }

  async reset() {
    await Packs.reset();
    (await this.store('readwrite')).delete('changed');
  }

  async play(name) {
    this.audio ??= new AudioContext();
    this.sound?.stop();
    const source = this.audio.createBufferSource();
    source.buffer = await Packs.sound(name, this.audio);
    source.connect(this.audio.destination);
    source.start();
    this.sound = source;
    return source.buffer.duration;
  }

  /** Asks for a picture and puts it into the packs as a texture; says its name, or nothing. */
  async importPicture() {
    const file = await new Promise((done) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = () => done(input.files[0]);
      input.oncancel = () => done(undefined);
      input.click();
    });
    if (!file) return undefined;
    const name = file.name.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '_');
    const known = Packs.list('textures/').map((at) => ({ at, ...Packs.info(at) }));
    const old = known.find((t) => (t.texture ?? t.at.slice(9, -4)) === name);
    const layer = old?.layer ?? known.reduce((most, t) => Math.max(most, t.layer + 1), 0);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = this.side;
    canvas.getContext('2d').drawImage(await createImageBitmap(file), 0, 0, this.side, this.side);
    const png = await new Promise((done) => canvas.toBlob(done, 'image/png'));
    Packs.put(old?.at ?? `textures/${name}.png`, new Uint8Array(await png.arrayBuffer()), { texture: name, layer, coverage: 1 });
    await Packs.save();
    return name;
  }
}

/** The editor's names of files as paths in the game folder. */
export function inGame(texts) {
  const paths = {};
  for (const [name, text] of Object.entries(texts)) {
    paths[name.startsWith('scripts/') || name.startsWith('data/') ? name : `data/${name}`] = text;
  }
  return paths;
}
