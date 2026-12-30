/*
 * Checks the compact form of the data files (engine/data/binary.blood) against the JSON of the browser: every file of
 * a game, made compact by the engine as make-packs does it, has to hold what JSON.parse finds in its text, to the
 * last bit of every number and in the same order of fields; so does the text made back from it.
 *
 *   node test-data-binary.js [<game folder>]
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { engine } = require('./make-packs.js');

/** Reads the compact form, by the description at the top of binary.blood. */
function decode(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const utf8 = new TextDecoder();
  let at = 4;
  const varint = () => {
    let n = 0n;
    let shift = 0n;
    let byte;
    do {
      byte = bytes[at++];
      n |= BigInt(byte & 127) << shift;
      shift += 7n;
    } while (byte & 128);
    return n;
  };
  const size = () => Number(varint());
  const signed = () => {
    const n = varint();
    return Number(n & 1n ? -(n >> 1n) - 1n : n >> 1n);
  };
  const texts = Array.from({ length: size() }, () => {
    const length = size();
    at += length;
    return utf8.decode(bytes.subarray(at - length, at));
  });
  const value = () => {
    const tag = bytes[at++];
    if (tag >= 128) return tag - 128;
    if (tag < 3) return [null, false, true][tag];
    if (tag <= 9) return signed() / 10 ** (tag - 3);
    if (tag === 10) return view.getFloat64((at += 8) - 8, true);
    if (tag === 11) return texts[size()];
    const places = tag === 14 ? bytes[at++] : 0;
    const count = size();
    const end = size() + at;
    let out;
    if (tag === 12) out = Array.from({ length: count }, value);
    else if (tag === 14) out = Array.from({ length: count }, () => signed() / 10 ** places);
    else out = Object.fromEntries(Array.from({ length: count }, () => [texts[size()], value()]));
    assert.strictEqual(at, end, 'the length in bytes');
    return out;
  };
  const out = value();
  assert.strictEqual(at, bytes.length, 'the end');
  return out;
}

/** The same values: every number to the last bit, fields in the same order. */
function same(a, b, where) {
  if (typeof a !== 'object' || a === null) return assert.ok(Object.is(a, b), `${where}: ${a} is not ${b}`);
  assert.strictEqual(Array.isArray(a), Array.isArray(b), where);
  const keys = Object.keys(a);
  assert.deepStrictEqual(keys, Object.keys(b), where);
  for (const key of keys) same(a[key], b[key], `${where}/${key}`);
}

async function main(game) {
  const desk = await engine();
  const folder = path.join(game, 'data');
  const files = fs.readdirSync(folder, { recursive: true }).filter((name) => name.endsWith('.json'));
  let text = 0;
  let compact = 0;
  for (const name of files) {
    const source = fs.readFileSync(path.join(folder, name));
    const made = desk.compact(source);
    const wanted = JSON.parse(source);
    same(decode(made), wanted, name);
    // Text made back from the compact form writes -0 as 0, like every JSON writer of the engine.
    const back = JSON.parse(new TextDecoder().decode(desk.expand(made)));
    assert.strictEqual(JSON.stringify(back), JSON.stringify(wanted), `${name}: the text made back`);
    text += source.length;
    compact += made.length;
  }
  console.log(`ok: ${files.length} files, ${text} bytes of text, ${compact} bytes compact`);
}

main(path.resolve(process.argv[2] ?? path.join(__dirname, '../examples/cellar'))).catch((error) => {
  console.error(error.message);
  process.exit(1);
});
