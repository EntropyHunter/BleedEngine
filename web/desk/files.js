/* What only a browser can do with files: the packs, a folder on the disk, downloads, pictures and sounds. */
const encoder = new TextEncoder();

/** The width that most of the pictures have; the others are fitted to it. */
function usualSide(images) {
  const times = new Map();
  for (const { width } of images) times.set(width, (times.get(width) ?? 0) + 1);
  return [...times].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 128;
}

/** The engine's copy that reads the packs is let go after this long without work (ms). */
const IDLE = 10000;
/** How many decoded pictures of textures are kept for lists and drawers; those not used for longest go first. */
const KEPT = 256;

export class Files {
  constructor() {
    this.textures = [];
    /** What the graphics card is filled from, by layer: whole only from reading until `dropPictures`. */
    this.pictures = [];
    /** By layer: the file of the texture, and the size of its picture. */
    this.textureFiles = [];
    this.sizes = [];
    /** Pictures the person painted in this session, by layer: they stand for their files. */
    this.painted = new Map();
    /** Decoded pictures by layer, the one used longest ago first. */
    this.kept = new Map();
    /** Pictures being decoded: layer → who waits for it. */
    this.coming = new Map();
  }

  async open(packs) {
    // The small engine: its copy can be let go when nothing is read and started again at once.
    await Packs.open(packs, { engine: 'bleed-engine.wasm', idle: IDLE });
  }

  /**
   * The name in the packs of a file of the editor. The editor names data files without their folder
   * (`scenes/house.json`); the packs of a built game keep them under `data/`.
   */
  at(name) {
    if (/^(scripts|textures|sounds|data)\//.test(name)) return name;
    const inData = `data/${name}`;
    if (Packs.info(inData)) return inData;
    if (Packs.info(name)) return name;
    this.dataFolder ??= Packs.list('data/').length > 0;
    return this.dataFolder ? inData : name;
  }

  /** Reads all textures; gives what the window wants to know about them. Call `dropPictures` once the window has heard it. */
  async readTextures() {
    const list = Packs.list('textures/').map((file) => ({ file, ...Packs.info(file) })).sort((a, b) => a.layer - b.layer);
    const images = await Promise.all(list.map(({ file }) => Packs.image(file)));
    this.textureFiles = [];
    this.sizes = [];
    this.painted.clear();
    this.forget();
    const textures = list.map(({ file, layer, texture, coverage }, i) => {
      const name = texture ?? file.slice('textures/'.length, -'.png'.length);
      this.pictures[layer] = images[i];
      this.textureFiles[layer] = file;
      this.sizes[layer] = { width: images[i].width, height: images[i].height };
      return { name, layer, coverage: coverage ?? 1, file, width: images[i].width, height: images[i].height };
    });
    for (let i = 0; i < this.pictures.length; i++) {
      this.pictures[i] ??= images[0];
      this.textureFiles[i] ??= list[0]?.file;
      this.sizes[i] ??= this.sizes[list[0]?.layer];
    }
    this.side = usualSide(images);
    return textures;
  }

  /** Lets go of the decoded pictures once the card has them: a thousand of them are some 70 MB. */
  dropPictures() {
    for (const picture of this.pictures) picture?.close?.();
    this.pictures.length = 0;
  }

  /**
   * Gives `use` the picture of a layer: at once when it is kept, else when it has been decoded. `use` must draw it and
   * not hold on to it.
   */
  picture(layer, use) {
    const painted = this.painted.get(layer);
    if (painted) return use(painted);
    const known = this.kept.get(layer);
    if (known) {
      this.kept.delete(layer);
      this.kept.set(layer, known);
      return use(known);
    }
    const waiting = this.coming.get(layer);
    if (waiting) {
      waiting.push(use);
      return;
    }
    const uses = [use];
    const coming = this.coming;
    coming.set(layer, uses);
    Packs.image(this.textureFiles[layer]).then(
      (picture) => {
        // The textures were read anew meanwhile: those who wait get the picture as it is now.
        if (coming !== this.coming) {
          picture.close();
          for (const one of uses) this.picture(layer, one);
          return;
        }
        coming.delete(layer);
        this.kept.set(layer, picture);
        for (const one of uses) one(picture);
        for (const [old, image] of this.kept) {
          if (this.kept.size <= KEPT) break;
          image.close();
          this.kept.delete(old);
        }
      },
      (error) => {
        coming.delete(layer);
        console.warn(error);
      },
    );
  }

  /** Drops what was kept and what is on the way. */
  forget() {
    for (const picture of this.kept.values()) picture.close();
    this.kept.clear();
    this.coming = new Map();
  }

  /** The points of a texture, row by row. */
  async points(name) {
    const picture = await createImageBitmap(new Blob([await Packs.bytes(name)], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = picture.width;
    canvas.height = picture.height;
    const ink = canvas.getContext('2d');
    ink.drawImage(picture, 0, 0);
    const bytes = new Uint8Array(ink.getImageData(0, 0, picture.width, picture.height).data.buffer);
    return { width: picture.width, height: picture.height, bytes };
  }

  /**
   * Puts the painted picture on its layer; `save` writes it into the packs too. Gives the list of textures; the window
   * hears it and then `dropPictures` is called.
   */
  async wear(name, layer, painted, save) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = this.side;
    canvas.getContext('2d').drawImage(painted, 0, 0, this.side, this.side);
    this.pictures[layer] = canvas;
    this.painted.set(layer, canvas);
    this.sizes[layer] = { width: this.side, height: this.side };
    if (save) {
      const png = await new Promise((done) => painted.toBlob(done, 'image/png'));
      Packs.put(name, new Uint8Array(await png.arrayBuffer()), Packs.info(name));
      await Packs.save();
    }
    return Packs.list('textures/').map((file) => {
      const { texture, layer, coverage } = Packs.info(file);
      const { width, height } = this.sizes[layer];
      return { name: texture ?? file.slice(9, -4), layer, coverage: coverage ?? 1, file, width, height };
    });
  }

  list() {
    return Packs.list('').map((file) => {
      const { size = 0, sound, variant } = Packs.info(file) ?? {};
      // The first take of a sound says which file the name that scripts and cues use is heard from.
      return { file: file.replace(/^data\//, ''), size, sound: sound && !variant ? sound : undefined };
    });
  }

  read(name) {
    return Packs.bytes(this.at(name));
  }

  /** Writes a text, or the bytes of one. */
  write(name, content) {
    Packs.put(this.at(name), typeof content === 'string' ? encoder.encode(content) : content, Packs.info(this.at(name)));
  }

  async save() {
    await Packs.save();
  }

  /**
   * Writes the changed files into a folder that the person points at; says how many. What the packs know about a file
   * beside its bytes, such as the layer of a texture, goes into `x.info.json` beside it, where packing looks for it.
   */
  async toFolder() {
    const root = await window.showDirectoryPicker({ mode: 'readwrite' });
    const put = async (folder, name, content) => {
      const out = await (await folder.getFileHandle(name, { create: true })).createWritable();
      await out.write(content);
      await out.close();
    };
    let count = 0;
    const changed = await Packs.changed();
    for (const name of changed.filter((one) => Packs.info(one))) {
      const steps = name.split('/');
      const file = steps.pop();
      let folder = root;
      for (const step of steps) folder = await folder.getDirectoryHandle(step, { create: true });
      await put(folder, file, await Packs.bytes(name));
      const { name: _, size, ...extra } = Packs.info(name);
      if (Object.keys(extra).length) await put(folder, `${file}.info.json`, JSON.stringify(extra));
      count += 1;
    }
    await this.dropMoved(root, changed.filter((one) => /^sounds\/(voices|takes)\//.test(one) && !Packs.info(one)));
    return count;
  }

  /** A recording that moved to another name, written above, must not stay under its old one too. */
  async dropMoved(root, names) {
    for (const name of names) {
      const steps = name.split('/');
      const file = steps.pop();
      try {
        let folder = root;
        for (const step of steps) folder = await folder.getDirectoryHandle(step);
        await folder.removeEntry(file);
        await folder.removeEntry(`${file}.info.json`);
      } catch {
        // the folder never had it
      }
    }
  }

  /** Gives a file to the person. */
  offer(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  /** Asks for a file; nothing when the person gives up. */
  pick(accept) {
    return new Promise((done) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.onchange = () => done(input.files[0]);
      input.oncancel = () => done(undefined);
      input.click();
    });
  }

  /** Downloads the changed containers and the list of them; says how many. */
  async download() {
    const files = new Set((await Packs.changed()).map((name) => Packs.fileOf(name)).filter(Boolean));
    if (!files.size) return 0;
    for (const file of files) this.offer(file, await Packs.blob(file));
    this.offer('packs.json', new Blob([JSON.stringify(Packs.manifest)], { type: 'application/json' }));
    return files.size + 1;
  }

  /** Saved changes as the game wants them: the served files are replaced by these. */
  async forGame() {
    const texts = {};
    for (const name of await Packs.changed()) {
      if ((name.endsWith('.json') || name.endsWith('.bleed')) && Packs.info(name)) texts[name] = new TextDecoder().decode(await Packs.bytes(name));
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
      const open = indexedDB.open(placeOf('bleed-engine-editor'), 1);
      open.onupgradeneeded = () => open.result.createObjectStore('texts');
      open.onsuccess = () => done(open.result);
      open.onerror = () => fail(open.error);
    });
    return this.base.transaction('texts', mode).objectStore('texts');
  }

  async reset() {
    await Packs.reset();
  }

  async play(name) {
    this.audio ??= new AudioContext();
    this.sound?.stop();
    const source = this.audio.createBufferSource();
    source.buffer = await SoundEdits.sound(name, this.audio);
    source.connect(this.audio.destination);
    source.start();
    this.sound = source;
    return source.buffer.duration;
  }

  /** The textures of the packs with what says where they came from. */
  known() {
    return Packs.list('textures/').map((at) => {
      const info = Packs.info(at);
      return { at, name: info.texture ?? at.slice(9, -4), layer: info.layer, from: info.origin ?? '' };
    });
  }

  /**
   * Puts a picture (a Blob) into the packs as a texture of the side of the game's textures, under a new layer or that
   * of the texture of the same name; the caller saves. `from` says which model or basic it came with. Says whether a
   * texture was replaced.
   */
  async putTexture(name, picture, from = '') {
    const bitmap = picture instanceof HTMLCanvasElement ? picture : await createImageBitmap(picture);
    const known = this.known();
    const old = known.find((t) => t.name === name);
    const layer = old?.layer ?? known.reduce((most, t) => Math.max(most, t.layer + 1), 0);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = this.side;
    const ink = canvas.getContext('2d');
    // A small picture made larger by a whole number of times keeps its sharp points.
    ink.imageSmoothingEnabled = this.side % bitmap.width !== 0;
    ink.drawImage(bitmap, 0, 0, this.side, this.side);
    const png = await new Promise((done) => canvas.toBlob(done, 'image/png'));
    Packs.put(old?.at ?? `textures/${name}.png`, new Uint8Array(await png.arrayBuffer()), { texture: name, layer, coverage: 1, ...(from && { origin: from }) });
    return Boolean(old);
  }

  /** Asks for files; an empty list when the person gives up. */
  pickAll(accept) {
    return new Promise((done) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.multiple = true;
      input.onchange = () => done([...input.files]);
      input.oncancel = () => done([]);
      input.click();
    });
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
