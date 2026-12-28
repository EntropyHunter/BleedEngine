/* The list of what is in a file: folders open one level at a time. */
import { el } from './parts.js';
import { TITLES } from './words.js';

export class Tree {
  /** `onChoose(paths, row)`, `onOpen(row)` for a double click, `onMove(from, to)` after dragging. */
  constructor(desk, box, { onChoose, onOpen, onMove, onMenu }) {
    Object.assign(this, { desk, box, onChoose, onOpen, onMove, onMenu });
    this.file = '';
    this.open = new Set(['actors']);
    this.chosen = new Set();
    this.words = '';
  }

  show(file) {
    if (file !== this.file) this.open = new Set();
    this.file = file;
    this.draw();
  }

  /** Marks rows as chosen and opens the way to the first of them. */
  choose(paths) {
    this.chosen = new Set(paths);
    if (paths.length && !this.words) {
      const steps = paths[0].split('/');
      for (let i = 1; i < steps.length; i++) {
        const above = steps.slice(0, i).join('/');
        if (!above.endsWith('/parts')) this.open.add(above);
      }
    }
    this.draw();
    this.box.querySelector('.row.chosen')?.scrollIntoView({ block: 'nearest' });
  }

  search(words) {
    this.words = words.trim();
    this.draw();
  }

  draw() {
    const top = this.box.scrollTop;
    const rows = [];
    if (this.file && this.words) {
      for (const row of this.desk.ask('search', { file: this.file, text: this.words }).rows) rows.push(this.row(row, 0, false));
    } else if (this.file) this.level('', 0, rows);
    this.box.replaceChildren(...rows);
    this.box.scrollTop = top;
  }

  level(path, depth, rows) {
    for (const row of this.desk.ask('tree', { file: this.file, path }).rows) {
      const isOpen = this.open.has(row.path);
      rows.push(this.row(row, depth, true));
      if (isOpen && row.size) this.level(row.path, depth + 1, rows);
    }
  }

  row(row, depth, canOpen) {
    const isOpen = this.open.has(row.path);
    const kind = row.path.startsWith('lights/') ? 'lamp' : row.kind;
    const title = depth ? row.title : (TITLES[row.path] ?? row.title);
    const line = el('div', { class: `row${this.chosen.has(row.path) ? ' chosen' : ''}`, title: row.path, draggable: /^actors\//.test(row.path) },
      el('span', { class: 'open' }, canOpen && row.size ? (isOpen ? '▾' : '▸') : ''),
      el('span', { class: `kind ${kind}` }),
      el('span', { class: 'title' }, title),
      row.size ? el('span', { class: 'size' }, String(row.size)) : null);
    line.style.paddingLeft = `${4 + depth * 13}px`;
    line.addEventListener('click', (event) => {
      if (event.target.classList.contains('open') && row.size) {
        if (isOpen) this.open.delete(row.path);
        else this.open.add(row.path);
        this.draw();
        return;
      }
      const several = event.shiftKey || event.ctrlKey || event.metaKey;
      const paths = several ? new Set(this.chosen) : new Set();
      if (several && paths.has(row.path)) paths.delete(row.path);
      else paths.add(row.path);
      this.onChoose([...paths], row);
    });
    line.addEventListener('dblclick', () => this.onOpen?.(row));
    line.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if (!this.chosen.has(row.path)) this.onChoose([row.path], row);
      this.onMenu?.({ x: event.clientX, y: event.clientY }, row);
    });
    this.dragging(line, row);
    return line;
  }

  dragging(line, row) {
    line.addEventListener('dragstart', (event) => {
      this.dragged = row.path;
      event.dataTransfer.effectAllowed = 'move';
    });
    line.addEventListener('dragover', (event) => {
      if (!this.dragged || !/^actors(\/|$)/.test(row.path)) return;
      event.preventDefault();
      line.classList.add('target');
    });
    line.addEventListener('dragleave', () => line.classList.remove('target'));
    line.addEventListener('drop', () => {
      line.classList.remove('target');
      const from = this.dragged;
      this.dragged = null;
      if (!from || from === row.path) return;
      // Onto a group: into it; onto anything else: before it.
      this.onMove(from, row.path === 'actors' ? `actors/${row.size}` : row.kind === 'group' ? `${row.path}/parts/${row.size}` : row.path);
    });
  }
}
