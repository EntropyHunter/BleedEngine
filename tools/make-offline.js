// Lists the files a page needs, for web/offline.js: offline.json with [name, size, sum] of each.
//
//   node make-offline.js <folder that is served>
'use strict';
const fs = require('fs');
const path = require('path');
const { sumOf } = require('../web/packs.js');

const NEEDED = /\.(html|js|css|json|wasm|wgsl|pak|woff2|txt|png|jpg|svg|ico)$/;

function filesOf(folder, inside = '') {
  return fs.readdirSync(path.join(folder, inside), { withFileTypes: true }).flatMap((entry) => {
    const name = inside + entry.name;
    // The ready basics are for the editor's author, not for the player.
    if (entry.isDirectory()) return name === 'basics' ? [] : filesOf(folder, `${name}/`);
    return NEEDED.test(name) && name !== 'offline.json' && name !== 'offline-worker.js' ? [name] : [];
  });
}

const folder = process.argv[2];
if (!folder) {
  console.error('Usage: make-offline.js <folder of the page>');
  process.exit(2);
}
const files = filesOf(folder)
  .sort()
  .map((name) => {
    const bytes = fs.readFileSync(path.join(folder, name));
    return [name, bytes.length, sumOf(bytes).toString(36)];
  });
fs.writeFileSync(path.join(folder, 'offline.json'), JSON.stringify({ files }));
console.log(`For offline use: ${files.length} files, ${(files.reduce((sum, f) => sum + f[1], 0) / 1e6).toFixed(1)} MB`);
