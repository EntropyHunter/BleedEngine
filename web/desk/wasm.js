/* The editor's module: the engine and the window, both written in Blood. */
const STACK = 16 << 20;
/** The worker that counts light is let go after this long without work (ms). */
const LIGHT_IDLE = 30000;
const decoder = new TextDecoder();
const encoder = new TextEncoder();

export class Editor {
  static async load(address) {
    const answer = await fetch(address);
    if (!answer.ok) throw new Error(`Editor not found: ${address} (${answer.status})`);
    return WebAssembly.compile(await answer.arrayBuffer());
  }

  /** Starts the module. A module above 8 MB may not be started without waiting for it. */
  static async start(module, gl, pictures) {
    const editor = new Editor();
    const env = editor.given(module, gl, pictures);
    editor.wasm = (await WebAssembly.instantiate(module, { env })).exports;
    editor.wasm.stack.value = ((editor.wasm.blood_alloc(STACK, 16) + STACK) & ~15) >>> 0;
    return editor;
  }

  constructor() {
    this.handle = 0n;
  }

  /** What the module asks the page for; `pictures` are the images of the textures, by their number. */
  given(module, gl, pictures) {
    this.gl = gl;
    this.drawing = glForEngine(gl, this, pictures, true);
    const given = {
      ...this.drawing,
      js_address: (at) => at,
      js_address_of_text: (at) => at,
      js_address_of_words: (at) => at,
      js_address_of_numbers: (at) => at,
      js_address_of_counts: (at) => at,
    };
    const env = {};
    // The window asks for nothing of the rest: scripts are not run here and text is measured inside.
    for (const { name } of WebAssembly.Module.imports(module)) env[name] = given[name] ?? (() => 0);
    return env;
  }

  /** The exports in the shape that the host of `ui` asks for. */
  surface() {
    const wasm = this.wasm;
    const names = ['text', 'quads', 'tris', 'icons', 'runs', 'glyphs', 'strokes', 'images', 'clips', 'controls', 'names', 'surfaces'];
    const out = {
      get memory() { return wasm.memory; },
      blood_alloc: wasm.blood_alloc,
      blood_free: wasm.blood_free,
      __wasm_call_ctors: wasm.__wasm_call_ctors,
      open_surface: (width, height) => (this.handle = wasm.desk_open(width, height)),
      close_surface: () => {},
      step_surface: wasm.desk_step,
      edit_surface: wasm.desk_edit,
    };
    for (const name of names) out[`read_surface_${name}`] = wasm[`desk_read_${name}`];
    return out;
  }

  put(bytes) {
    const at = Number(this.wasm.desk_room(this.handle, bytes.length));
    new Uint8Array(this.wasm.memory.buffer, at, bytes.length).set(bytes);
  }

  /** Tells the window something. */
  say(what) {
    this.put(encoder.encode(JSON.stringify(what)));
    this.wasm.desk_say(this.handle);
  }

  /** Gives the window a file it asked for. */
  file(name, content) {
    const head = encoder.encode(name);
    // Written straight into the engine's memory: a copy joined here first would be as large as the file.
    const at = Number(this.wasm.desk_room(this.handle, head.length + content.byteLength));
    const room = new Uint8Array(this.wasm.memory.buffer, at, head.length + content.byteLength);
    room.set(head);
    room.set(new Uint8Array(content), head.length);
    this.wasm.desk_file(this.handle, head.length);
  }

  /** Gives the light of the scene to a worker to count; `onLight` is called when some of it came. */
  countApart(module, onLight) {
    this.lighting = { module, onLight };
    this.startLight();
  }

  /** A worker that counts light; it is let go after a while without work and started again for the next. */
  startLight() {
    const { module, onLight } = this.lighting;
    const worker = new Worker(new URL('./light-worker.js', import.meta.url), { type: 'module' });
    this.worker = worker;
    this.ready = false;
    worker.onmessage = ({ data }) => {
      if (data.ready) {
        this.ready = true;
        // Until the first one is ready, and always when there is no worker, the editor counts light itself.
        if (!this.apart) this.wasm.desk_light_apart(this.handle);
        this.apart = true;
        this.restLater();
        return onLight();
      }
      // The answer to a task that another one has followed says nothing about the later one.
      if (data.last && data.ticket === this.sent) this.restLater();
      this.put(data.light);
      this.wasm.desk_light_came(this.handle, data.ticket);
      onLight();
    };
    worker.onerror = (event) => console.error(`The light can't be counted apart: ${event.message}`);
    worker.postMessage({ module });
  }

  restLater() {
    clearTimeout(this.resting);
    this.resting = setTimeout(() => {
      this.worker.terminate();
      this.worker = null;
    }, LIGHT_IDLE);
  }

  /** Sends the worker its next task, when there is one. */
  sendLight() {
    const ticket = this.apart ? this.wasm.desk_light_ticket(this.handle) : 0;
    if (!ticket) return;
    if (!this.worker) this.startLight();
    // The task waits in the window until the worker can take it.
    if (!this.ready) return;
    clearTimeout(this.resting);
    const task = [Float64Array, Float64Array, Float64Array, Uint32Array, Uint8Array].map((Numbers, which) => {
      const answer = BigInt.asUintN(64, this.wasm.desk_light_part(this.handle, which));
      return new Numbers(this.wasm.memory.buffer, Number(answer & 0xffffffffn), Number(answer >> 32n)).slice();
    });
    this.wasm.desk_light_sent(this.handle);
    this.sent = ticket;
    this.worker.postMessage({ ticket, task }, task.map((part) => part.buffer));
  }

  /** The points of the painted picture. */
  picture() {
    const answer = BigInt.asUintN(64, this.wasm.desk_picture(this.handle));
    if (!answer) return new Uint8Array(0);
    return new Uint8Array(this.wasm.memory.buffer, Number(answer & 0xffffffffn), Number(answer >> 32n)).slice();
  }

  /** The bytes of a large text that an order speaks of by number; good until the window is called again. */
  raw(number) {
    const answer = BigInt.asUintN(64, this.wasm.desk_raw(this.handle, number));
    return new Uint8Array(this.wasm.memory.buffer, Number(answer & 0xffffffffn), Number(answer >> 32n));
  }

  /** What the window asks of the page. */
  take() {
    const answer = BigInt.asUintN(64, this.wasm.desk_take(this.handle));
    if (!answer) return [];
    const at = Number(answer & 0xffffffffn);
    return JSON.parse(decoder.decode(new Uint8Array(this.wasm.memory.buffer, at, Number(answer >> 32n))));
  }
}
