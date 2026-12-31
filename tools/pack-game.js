/*
 * Packs a game: makes the containers with its files and the list for work without network. pack-game.sh calls it after
 * it has put the page and the engine into the out folder.
 *
 *   node pack-game.js <game folder> [<out folder>]          <out>/packs/ and <out>/offline.json
 *   node pack-game.js <game folder> --unpack <to> [--all]   takes the textures and sounds out of <game>/packs, to edit
 *                                                           them; with --all also the scripts and the data
 *
 * Scripts and data are the files of <game>/scripts and <game>/data. Textures and sounds are files too (<game>/textures,
 * <game>/sounds, with `x.info.json` beside one for its extra data), or lie already packed in <game>/packs: big media can
 * be kept in the repository as containers. A file wins over the packed one of the same name. A file that is new goes to
 * the pack group of its neighbours, or to a group named after its folder.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { engine, writePacks } = require('./make-packs.js');
const { sumOf } = require('../web/packs.js');

/** Folders that are the whole truth about their group: what is not there leaves the packs. */
const OWN_FOLDERS = ['scripts', 'data'];
/** Folders whose files lie over what the packs hold. */
const OVER_PACKS = ['sounds', 'textures', 'graphs'];
const INFO = '.info.json';

const order = new Intl.Collator('en', { numeric: true }).compare;
/** A group and its files that come first (see withFirst) are one group when they are read again. */
const groupOf = (packFile) => packFile.replace(/(-first)?-\d+\.pak$/, '');
const folderOf = (name) => name.slice(0, name.lastIndexOf('/') + 1);

/** Names of the files of one folder of the game, with `/`, sorted as the packs hold them. */
function filesIn(game, folder) {
  if (!fs.existsSync(path.join(game, folder))) return [];
  return fs.readdirSync(path.join(game, folder), { recursive: true, withFileTypes: true })
    .filter((item) => item.isFile() && !item.name.endsWith(INFO))
    .map((item) => path.relative(game, path.join(item.parentPath, item.name)).split(path.sep).join('/'))
    .sort(order);
}

/** What the packs hold now: group name → name of a file → { entry, bytes }, both in their order; `packed` on a group: its containers are gzipped. */
async function packed(game) {
  const desk = await engine();
  const folder = path.join(game, 'packs');
  const list = path.join(folder, 'packs.json');
  const sums = new Map(fs.existsSync(list) ? JSON.parse(fs.readFileSync(list, 'utf8')).packs.map((line) => [line.file, line.sum]) : []);
  const groups = new Map();
  if (!fs.existsSync(folder)) return groups;
  for (const name of fs.readdirSync(folder).filter((file) => file.endsWith('.pak')).sort(order)) {
    const file = fs.readFileSync(path.join(folder, name));
    if (sums.has(name) && sumOf(file) !== sums.get(name)) throw new Error(`The container ${name} is damaged`);
    const zipped = file[0] === 0x1f && file[1] === 0x8b;
    const pack = zipped ? zlib.gunzipSync(file) : file;
    const group = groupOf(name);
    if (!groups.has(group)) groups.set(group, new Map());
    groups.get(group).packed = zipped;
    for (const { start, ...entry } of desk.index(pack)) {
      groups.get(group).set(entry.name, { entry, bytes: pack.subarray(start, start + entry.size) });
    }
  }
  return groups;
}

/** A file of the game folder as a file of a pack; without its own extra data it keeps what the pack said. */
function fromFolder(game, name, before) {
  const file = path.join(game, name);
  const bytes = fs.readFileSync(file);
  const { name: _, size, ...kept } = before?.entry ?? {};
  const extra = fs.existsSync(file + INFO) ? JSON.parse(fs.readFileSync(file + INFO, 'utf8')) : kept;
  return { entry: { ...extra, name, size: bytes.length }, bytes };
}

/** The groups as they are to be written. */
function withSources(game, groups) {
  for (const folder of OWN_FOLDERS) {
    const names = filesIn(game, folder);
    if (!names.length) throw new Error(`No files in ${path.join(game, folder)}`);
    const before = groups.get(folder);
    const files = new Map(names.map((name) => [name, fromFolder(game, name, before?.get(name))]));
    files.packed = before?.packed ?? true;
    groups.set(folder, files);
  }
  for (const name of OVER_PACKS.flatMap((folder) => filesIn(game, folder))) {
    const all = [...groups.values()];
    const group = all.find((files) => files.has(name))
      ?? all.find((files) => [...files.keys()].some((other) => folderOf(other) === folderOf(name)));
    // Takes of lines that no game plays get containers of their own, so that no player waits for them.
    const first = name.startsWith('sounds/takes/') ? 'takes' : name.split('/')[0];
    const target = group ?? groups.get(first) ?? groups.set(first, new Map()).get(first);
    target.set(name, fromFolder(game, name, target.get(name)));
  }
  return groups;
}

/**
 * Takes the files that <game>/first.json names out of their groups into groups of their own, `<group>-first`, which
 * come before the others: the page starts with them and fetches the rest behind its menu.
 */
function withFirst(game, groups) {
  const list = path.join(game, 'first.json');
  if (!fs.existsSync(list)) return groups;
  const names = new Set(JSON.parse(fs.readFileSync(list, 'utf8')));
  const before = new Map();
  for (const [group, files] of groups) {
    const chosen = new Map([...files].filter(([name]) => names.has(name)));
    if (!chosen.size) continue;
    for (const name of chosen.keys()) {
      files.delete(name);
      names.delete(name);
    }
    chosen.packed = files.packed;
    chosen.first = true;
    before.set(`${group}-first`, chosen);
  }
  if (names.size) console.warn(`first.json names files that are not there: ${[...names].slice(0, 5).join(', ')}`);
  return new Map([...before, ...[...groups].filter(([, files]) => files.size)]);
}

/** The textures that a model of the library wears. */
function texturesOf(value, found = new Set()) {
  if (!value || typeof value !== 'object') return found;
  for (const [key, inner] of Object.entries(value)) {
    if (key === 'texture' && typeof inner === 'string') found.add(inner);
    else texturesOf(inner, found);
  }
  return found;
}

/**
 * Puts the ready basics of the editor's "Add basics…" beside it, with their list. They are not on the list of what
 * the page keeps for work without network (make-offline.js), so a player never downloads them.
 */
function copyBasics(page) {
  const library = path.join(__dirname, '../library');
  const list = [];
  for (const [kind, folder] of [['model', 'models'], ['texture', 'textures'], ['sound', 'sounds']]) {
    fs.cpSync(path.join(library, folder), path.join(page, 'basics', folder), { recursive: true });
    for (const file of fs.readdirSync(path.join(library, folder)).sort(order)) {
      const line = { kind, name: file.replace(/\.[^.]*$/, ''), file: `${folder}/${file}` };
      if (kind === 'model') line.textures = [...texturesOf(JSON.parse(fs.readFileSync(path.join(library, folder, file), 'utf8')))];
      list.push(line);
    }
  }
  fs.writeFileSync(path.join(page, 'basics', 'index.json'), JSON.stringify(list));
}

async function unpack(groups, to, everything) {
  const desk = await engine();
  let count = 0;
  for (const files of groups.values()) {
    for (const { entry, bytes } of files.values()) {
      const { name, size, ...extra } = entry;
      if (!everything && !OVER_PACKS.includes(name.split('/')[0])) continue;
      if (name.split('/').includes('..')) throw new Error(`Bad name in a container: ${name}`);
      const file = path.join(to, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, name.startsWith('data/') && name.endsWith('.json') ? desk.expand(bytes) : bytes);
      if (Object.keys(extra).length) fs.writeFileSync(file + INFO, JSON.stringify(extra));
      count += 1;
    }
  }
  console.log(`Files taken out: ${count} → ${to}`);
}

async function main(args) {
  const unpackAt = args.indexOf('--unpack');
  const to = unpackAt >= 0 ? args.splice(unpackAt, 2)[1] : null;
  const everything = args.includes('--all');
  const [from, given] = args.filter((arg) => arg !== '--all');
  if (!from) throw new Error('Usage: node pack-game.js <game folder> [<out folder>]');
  const game = path.resolve(from);
  const page = path.resolve(given ?? path.join(game, 'dist'));
  const groups = await packed(game);
  if (to) return unpack(groups, to, everything);
  const out = [...withFirst(game, withSources(game, groups))].map(([name, files]) => (
    { name, entries: [...files.values()].map((one) => one.entry), data: (entry) => files.get(entry.name).bytes, packed: files.packed, first: files.first }));
  // Written beside the old packs and moved over them only when every one is made.
  const fresh = path.join(page, 'packs.new');
  fs.rmSync(fresh, { recursive: true, force: true });
  const manifest = await writePacks(out, fresh);
  fs.rmSync(path.join(page, 'packs'), { recursive: true, force: true });
  fs.renameSync(fresh, path.join(page, 'packs'));
  const count = manifest.packs.reduce((sum, line) => sum + line.entries.length, 0);
  console.log(`Containers: ${manifest.packs.length}, files: ${count}`);
  copyBasics(page);
  execFileSync(process.execPath, [path.join(__dirname, 'make-offline.js'), page], { stdio: 'inherit' });
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exit(1);
});
