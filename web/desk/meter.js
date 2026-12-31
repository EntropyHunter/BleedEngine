/*
 * The page's side of the performance overlay (desk/perf_panel.blood). It measures the frames of the editor's view, or
 * passes on what the running game's page measured (web/play.js), and tells the window four times a second at most.
 * While the overlay is off nothing is measured or sent.
 *
 * The work of a frame of the view is all the time the page spends for it: the steps of the window that lead to it
 * (input, panels, what is written over the view and its painting) and the frame itself (the 3D picture and the window
 * drawn again after it). The overlay's own repainting and the time of the graphics card are not in it.
 */

export class Meter {
  /** `game` is the game's frame; `changed()` paints the window again. */
  constructor(editor, game, changed) {
    this.editor = editor;
    this.game = game;
    this.changed = changed;
    this.on = false;
    /** The numbers are the running game's. */
    this.playing = false;
    /** The game takes orders. */
    this.running = false;
    this.timer = 0;
    /** When the view's next frame was asked for, the one that runs was, and when the last drawn one was done. */
    this.asked = 0;
    this.wanted = 0;
    this.ended = 0;
    /** The work of the window's steps since the last frame, and of those before the frame that runs. */
    this.steps = 0;
    this.before = 0;
    /** When the frame that runs began (0 between frames), and whether it drew the picture. */
    this.from = 0;
    this.drew = false;
    /** The window is painted for the overlay itself. */
    this.own = false;
    this.draws = null;
    this.card = null;
    this.calls = 0;
    this.triangles = 0;
  }

  turn(on) {
    if (on === this.on) return;
    this.on = on;
    clearInterval(this.timer);
    this.draws?.stop();
    this.draws = null;
    this.ended = this.steps = this.from = 0;
    if (on) {
      this.draws = countDraws(this.editor.gl);
      this.card ??= gpuTimer(this.editor.gl);
      this.timer = setInterval(() => this.tick(), 250);
    }
    this.order();
  }

  /** Tells the game's page to measure or to stop. */
  order() {
    if (this.running) this.game.contentWindow?.postMessage({ type: 'perf', on: this.on }, location.origin);
  }

  /** The game was started (`playing`) or stopped. */
  source(playing) {
    this.playing = playing;
    this.running = false;
    this.ended = 0;
    this.editor.wasm.desk_perf_source(this.editor.handle, playing ? 1 : 0);
  }

  started() {
    this.running = true;
    if (this.on) this.order();
  }

  /**
   * The view's next frame is asked for. An event that waited while the page was busy counts from when it happened, so
   * that a slow page is not taken for a resting one.
   */
  ask() {
    if (!this.on) return;
    const now = performance.now();
    this.asked = Math.min(now, window.event?.timeStamp || now);
  }

  /** A step of the window took `ms`; one inside a frame is counted with the frame. */
  spent(ms) {
    if (this.on && !this.from && !this.own) this.steps += ms;
  }

  /** A frame of the view begins. */
  start() {
    this.before = this.steps;
    this.steps = 0;
    this.drew = false;
    if (!this.on || this.playing) return;
    this.wanted = this.asked;
    this.from = performance.now();
  }

  /** Just before the picture is drawn, and just after: `drew` says whether it was. */
  begin() {
    if (!this.from) return;
    this.draws.calls = this.draws.triangles = 0;
    this.card?.begin();
  }

  end(drew) {
    if (!this.from) return;
    this.card?.end(drew);
    if (!drew) return;
    this.drew = true;
    this.calls = this.draws.calls;
    this.triangles = this.draws.triangles;
  }

  /** The frame shown at `now` is done, with everything that followed the picture. */
  done(now) {
    if (!this.from) return;
    const end = performance.now();
    const work = this.before + end - this.from;
    this.from = 0;
    if (!this.drew) return;
    const idle = this.ended ? this.wanted - this.ended : Infinity;
    this.ended = end;
    this.editor.wasm.desk_perf_view(this.editor.handle, now, idle, work);
  }

  tick() {
    if (this.playing) return;
    this.tell(this.editor.wasm.memory.buffer.byteLength, this.editor.drawing.bytesHeld(), performance.memory?.usedJSHeapSize ?? -1,
      this.calls, this.triangles, this.card?.read() ?? -1);
  }

  /** What the game's page measured since it last said. */
  hear({ frames, engine, graphics, page, calls, triangles, gpu }) {
    if (!this.on || !this.playing) return;
    const { wasm, handle } = this.editor;
    // The game's page has a clock of its own, which began later.
    for (let i = 0; i < frames.length; i += 8) {
      wasm.desk_perf_frame(handle, frames[i] - performance.timeOrigin, ...frames.subarray(i + 1, i + 8));
    }
    this.tell(engine, graphics, page, calls, triangles, gpu);
  }

  tell(...numbers) {
    if (!this.editor.wasm.desk_perf_numbers(this.editor.handle, performance.now(), ...numbers)) return;
    this.own = true;
    this.changed();
    this.own = false;
  }
}
