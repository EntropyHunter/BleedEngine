/*
 * Tests of what the page keeps on the person's computer (web/packs.js): their changes through new versions of the
 * game, conflicts, and project files. The browser's storage and the server are stood in for.
 *
 *   node tools/test-packs.js        (after build.sh)
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { PackDesk, Packs, sumOf } = require('../web/packs.js');

// ---- the stand-ins ----

/** The browser's storage: only what packs.js uses of it. */
const disk = new Map();
const later = (request, result) => {
  request.result = result;
  return request;
};
globalThis.indexedDB = {
  open() {
    const store = {
      get: (key) => later({}, disk.has(key) ? structuredClone(disk.get(key)) : undefined),
      put: (value, key) => later({}, void disk.set(key, structuredClone(value))),
      delete: (key) => later({}, void disk.delete(key)),
      getAllKeys: () => later({}, [...disk.keys()]),
    };
    const db = {
      close() {},
      transaction() {
        const transaction = { objectStore: () => store };
        queueMicrotask(() => transaction.oncomplete());
        return transaction;
      },
    };
    const request = { result: db };
    queueMicrotask(() => request.onsuccess());
    return request;
  },
};
globalThis.document = { baseURI: 'http://game.test/' };

/** What the server has: address → bytes. */
let server = new Map();
let offline = false;
globalThis.fetch = async (address) => {
  const name = new URL(address, document.baseURI).pathname.slice(1);
  if (offline && name !== 'packs.json') throw new Error('no network');
  return server.has(name) ? new Response(server.get(name)) : new Response('', { status: 404 });
};

const engine = new WebAssembly.Module(fs.readFileSync(path.join(__dirname, '..', 'web', 'bleed-engine.wasm')));
const desk = new PackDesk(engine);
const text = (value) => new TextEncoder().encode(value);

/** Publishes a game with these files: { name: text, or [text, extra] }, in two containers. */
function publish(files) {
  const manifest = { packs: [] };
  server = new Map();
  for (const file of ['one.pak', 'two.pak']) {
    const names = Object.keys(files).filter((name) => (name.startsWith('b/') ? 'two.pak' : 'one.pak') === file);
    if (!names.length) continue;
    const contents = names.map((name) => [name, ...[files[name]].flat()]);
    const entries = contents.map(([name, value, extra]) => ({ name, size: text(value).length, ...extra }));
    const pack = Buffer.concat(desk.build(entries, (_, i) => text(contents[i][1])));
    server.set(file, pack);
    manifest.packs.push({ ...PackDesk.manifestLine(file, pack.length, entries), sum: sumOf(pack) });
  }
  server.set('packs.json', Buffer.from(JSON.stringify(manifest)));
}

const open = () => Packs.open('packs.json', { engine });
const read = async (name) => (Packs.info(name) ? new TextDecoder().decode(await Packs.bytes(name)) : null);
const write = (name, value, extra = {}) => Packs.put(name, text(value), extra);
const side = async (name, which) => {
  const bytes = await Packs.conflictBytes(name, which);
  return bytes ? new TextDecoder().decode(bytes) : null;
};
const conflicts = () => Packs.conflicts().map((conflict) => conflict.name).sort();
const backUps = () => [...disk.keys()].filter((key) => key.includes('#before-'));

async function fresh(files) {
  disk.clear();
  offline = false;
  publish(files);
  await open();
}

const FIRST = {
  'a/mine': 'mine 1', 'a/ours': 'ours 1', 'a/both': 'both 1', 'a/gone-mine': 'x', 'a/gone-mine-changed': 'y',
  'a/changed-gone': 'z', 'a/gone-both': 'w', 'a/same': 'same 1', 'a/extra': ['pic', { gain: 1 }], 'b/other': 'other 1',
};
const SECOND = {
  'a/mine': 'mine 1', 'a/ours': 'ours 2', 'a/both': 'both 2', 'a/gone-mine': 'x', 'a/gone-mine-changed': 'y 2',
  'a/same': 'same 2', 'a/extra': ['pic', { gain: 1 }], 'a/new-both': 'theirs', 'a/new-same': 'alike', 'b/other': 'other 1',
};

/** The person's changes, made over the first version. */
async function change() {
  write('a/mine', 'mine by me');
  write('a/both', 'both by me');
  Packs.remove('a/gone-mine');
  Packs.remove('a/gone-mine-changed');
  write('a/changed-gone', 'z by me');
  Packs.remove('a/gone-both');
  write('a/same', 'same 2');
  write('a/extra', 'pic', { gain: 2 });
  write('a/new-mine', 'only mine');
  write('a/new-both', 'mine');
  write('a/new-same', 'alike');
  await Packs.save();
}

/** What every way of bringing the changes to the second version has to give. */
async function checkSecond() {
  assert.strictEqual(await read('a/mine'), 'mine by me', 'only the person changed: theirs stays');
  assert.strictEqual(await read('a/ours'), 'ours 2', 'only the game changed: comes new');
  assert.strictEqual(await read('a/both'), 'both by me', 'both changed: the person’s stays');
  assert.strictEqual(await read('a/gone-mine'), null, 'removed by the person');
  assert.strictEqual(await read('a/gone-mine-changed'), null, 'removed by the person, changed by the game');
  assert.strictEqual(await read('a/changed-gone'), 'z by me', 'changed by the person, removed by the game');
  assert.strictEqual(await read('a/gone-both'), null);
  assert.strictEqual(await read('a/same'), 'same 2');
  assert.strictEqual(Packs.info('a/extra').gain, 2, 'a change of the extra data alone');
  assert.strictEqual(await read('a/new-mine'), 'only mine');
  assert.strictEqual(await read('a/new-both'), 'mine');
  assert.strictEqual(await read('a/new-same'), 'alike');
  assert.strictEqual(await read('b/other'), 'other 1');
  assert.deepStrictEqual(conflicts(), ['a/both', 'a/changed-gone', 'a/gone-mine-changed', 'a/new-both']);
  assert.strictEqual(await side('a/both', 'base'), 'both 1');
  assert.strictEqual(await side('a/both', 'theirs'), 'both 2');
  assert.strictEqual(await side('a/both', 'mine'), 'both by me');
  assert.strictEqual(await side('a/changed-gone', 'theirs'), null);
  assert.strictEqual(await side('a/new-both', 'base'), null);
}

const tests = {
  async 'saved changes are there after a reload'() {
    await fresh(FIRST);
    await change();
    await open();
    assert.strictEqual(await read('a/mine'), 'mine by me');
    assert.deepStrictEqual(conflicts(), []);
  },

  async 'a new version: every kind of change'() {
    await fresh(FIRST);
    await change();
    publish(SECOND);
    await open();
    await checkSecond();
    assert.strictEqual(backUps().length, 1, 'what was kept before stays until the conflicts are settled');
    await open();
    await checkSecond();
  },

  async 'a third version while conflicts wait'() {
    await fresh(FIRST);
    await change();
    publish(SECOND);
    await open();
    publish({ ...SECOND, 'a/both': 'both 3', 'a/mine': 'mine 3' });
    await open();
    assert.strictEqual(await read('a/both'), 'both by me');
    assert.strictEqual(await side('a/both', 'theirs'), 'both 3');
    assert.strictEqual(await side('a/both', 'base'), 'both 1');
    assert.ok(conflicts().includes('a/mine'), 'a later change of the game on a changed file is a conflict');
    assert.ok(conflicts().includes('a/gone-mine-changed'));
  },

  async 'settling conflicts'() {
    await fresh(FIRST);
    await change();
    publish(SECOND);
    await open();
    await Packs.resolve('a/both', 'theirs');
    await Packs.resolve('a/new-both', 'mine');
    await Packs.resolve('a/changed-gone', 'theirs');
    assert.strictEqual(backUps().length, 1, 'one is still waiting');
    await Packs.resolve('a/gone-mine-changed', 'theirs');
    assert.strictEqual(backUps().length, 0);
    await open();
    assert.strictEqual(await read('a/both'), 'both 2');
    assert.strictEqual(await read('a/new-both'), 'mine');
    assert.strictEqual(await read('a/changed-gone'), null);
    assert.strictEqual(await read('a/gone-mine-changed'), 'y 2');
    assert.deepStrictEqual(conflicts(), []);
  },

  async 'no network when the new version comes: nothing is lost or written over'() {
    await fresh(FIRST);
    await change();
    const kept = JSON.stringify([...disk.keys()]);
    publish(SECOND);
    offline = true;
    await open();
    assert.ok(Packs.problem.includes('Could not carry'));
    write('a/ours', 'typed while stuck');
    await assert.rejects(Packs.save(), /Could not carry/);
    assert.strictEqual(JSON.stringify([...disk.keys()]), kept);
    offline = false;
    await open();
    await checkSecond();
  },

  async 'a change taken back is no change'() {
    await fresh(FIRST);
    write('a/mine', 'mine by me');
    await Packs.save();
    write('a/mine', 'mine 1');
    await Packs.save();
    publish({ ...FIRST, 'a/mine': 'mine 2' });
    await open();
    assert.strictEqual(await read('a/mine'), 'mine 2');
    assert.deepStrictEqual(conflicts(), []);
  },

  async 'a project from the same version comes back byte for byte'() {
    await fresh(FIRST);
    await change();
    const project = await Packs.exportProject();
    await Packs.reset();
    assert.strictEqual(await read('a/mine'), 'mine 1');
    await Packs.importProject(project);
    const again = await Packs.exportProject();
    assert.deepStrictEqual(Buffer.from(await again.arrayBuffer()), Buffer.from(await project.arrayBuffer()));
  },

  async 'a project from an older version brings only its changes'() {
    await fresh(FIRST);
    await change();
    const project = await Packs.exportProject();
    disk.clear();
    publish(SECOND);
    await open();
    await Packs.importProject(project);
    await checkSecond();
  },

  async 'changes sent to a newer version'() {
    await fresh(FIRST);
    await change();
    const file = await Packs.exportChanges();
    disk.clear();
    publish(SECOND);
    await open();
    const result = await Packs.importChanges(file);
    assert.strictEqual(result.otherGame, true);
    await checkSecond();
  },

  async 'conflicts travel with a project'() {
    await fresh(FIRST);
    await change();
    publish(SECOND);
    await open();
    const project = await Packs.exportProject();
    disk.clear();
    await open();
    await Packs.importProject(project);
    await checkSecond();
  },

  async 'changes kept before they were written down'() {
    await fresh(FIRST);
    await change();
    const url = 'http://game.test/packs.json';
    const { signature, manifest, files } = disk.get(url);
    disk.set(url, { signature, manifest, files });
    publish(SECOND);
    await open();
    assert.strictEqual(await read('a/mine'), 'mine by me');
    assert.strictEqual(await read('a/both'), 'both by me');
    assert.ok(conflicts().includes('a/both'));
    assert.strictEqual(backUps().length, 1);
  },

  async 'a data file in the compact form is read as text'() {
    const source = '{\n  "name": "house",\n  "at": [1, 2.5, -3]\n}\n';
    const compact = desk.compact(text(source));
    const entry = { name: 'data/scene.json', size: compact.length };
    const pack = Buffer.concat(desk.build([entry], () => compact));
    disk.clear();
    server = new Map([['one.pak', pack]]);
    const line = { ...PackDesk.manifestLine('one.pak', pack.length, [entry]), sum: sumOf(pack) };
    server.set('packs.json', Buffer.from(JSON.stringify({ packs: [line] })));
    await open();
    const made = await read('data/scene.json');
    assert.deepStrictEqual(JSON.parse(made), JSON.parse(source));
    assert.strictEqual((await Packs.raw('data/scene.json')).byteLength, compact.length);
    // written back the same, however laid out, it is no change of the person's
    write('data/scene.json', source);
    await Packs.save();
    assert.deepStrictEqual(await Packs.changed(), []);
    write('data/scene.json', '{"name":"shed"}');
    await Packs.save();
    assert.deepStrictEqual(await Packs.changed(), ['data/scene.json']);
    assert.strictEqual(await read('data/scene.json'), '{"name":"shed"}');
  },

  async 'files of a container marked as first are known, also after a change'() {
    await fresh(FIRST);
    const list = JSON.parse(server.get('packs.json'));
    assert.strictEqual(Packs.isFirst('a/both'), false);
    for (const line of list.packs) if (line.entries.some((entry) => entry.name === 'a/both')) line.first = true;
    server.set('packs.json', Buffer.from(JSON.stringify(list)));
    await open();
    assert.strictEqual(Packs.isFirst('a/both'), true);
    write('a/both', 'mine');
    await Packs.save();
    await open();
    assert.strictEqual(Packs.isFirst('a/both'), true);
    assert.strictEqual(Packs.isFirst('a/none'), false);
  },

  async 'forgetting everything keeps a copy while conflicts wait'() {
    await fresh(FIRST);
    await change();
    publish(SECOND);
    await open();
    await Packs.reset();
    assert.strictEqual(await read('a/both'), 'both 2');
    assert.ok(backUps().some((key) => key.endsWith('#before-reset')));
  },
};

(async () => {
  let failed = 0;
  for (const [name, test] of Object.entries(tests)) {
    try {
      await test();
      console.log(`ok    ${name}`);
    } catch (error) {
      failed++;
      console.log(`FAILED  ${name}\n${error.stack}`);
    }
  }
  console.log(`${Object.keys(tests).length - failed} of ${Object.keys(tests).length}`);
  process.exit(failed ? 1 : 0);
})();
