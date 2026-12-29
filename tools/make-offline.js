// Lists the files a page needs, for web/offline.js: offline.json with [name, size, sum] of each.
//
//   node make-offline.js <folder that is served>
'use strict';
const fs = require('fs');
const path = require('path');
const { sumOf } = require('../web/packs.js');

const NEEDED = /\.(html|js|css|json|wasm|wgsl|bleed|pak|woff2|txt)$/;

/** Folders whose files the page takes out of the packs. */
const IN_PACKS = ['recordings', 'scripts', 'data'];

function filesOf(folder, inside = '') {
  return fs.readdirSync(path.join(folder, inside), { withFileTypes: true }).flatMap((entry) => {
    const name = inside + entry.name;
    if (entry.isDirectory()) return IN_PACKS.includes(name) ? [] : filesOf(folder, `${name}/`);
    return NEEDED.test(name) && name !== 'offline.json' && name !== 'offline-worker.js' ? [name] : [];
  });
}

const folder = process.argv[2];
if (!folder) {
  console.error('Użycie: make-offline.js <katalog strony>');
  process.exit(2);
}
const files = filesOf(folder)
  .sort()
  .map((name) => {
    const bytes = fs.readFileSync(path.join(folder, name));
    return [name, bytes.length, sumOf(bytes).toString(36)];
  });
fs.writeFileSync(path.join(folder, 'offline.json'), JSON.stringify({ files }));
console.log(`do pracy bez sieci: ${files.length} plików, ${(files.reduce((sum, f) => sum + f[1], 0) / 1e6).toFixed(1)} MB`);
