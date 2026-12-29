/*
 * Packs the game whose sources lie in its own folder, and writes the list for work without network. The old game
 * (js/, dane/, nagrania/) is not read.
 *
 *   node pack-game.js [<game folder>]               packs/ and offline.json
 *   node pack-game.js [<game folder>] --unpack <to>  takes the sounds and textures out of the packs, to edit them
 *
 * Scripts and data are the files of <game>/scripts and <game>/data. Sounds and textures live in the committed packs,
 * so the repository holds them once: a file put in <game>/sounds or <game>/textures (with `x.info.json` beside it for
 * its extra data) replaces the one of the same name, or is added. A new file goes to the pack group of its
 * neighbours, or to "other".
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
const OVER_PACKS = ['sounds', 'textures'];
const INFO = '.info.json';

const order = new Intl.Collator('en', { numeric: true }).compare;
const groupOf = (packFile) => packFile.replace(/-\d+\.pak$/, '');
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
  for (const name of fs.readdirSync(folder).filter((file) => file.endsWith('.pak')).sort(order)) {
    const file = fs.readFileSync(path.join(folder, name));
    if (sums.has(name) && sumOf(file) !== sums.get(name)) throw new Error(`Kontener ${name} jest uszkodzony`);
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
    if (!names.length) throw new Error(`Brak plików w ${path.join(game, folder)}`);
    const before = groups.get(folder);
    const files = new Map(names.map((name) => [name, fromFolder(game, name, before?.get(name))]));
    files.packed = before?.packed ?? true;
    groups.set(folder, files);
  }
  for (const name of OVER_PACKS.flatMap((folder) => filesIn(game, folder))) {
    const all = [...groups.values()];
    const group = all.find((files) => files.has(name))
      ?? all.find((files) => [...files.keys()].some((other) => folderOf(other) === folderOf(name)));
    const target = group ?? groups.get('other') ?? groups.set('other', new Map()).get('other');
    target.set(name, fromFolder(game, name, target.get(name)));
  }
  return groups;
}

function unpack(groups, to) {
  let count = 0;
  for (const files of groups.values()) {
    for (const { entry, bytes } of files.values()) {
      const { name, size, ...extra } = entry;
      if (!OVER_PACKS.includes(name.split('/')[0])) continue;
      if (name.split('/').includes('..')) throw new Error(`Zła nazwa w kontenerze: ${name}`);
      const file = path.join(to, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes);
      fs.writeFileSync(file + INFO, JSON.stringify(extra));
      count += 1;
    }
  }
  console.log(`Wyjęte pliki: ${count} → ${to}`);
}

async function main(args) {
  const unpackAt = args.indexOf('--unpack');
  const to = unpackAt >= 0 ? args.splice(unpackAt, 2)[1] : null;
  const game = path.resolve(args[0] ?? path.join(__dirname, '../game'));
  const groups = await packed(game);
  if (to) return unpack(groups, to);
  const out = [...withSources(game, groups)].map(([name, files]) => (
    { name, entries: [...files.values()].map((one) => one.entry), data: (entry) => files.get(entry.name).bytes, packed: files.packed }));
  // Written beside the old packs and moved over them only when every one is made.
  const fresh = path.join(game, 'packs.new');
  fs.rmSync(fresh, { recursive: true, force: true });
  const manifest = await writePacks(out, fresh);
  fs.rmSync(path.join(game, 'packs'), { recursive: true });
  fs.renameSync(fresh, path.join(game, 'packs'));
  const count = manifest.packs.reduce((sum, line) => sum + line.entries.length, 0);
  console.log(`Kontenery: ${manifest.packs.length}, plików ${count}`);
  execFileSync(process.execPath, [path.join(__dirname, 'make-offline.js'), game], { stdio: 'inherit' });
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exit(1);
});
