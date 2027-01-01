/*
 * Compiles every script of the game with the engine, so that a mistake is found before the game is started.
 *
 *   node check-scripts.js <game folder>
 *
 * Also checks that every script on the list in scripts.json is there, that a sequence or cue named literally in a script
 * exists and is on its list, that no sequence or cue file is left off the lists (such a file is never read, and
 * playing its name does nothing), and that each scene's file holds the things its build asks for (check-scene-things.js).
 * Warns of angles in sequences that look like radians.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const BleedEngine = require('../web/host.js');
const { sceneThingsOf } = require('./check-scene-things');

/** The kinds of named files: where they lie, and the script that lists those the game reads. */
const NAMED = {
    sequences: { folder: 'data/sequences', list: 'sequence_data' },
    cues: { folder: 'data/cues', list: 'cue_data' },
};
/** The kinds of tracks of a sequence; a track of any other kind would silently move nothing. */
const TRACKS = ['camera', 'actor', 'person', 'body', 'lamp', 'fade', 'property', 'sound', 'voice', 'music', 'subtitle', 'events', 'held'];
/** What a sequence or a cue, and a track of one, may hold: anything else is never read, so it would do nothing and say nothing. */
const HOLDS = {
    whole: ['label', 'length', 'tracks', 'loop', 'rest', 'repeat', 'fade', 'scene', 'shot', 'paced', 'givesWay', 'made', 'dials', 'endWhen', 'asks'],
    track: ['kind', 'name', 'target', 'channels', 'clips', 'events', 'yields', 'pick', 'near', 'range'],
};
/** Where a script names one: the text that goes before the name, and which kind the name may be. */
const USES = [
    { before: /(?:\.|\b)(?:animation|work)\s*(?:=(?!=)|:)/g, kinds: ['sequences'] },
    { before: /\bSequences\.shot\(/g, kinds: ['sequences'] },
    { before: /\bSequence\.play\(/g, kinds: ['sequences', 'cues'] },
    { before: /\bSequence\.pose\(/g, kinds: ['sequences'] },
    { before: /\bSequence\.cue\(/g, kinds: ['cues'] },
];
/** A name alone, or the names a condition chooses between: `busy ? "a" : "b"`. */
const GIVEN = /^\s*(?:"([\w-]+)"|[^"\n,;{}()]*(?:\n\s*)?\?\s*(?:"([\w-]+)"|[\w.]+)\s*:\s*(?:"([\w-]+)")?)/;

/** The names given alone as arguments of the call whose "(" ends right before `from`. */
function argumentsNamed(text, from) {
    const names = [];
    for (let at = from, depth = 0; at < text.length && depth >= 0; at++) {
        if ('([{'.includes(text[at])) depth++;
        else if (')]}'.includes(text[at])) depth--;
        else if (text[at] === ',' && depth === 0) {
            const given = /^\s*"([\w-]+)"\s*[,)]/.exec(text.slice(at + 1));
            if (given) names.push(given[1]);
        } else if (text[at] === '"') at = text.indexOf('"', at + 1);
        if (at < 0) break;
    }
    return names;
}

/** The sequences the scenes of the game start by themselves. */
function listedByScenes(game) {
    const folder = path.join(game, 'data', 'scenes');
    if (!fs.existsSync(folder)) return [];
    return fs.readdirSync(folder).filter((file) => file.endsWith('.json'))
        .flatMap((file) => (JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8')).movements || []).map((entry) => entry.sequence));
}

/**
 * Keys of `turn`, `pitch`, `yaw` and `roll` that look like radians: files write angles in degrees. Properties are left out:
 * they are written to the script's own field as they are, in radians if the field is.
 */
function radianWarnings(game) {
    const folder = path.join(game, NAMED.sequences.folder);
    if (!fs.existsSync(folder)) return [];
    const angle = /^(turn|pitch|yaw|roll)$/;
    // A multiple (but zero) of a half, a quarter or a third of pi, within a full turn.
    const radians = (value) => typeof value === 'number' && Math.abs(value) > 0.5 && Math.abs(value) < 2 * Math.PI + 0.002
        && [2, 3, 4].some((part) => Math.abs(value - Math.round(value * part / Math.PI) * Math.PI / part) <= 0.002);
    return fs.readdirSync(folder).filter((file) => file.endsWith('.json')).sort().flatMap((file) => {
        const { tracks = [] } = JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8'));
        return tracks.filter(({ kind }) => ['person', 'camera', 'actor'].includes(kind))
            .flatMap(({ kind, target = '', channels = {} }) => Object.entries(channels).flatMap(([channel, keys]) => {
                if (!angle.test(channel)) return [];
                const found = keys.filter(({ value }) => radians(value)).map(({ time, value }) => `${value} at ${time} s`);
                if (!found.length) return [];
                return [`Warning: sequences/${file}, ${kind} ${target || 'track'}, ${channel}: looks like radians: ${found.join(', ')}`];
            }));
    });
}

/** Names used in scripts that no list reads, and files that are on no list, as lines of text. */
function nameProblems(game, files, helpers) {
    const source = (file) => fs.readFileSync(path.join(game, 'scripts', file), 'utf8');
    const known = {};
    const problems = [];
    for (const [kind, { folder, list }] of Object.entries(NAMED)) {
        const there = fs.existsSync(path.join(game, folder))
            ? fs.readdirSync(path.join(game, folder)).filter((file) => file.endsWith('.json')).map((file) => file.slice(0, -5))
            : [];
        const read = new Set(files.includes(`${list}.bleed`) ? [...source(`${list}.bleed`).matchAll(/"([\w-]+)"/g)].map((found) => found[1]) : []);
        // A scene's list `movements` names what it starts itself: the game reads those from the scene.
        if (kind === 'sequences') for (const name of listedByScenes(game)) read.add(name);
        known[kind] = new Set(there.filter((name) => read.has(name)));
        for (const name of there) if (!read.has(name)) problems.push(`The file ${folder}/${name}.json is on no list (${list}.bleed)`);
    }
    for (const kind of ['sequences', 'cues']) for (const name of known[kind] ?? []) {
        const one = JSON.parse(fs.readFileSync(path.join(game, NAMED[kind].folder, `${name}.json`), 'utf8'));
        for (const [holds, allowed] of [[one, HOLDS.whole], ...(one.tracks ?? []).map((track) => [track, HOLDS.track])])
            for (const field of Object.keys(holds)) if (!allowed.includes(field)) problems.push(`${kind}/${name}.json: "${field}" is not read ${allowed === HOLDS.whole ? 'beside "tracks"' : 'in a track'}`);
    }
    for (const name of known.sequences) {
        const { tracks = [] } = JSON.parse(fs.readFileSync(path.join(game, NAMED.sequences.folder, `${name}.json`), 'utf8'));
        for (const { kind } of tracks) if (!TRACKS.includes(kind)) problems.push(`sequences/${name}.json: unknown kind of track "${kind}"`);
    }
    for (const file of files) {
        const text = source(file).replace(/^\s*\/\/.*$/gm, '');
        const named = [];
        for (const { before, kinds } of USES) {
            for (const use of text.matchAll(before)) {
                const given = GIVEN.exec(text.slice(use.index + use[0].length));
                for (const name of given ? given.slice(1).filter(Boolean) : []) named.push({ at: use.index, name, kinds });
            }
        }
        for (const use of helpers ? text.matchAll(helpers) : []) {
            for (const name of argumentsNamed(text, use.index + use[0].length)) named.push({ at: use.index, name, kinds: ['sequences'] });
        }
        for (const { at, name, kinds } of named) {
            if (kinds.some((kind) => known[kind].has(name))) continue;
            const line = text.slice(0, at).split('\n').length;
            problems.push(`${file}:${line}: unknown name "${name}" (${kinds.map((kind) => NAMED[kind].folder).join(', ')})`);
        }
    }
    return problems;
}

/** What is wrong with the scripts of a game folder: refused or missing ones and bad names, as lines of text. */
async function problemsOf(game) {
    const module = await WebAssembly.compile(fs.readFileSync(path.join(__dirname, '../web/bleed-engine.wasm')));
    const machine = new BleedEngine.Machine(module);
    const folder = path.join(game, 'scripts');
    const files = fs.readdirSync(folder, { recursive: true }).filter((file) => file.endsWith('.bleed')).sort();
    const { codeList: listed, sequenceHelpers = [] } = JSON.parse(fs.readFileSync(path.join(game, 'scripts.json'), 'utf8'));
    // functions of the game that take the name of a sequence as an argument
    const helpers = sequenceHelpers.length && new RegExp(`\\b(?:${sequenceHelpers.map((name) => name.replaceAll('.', '\\.')).join('|')})\\(`, 'g');
    const missing = listed.filter((name) => !files.includes(`${name}.bleed`)).map((name) => `The script ${name} is on the list, but there is no such file`);
    const refused = files.flatMap((file) => {
        try {
            machine.compile(file, fs.readFileSync(path.join(folder, file), 'utf8'));
            return [];
        } catch (error) {
            return [error.message];
        }
    });
    console.log(`Scripts compiled: ${files.length - refused.length} of ${files.length}, ${listed.length} on the list.`);
    const things = fs.existsSync(path.join(game, 'data/scenes')) ? sceneThingsOf(game) : { problems: [], summary: '' };
    if (things.summary) console.log(things.summary);
    for (const line of radianWarnings(game)) console.warn(line);
    return [...missing, ...refused, ...nameProblems(game, files, helpers), ...things.problems];
}

async function main(game) {
    if (!game) throw new Error('Usage: node check-scripts.js <game folder>');
    const problems = await problemsOf(game);
    for (const line of problems) console.error(line);
    if (problems.length) process.exit(1);
}

main(process.argv[2]).catch((error) => {
    console.error(error.message);
    process.exit(1);
});
