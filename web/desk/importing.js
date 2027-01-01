/*
 * The page's part of "File › Import…", of files dropped on the editor and of "Add basics…" (desk/importing.blood).
 * The engine reads the 3D files; only a browser can choose files and read pictures and sounds.
 */
import { addRecording } from './tune.js';

const MODELS = /\.(obj|gltf|glb)$/i;
/** Files that a 3D file needs beside it. */
const BESIDE = /\.(mtl|bin)$/i;
const PICTURES = /\.(png|jpe?g|webp)$/i;
const SOUNDS = /\.(mp3|ogg|wav)$/i;
const ALL = '.obj,.mtl,.gltf,.glb,.bin,.png,.jpg,.jpeg,.webp,.mp3,.ogg,.wav';

/** The name in the game of a file: no extension, only letters, digits, `_` and `-`. */
const cleanName = (file) => file.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'file';

export class Importer {
  /** `hear` tells the window something. */
  constructor(files, editor, hear) {
    Object.assign(this, { files, editor, hear });
    /** What waits for the engine to have read the 3D files. */
    this.waiting = null;
    /** One import after another. */
    this.queue = Promise.resolve();
    /** The list of the basics and their files, read at the start so that they need no network later. */
    this.basics = [];
    this.basicFiles = new Map();
  }

  /** Reads the ready basics that packing put beside the editor, if it did. */
  async loadBasics() {
    const answer = await fetch('basics/index.json').catch(() => null);
    if (!answer?.ok) return [];
    this.basics = await answer.json();
    const names = this.basics.map((basic) => basic.file);
    Promise.all(names.map((file) => this.basicFile(file))).catch((error) => console.warn(error));
    return this.basics;
  }

  async basicFile(file) {
    if (!this.basicFiles.has(file)) {
      const answer = await fetch(`basics/${file}`);
      if (!answer.ok) throw new Error(`There is no file basics/${file}`);
      this.basicFiles.set(file, await answer.blob());
    }
    return this.basicFiles.get(file);
  }

  async pick(picturesOnly) {
    const list = await this.files.pickAll(picturesOnly ? 'image/*' : ALL);
    if (list.length) await this.run(list);
  }

  /** Takes in a list of files. */
  run(list) {
    const done = this.queue.then(() => this.take(list)).catch((error) => this.notice([error.message]));
    this.queue = done;
    return done;
  }

  /** Shows what was done, a line for each thing. */
  notice(lines) {
    console.log(lines.join(' '));
    this.hear({ do: 'notice', lines });
  }

  async take(list) {
    const of = (kind) => list.filter((file) => kind.test(file.name));
    const models = of(MODELS);
    /** A picture of a model may lie in its binary file. */
    this.beside = [...models, ...of(BESIDE)];
    const pictures = of(PICTURES);
    const notes = list.filter((file) => ![MODELS, BESIDE, PICTURES, SOUNDS].some((kind) => kind.test(file.name)))
      .map((file) => `“${file.name}” was not imported: the editor reads OBJ, glTF, PNG, JPG, WebP, MP3, OGG and WAV.`);
    let answer = { textures: [], notes: [] };
    if (models.length) {
      // Of a picture the engine needs only the name.
      for (const file of [...models, ...of(BESIDE), ...pictures]) {
        const bytes = PICTURES.test(file.name) ? new ArrayBuffer(0) : await file.arrayBuffer();
        this.editor.file(`import:${cleanName(file.name)}/${file.name}`, bytes);
      }
      const read = new Promise((done) => (this.waiting = done));
      this.hear({ do: 'importModels', textures: this.files.known() });
      answer = await read;
    } else {
      notes.push(...of(BESIDE).map((file) => `“${file.name}” belongs to a 3D file: choose them together.`));
    }
    notes.push(...answer.notes);

    let textures = 0;
    for (const wanted of answer.textures) {
      textures++;
      if (await this.modelTexture(wanted, pictures)) continue;
      notes.push(`The picture of texture “${wanted.name}” cannot be read; it is white.`);
      await this.files.putTexture(wanted.name, this.white(), wanted.owner);
    }
    const taken = new Set(answer.textures.map((wanted) => wanted.from));
    for (const file of pictures.filter((one) => !taken.has(one.name))) {
      const name = cleanName(file.name);
      const replaced = await this.files.putTexture(name, file).catch(() => null);
      if (replaced === null) notes.push(`“${file.name}” was not imported: it cannot be read as a picture.`);
      else {
        textures++;
        notes.push(replaced ? `Texture “${name}” is replaced.` : `Texture “${name}” is in the pack.`);
      }
    }

    const sounds = [];
    for (const file of of(SOUNDS)) {
      try {
        const added = await addRecording(file);
        sounds.push(added);
        notes.push(added.replaced ? `Sound “${added.title}” is replaced.` : `Sound “${added.title}” is in the pack.`);
      } catch {
        notes.push(`“${file.name}” was not imported: it cannot be read as a sound.`);
      }
    }

    await this.stored(textures, sounds);
    if (notes.length) this.notice(notes);
  }

  /** The engine has written the models. */
  imported(order) {
    this.waiting?.(order);
    this.waiting = null;
  }

  /** A texture that a model asks for, from the chosen files or from inside one; false when it cannot be read. */
  async modelTexture({ name, owner, from, at, size, kind }, pictures) {
    try {
      let picture = this.white();
      if (from) {
        const source = from.startsWith('data:') ? await (await fetch(from)).blob() : pictures.concat(this.beside).find((file) => file.name === from);
        picture = new Blob([size ? source.slice(at, at + size) : source], { type: kind || source.type });
      }
      await this.files.putTexture(name, picture, owner);
      return true;
    } catch (error) {
      console.warn(error);
      return false;
    }
  }

  white() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 4;
    const ink = canvas.getContext('2d');
    ink.fillStyle = '#fff';
    ink.fillRect(0, 0, 4, 4);
    return canvas;
  }

  /** Saves what was put into the packs and shows it. */
  async stored(textures, sounds) {
    if (!textures && !sounds.length) return;
    await Packs.save();
    if (textures) {
      this.hear({ do: 'textures', textures: await this.files.readTextures(), side: this.files.side });
      this.files.dropPictures();
    }
    if (sounds.length) this.hear({ do: 'added', files: sounds });
  }

  /** Copies one of the ready basics into the game, with the textures it needs; what is there already stays. */
  async basic(kind, name) {
    const found = this.basics.find((basic) => basic.kind === kind && basic.name === name);
    if (!found) return;
    const notes = [];
    let textures = 0;
    const sounds = [];
    const have = () => new Set(this.files.known().map((t) => t.name));
    if (kind === 'sound') {
      if (Packs.info(`sounds/effects/own/${name}.wav`)) notes.push(`Sound “${name}” is in the game already.`);
      else {
        sounds.push(await addRecording(new File([await this.basicFile(found.file)], `${name}.wav`)));
        notes.push(`Sound “${sounds[0].title}” is in the pack.`);
      }
    } else {
      for (const texture of kind === 'texture' ? [name] : found.textures) {
        if (have().has(texture)) {
          notes.push(`The game has a texture “${texture}” already; it is kept.`);
          continue;
        }
        const basic = this.basics.find((one) => one.kind === 'texture' && one.name === texture);
        await this.files.putTexture(texture, await this.basicFile(basic.file), `basics/${texture}`);
        textures++;
        notes.push(`Texture “${texture}” is in the pack.`);
      }
    }
    await this.stored(textures, sounds);
    if (kind === 'model') {
      this.hear({ do: 'basicModel', name, value: await (await this.basicFile(found.file)).text() });
      notes.unshift(`Model “${name}” is in the Models list.`);
    }
    this.notice(notes);
  }
}
