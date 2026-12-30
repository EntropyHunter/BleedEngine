/*
 * The page's side of the engine: loads bleed-engine.wasm and lets scripts use the browser.
 * Values travel as lists of 64-bit words, described at the top of engine/vm/host.blood.
 */
'use strict';

const BleedEngine = (() => {
  // Upper halves of words that are not ordinary numbers.
  const SPECIAL = 0xfff90000;
  const ATOM = 0xfffa0000;
  const THING = 0xfffb0000;
  const FUNC = 0xfffc0000;
  const TEXT = 0xfffd0000;
  const TYPED = 0xfffe0000;
  // Lower halves of special words.
  const NONE = 0;
  const NULL = 1;
  const FALSE = 2;
  const TRUE = 3;
  const HOLE = 4;
  const LIST = 16;
  const OBJECT = 17;
  const ERROR = 18;
  const PROMISE = 19;
  const MATCH = 20;

  const ARRAYS = [
    Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array,
  ];
  const STACK = 16 << 20;
  /** Says that the page has no such name. */
  const MISSING = Symbol('missing');
  const letters = new TextDecoder('utf-16le');
  const utf8 = new TextEncoder();

  /** Every function the engine may ask for; those that this page does not give say so when they are called. */
  function complete(module, given) {
    const env = {};
    for (const { name } of WebAssembly.Module.imports(module))
      env[name] = given[name] ?? (() => {
        throw new Error(`This page does not give the engine the function ${name}`);
      });
    return env;
  }

  /**
   * One machine with its scripts. `module` is the compiled bleed-engine.wasm; `parts(machine)` gives more functions to the
   * engine, for example `glForEngine`.
   */
  class Machine {
    constructor(module, { seed = Math.floor(Math.random() * 1e9), parts } = {}) {
      this.atoms = [];
      this.atomOf = new Map();
      // Things of the browser that scripts hold: number -> thing and back.
      this.things = [null];
      this.free = [];
      this.numberOf = new Map();
      this.promises = new Map();
      // Functions of scripts that the browser holds.
      this.functions = new Map();
      this.dropped = new FinalizationRegistry((id) => this.unpin(id));
      this.busy = false;
      this.waiting = [];
      this.pending = null;
      this.onError = (text) => console.error(text);
      const env = {
        js_op: (op, a, b, at, count, inbox, size) => this.operation(op, a, b, at, count, inbox, size),
        js_atom: (id, at, n) => {
          const text = this.text(at, n);
          this.atoms[id] = text;
          this.atomOf.set(text, id);
        },
        js_release: (h) => this.release(h),
        js_buffer_length: (h) => (this.things[h] instanceof ArrayBuffer ? this.things[h].byteLength : -1),
        js_copy_buffer: (h, at, n) => {
          this.refresh();
          this.U8.set(new Uint8Array(this.things[h], 0, n), at);
        },
        js_address: (at) => at,
        js_address_of_text: (at) => at,
        js_aim: (at, n) => {
          this.refresh();
          for (let i = at >> 3; i < (at >> 3) + n; i += 4) {
            this.things[this.F64[i]].setTargetAtTime(this.F64[i + 1], this.F64[i + 2], this.F64[i + 3]);
          }
        },
        js_now: () => performance.now(),
        js_address_of_words: (at) => at,
        js_answer: (at, n) => {
          this.answer = n ? this.read({ at }) : undefined;
        },
      };
      this.wasm = new WebAssembly.Instance(module, { env: complete(module, { ...env, ...parts?.(this) }) }).exports;
      this.wasm.stack.value = ((this.wasm.blood_alloc(STACK, 16) + STACK) & ~15) >>> 0;
      this.refresh();
      this.vm = this.wasm.bleed_engine_new(seed);
    }

    /** Views of the memory have to be made again whenever it grows. */
    refresh() {
      const memory = this.wasm ? this.wasm.memory.buffer : null;
      if (memory && this.memory !== memory) {
        this.memory = memory;
        this.F64 = new Float64Array(memory);
        this.U32 = new Uint32Array(memory);
        this.U16 = new Uint16Array(memory);
        this.U8 = new Uint8Array(memory);
      }
    }

    text(at, n) {
      this.refresh();
      const from = at >> 1;
      if (n < 32) {
        let s = '';
        for (let i = 0; i < n; i++) s += String.fromCharCode(this.U16[from + i]);
        return s;
      }
      return letters.decode(this.U8.subarray(at, at + n * 2));
    }

    // ---- things ----

    hold(thing) {
      let h = this.numberOf.get(thing);
      if (h === undefined) {
        h = this.free.length ? this.free.pop() : this.things.length;
        this.things[h] = thing;
        this.numberOf.set(thing, h);
      }
      return h;
    }

    release(h) {
      const thing = this.things[h];
      this.numberOf.delete(thing);
      this.mirrors.delete(h);
      this.things[h] = null;
      this.free.push(h);
    }

    /** Typed arrays that scripts have a copy of. */
    mirrors = new Set();

    /** The function of a script with this number, as a function of the browser. Always the same one while somebody has it. */
    wrap(id) {
      const known = this.functions.get(id)?.deref();
      if (known) return known;
      const machine = this;
      const f = function (...args) {
        return machine.call(id, this === globalThis ? undefined : this, args);
      };
      this.functions.set(id, new WeakRef(f));
      this.idOf.set(f, id);
      this.dropped.register(f, id);
      return f;
    }

    idOf = new WeakMap();

    unpin(id) {
      if (this.functions.get(id)?.deref()) return;
      this.functions.delete(id);
      this.enter(() => this.wasm.bleed_engine_unpin(this.vm, id));
    }

    // ---- words from the machine ----

    /** Reads one value; `p.at` is its address and moves behind it. */
    read(p) {
      this.refresh();
      const i = p.at >> 2;
      const low = this.U32[i];
      const high = this.U32[i + 1];
      p.at += 8;
      if (high < SPECIAL) return this.F64[(p.at - 8) >> 3];
      if (high >= ATOM && high < THING) return this.atoms[low];
      if (high >= THING && high < FUNC) return this.things[low];
      if (high >= FUNC && high < TEXT) return this.wrap(low);
      if (high >= TEXT && high < TYPED) {
        const at = this.U32[p.at >> 2];
        p.at += 8;
        return this.text(at, low);
      }
      if (high >= TYPED) {
        const at = this.U32[p.at >> 2];
        const n = this.U32[(p.at >> 2) + 1];
        p.at += 8;
        if (low === 9) return this.memory.slice(at, at + n);
        return new ARRAYS[low](this.memory, at, n);
      }
      switch (low) {
        case NULL:
          return null;
        case FALSE:
          return false;
        case TRUE:
          return true;
        case LIST: {
          const n = this.U32[p.at >> 2];
          p.at += 8;
          const list = [];
          for (let k = 0; k < n; k++) list.push(this.read(p));
          return list;
        }
        case OBJECT: {
          const n = this.U32[p.at >> 2];
          p.at += 8;
          const o = {};
          for (let k = 0; k < n; k++) {
            const key = this.read(p);
            o[key] = this.read(p);
          }
          return o;
        }
        default:
          return undefined;
      }
    }

    readAll(at, n) {
      const p = { at };
      const end = at + n * 8;
      const out = [];
      while (p.at < end) out.push(this.read(p));
      return out;
    }

    // ---- words to the machine ----

    // They are collected here first, because their number is not known; w holds pairs of 32-bit halves.
    w = new Uint32Array(4096);
    wf = new Float64Array(this.w.buffer);
    n = 0;

    room(words) {
      if ((this.n + words) * 2 <= this.w.length) return;
      const bigger = new Uint32Array(Math.max(this.w.length * 2, (this.n + words) * 2 + 1024));
      bigger.set(this.w.subarray(0, this.n * 2));
      this.w = bigger;
      this.wf = new Float64Array(bigger.buffer);
    }

    half(high, low) {
      this.room(1);
      this.w[this.n * 2] = low;
      this.w[this.n * 2 + 1] = high;
      this.n++;
    }

    writeText(s) {
      const known = s.length < 32 ? this.atomOf.get(s) : undefined;
      if (known !== undefined) return this.half(ATOM, known);
      this.half(TEXT, s.length);
      const words = (s.length + 3) >> 2;
      this.room(words);
      const at = this.n * 4;
      const u = new Uint16Array(this.w.buffer);
      if (words) u[at + words * 4 - 1] = 0;
      for (let i = 0; i < s.length; i++) u[at + i] = s.charCodeAt(i);
      this.n += words;
    }

    writeTyped(kind, h, owner, bytes) {
      this.half(TYPED, kind);
      this.half(0, h);
      this.half(0, owner);
      if (!bytes) return this.half(0, 0xffffffff);
      this.half(0, bytes.length);
      const words = (bytes.length + 7) >> 3;
      this.room(words);
      new Uint8Array(this.w.buffer).set(bytes, this.n * 8);
      this.n += words;
    }

    write(v, owner = 0, depth = 0) {
      switch (typeof v) {
        case 'number':
          this.room(1);
          this.wf[this.n] = v;
          // A NaN with another pattern could look like something else.
          if (v !== v) {
            this.w[this.n * 2] = 0;
            this.w[this.n * 2 + 1] = 0x7ff80000;
          }
          this.n++;
          return;
        case 'string':
          return this.writeText(v);
        case 'boolean':
          return this.half(SPECIAL, v ? TRUE : FALSE);
        case 'undefined':
          return this.half(SPECIAL, NONE);
        case 'bigint':
          return this.write(Number(v));
        case 'symbol':
          return this.half(SPECIAL, v === MISSING ? HOLE : NONE);
      }
      if (v === null) return this.half(SPECIAL, NULL);
      if (typeof v === 'function') {
        const id = this.idOf.get(v);
        return id !== undefined ? this.half(FUNC, id) : this.half(THING + 1, this.hold(v));
      }
      if (v instanceof Promise) {
        const h = this.hold(v);
        this.half(SPECIAL, PROMISE);
        return this.half(0, h);
      }
      if (ArrayBuffer.isView(v)) {
        const kind = ARRAYS.indexOf(v.constructor);
        if (kind < 0) return this.half(THING, this.hold(v));
        const h = this.hold(v);
        if (this.mirrors.has(h)) return this.writeTyped(kind, h, owner, null);
        this.mirrors.add(h);
        return this.writeTyped(kind, h, owner, new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
      }
      if (Array.isArray(v) && depth < 100) {
        // What a regular expression found also says where.
        if (typeof v.index === 'number') {
          this.half(SPECIAL, MATCH);
          this.half(0, v.index);
        }
        this.half(SPECIAL, LIST);
        this.half(0, v.length);
        for (const x of v) this.write(x, owner, depth + 1);
        return;
      }
      const proto = Object.getPrototypeOf(v);
      if ((proto === Object.prototype || proto === null) && depth < 100) {
        const keys = Object.keys(v);
        this.half(SPECIAL, OBJECT);
        this.half(0, keys.length);
        for (const k of keys) {
          this.writeText(k);
          this.write(v[k], owner, depth + 1);
        }
        return;
      }
      if (v instanceof Error) {
        this.half(SPECIAL, ERROR);
        this.writeText(v.name);
        return this.writeText(v.message);
      }
      this.half(THING, this.hold(v));
    }

    /** Copies the collected words to the inbox; returns what js_op has to return. */
    send(at, size, failed) {
      if (this.n > size) {
        this.pending = { words: this.w.slice(0, this.n * 2), n: this.n, failed };
        this.n = 0;
        return -2 - this.pending.n;
      }
      this.refresh();
      this.U32.set(this.w.subarray(0, this.n * 2), at >> 2);
      const n = this.n;
      this.n = 0;
      return failed ? -1 : n;
    }

    // ---- what the machine asks for ----

    operation(op, a, b, at, count, inbox, size) {
      if (op === 17) {
        const p = this.pending;
        this.pending = null;
        this.refresh();
        this.U32.set(p.words, inbox >> 2);
        return p.failed ? -1 : p.n;
      }
      this.n = 0;
      try {
        const v = this.perform(op, a, b, at, count);
        if (v === undefined) return 0;
        if (op === 19) this.writeTyped(9, 0, 0, new Uint8Array(v));
        else this.write(v, a);
        return this.send(inbox, size, false);
      } catch (error) {
        this.n = 0;
        this.write(error);
        return this.send(inbox, size, true);
      }
    }

    perform(op, a, b, at, count) {
      const thing = this.things[a];
      switch (op) {
        case 0: {
          const name = this.atoms[a];
          if (name in this.globals) return this.globals[name];
          if (name in globalThis) return globalThis[name];
          return MISSING;
        }
        case 1:
          return thing[this.atoms[b]];
        case 2: {
          const v = this.read({ at });
          thing[this.atoms[b]] = ArrayBuffer.isView(v) ? v.slice() : v;
          return undefined;
        }
        case 3: {
          const name = this.atoms[b];
          const args = this.readAll(at, count);
          if (name === 'postMessage') for (let i = 0; i < args.length; i++) args[i] = this.own(args[i]);
          switch (args.length) {
            case 0:
              return thing[name]();
            case 1:
              return thing[name](args[0]);
            case 2:
              return thing[name](args[0], args[1]);
            case 3:
              return thing[name](args[0], args[1], args[2]);
            default:
              return thing[name](...args);
          }
        }
        case 4: {
          const args = this.readAll(at, count);
          const me = args.shift();
          return thing.apply(me, args);
        }
        case 5:
          return Reflect.construct(thing, this.readAll(at, count).map((x) => this.own(x)));
        case 6:
          return this.atoms[b] in thing;
        case 7:
          delete thing[this.atoms[b]];
          return undefined;
        case 8:
          return Object.keys(thing);
        case 9:
          return thing[b];
        case 10: {
          const v = b ? thing.valueOf() : String(thing);
          return typeof v === 'object' ? String(thing) : v;
        }
        case 11:
          return this.read({ at }) instanceof thing;
        case 12:
          return Array.from(thing);
        case 13:
          this.watch(a, thing, b);
          return undefined;
        case 14: {
          const args = this.readAll(at, count);
          const v = args.shift();
          return v[this.atoms[b]](...args);
        }
        case 15: {
          const [source, flags] = this.readAll(at, count);
          return new RegExp(source, flags || '');
        }
        case 16: {
          const text = this.read({ at });
          return thing.global ? [...text.matchAll(thing)] : [text.match(thing)].filter(Boolean);
        }
        case 18:
          this.onError(this.read({ at }));
          return undefined;
        case 19:
          return thing instanceof ArrayBuffer ? thing : thing.buffer;
        case 20: {
          const bytes = this.U8.subarray(this.U32[(at >> 2) + 2], this.U32[(at >> 2) + 2] + this.U32[(at >> 2) + 3]);
          new Uint8Array(thing.buffer, thing.byteOffset, thing.byteLength).set(bytes);
          return undefined;
        }
      }
      return undefined;
    }

    /** Things that a page function may keep must not lie in the memory of the machine. */
    own(v) {
      if (ArrayBuffer.isView(v) && v.buffer === this.memory) return v.slice();
      if (Array.isArray(v)) return v.map((x) => this.own(x));
      if (v && Object.getPrototypeOf(v) === Object.prototype) {
        for (const k in v) v[k] = this.own(v[k]);
      }
      return v;
    }

    /** Tells the machine when a promise of the browser is settled. */
    watch(h, promise, id) {
      this.numberOf.delete(promise);
      this.things[h] = null;
      this.free.push(h);
      const settle = (ok) => (value) =>
        this.enter(() => {
          this.n = 0;
          this.write(value);
          this.toInbox();
          this.wasm.bleed_engine_settle(this.vm, id, ok);
        });
      promise.then(settle(1), settle(0));
    }

    /** What the engine says about its own fall. */
    trap() {
      this.refresh();
      const at = this.U32[this.wasm.__blood_last_trap_ptr() >> 2] || this.wasm.__blood_last_trap_ptr();
      let end = at;
      while (this.U8[end] && end < at + 300) end++;
      return new TextDecoder().decode(this.U8.slice(at, end));
    }

    toInbox() {
      const at = this.wasm.bleed_engine_room(this.vm, this.n * 8);
      this.refresh();
      this.U32.set(this.w.subarray(0, this.n * 2), at >> 2);
      const n = this.n;
      this.n = 0;
      return n;
    }

    // ---- into the machine ----

    /** Runs `work` in the machine; if the machine is busy, as soon as it is done. */
    enter(work) {
      if (this.busy) {
        this.waiting.push(work);
        return undefined;
      }
      this.busy = true;
      try {
        return work();
      } catch (error) {
        if (error instanceof WebAssembly.RuntimeError) error.message += ` (${this.trap()})`;
        throw error;
      } finally {
        this.busy = false;
        const next = this.waiting.shift();
        if (next) this.enter(next);
      }
    }

    call(id, me, args) {
      return this.enter(() => {
        this.n = 0;
        this.write(me);
        for (const x of args) this.write(x);
        const n = this.toInbox();
        const words = this.wasm.bleed_engine_call(this.vm, id, n);
        const answer = this.answer;
        this.answer = undefined;
        if (words < 0) this.fail(answer);
        return words < 0 ? undefined : answer;
      });
    }

    fail(error) {
      this.onError(error?.stack ?? String(error));
    }

    /** Compiles and runs a script. */
    run(name, source) {
      return this.enter(() => {
        const code = this.compile(name, source);
        const words = this.wasm.bleed_engine_run(this.vm, code);
        const answer = this.answer;
        this.answer = undefined;
        if (words < 0) throw Object.assign(new Error(answer?.message ?? String(answer)), { trace: answer?.stack ?? String(answer) });
        return answer;
      });
    }

    compile(name, source) {
      const a = utf8.encode(name);
      const b = typeof source === 'string' ? utf8.encode(source) : source;
      const at = this.wasm.bleed_engine_room(this.vm, a.length + b.length + 8);
      this.refresh();
      this.U8.set(a, at);
      this.U8.set(b, at + a.length);
      const code = this.wasm.bleed_engine_compile(this.vm, a.length, b.length);
      if (code < 0) {
        const e = this.answer;
        const error = new Error(`${e.file}, line ${e.line}: ${e.message}`);
        throw Object.assign(error, { file: e.file, line: e.line, column: e.column, text: e.message });
      }
      return code;
    }

    /** Watching scripts for the editor; what can be asked for is written down in engine/vm/trace.blood. */
    trace(order) {
      const text = utf8.encode(JSON.stringify(order));
      const at = this.wasm.bleed_engine_room(this.vm, text.length + 8);
      this.refresh();
      this.U8.set(text, at);
      this.wasm.bleed_engine_trace(this.vm, text.length);
      return JSON.parse(this.answer);
    }

    /** Functions that ran the most since the last question: [place, thousands of jumps and calls]. */
    heat() {
      this.wasm.bleed_engine_heat(this.vm);
      const list = this.answer;
      this.answer = undefined;
      return list.sort((a, b) => b[1] - a[1]);
    }

    count(what) {
      return this.wasm.bleed_engine_count(this.vm, what);
    }

    /** Names that scripts see before those of the page. */
    globals = {};
  }

  return { Machine, load: async (url) => WebAssembly.compileStreaming(fetch(url)) };
})();

if (typeof module !== 'undefined') module.exports = BleedEngine;
