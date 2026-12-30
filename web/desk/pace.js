/*
 * Keeps the 3D picture flowing under the hand. When the graphics card can't keep up, the picture gets less sharp while
 * it is being turned, and sharp again a moment after it stops. A quick card never notices any of this.
 */

/** So long after the last movement (ms) the picture is still. */
const STILL = 220;
const LEAST = 0.35;
/** A frame may be late by so much (ms) before the picture gives up some of its sharpness. */
const LATE = 7;

export class Pace {
  /** `redraw()` asks for the picture once more. */
  constructor(redraw) {
    this.redraw = redraw;
    /** Part of the full sharpness used now, and the one found good for movement. */
    this.scale = 1;
    this.found = 1;
    /** Whether a hand holds the picture: a button is down, or the wheel has just turned. */
    this.held = false;
    this.wheeled = 0;
    this.watching = 0;
    this.usual = 1000;
    this.forget();
  }

  forget() {
    this.drawn = 0;
    this.late = 0;
    this.worst = 0;
    this.last = 0;
    this.script = 0;
  }

  hold(on) {
    this.held = on;
  }

  wheel() {
    this.wheeled = performance.now();
  }

  /**
   * Work of the page itself (ms), which a smaller picture would not make shorter. Drawing the picture is not such work:
   * a card that is behind makes the page wait inside it.
   */
  worked(ms) {
    this.script += ms;
  }

  /** The picture has been drawn. `follows`: a thing in it follows the mouse, though no button is down. */
  drew(follows = false) {
    if (!this.held && !follows && performance.now() - this.wheeled > STILL) return;
    this.when = performance.now();
    this.quiet = 0;
    this.drawn++;
    if (this.scale === 1 && this.drawn > 1) this.scale = this.found;
    if (!this.watching) this.watching = requestAnimationFrame((now) => this.watch(now));
  }

  /** Frames come late when the card is behind with the last ones. */
  watch(now) {
    const gap = this.last ? now - this.last : 0;
    if (gap > 4) this.usual = Math.min(this.usual, gap);
    if (gap) {
      const late = Math.max(0, gap - this.script - Math.min(this.usual, 17));
      this.late += late;
      this.worst = Math.max(this.worst, late);
    }
    this.last = now;
    this.script = 0;
    // On a very slow card one frame alone may take that long.
    this.quiet++;
    if (this.quiet > 2 && performance.now() - this.when > STILL) return this.rest();
    if (this.drawn >= 4) {
      // One long frame alone, such as new light coming in, says nothing about the card.
      const each = (this.late - this.worst) / (this.drawn - 1);
      if (each > LATE && this.found > LEAST) {
        this.found = Math.max(LEAST, this.found * Math.min(0.85, Math.max(0.5, Math.sqrt(17 / (17 + each)))));
        this.scale = this.found;
      }
      this.easy = each < 2;
      this.drawn = 0;
      this.late = 0;
      this.worst = 0;
    }
    this.watching = requestAnimationFrame((later) => this.watch(later));
  }

  rest() {
    this.watching = 0;
    this.forget();
    // The next movement may try a sharper picture, when this one went easily.
    if (this.easy) this.found = Math.min(1, this.found * 1.15);
    this.easy = false;
    if (this.scale === 1) return;
    this.scale = 1;
    this.redraw();
  }
}
