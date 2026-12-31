/*
 * Packs any folder tree into containers .pak and writes packs.json.
 *
 *   node make-packs.js <folder> <out folder> [--groups <file>]
 *
 * The name of a file in the packs is its path inside the folder. A file `x.info.json` beside a file `x` gives extra
 * data of `x`. The groups file, [{ "name": "yard", "folders": ["sounds/effects/"] }], says which folders are packed
 * together (with "packed": true their containers are gzipped); the first group that fits takes a file, the rest go to "other". Without it everything is one group.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { PackDesk, sumOf } = require('../web/packs.js');

const ENGINE = path.join(__dirname, '../web/bleed-engine.wasm');
const INFO = '.info.json';

async function engine(file = ENGINE) {
  return new PackDesk(await WebAssembly.compile(fs.readFileSync(file)));
}

/** All files of a folder as names with `/`, without the info files. */
function walk(folder, prefix = '') {
  return fs.readdirSync(path.join(folder, prefix), { withFileTypes: true }).flatMap((item) => {
    const name = prefix + item.name;
    if (item.isDirectory()) return walk(folder, `${name}/`);
    return name.endsWith(INFO) ? [] : [name];
  });
}

function entryOf(folder, name) {
  const file = path.join(folder, name);
  const extra = fs.existsSync(file + INFO) ? JSON.parse(fs.readFileSync(file + INFO, 'utf8')) : {};
  return { ...extra, name, size: fs.statSync(file).size };
}

/** Puts every file into its group and orders the files of a group: by folder of the group, then by name. */
function grouped(names, groups) {
  const order = new Intl.Collator('en', { numeric: true }).compare;
  const result = groups.map((group) => ({ ...group, files: [] }));
  const other = { name: 'other', folders: [''], files: [] };
  for (const name of names) {
    const group = result.find((g) => g.folders.some((folder) => name.startsWith(folder))) ?? other;
    group.files.push({ name, rank: group.folders.findIndex((folder) => name.startsWith(folder)) });
  }
  return [...result, other]
    .filter((group) => group.files.length)
    .map((group) => ({
      name: group.name,
      packed: group.packed,
      names: group.files.sort((a, b) => a.rank - b.rank || order(a.name, b.name)).map((file) => file.name),
    }));
}

/** The data files of a game go into the packs in the compact form; their sources stay readable JSON. */
const isData = (name) => name.startsWith('data/') && name.endsWith('.json');

/** The entries of a group and their bytes as the packs are to hold them. */
function compacted(desk, entries, data) {
  const made = new Map();
  const sized = entries.map((entry) => {
    if (!isData(entry.name)) return entry;
    let bytes;
    try {
      bytes = desk.compact(data(entry));
    } catch (error) {
      throw new Error(`File ${entry.name}: ${error.message}`);
    }
    made.set(entry.name, bytes);
    return { ...entry, size: bytes.length };
  });
  return { entries: sized, data: (entry) => made.get(entry.name) ?? data(entry) };
}

/** Gives every texture without a number of its layer the lowest free one: scripts and the editor know textures by it. */
function numberTextures(groups) {
  const textures = groups.flatMap((group) => group.entries).filter(({ name }) => /^textures\/.*\.png$/.test(name));
  const taken = new Set(textures.map((entry) => entry.layer));
  let next = 0;
  for (const entry of textures) {
    if (entry.layer !== undefined) continue;
    while (taken.has(next)) next += 1;
    entry.layer = next;
    taken.add(next);
  }
}

/**
 * Writes containers into `out` and packs.json; gives the manifest. Each group is { name, entries, data, packed }: the
 * entries [{ name, size, …extra }] in the order they are to lie in, the bytes of one of them, and whether to gzip.
 * `first` marks a group that the page needs before it shows anything.
 */
async function writePacks(groups, out) {
  const desk = await engine();
  fs.mkdirSync(out, { recursive: true });
  for (const file of fs.readdirSync(out)) if (file.endsWith('.pak')) fs.rmSync(path.join(out, file));
  const manifest = { packs: [] };
  numberTextures(groups);
  for (const { name, packed, first, ...given } of groups) {
    const { entries, data } = compacted(desk, given.entries, given.data);
    desk.split(entries).forEach((numbers, i) => {
      const part = numbers.map((k) => entries[k]);
      const file = `${name}-${i}.pak`;
      const plain = Buffer.concat(desk.build(part, data));
      // texts shrink to a tenth; the page unpacks such a container after it comes
      const pack = packed ? zlib.gzipSync(plain, { level: 9 }) : plain;
      fs.writeFileSync(path.join(out, file), pack);
      // the sum changes whenever anything inside does: the page then lays the person's changes on the new version
      manifest.packs.push({ ...PackDesk.manifestLine(file, pack.length, part), ...(first && { first }), sum: sumOf(pack) });
    });
  }
  fs.writeFileSync(path.join(out, 'packs.json'), JSON.stringify(manifest));
  return manifest;
}

/** Writes the packs of a folder into `out`; gives the manifest. */
function makePacks(folder, out, groups = [{ name: 'pack', folders: [''] }]) {
  const data = (entry) => fs.readFileSync(path.join(folder, entry.name));
  const filled = grouped(walk(folder), groups).map(({ name, names, packed }) => (
    { name, entries: names.map((file) => entryOf(folder, file)), data, packed }));
  return writePacks(filled, out);
}

async function main(args) {
  const groupsAt = args.indexOf('--groups');
  const groups = groupsAt >= 0 ? JSON.parse(fs.readFileSync(args.splice(groupsAt, 2)[1], 'utf8')) : undefined;
  const [folder, out] = args;
  if (!out) throw new Error('Usage: node make-packs.js <folder> <out folder> [--groups <file>]');
  const manifest = await makePacks(folder, out, groups);
  for (const pack of manifest.packs) console.log(`${pack.file}\t${pack.entries.length} files\t${pack.size} B`);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
module.exports = { makePacks, writePacks, engine, walk };
