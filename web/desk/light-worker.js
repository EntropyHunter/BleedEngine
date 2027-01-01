/* Counts the light of a scene apart from the editor, with the editor's own program. The page sends the program, then
 * tasks; a new task ends the one before it. */
const STACK = 16 << 20;
/** A part takes about this long to count, so that a new task doesn't wait. */
const PART_MS = 40;

let wasm;
let bench;
let current = 0;

function open(module) {
  const env = {};
  for (const { name } of WebAssembly.Module.imports(module)) env[name] = name.startsWith('js_address') ? (at) => at : () => 0;
  wasm = new WebAssembly.Instance(module, { env }).exports;
  wasm.stack.value = ((wasm.blood_alloc(STACK, 16) + STACK) & ~15) >>> 0;
  wasm.__wasm_call_ctors?.();
  bench = wasm.bench_open();
  postMessage({ ready: true });
}

/** Lets waiting messages in. */
const breath = () => new Promise((go) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = go;
  port2.postMessage(0);
});

async function count(ticket, task) {
  current = ticket;
  task.forEach((part, which) => {
    const at = Number(wasm.bench_room(bench, which, part.length));
    new part.constructor(wasm.memory.buffer, at, part.length).set(part);
  });
  const all = wasm.bench_start(bench);
  // Many small answers would send the same blocks to the graphics card again and again.
  const least = Math.max(4000, Math.ceil(all / 12));
  let size = 2000;
  let parts = [];
  let gathered = 0;
  let done = 0;
  while (done < all) {
    const from = performance.now();
    const answer = BigInt.asUintN(64, wasm.bench_light(bench, size));
    const length = Number(answer >> 32n);
    if (!length) return;
    parts.push(new Uint8Array(wasm.memory.buffer, Number(answer & 0xffffffffn), length).slice());
    const counted = Math.min(size, all - done);
    done += counted;
    gathered += counted;
    if (done === all || gathered >= least) {
      const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
      let to = 0;
      for (const part of parts) {
        whole.set(part, to);
        to += part.length;
      }
      postMessage({ ticket, light: whole, last: done === all }, [whole.buffer]);
      parts = [];
      gathered = 0;
    }
    const took = performance.now() - from;
    size = Math.round(Math.min(60000, Math.max(500, size * Math.min(3, PART_MS / Math.max(1, took)))));
    await breath();
    if (current !== ticket) return;
  }
}

addEventListener('message', ({ data }) => {
  if (data.module) open(data.module);
  else count(data.ticket, data.task);
});
