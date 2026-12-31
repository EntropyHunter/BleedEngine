/*
 * The game's side of the editor's play mode, loaded by game.js only when the page is opened with ?play.
 * The editor shows the page in an iframe and talks to it with postMessage (same origin only); the messages are
 * listed in docs/PLAY.md. This file owns the machine: it builds it again for every start, gives the scripts their own
 * clock (so the game can stand, step and change speed), and passes orders to the scripts named in scripts.json under "play".
 */
'use strict';

const Play = (() => {
  const FRAME = 1000 / 60;
  /** The longest step of the game's clock between two frames; the game itself never takes more. */
  const LONGEST = 50;
  const ORIGIN = location.origin;

  const listen = EventTarget.prototype.addEventListener;

  /** An object that scripts see as a thing of the page, not as a copy (plain objects are copied into the machine). */
  class Hooks {
    api = null;
    started = false;
    failed = false;

    /** An order that waits for the scripts could not be done. */
    failure = null;

    orderFailed(message, stack) {
      this.failure = Object.assign(new Error(String(message)), { stack: String(stack ?? message) });
    }

    offer(api) {
      this.api = api;
    }

    enter(part) {
      profiler.enter(part);
    }

    leave() {
      profiler.leave();
    }
  }
  /** Listeners that scripts hang on the window and the document; elements are thrown away with the page's body. */
  let listeners = [];
  let sounds = [];
  let module = null;
  let machine = null;
  /** What the play scripts of the game give: functions under `api`, and the calls it makes back. */
  let script = null;
  let firstPage = null;
  let order = null;
  /**
   * What scripts.json says for play mode: `"play": { "scripts": […], "keep": […] }` – scripts that run after all the
   * others and answer the editor, and names in the browser's storage (settings) that they may read.
   */
  let extras = {};
  let starts = 0;

  // ---- messages ----

  function send(message) {
    if (window.parent !== window) window.parent.postMessage(message, ORIGIN);
  }

  /** Errors that repeat every frame are sent once a second with their count. */
  const seenErrors = new Map();

  function report(error) {
    const stack = String(error?.trace ?? error?.stack ?? error?.message ?? error);
    const place = /\(([^()\n]+\.(?:bleed|json)):(\d+)\)/.exec(stack);
    const message = {
      type: 'error',
      text: String(error?.text ?? error?.message ?? stack.split('\n')[0]),
      file: error?.file ?? place?.[1] ?? null,
      line: error?.line ?? (place ? Number(place[2]) : null),
      column: error?.column ?? null,
      stack,
    };
    const key = `${message.file}:${message.line}:${message.text}`;
    const known = seenErrors.get(key);
    if (known && performance.now() - known.sent < 1000) {
      known.count++;
      return;
    }
    message.count = (known?.count ?? 0) + 1;
    seenErrors.set(key, { sent: performance.now(), count: 0 });
    console.warn(`[play] ${message.file}:${message.line} ${message.text}`);
    send(message);
  }

  // ---- the performance overlay ----

  /** Frames for the editor's overlay (desk/perf_panel.blood), sent four times a second while on. */
  const meter = {
    on: false,
    /** For each frame: when, the time from the one before, the work, and scripts, drawing, people, shadows, the rest. */
    rows: new Float64Array(64 * 8),
    count: 0,
    /** Drawing, people, shadows and sound of the frame that runs. */
    parts: [0, 0, 0, 0],
    calls: 0,
    triangles: 0,
    at: 0,
    before: 0,
    sent: 0,
    gl: null,
    timer: null,

    start(on) {
      this.on = on;
      this.count = 0;
      this.before = 0;
      this.sent = performance.now();
    },

    begin() {
      if (!this.on) return;
      this.parts.fill(0);
      this.calls = this.triangles = 0;
      const gl = machine.drawing?.context() ?? null;
      if (gl !== this.gl) {
        this.gl = gl;
        this.timer = gl && gpuTimer(gl);
      }
      this.timer?.begin();
      this.at = performance.now();
    },

    /** `real`: the time of this frame of the page. */
    end(real) {
      if (!this.on) return;
      const now = performance.now();
      const work = now - this.at;
      this.timer?.end();
      // A page that was out of sight has no frames; that is no long frame.
      const gap = this.before && real - this.before < 1000 ? real - this.before : 0;
      this.before = real;
      if (this.count < 64) {
        const [drawing, people, shadows, sound] = this.parts;
        const scripts = Math.max(0, work - drawing - people - shadows - sound);
        const row = [performance.timeOrigin + now, gap, work, scripts, drawing, people, shadows, sound];
        this.rows.set(row, this.count++ * 8);
      }
      if (now - this.sent >= 250) this.report(now);
    },

    report(now) {
      this.sent = now;
      send({
        type: 'perf',
        frames: this.rows.slice(0, this.count * 8),
        engine: machine.wasm.memory.buffer.byteLength,
        graphics: machine.drawing?.bytesHeld() ?? 0,
        page: performance.memory?.usedJSHeapSize ?? -1,
        calls: this.calls,
        triangles: this.triangles,
        gpu: this.timer?.read() ?? -1,
      });
      this.count = 0;
    },
  };
  const PART = { drawing: 0, people: 1, shadows: 2, sound: 3 };

  // ---- profile ----

  /** Time of the parts of a frame, draw calls and triangles; sent once a second while on. */
  const profiler = {
    on: false,
    since: 0,
    frames: 0,
    total: 0,
    parts: {},
    open: [],
    calls: 0,
    triangles: 0,

    start() {
      this.since = performance.now();
      this.frames = this.total = this.calls = this.triangles = 0;
      this.parts = { drawing: 0, people: 0, shadows: 0, sound: 0 };
      this.open = [];
    },

    /** A part inside a part takes its time out of the outer one. */
    enter(part) {
      this.open.push({ part, at: performance.now(), inner: 0 });
    },

    leave() {
      const done = this.open.pop();
      if (!done) return;
      const time = performance.now() - done.at;
      this.parts[done.part] += time - done.inner;
      if (meter.on) meter.parts[PART[done.part]] += time - done.inner;
      if (this.open.length) this.open.at(-1).inner += time;
    },

    frame(work) {
      if (!this.on) return work();
      const at = performance.now();
      work();
      this.total += performance.now() - at;
      this.frames++;
    },

    report() {
      if (!this.on || performance.now() - this.since < 1000) return;
      const each = (time) => Math.round((time / Math.max(1, this.frames)) * 100) / 100;
      const parts = Object.fromEntries(Object.entries(this.parts).map(([part, time]) => [part, each(time)]));
      const rest = this.total - Object.values(this.parts).reduce((sum, time) => sum + time, 0);
      send({
        type: 'profile',
        frames: this.frames,
        frame: { ms: each(this.total), scripts: each(rest), ...parts },
        drawCalls: Math.round(this.calls / Math.max(1, this.frames)),
        triangles: Math.round(this.triangles / Math.max(1, this.frames)),
        objects: machine.count(0),
        ...machine.trace({ profile: true, most: 100 }).profile,
      });
      this.start();
    },

    /** Counts what goes to the graphics card. */
    watchDrawing() {
      const gl = window.WebGL2RenderingContext?.prototype;
      for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const draw = gl?.[name];
        if (!draw) continue;
        const profile = this;
        gl[name] = function (mode, ...args) {
          if (profile.on || meter.on) {
            const count = name.startsWith('drawArrays') ? args[1] : args[0];
            const times = name.endsWith('Instanced') ? args.at(-1) : 1;
            const triangles = (mode === 4 ? count / 3 : mode >= 5 ? count - 2 : 0) * times;
            if (profile.on) {
              profile.calls++;
              profile.triangles += triangles;
            }
            if (meter.on) {
              meter.calls++;
              meter.triangles += triangles;
            }
          }
          return draw.call(this, mode, ...args);
        };
      }
    },
  };

  // ---- the clock of the scripts ----

  const clock = {
    now: 0,
    held: false,
    speed: 1,
    /** Frames still to run while held. */
    steps: 0,
    timers: new Map(),
    frames: [],
    number: 0,

    reset() {
      this.timers.clear();
      this.frames = [];
      this.held = false;
      this.steps = 0;
    },

    timer(run, ms, args, every) {
      const id = ++this.number;
      const wait = Math.max(0, Number(ms) || 0);
      this.timers.set(id, { at: this.now + wait, every: every ? Math.max(1, wait) : 0, run, args });
      return id;
    },

    /** Moves the time to `to` and runs, in order, every timer that falls due on the way. */
    pass(to) {
      for (let count = 0; count < 5000; count++) {
        let next = null;
        for (const [id, timer] of this.timers) if (timer.at <= to && (!next || timer.at < next[1].at)) next = [id, timer];
        if (!next) break;
        const [id, timer] = next;
        this.now = Math.max(this.now, timer.at);
        if (timer.every) timer.at += timer.every;
        else this.timers.delete(id);
        guarded(() => timer.run(...timer.args));
      }
      this.now = to;
    },

    /** Runs the frames that scripts asked for. */
    draw() {
      const frames = this.frames;
      this.frames = [];
      profiler.frame(() => {
        for (const frame of frames) guarded(() => frame.run(this.now));
      });
    },

    /** Names that the scripts see instead of the page's. */
    globals() {
      return {
        setTimeout: (run, ms, ...args) => this.timer(run, ms, args, false),
        setInterval: (run, ms, ...args) => this.timer(run, ms, args, true),
        clearTimeout: (id) => void this.timers.delete(id),
        clearInterval: (id) => void this.timers.delete(id),
        requestAnimationFrame: (run) => {
          const id = ++this.number;
          this.frames.push({ id, run });
          return id;
        },
        cancelAnimationFrame: (id) => void (this.frames = this.frames.filter((frame) => frame.id !== id)),
        performance: { now: () => this.now },
      };
    },
  };

  function guarded(work) {
    try {
      work();
    } catch (error) {
      report(error);
    }
  }

  // ---- one frame of the page ----

  let previous = null;
  let lastHits = 0;
  let waitingHits = [];
  let watching = false;
  let shownScene = null;

  function tick(real) {
    requestAnimationFrame(tick);
    const passed = previous === null ? 0 : Math.min(100, real - previous);
    previous = real;
    if (!script?.api || !script.started) return;
    meter.begin();
    if (!clock.held) advance(passed);
    else if (clock.steps > 0) oneFrame();
    else guarded(() => clock.draw());
    watchNodes(real);
    watchScene();
    meter.end(real);
    guarded(() => profiler.report());
  }

  /** One frame of the game for each frame of the page; faster than normal takes several, so no step gets too long. */
  function advance(passed) {
    const parts = Math.max(1, Math.ceil(clock.speed));
    for (let i = 0; i < parts && !(clock.held && i); i++) {
      clock.pass(clock.now + Math.min(LONGEST, (passed * clock.speed) / parts));
      clock.draw();
      if (caught()) return;
    }
  }

  /** While the game stands: lets exactly one frame of the game happen. */
  function oneFrame() {
    clock.steps--;
    guarded(() => script.api.stand(false));
    clock.pass(clock.now + FRAME);
    clock.draw();
    caught();
    guarded(() => script.api.stand(true));
  }

  function hold(on) {
    if (clock.held === on) return;
    clock.held = on;
    clock.steps = 0;
    guarded(() => script.api.stand(on));
    for (const context of sounds) on ? context.suspend() : context.resume();
    sendStatus();
  }

  function sendStatus(re) {
    send({ type: 'status', re, held: clock.held, speed: clock.speed, ejected: !!script?.api?.isEjected?.(), scene: shownScene });
  }

  function watchScene() {
    let scene = null;
    guarded(() => (scene = script.api.scene()));
    if (scene === shownScene) return;
    shownScene = scene;
    sendStatus();
  }

  // ---- watching nodes ----

  /** Holds the game when a stop was reached in the frame that just ran. */
  function caught() {
    if (!watching) return false;
    const answer = machine.trace({ hits: true });
    waitingHits.push(...answer.hits);
    if (!answer.caught) return false;
    const { steps, around, cut } = machine.trace({ steps: true });
    flushHits();
    hold(true);
    send({ type: 'caught', steps, around, cut });
    return true;
  }

  function watchNodes(real) {
    if (!watching) return;
    waitingHits.push(...machine.trace({ hits: true }).hits);
    if (real - lastHits >= 100) flushHits();
  }

  function flushHits() {
    if (!waitingHits.length) return;
    lastHits = previous;
    send({ type: 'hits', hits: waitingHits });
    waitingHits = [];
  }

  // ---- starting ----

  /** Takes the running game off the page: nothing of it runs or sounds any more. */
  function dispose() {
    if (!machine) return;
    machine.enter = () => undefined;
    machine = null;
    script = null;
    clock.reset();
    for (const [target, type, run, options] of listeners) target.removeEventListener(type, run, options);
    listeners = [];
    for (const context of sounds) context.close().catch(() => {});
    sounds = [];
    if (document.pointerLockElement) document.exitPointerLock();
    const screen = document.getElementById('screenView');
    screen?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    document.body.innerHTML = firstPage.body;
    document.body.className = firstPage.bodyClass;
    while (document.head.children.length > firstPage.head) document.head.lastElementChild.remove();
    seenErrors.clear();
    waitingHits = [];
    watching = false;
    profiler.on = false;
    meter.start(false);
    meter.gl = meter.timer = null;
    shownScene = null;
  }

  /** A copy of the browser's storage that is forgotten: play never touches the player's saves. */
  function forgetfulStorage() {
    const kept = new Map();
    for (const key of extras.keep ?? []) {
      const value = localStorage.getItem(key);
      if (value !== null) kept.set(key, value);
    }
    return {
      getItem: (key) => kept.get(String(key)) ?? null,
      setItem: (key, value) => void kept.set(String(key), String(value)),
      removeItem: (key) => void kept.delete(String(key)),
    };
  }

  function prepare(files) {
    machine = new BleedEngine.Machine(module, { parts: glForEngine.parts });
    machine.globals.openDrawing = glForEngine.openDrawing(machine);
    Game.machine = machine;
    Game.sources.clear();
    Game.files = files;
    script = new Hooks();
    machine.onError = (text) => report(text);
    Object.assign(machine.globals, clock.globals());
    machine.globals.localStorage = forgetfulStorage();
    machine.globals.console = {
      log: console.log.bind(console),
      info: console.info.bind(console),
      warn: console.warn.bind(console),
      error: (...parts) => {
        // what stopped the loading is already reported, with its place
        if (script?.failed) return;
        report(parts.length === 1 ? parts[0] : parts.join(' '));
        if (script && !script.started) script.failed = true;
      },
    };
    machine.globals.fetch = Game.fetch;
    machine.globals.editorPlay = script;
    machine.globals.runScripts = async (names) => {
      try {
        await Game.runScripts([...names, ...(extras.scripts ?? [])]);
      } catch (error) {
        report(error);
        script.failed = true;
        throw error;
      }
    };
    Game.givePacks(machine);
  }

  /** Waits for a call from the scripts, passing through their timers at once instead of waiting them out. */
  function hurry(work, what) {
    return new Promise((done, fail) => {
      const mine = machine;
      script.failure = null;
      let since = performance.now();
      let finished = false;
      let told = since;
      const step = () => {
        if (machine !== mine) return fail(new Error('Start aborted'));
        if (performance.now() - told > 500) {
          told = performance.now();
          const left = window.Offline?.waiting() ?? 0;
          // A slow network is no reason to give up.
          if (left) since = told;
          send({ type: 'progress', re: order.id, part: what.includes('scripts') ? 'scripts' : 'scene', left });
        }
        if (finished) return done();
        if (script.failure) {
          const failure = script.failure;
          script.failure = null;
          return fail(failure);
        }
        if (script.failed) return fail(new Error('Error in the scripts or game files'));
        if (performance.now() - since > 180000) return fail(new Error(`The game did not finish: ${what}`));
        clock.pass(clock.now + 250);
        // Movements, a fade for example, go on only with the frames of the game.
        clock.draw();
        setTimeout(step, 4);
      };
      work(() => (finished = true));
      step();
    });
  }

  async function start(message) {
    const began = performance.now();
    const restart = starts++ > 0;
    dispose();
    order = message;
    Game.files = message.files ?? {};
    await Game.loadSoundEdits(module);
    prepare(Game.files);
    const stages = {};
    const mark = (name) => (stages[name] = Math.round(performance.now() - began));
    try {
      if (message.marks) machine.trace({ on: true });
      send({ type: 'progress', re: message.id, part: 'scripts' });
      await hurry(async (done) => {
        script.launched = done;
        try {
          await Game.runScripts(['start']);
        } catch (error) {
          report(error);
        }
      }, 'loading scripts');
      mark('loaded');
      send({ type: 'progress', re: message.id, part: 'scene' });
      await hurry((done) => {
        script.placed = done;
        script.api.place(message);
      }, 'placing the scene');
      mark('placed');
      script.started = true;
      const { api } = script;
      send({
        type: 'started', re: message.id, restart, ms: Math.round(performance.now() - began), stages,
        can: Object.keys(api), buttons: api.buttons?.() ?? [], tabs: api.tabs?.() ?? [],
      });
    } catch (error) {
      // a mistake in the files is reported already, with its place
      if (!script?.failed) report(error);
      send({ type: 'startFailed', re: message.id, text: error.message });
    }
  }

  // ---- orders ----

  const ORDERS = {
    hold: () => hold(true),
    resume: () => {
      hold(false);
      guarded(() => script.api.closePause?.());
    },
    step: (message) => {
      hold(true);
      clock.steps += message.frames ?? 1;
    },
    speed: (message) => {
      clock.speed = Math.min(4, Math.max(0.05, Number(message.value) || 1));
      sendStatus(message.id);
    },
    eject: (message) => {
      script.api.eject(message.on !== false);
      window.focus();
      sendStatus(message.id);
    },
    focus: () => window.focus(),
    state: (message) => send({ type: 'state', re: message.id, state: script.api.readState() }),
    setState: async (message) => {
      await hurry((done) => {
        script.placed = done;
        script.api.setState(message.state);
      }, 'changing state');
      if (clock.held) script.api.stand(true);
      send({ type: 'state', re: message.id, state: script.api.readState() });
    },
    watch: (message) => {
      const { type, id, ...watch } = message;
      machine.trace(watch);
      watching = true;
    },
    go: () => {
      machine.trace({ go: true });
      hold(false);
    },
    sequence: (message) => {
      const why = script.api.sequence(String(message.name), message.data ?? null, !!message.cue);
      if (typeof why === 'string') send({ type: 'refused', re: message.id, text: why });
    },
    changes: (message) => send({ type: 'changes', re: message.id, list: script.api.changes() }),
    people: (message) => send({ type: 'people', re: message.id, ...script.api.people() }),
    sounds: (message) => send({ type: 'sounds', re: message.id, ...script.api.sounds() }),
    light: (message) => send({ type: 'light', re: message.id, ...script.api.light(message.at ?? null) }),
    tab: (message) => send({ type: 'tab', re: message.id, tab: message.tab, lines: script.api.tab(String(message.tab)) }),
    press: (message) => send({ type: 'pressed', re: message.id, button: message.button, ...script.api.press(String(message.button)) }),
    lamps: (message) => script.api.lamps(message.on !== false),
    look: (message) => script.api.look(message.look ?? '', !!message.wires, message.marks ?? []),
    profile: (message) => {
      profiler.on = message.on !== false;
      profiler.start();
      script.api.measure(profiler.on || meter.on);
      machine.trace({ profile: profiler.on });
    },
    perf: (message) => {
      meter.start(message.on !== false);
      // The scripts count the parts of a frame only while they are asked to; a game need not offer it.
      script.api.measure?.(profiler.on || meter.on);
    },
    stop: () => dispose(),
  };

  let queue = Promise.resolve();

  /** Orders are done one after another, so that nothing reaches a game that is still starting. */
  function take(event) {
    if (event.origin !== ORIGIN || event.source !== window.parent) return;
    const message = event.data;
    if (!message || typeof message.type !== 'string') return;
    queue = queue.then(async () => {
      try {
        if (message.type === 'start') return await start(message);
        if (!Object.hasOwn(ORDERS, message.type)) return send({ type: 'refused', re: message.id, text: `Unknown command “${message.type}”` });
        if (!script?.started) return send({ type: 'refused', re: message.id, text: 'The game has not started yet' });
        await ORDERS[message.type](message);
      } catch (error) {
        report(error);
        send({ type: 'refused', re: message.id, text: String(error.message ?? error) });
      }
    });
  }

  /** Watches what has to be taken off the page at the next start. */
  function watchPage() {
    EventTarget.prototype.addEventListener = function (type, run, options) {
      if (this === window || this === document) listeners.push([this, type, run, options]);
      return listen.call(this, type, run, options);
    };
    const Context = window.AudioContext;
    if (Context)
      window.AudioContext = class extends Context {
        constructor(...args) {
          super(...args);
          sounds.push(this);
        }
      };
  }

  async function open(engine) {
    module = await BleedEngine.load(engine);
    await Packs.open(Game.packs, { engine: module });
    const list = await Game.fetch('scripts.json');
    extras = (list.ok && (await list.json()).play) || {};
    firstPage = {
      body: document.body.innerHTML,
      bodyClass: document.body.className,
      head: document.head.children.length,
    };
    listen.call(window, 'message', take);
    watchPage();
    profiler.watchDrawing();
    Game.keptPictures = new Map();
    requestAnimationFrame(tick);
    send({ type: 'ready' });
  }

  return { open };
})();
