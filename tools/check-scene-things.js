/*
 * Holds what the scripts of a game ask of its scene files against what stands in them, both ways: a thing a scene's build
 * asks for (`scene.movables.id`, `scene.movables["id"]`, also in the functions the build hands `scene` to) that the file
 * of that scene lacks, and, for such a thing, the file of another scene it lies in though nothing asks for it there.
 * One function often builds several scenes, so a thing moved into a file is easily put into the wrong one. No browser and
 * no build are needed; check-scripts.js runs it too.
 *
 *   node check-scene-things.js <game folder> [--unasked] [--unknown] [--unreached]
 *
 * An id put together in a loop over numbers written in the same function ("shelfJar${i + 1}") is checked one by one,
 * any other as a pattern: the file has to hold at least one that fits. --unasked lists the things of the files that no
 * script asks for by id (they stand or move by themselves), --unknown the requests that could not be told, --unreached
 * the lines no build leads to (play asks there). Exits with 1 when something is missing.
 */
'use strict';
const fs = require('fs');
const path = require('path');

function files(folder, ending) {
    return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(folder, entry.name);
        return entry.isDirectory() ? files(full, ending) : entry.name.endsWith(ending) ? [full] : [];
    });
}

function sceneThingsOf(game) {

/** The things of every scene file that can be asked for by id. */
const things = {};
for (const file of files(path.join(game, 'data/scenes'), '.json')) {
    const ids = new Set();
    (function walk(node) {
        if (!node || typeof node !== 'object') return;
        if (node.moving && (node.id || node.name)) ids.add(node.id || node.name);
        for (const child of Object.values(node)) walk(child);
    })(JSON.parse(fs.readFileSync(file, 'utf8')));
    things[path.basename(file, '.json')] = ids;
}

/*
 * The scripts cut into functions by indentation: everything from a line that opens one to the next line that is not
 * deeper. A scene's build is what `appendToScene("x", …)` and `scene("x", …)` open.
 */
const functions = new Map(); // name -> [{ params, body, file, line }]
const builds = []; // { scene, takes, body, file, line }
for (const file of files(path.join(game, 'scripts'), '.bleed')) {
    const lines = fs.readFileSync(file, 'utf8').split('\n').map((line) => line.replace(/(^|\s)\/\/.*$/, ''));
    const short = path.relative(game, file);
    const block = (from, indent) => {
        let to = from + 1;
        while (to < lines.length && (!lines[to].trim() || lines[to].search(/\S/) > indent)) to += 1;
        // with the line that closes it, not the one that starts something new
        return lines.slice(from, /^\s*[}\])]/.test(lines[to] || '') ? to + 1 : to).join('\n');
    };
    let owner = null;
    let depth = 0;
    lines.forEach((line, at) => {
        const build = /^\s*(?:appendToScene|scene)\(/.test(line)
            && lines.slice(at, at + 3).join('\n').match(/^\s*(?:appendToScene|scene)\(\s*"(\w+)",\s*\(?(\w*)/);
        if (build) builds.push({ scene: build[1], takes: build[2] || 'scene', body: block(at, line.search(/\S/)), file: short, line: at + 1 });
        const holder = line.match(/^\s{0,4}const (\w+) = \{$/);
        if (holder) [owner, depth] = [holder[1], line.search(/\S/)];
        else if (owner && line.trim() && line.search(/\S/) <= depth && !/^\s*[}\])]/.test(line)) owner = null;
        const top = line.match(/^\s*(?:function|task) (\w+)\(([^)]*)\)/) || line.match(/^\s*(?:const|let) (\w+) = \(([^)]*)\) =>/);
        const member = owner && line.search(/\S/) === depth + 4 && line.match(/^ +(?:task |function )?(\w+)\(([^)]*)\) \{/);
        const hung = line.match(/^\s*(\w+\.\w+) = (?:function )?\(([^)]*)\)(?: =>)? \{/);
        const found = member || top || (hung && [hung[0], hung[1], hung[2]]);
        if (!found) return;
        const name = member ? `${owner}.${found[1]}` : found[1];
        const params = found[2].split(',').map((p) => p.trim().split(/[ =]/)[0]);
        if (!functions.has(name)) functions.set(name, []);
        functions.get(name).push({ params, body: block(at, line.search(/\S/)), file: short, line: at + 1 });
    });
}

const literal = (text) => /^"[^"$]*"$/.test(text);

/** Every call in a piece of code, the ones inside other calls too, with its arguments. */
function calls(body) {
    const out = [];
    for (const match of body.matchAll(/\b((?:\w+\.)?\w+)\(/g)) {
        const args = [''];
        let deep = 0;
        for (let at = match.index + match[0].length; at < body.length; at += 1) {
            const sign = body[at];
            if ('([{'.includes(sign)) deep += 1;
            else if (')]}'.includes(sign)) {
                if (!deep) break;
                deep -= 1;
            }
            if (sign === ',' && !deep) args.push('');
            else args[args.length - 1] += sign;
        }
        out.push({ name: match[1], args: args.map((a) => a.trim()) });
    }
    return out;
}

/** The values of the loop variables whose numbers are written out in a piece of code. */
function loops(body) {
    const out = {};
    for (const [, name, from, to] of body.matchAll(/for (\w+) in (\d+)\.\.(\d+)\b/g)) {
        out[name] = Array.from({ length: to - from }, (_, i) => Number(from) + i);
    }
    for (const [, list, name] of body.matchAll(/\[(\d+(?:, *\d+)*)\]\.(?:map|forEach)\(\((\w+)\b/g)) out[name] = list.split(',').map(Number);
    for (const [, name, list] of body.matchAll(/for (\w+) in \[(\d+(?:, *\d+)*)\]/g)) out[name] = list.split(',').map(Number);
    return out;
}

/** A template with `${i}` or `${i + 1}` of those loops, filled with each value; as it is when there is none. */
function each(text, numbers) {
    const found = text.match(/\$\{(\w+)(?: *\+ *(\d+))?\}/);
    if (!found || !numbers[found[1]]) return [text];
    return numbers[found[1]].flatMap((n) => each(text.replace(found[0], String(n + Number(found[2] || 0))), numbers));
}

/** Every id a piece of code asks for, as { id } or { pattern }, or { unknown } for what cannot be told. */
function asked(body, known) {
    const out = [];
    for (const [, id] of body.matchAll(/\b(?:movables|named)\??\.(\w+)/g)) out.push({ id });
    for (const [, inside] of body.matchAll(/\b(?:movables|named)\??\[((?:"[^"]*"|[^\]"]|\[[^\]]*\])+)\]/g)) {
        const texts = [...inside.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
        const variable = inside.match(/^\s*(\w+)\s*$/)?.[1];
        if (variable && known[variable]) out.push({ id: known[variable] });
        else if (variable) {
            const list = body.match(new RegExp(`for ${variable} in \\[([^\\]]*)\\]`))
                || body.match(new RegExp(`\\[([^\\]]*)\\]\\.(?:forEach|map)\\(\\(${variable}\\b`));
            const ids = list ? [...list[1].matchAll(/"([^"$]*)"/g)].map((m) => m[1]) : [];
            if (ids.length) out.push(...ids.map((id) => ({ id })));
            else out.push({ unknown: inside });
        } else if (!texts.length) out.push({ unknown: inside });
        else {
            for (const text of texts.flatMap((t) => each(t, loops(body)))) {
                const filled = text.replace(/\$\{(\w+)\}/g, (all, name) => known[name] ?? all);
                if (!filled.includes('$')) out.push({ id: filled });
                else out.push({ pattern: filled.replace(/\$\{[^}]*\}|\$\w+/g, '\u0000') });
            }
        }
    }
    return out;
}

const missing = [];
const wanted = new Map();
let checked = 0;
const unknown = new Set();
const reached = new Set();
for (const build of builds) {
    const ids = things[build.scene] || new Set();
    const seen = new Set();
    const visited = (body, file, line) => body.split('\n').forEach((text, i) => {
        if (/\b(movables|named)\??[.[]/.test(text)) reached.add(`${file}:${line + i}`);
    });
    const visit = (body, known, where, takes) => {
        for (const want of asked(body, known)) {
            if (want.unknown) {
                unknown.add(`${where}: movables[${want.unknown}]`);
                continue;
            }
            checked += 1;
            const fits = want.id !== undefined ? ids.has(want.id)
                : [...ids].some((id) => new RegExp(`^${want.pattern.split('\u0000').join('.+')}$`).test(id));
            if (!wanted.has(build.scene)) wanted.set(build.scene, new Set());
            if (want.id !== undefined) wanted.get(build.scene).add(want.id);
            else for (const id of ids) if (new RegExp(`^${want.pattern.split('\u0000').join('.+')}$`).test(id)) wanted.get(build.scene).add(id);
            if (!fits) missing.push({ scene: build.scene, id: want.id, line: `${build.scene}: ${want.id ?? want.pattern.split('\u0000').join('…')} (asked for in ${where})` });
        }
        // the functions the scene is handed to
        for (const { name, args } of calls(body)) {
            if (!args.includes(takes)) continue;
            for (const callee of functions.get(name) || []) {
                const passed = {};
                args.forEach((arg, i) => {
                    if (literal(arg)) passed[callee.params[i]] = arg.slice(1, -1);
                });
                const key = `${callee.file}:${callee.line}:${JSON.stringify(passed)}`;
                if (seen.has(key)) continue;
                seen.add(key);
                visited(callee.body, callee.file, callee.line);
                visit(callee.body, passed, `${callee.file}:${callee.line}`, callee.params[args.indexOf(takes)]);
            }
        }
    };
    visited(build.body, build.file, build.line);
    visit(build.body, {}, `${build.file}:${build.line}`, build.takes);
}

const lines = [...new Set(missing.map((m) => m.line))].sort();
// the other side: where a thing that is missing lies instead, unasked there
const elsewhere = [];
for (const { scene, id } of missing) {
    if (id === undefined) continue;
    for (const [other, ids] of Object.entries(things)) {
        if (ids.has(id) && !wanted.get(other)?.has(id)) elsewhere.push(`${other}: ${id} lies in this file, but it is ${scene} that asks for it`);
    }
}
const named = [...wanted.values()].flatMap((set) => [...set]);
const scripts = files(path.join(game, 'scripts'), '.bleed').map((file) => fs.readFileSync(file, 'utf8')).join('\n');
const patterns = [...scripts.matchAll(/(?:movables|named)\??\[[^\]]*?"([^"]*\$[^"]*)"/g)]
    .map((m) => new RegExp(`^${m[1].replace(/\$\{[^}]*\}|\$\w+/g, '.+')}$`));
const unasked = Object.entries(things).flatMap(([scene, ids]) => [...ids]
    .filter((id) => !named.includes(id) && !new RegExp(`\\b${id.replace(/[^\w]/g, '.')}\\b`).test(scripts) && !patterns.some((p) => p.test(id)))
    .map((id) => `${scene}: ${id}`));
return {
    problems: [...lines.map((l) => `Missing from the scene file: ${l}`), ...new Set(elsewhere)],
    summary: `Things of scenes: ${builds.length} builds, ${checked} requests checked, ${unknown.size} not told, ${lines.length} missing.`,
    unasked,
    unknown: [...unknown],
    unreached: () => files(path.join(game, 'scripts'), '.bleed').flatMap((file) => fs.readFileSync(file, 'utf8').split('\n').flatMap((text, i) => {
        const at = `${path.relative(game, file)}:${i + 1}`;
        return /\b(movables|named)\??[.[]/.test(text.replace(/(^|\s)\/\/.*$/, '')) && !reached.has(at) ? [`${at}  ${text.trim()}`] : [];
    })),
};
}

module.exports = { sceneThingsOf };

if (require.main === module) {
    const game = process.argv.slice(2).find((a) => !a.startsWith('-'));
    if (!game) throw new Error('Usage: node check-scene-things.js <game folder>');
    const found = sceneThingsOf(path.resolve(game));
    for (const line of found.problems) console.log(line);
    if (process.argv.includes('--unasked')) for (const line of found.unasked) console.log(`not asked for: ${line}`);
    if (process.argv.includes('--unknown')) for (const line of found.unknown) console.log(`not told: ${line}`);
    if (process.argv.includes('--unreached')) for (const line of found.unreached()) console.log(`not reached: ${line}`);
    console.log(found.summary);
    process.exit(found.problems.length ? 1 : 0);
}
