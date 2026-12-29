/*
 * Compiles every script of the game with the engine, so that a mistake is found before the game is started.
 *
 *   node check-scripts.js <game folder>
 *
 * Also checks that every script on the list in scripts.json is there.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const Bleed = require('../web/host.js');

/** The scripts of a game folder that the engine refuses or that are missing, as lines of text. */
async function problemsOf(game) {
    const module = await WebAssembly.compile(fs.readFileSync(path.join(__dirname, '../web/bleed.wasm')));
    const machine = new Bleed.Machine(module);
    const folder = path.join(game, 'scripts');
    const files = fs.readdirSync(folder, { recursive: true }).filter((file) => file.endsWith('.bleed')).sort();
    const listed = JSON.parse(fs.readFileSync(path.join(game, 'scripts.json'), 'utf8')).codeList;
    const missing = listed.filter((name) => !files.includes(`${name}.bleed`)).map((name) => `Nie ma skryptu ${name} z listy`);
    const refused = files.flatMap((file) => {
        try {
            machine.compile(file, fs.readFileSync(path.join(folder, file), 'utf8'));
            return [];
        } catch (error) {
            return [error.message];
        }
    });
    console.log(`Skompilowane skrypty: ${files.length - refused.length} z ${files.length}, na liście ${listed.length}.`);
    return [...missing, ...refused];
}

async function main(game) {
    if (!game) throw new Error('Użycie: node check-scripts.js <katalog gry>');
    const problems = await problemsOf(game);
    for (const line of problems) console.error(line);
    if (problems.length) process.exit(1);
}

main(process.argv[2]).catch((error) => {
    console.error(error.message);
    process.exit(1);
});
