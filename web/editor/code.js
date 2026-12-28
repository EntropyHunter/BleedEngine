/* The script editor: a sheet of text with colours, numbers of lines and the engine's own compiler telling what is wrong. */
import { el } from './parts.js';

const LINE = 19;
const WORDS = new Set(('let const function task generator class extends static prop if else while repeat for in match try catch finally throw return '
  + 'break continue new self super true false null none and or not is wait yield delete typeof has').split(' '));
const PIECES = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\[\s\S]|[^"\\])*"?|'(?:\\.|[^'\\\n])*'?)|(\b\d[\w.]*)|([A-Za-z_$][\w$]*)(?=(\s*\()?)/g;
const safe = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

function coloured(text) {
  let out = '';
  let from = 0;
  for (const piece of text.matchAll(PIECES)) {
    const [whole, note, quoted, number, word, call] = piece;
    const kind = note ? 'note' : quoted ? 'text' : number ? 'number' : WORDS.has(word) ? 'word' : call ? 'call' : '';
    out += safe(text.slice(from, piece.index)) + (kind ? `<span class="t-${kind}">${safe(whole)}</span>` : safe(whole));
    from = piece.index + whole.length;
  }
  return out + safe(text.slice(from));
}

export class Code {
  /** `onChange(text)`; `check(text)` gives { line, text } of a mistake or null. */
  constructor(box, { check }) {
    this.check = check;
    this.numbers = el('div', { class: 'numbers' });
    this.paint = el('pre');
    this.input = el('textarea', { spellcheck: false, autocomplete: 'off', autocapitalize: 'off', wrap: 'off' });
    this.bad = el('div', { class: 'bad-line', hidden: true });
    this.sheet = el('div', { class: 'sheet' }, this.bad, this.paint, this.numbers, this.input);
    this.paper = el('div', { class: 'paper' }, this.sheet);
    this.news = el('span', { class: 'grow' });
    this.find = el('input', { type: 'search', placeholder: 'Znajdź (Ctrl+F)' });
    box.replaceChildren(this.paper, el('div', { class: 'code-bar' }, this.news, this.find));
    this.input.addEventListener('input', () => this.changed());
    this.input.addEventListener('keydown', (event) => this.key(event));
    this.input.addEventListener('scroll', () => this.input.scrollTo(0, 0));
    this.paper.addEventListener('scroll', () => this.draw());
    new ResizeObserver(() => this.draw()).observe(this.paper);
    this.find.addEventListener('keydown', (event) => event.key === 'Enter' && this.findNext());
    this.news.addEventListener('click', () => this.mistake && this.goTo(this.mistake.line));
  }

  open(name, text, onChange) {
    this.name = name;
    this.onChange = onChange;
    this.input.value = text;
    this.input.setSelectionRange(0, 0);
    this.paper.scrollTo(0, 0);
    this.lines = null;
    this.draw();
    this.test();
  }

  changed() {
    this.lines = null;
    this.draw();
    this.onChange(this.input.value);
    clearTimeout(this.wait);
    this.wait = setTimeout(() => this.test(), 350);
  }

  /** Colours only what is seen: long files stay quick. */
  draw() {
    const text = this.input.value;
    this.lines ??= text.split('\n');
    const count = this.lines.length;
    const first = Math.max(0, Math.floor(this.paper.scrollTop / LINE) - 30);
    const last = Math.min(count, first + Math.ceil(this.paper.clientHeight / LINE) + 60);
    const seen = this.lines.slice(first, last).join('\n');
    this.paint.innerHTML = `${'\n'.repeat(first)}${coloured(seen)}${'\n'.repeat(count - last)}\n`;
    this.numbers.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
    const longest = this.lines.reduce((n, line) => Math.max(n, line.length), 0);
    this.sheet.style.minWidth = `calc(${longest + 4}ch + 90px)`;
  }

  test() {
    this.mistake = this.check(this.name, this.input.value);
    this.bad.hidden = !this.mistake;
    if (this.mistake) this.bad.style.top = `${8 + (this.mistake.line - 1) * LINE}px`;
    this.news.className = this.mistake ? 'grow bad' : 'grow good';
    this.news.textContent = this.mistake ? `Wiersz ${this.mistake.line}: ${this.mistake.text}` : 'Skrypt się kompiluje';
  }

  goTo(line) {
    const at = this.lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
    this.input.focus();
    this.input.setSelectionRange(at, at + this.lines[line - 1].length);
    this.paper.scrollTop = Math.max(0, line * LINE - this.paper.clientHeight / 2);
  }

  findNext() {
    const words = this.find.value;
    if (!words) return;
    const text = this.input.value.toLowerCase();
    let at = text.indexOf(words.toLowerCase(), this.input.selectionEnd);
    if (at < 0) at = text.indexOf(words.toLowerCase());
    if (at < 0) return;
    this.goTo(text.slice(0, at).split('\n').length);
    this.input.setSelectionRange(at, at + words.length);
  }

  /** Puts text in the way that the browser can take back. */
  type(text) {
    document.execCommand('insertText', false, text);
  }

  key(event) {
    const { input } = this;
    const { selectionStart: from, selectionEnd: to, value } = input;
    if ((event.ctrlKey || event.metaKey) && event.key === 'f') {
      event.preventDefault();
      const chosen = value.slice(from, to);
      if (chosen && !chosen.includes('\n')) this.find.value = chosen;
      this.find.select();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      const start = value.lastIndexOf('\n', from - 1) + 1;
      if (from === to && !event.shiftKey) return this.type('    ');
      const block = value.slice(start, to);
      const next = event.shiftKey ? block.replace(/^ {1,4}/gm, '') : block.replace(/^(?=.)/gm, '    ');
      input.setSelectionRange(start, to);
      this.type(next);
      input.setSelectionRange(start, start + next.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const line = value.slice(value.lastIndexOf('\n', from - 1) + 1, from);
      const indent = line.match(/^ */)[0];
      this.type(`\n${indent}${/[{([]\s*$/.test(line) ? '    ' : ''}`);
    }
    return undefined;
  }
}
