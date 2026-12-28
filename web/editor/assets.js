/* Textures and sounds from the packs. */
import { el, openMenu, say } from './parts.js';

export class Assets {
  constructor() {
    this.pictures = new Map();
    this.names = [];
  }

  /** Reads all textures; gives what the engine wants to know and the pictures in the order of layers. */
  async readTextures() {
    const files = Packs.list('textures/').map((file) => ({ file, ...Packs.info(file) })).sort((a, b) => a.layer - b.layer);
    const pictures = await Promise.all(files.map(({ file }) => Packs.image(file)));
    const names = [];
    const density = [];
    const ordered = [];
    files.forEach(({ file, layer, texture, coverage }, i) => {
      const name = texture ?? file.slice('textures/'.length, -'.png'.length);
      this.pictures.set(name, { picture: pictures[i], file });
      names[layer] = name;
      density[layer] = Math.round((coverage ?? 1) * 255);
      ordered[layer] = pictures[i];
    });
    for (let i = 0; i < names.length; i++) if (names[i] === undefined) [names[i], density[i], ordered[i]] = [`?${i}`, 255, pictures[0]];
    this.names = names;
    return { names, density, pictures: ordered, side: pictures[0]?.width ?? 128 };
  }

  thumbnail(name) {
    const canvas = el('canvas', { width: 64, height: 64 });
    const known = this.pictures.get(name);
    if (known) canvas.getContext('2d').drawImage(known.picture, 0, 0, 64, 64);
    return canvas;
  }

  /** A shelf of textures; `onPick(name)`. */
  shelf(words, chosen, onPick) {
    const names = this.names.filter((name) => name.toLowerCase().includes(words.toLowerCase()));
    return el('div', { class: 'shelf' }, ...names.map((name) =>
      el('div', { class: `item${name === chosen ? ' chosen' : ''}`, title: name, onclick: () => onPick(name) }, this.thumbnail(name), name)));
  }

  pickTexture(chosen, onPick) {
    const place = el('div', { class: 'scroll' });
    place.style.cssText = 'width: 420px; max-height: 55vh';
    const fill = () => place.replaceChildren(this.shelf(search.value, chosen, (name) => {
      shut();
      onPick(name);
    }));
    const search = el('input', { type: 'search', placeholder: 'Szukaj tekstury', oninput: fill });
    const shut = openMenu(document.querySelector('#right'), [search, place]);
    fill();
    openMenu({ x: innerWidth - 760, y: 60 }, [search, place]);
    place.querySelector('.chosen')?.scrollIntoView({ block: 'center' });
  }

  async play(file) {
    try {
      this.audio ??= new AudioContext();
      this.playing?.stop();
      const source = this.audio.createBufferSource();
      source.buffer = await Packs.sound(file, this.audio);
      source.connect(this.audio.destination);
      source.start();
      this.playing = source;
      say(`${file} – ${source.buffer.duration.toFixed(1)} s`);
    } catch (error) {
      say(`Nie da się odtworzyć ${file}: ${error.message}`, true);
    }
  }
}
