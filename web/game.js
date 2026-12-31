/*
 * Starts the game: loads the engine and gives scripts what the page itself has to do.
 * The page says where the scripts and the packs are:
 * <script src="packs.js"></script><script src="game.js" data-scripts="scripts/" data-packs="packs/packs.json">.
 */
'use strict';

/** How many milliseconds at a time go into textures that come after the start. */
const LATE_WORK = 4;

/**
 * A data file of the packs as `fetch` answers it. The engine takes `arrayBuffer()` as it is stored (JSON or the
 * compact form); `text()` and `json()` give the same as for a served file.
 */
class DataReply {
  ok = true;
  status = 200;

  constructor(stored) {
    this.stored = stored;
  }

  async arrayBuffer() {
    return this.stored;
  }

  async text() {
    return new TextDecoder().decode(Packs.textOf(this.stored));
  }

  async json() {
    return JSON.parse(await this.text());
  }
}

const Game = {
  scripts: document.currentScript.dataset.scripts,
  // The editor's play mode reads the same packs as the editor.
  packs: new URLSearchParams(location.search).get('packs') ?? document.currentScript.dataset.packs ?? 'packs/packs.json',
  /** Texts of the scripts by name, as they were compiled. */
  sources: new Map(),
  /** Files that stand in for the served ones, by path; the editor's play mode gives them. */
  files: {},
  /** In play mode: decoded textures, kept for the next start. */
  keptPictures: null,

  async read(name) {
    const answer = await Game.fetch(`${Game.scripts}${name}.bleed`);
    if (!answer.ok) throw new Error(`There is no script ${name}.bleed (${answer.status})`);
    return answer.text();
  },

  /** Like fetch, but takes what stands in for a file, then what the packs have, and only then asks the server. */
  async fetch(address, options) {
    const name = String(address).replace(/^\.?\//, '').split('?')[0];
    if (name === 'scripts.json') return Game.lists(address, options);
    const given = Game.files[name];
    if (given !== undefined) return new Response(given);
    if (Packs.info(name)) {
      if (name.startsWith('data/')) return new DataReply(await Packs.raw(name));
      return new Response(await Packs.bytes(name));
    }
    return fetch(address, options);
  },

  /**
   * scripts.json with every model and talk file of the game on its lists, so that a model made or imported in the
   * editor, or a talk file it started, is there when the game reads the list.
   */
  async lists(address, options) {
    const given = Game.files['scripts.json'];
    const answer = given === undefined ? await fetch(address, options) : new Response(given);
    if (!answer.ok) return answer;
    const lists = await answer.json();
    for (const kind of ['models', 'talks']) {
      if (!Array.isArray(lists[kind])) continue;
      const folder = `data/${kind}/`;
      const files = [...Packs.list(folder), ...Object.keys(Game.files)].filter((file) => file.startsWith(folder) && file.endsWith('.json'));
      lists[kind] = [...new Set([...lists[kind], ...files.map((file) => file.slice(folder.length, -'.json'.length))])];
    }
    return new Response(JSON.stringify(lists));
  },

  /** Reads scripts at once, but runs them in the order of the list. */
  async runScripts(names) {
    const texts = await Promise.all(names.map(Game.read));
    names.forEach((name, i) => {
      Game.sources.set(name, texts[i]);
      Game.machine.run(`${name}.bleed`, texts[i]);
    });
  },

  /** An empty canvas that scripts may read often. */
  emptyCanvas(side = 128) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    canvas.getContext('2d', { willReadFrequently: true });
    return canvas;
  },

  /** The picture of a texture; none when the packs have no such texture. */
  async textureOf(entry) {
    return entry && (Game.keptPictures?.get(entry.name) ?? (await Packs.image(entry.name)));
  },

  /** Puts the picture of a texture into a canvas, or a loud colour when there is none. */
  paintTexture(canvas, entry, picture) {
    const pen = canvas.getContext('2d');
    if (!picture) {
      pen.fillStyle = '#f0f';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      return canvas;
    }
    if (canvas.width !== picture.width || canvas.height !== picture.height) {
      canvas.width = picture.width;
      canvas.height = picture.height;
    }
    pen.drawImage(picture, 0, 0);
    if (Game.keptPictures) Game.keptPictures.set(entry.name, picture);
    else picture.close();
    return canvas;
  },

  /**
   * The entries of the textures with these names. A name that stands in the list twice takes the textures of that
   * name in the order of their layers.
   */
  textureEntries(names) {
    const byName = new Map();
    const entries = Packs.list('textures').map(Packs.info);
    for (const entry of entries.sort((a, b) => a.layer - b.layer)) {
      const name = entry.texture ?? entry.name.slice('textures/'.length, -'.png'.length);
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(entry);
    }
    return names.map((name) => {
      const entry = byName.get(name)?.shift();
      if (!entry) console.warn(`The packs have no texture “${name}”`);
      return entry;
    });
  },

  /** The textures with these names, as canvases in the same order. `progress` gets the part that is done, 0 to 1. */
  async loadTextures(names, progress) {
    await Packs.load('textures');
    const canvases = [];
    await Game.eachTexture(Game.textureEntries(names), Game.emptyCanvas, (_, canvas) => canvases.push(canvas), progress);
    return canvases;
  },

  /** Paints textures in turn, each on the canvas that `canvasFor` gives, and hands it to `put(k, canvas)`. */
  async eachTexture(chosen, canvasFor, put, progress) {
    for (let at = 0; at < chosen.length; at += 100) {
      const some = chosen.slice(at, at + 100);
      const pictures = await Promise.all(some.map(Game.textureOf));
      some.forEach((entry, k) => put(at + k, Game.paintTexture(canvasFor(), entry, pictures[k])));
      progress?.((at + some.length) / chosen.length);
    }
  },

  /**
   * Brings textures one by one: `put(i, canvas)` gets each as soon as it is here, and the canvas is used again for the
   * next one, so the page keeps none. Only textures in packs marked `first` are waited for. Gives { late, finish }:
   * the numbers of the missing ones, and `finish(awaited)`, which brings those. `awaited()` gives the numbers somebody
   * waits for: they come first and at once; without any it works a few milliseconds at a time. When the network fails,
   * call it again and it goes on where it stopped.
   */
  async bringTextures(names, put, progress) {
    const chosen = Game.textureEntries(names);
    const isLate = (entry) => entry !== undefined && !Packs.isFirst(entry.name);
    const all = chosen.map((_, i) => i);
    // When nothing is marked as first, everything is.
    const late = chosen.some((entry) => entry && !isLate(entry)) ? all.filter((i) => isLate(chosen[i])) : [];
    const waits = new Set(late);
    const here = all.filter((i) => !waits.has(i));
    const canvas = Game.emptyCanvas();
    // A smaller or clear picture must not show the one before.
    const clean = () => {
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      return canvas;
    };
    await Game.eachTexture(here.map((i) => chosen[i]), clean, (k) => put(here[k], canvas), progress);
    const finish = async (awaited = () => []) => {
      // A script calls this, and the engine answers no questions before that call is over.
      await null;
      let began = performance.now();
      while (waits.size) {
        const hurry = awaited().filter((i) => waits.has(i));
        // Decoding happens beside the page, so many are asked for at once.
        const some = hurry.length ? hurry.slice(0, 100) : [...waits].slice(0, 32);
        const pictures = await Promise.all(some.map((i) => Game.textureOf(chosen[i])));
        for (const [k, i] of some.entries()) {
          if (!hurry.length && performance.now() - began > LATE_WORK) {
            await new Promise(requestAnimationFrame);
            began = performance.now();
          }
          put(i, Game.paintTexture(clean(), chosen[i], pictures[k]));
          waits.delete(i);
        }
      }
    };
    return { late: [...waits], finish };
  },

  /** A script of the page that is only fetched when it is needed. */
  addScript(file) {
    return new Promise((done, fail) => {
      const tag = document.createElement('script');
      tag.src = file;
      tag.onload = done;
      tag.onerror = () => fail(new Error(`There is no file ${file}`));
      document.head.append(tag);
    });
  },

  /** Reads which sounds are changed (data/soundEdits.json, see sounds.js). A game without that file needs nothing. */
  async loadSoundEdits(module) {
    Game.edits = null;
    const given = Game.files['data/soundEdits.json'];
    if (given === undefined && !Packs.info('data/soundEdits.json')) return;
    if (typeof SoundEdits === 'undefined') await Game.addScript('sounds.js');
    await SoundEdits.open(module);
    if (await SoundEdits.load(given)) Game.edits = SoundEdits;
  },

  /** What scripts can ask of the packs. */
  givePacks(machine) {
    const edits = Game.edits;
    /** The entries of a folder: { name, size, …extra data }. */
    machine.globals.packIndex = edits
      ? (folder) => edits.list(folder).map(edits.info).filter(Boolean)
      : (folder) => Packs.list(folder).map(Packs.info);
    machine.globals.loadPack = (folder) => Packs.load(folder);
    machine.globals.packBytes = edits ? (name) => edits.bytes(name) : (name) => Packs.bytes(name);
    machine.globals.loadTextures = Game.loadTextures;
    machine.globals.bringTextures = Game.bringTextures;
  },

  async start(engine) {
    if (new URLSearchParams(location.search).has('play')) return Game.startPlay(engine);
    const module = await BleedEngine.load(engine);
    await Packs.open(Game.packs, { engine: module });
    const machine = new BleedEngine.Machine(module, { parts: glForEngine.parts });
    machine.globals.openDrawing = glForEngine.openDrawing(machine);
    Game.machine = machine;
    machine.globals.runScripts = Game.runScripts;
    machine.globals.fetch = Game.fetch;
    await Game.loadSoundEdits(module);
    Game.givePacks(machine);
    await Game.runScripts(['start']);
  },

  /** The page inside the editor: play.js waits for its orders instead of showing the menu. */
  async startPlay(engine) {
    await Game.addScript('play.js');
    await Play.open(engine);
  },
};
