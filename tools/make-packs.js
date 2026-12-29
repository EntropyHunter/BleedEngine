/*
 * Packs any folder tree into containers .pak and writes packs.json.
 *
 *   node make-packs.js <folder> <out folder> [--groups <file>]
 *
 * The name of a file in the packs is its path inside the folder. A file `x.info.json` beside a file `x` gives extra
 * data of `x`. The groups file, [{ "name": "yard", "folders": ["sounds/effects/"] }], says which folders are packed
 * together; the first group that fits takes a file, the rest go to "other". Without it everything is one group.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { PackDesk, sumOf } = require('../web/packs.js');

const ENGINE = path.join(__dirname, '../web/krew.wasm');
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
      names: group.files.sort((a, b) => a.rank - b.rank || order(a.name, b.name)).map((file) => file.name),
    }));
}

/** Writes the packs of a folder into `out`; gives the manifest. */
async function makePacks(folder, out, groups = [{ name: 'pack', folders: [''] }]) {
  const desk = await engine();
  fs.mkdirSync(out, { recursive: true });
  for (const file of fs.readdirSync(out)) if (file.endsWith('.pak')) fs.rmSync(path.join(out, file));
  const manifest = { packs: [] };
  for (const group of grouped(walk(folder), groups)) {
    const entries = group.names.map((name) => entryOf(folder, name));
    desk.split(entries).forEach((numbers, i) => {
      const part = numbers.map((k) => entries[k]);
      const file = `${group.name}-${i}.pak`;
      const pack = Buffer.concat(desk.build(part, (entry) => fs.readFileSync(path.join(folder, entry.name))));
      fs.writeFileSync(path.join(out, file), pack);
      // the sum changes whenever anything inside does: the page then lays the person's changes on the new version
      manifest.packs.push({ ...PackDesk.manifestLine(file, pack.length, part), sum: sumOf(pack) });
    });
  }
  fs.writeFileSync(path.join(out, 'packs.json'), JSON.stringify(manifest));
  return manifest;
}

async function main(args) {
  const groupsAt = args.indexOf('--groups');
  const groups = groupsAt >= 0 ? JSON.parse(fs.readFileSync(args.splice(groupsAt, 2)[1], 'utf8')) : undefined;
  const [folder, out] = args;
  if (!out) throw new Error('Użycie: node make-packs.js <katalog> <katalog wynikowy> [--groups plik]');
  const manifest = await makePacks(folder, out, groups);
  for (const pack of manifest.packs) console.log(`${pack.file}\t${pack.entries.length} plików\t${pack.size} B`);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
module.exports = { makePacks, engine, walk };
