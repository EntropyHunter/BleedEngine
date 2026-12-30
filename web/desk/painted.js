/* What was last painted of the window, so that a frame that looks the same isn't painted again. */

const PLANES = ['quads', 'strokes', 'clips', 'runBytes', 'text', 'icons', 'glyphs', 'tris', 'images'];

export class Painted {
  constructor() {
    this.words = '';
    this.planes = PLANES.map(() => new Uint8Array(0));
    this.sizes = PLANES.map(() => 0);
  }

  /** Whether `frame` looks like the last one; from now on it is the last one. `more`: what else the look depends on. */
  same(frame, more) {
    const words = `${frame.focus}|${frame.ring}|${frame.modal}|${frame.selection}|${frame.focusValue}|${more}`;
    let same = words === this.words;
    this.words = words;
    PLANES.forEach((name, i) => {
      const now = frame[name];
      if (same && this.sizes[i] === now.length && equal(this.planes[i], now)) return;
      same = false;
      if (this.planes[i].length < now.length) this.planes[i] = new Uint8Array(now.length * 2);
      this.planes[i].set(now);
      this.sizes[i] = now.length;
    });
    return same;
  }
}

function equal(kept, now) {
  for (let i = 0; i < now.length; i++) if (kept[i] !== now[i]) return false;
  return true;
}
