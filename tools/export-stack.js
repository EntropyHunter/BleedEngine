// Adds the stack pointer to the exports of a wasm file, so the page can give the machine a bigger stack.
// node export-stack.js bleed-engine.wasm
const fs = require('fs');

function readNumber(b, at) {
  let x = 0;
  let shift = 0;
  let c;
  do {
    c = b[at++];
    x |= (c & 127) << shift;
    shift += 7;
  } while (c & 128);
  return [x >>> 0, at];
}

function number(x) {
  const out = [];
  do {
    const c = x & 127;
    x >>>= 7;
    out.push(x ? c | 128 : c);
  } while (x);
  return out;
}

const file = process.argv[2];
const wasm = fs.readFileSync(file);
const parts = [wasm.subarray(0, 8)];
for (let at = 8; at < wasm.length; ) {
  const id = wasm[at];
  const [size, start] = readNumber(wasm, at + 1);
  const body = wasm.subarray(start, start + size);
  if (id === 7) {
    const [count, rest] = readNumber(body, 0);
    const name = Buffer.from('stack');
    const changed = Buffer.concat([
      Buffer.from(number(count + 1)),
      body.subarray(rest),
      Buffer.from(number(name.length)),
      name,
      Buffer.from([3, 0]), // global 0 is the stack pointer
    ]);
    parts.push(Buffer.from([7, ...number(changed.length)]), changed);
  } else {
    parts.push(wasm.subarray(at, start + size));
  }
  at = start + size;
}
fs.writeFileSync(file, Buffer.concat(parts));
