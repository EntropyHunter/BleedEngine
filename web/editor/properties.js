/* Fields of the chosen thing, of any shape: numbers, places, colours, textures, texts and what is inside. */
import { el, openMenu } from './parts.js';
import { COLOURS, FIELDS, TITLES } from './words.js';

const isPoint = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number');
const round = (x) => Math.round(x * 10000) / 10000;

export class Properties {
  /** `put(path, value, more)` changes the file; `assets` shows textures. */
  constructor(box, { put, take, insert, assets, models }) {
    Object.assign(this, { box, put, take, insert, assets, models });
  }

  /** Shows a value. `head` are elements above the fields. */
  show(title, path, value, head = []) {
    this.box.replaceChildren(el('h2', {}, title), el('div', { class: 'dim' }, path), ...head, ...this.fields(path, value));
  }

  empty(...inside) {
    this.box.replaceChildren(...inside);
  }

  fields(path, value) {
    if (value === null || typeof value !== 'object') return [this.field(path, path.split('/').pop(), value)];
    const names = Object.keys(value);
    const out = names.map((name) => this.field(`${path}/${name}`, name, value[name]));
    if (Array.isArray(value) && value.length) out.push(this.adder(path, value));
    return out;
  }

  adder(path, list) {
    const copy = () => this.insert(`${path}/${list.length}`, structuredClone(list[list.length - 1]));
    return el('button', { class: 'quiet', onclick: copy }, '+ jeszcze jedno');
  }

  field(path, name, value) {
    const title = /^\d+$/.test(name) ? `${Number(name) + 1}.` : (FIELDS[name] ?? TITLES[name] ?? name);
    const label = el('label', { title: name, oncontextmenu: (event) => this.menu(event, path) }, title);
    if (typeof value === 'number') return el('div', { class: 'field' }, label, this.number(value, (x, more) => this.put(path, x, more)));
    if (typeof value === 'boolean') {
      const tick = el('input', { type: 'checkbox', checked: value, onchange: () => this.put(path, tick.checked) });
      return el('div', { class: 'field' }, label, el('div', {}, tick));
    }
    if (typeof value === 'string') return this.text(path, name, value, label);
    if (isPoint(value)) return el('div', { class: 'field' }, label, this.point(path, name, value));
    if (value === null) return el('div', { class: 'field' }, label, el('span', { class: 'dim' }, 'brak'));
    if (name === 'parts') return el('div', { class: 'field' }, label, el('span', { class: 'dim' }, `${value.length} (w drzewie)`));
    return this.group(path, title, value, label);
  }

  group(path, title, value, label) {
    const size = Object.keys(value).length;
    const open = size <= 12 && path.split('/').length < 6;
    const inside = el('div', { class: 'inside', hidden: !open });
    const fill = () => inside.replaceChildren(...this.fields(path, value));
    if (open) fill();
    const button = el('button', { class: 'quiet', onclick: () => {
      inside.hidden = !inside.hidden;
      if (!inside.hidden && !inside.childElementCount) fill();
      button.textContent = inside.hidden ? '▸' : '▾';
    } }, open ? '▾' : '▸');
    return el('div', {}, el('h3', {}, button, label, el('span', {}, ` ${size}`)), inside);
  }

  menu(event, path) {
    event.preventDefault();
    openMenu({ x: event.clientX, y: event.clientY }, [{ text: 'Usuń to pole', on: () => this.take(path) }]);
  }

  /** A number that can be typed or pulled sideways. */
  number(value, change) {
    const input = el('input', { class: 'number', value: String(round(value)), spellcheck: false, autocomplete: 'off' });
    const read = () => Number(input.value.replace(',', '.'));
    input.addEventListener('change', () => (Number.isFinite(read()) ? change(read(), false) : (input.value = String(round(value)))));
    input.addEventListener('keydown', (event) => {
      const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
      if (event.key === 'Enter') input.blur();
      if (!step || !Number.isFinite(read())) return;
      event.preventDefault();
      input.value = String(round(read() + step * (event.shiftKey ? 1 : event.altKey ? 0.001 : 0.05)));
      change(read(), true);
    });
    input.addEventListener('pointerdown', (event) => {
      if (document.activeElement === input) return;
      const start = event.clientX;
      const from = read();
      const speed = Math.max(0.005, Math.abs(from) * 0.005);
      let pulled = false;
      const move = (e) => {
        if (!pulled && Math.abs(e.clientX - start) < 4) return;
        pulled = true;
        input.value = String(round(from + (e.clientX - start) * speed));
        change(read(), true);
      };
      const up = () => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        if (pulled) input.blur();
        else input.select();
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
    });
    return input;
  }

  point(path, name, value) {
    const now = [...value];
    const send = (more) => this.put(path, [...now], more);
    const row = el('div', { class: 'numbers3' }, ...value.map((x, i) => this.number(x, (n, more) => {
      now[i] = n;
      send(more);
    })));
    if (!COLOURS.has(name)) return row;
    const top = Math.max(1, ...value);
    const hex = `#${value.map((x) => Math.round((Math.max(0, x) / top) * 255).toString(16).padStart(2, '0')).join('')}`;
    const swatch = el('input', { type: 'color', class: 'swatch', value: hex, oninput: () => {
      [1, 3, 5].forEach((k, i) => (now[i] = round((parseInt(swatch.value.slice(k, k + 2), 16) / 255) * top)));
      send(true);
    } });
    row.prepend(swatch);
    return row;
  }

  text(path, name, value, label) {
    const isTexture = name === 'texture' || path.includes('/texture/');
    if (isTexture) {
      const pick = () => this.assets.pickTexture(value, (next) => this.put(path, next));
      return el('div', { class: 'field' }, label, el('div', { class: 'texture' }, this.assets.thumbnail(value), el('button', { onclick: pick }, value)));
    }
    if (name === 'model') {
      const choose = (event) => openMenu(event.target, this.models().map((m) => ({ text: m, on: () => this.put(path, m) })));
      return el('div', { class: 'field' }, label, el('button', { onclick: choose }, value));
    }
    const long = value.length > 26 || value.includes('\n');
    const input = el(long ? 'textarea' : 'input', { value, spellcheck: long, lang: 'pl', onchange: () => this.put(path, input.value) });
    if (long) input.rows = Math.min(8, Math.ceil(value.length / 30) + 1);
    return el('div', { class: `field${long ? ' tall' : ''}` }, label, input);
  }
}
