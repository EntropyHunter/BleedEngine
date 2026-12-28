/* Puts the editor together: starts the engine, opens the project and joins the panels. */
import { Desk } from './desk.js';
import { Project } from './project.js';
import { View } from './view.js';
import { Tree } from './tree.js';
import { Properties } from './properties.js';
import { Code } from './code.js';
import { Assets } from './assets.js';
import { el, openMenu, say } from './parts.js';
import { NEW_THINGS } from './words.js';

const $ = (id) => document.getElementById(id);
const address = new URLSearchParams(location.search);
const PACKS = address.get('packs') ?? 'packs/packs.json';
const SCENES = 'scenes/';
const MODELS = 'models/';

const state = { scene: '', files: [], file: '', left: 'scene', chosen: [], states: {} };
let desk, project, view, sceneTree, dataTree, properties, code, assets, checker;

// ---- start ----

async function start() {
  const step = (text) => ($('start-text').textContent = text);
  const canvas = $('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) throw new Error('Ta przeglądarka nie ma WebGL2, a bez niego nie da się pokazać sceny.');
  const module = await Krew.load('krew.wasm');
  const pictures = [];
  desk = new Desk(new Krew.Machine(module, { parts: (machine) => glForEngine(gl, machine, pictures) }));
  checker = () => new Krew.Machine(module);
  step('Wczytuję tekstury…');
  await Packs.open(PACKS, { engine: module });
  assets = new Assets();
  const textures = await assets.readTextures();
  pictures.push(...textures.pictures);
  desk.ask('textures', { names: textures.names, density: textures.density, side: textures.side });
  step('Wczytuję modele…');
  project = new Project(desk);
  await Packs.load(SCENES);
  for (const name of project.names(MODELS)) await project.openData(name);
  makePanels();
  view = new View(desk, canvas);
  const names = project.names(SCENES);
  const first = address.get('scene') ? `${SCENES}${address.get('scene')}.json` : names.find((n) => n.endsWith('/dom.json')) ?? names[0];
  if (first) await openScene(first);
  $('start').hidden = true;
}

function makePanels() {
  properties = new Properties($('properties'), {
    assets,
    models: () => project.names(MODELS).map(shortName),
    put: (path, value, more) => desk.ask('put', { file: shownFile(), path, value, more: !!more }),
    take: (path) => desk.ask('take', { file: shownFile(), paths: [path] }),
    insert: (path, value) => desk.ask('insert', { file: shownFile(), path, value }),
  });
  sceneTree = new Tree(desk, $('list'), {
    onChoose: (paths) => desk.ask('choose', { paths }),
    onOpen: () => desk.ask('focus'),
    onMove: (from, to) => desk.ask('move', { from, to }),
    onMenu: thingMenu,
  });
  dataTree = new Tree(desk, $('list'), { onChoose: (paths) => showData(paths) });
  code = new Code($('code'), { check });
  desk.on('chosen', (paths) => {
    state.chosen = paths;
    if (state.left === 'scene') sceneTree.choose(paths);
    showProperties();
  });
  desk.on('files', (files) => {
    Object.assign(state.states, files);
    later();
  });
  desk.on('light', (share) => ($('hint').textContent = share < 1 ? `Liczę światło: ${Math.round(share * 100)}%` : ''));
  desk.on('problems', (list) => list.length ? say(`${list[0]}${list.length > 1 ? ` (i ${list.length - 1} innych)` : ''}`, true) : say(''));
  desk.on('wrong', (text) => say(text, true));
  project.addEventListener('change', later);
  toolbar();
  $('filter').addEventListener('input', drawLeft);
  sizes();
}

/** Redraws what depends on files, once for a row of changes. */
let waiting = false;
function later() {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => {
    waiting = false;
    if (state.left === 'scene') sceneTree.show(state.scene);
    else drawLeft();
    if (!$('properties').contains(document.activeElement)) showProperties();
    drawFiles();
    drawButtons();
    drawNumbers();
  });
}

const shortName = (name) => name.slice(name.indexOf('/') + 1).replace(/\.(json|krew)$/, '');

function check(name, text) {
  try {
    checker().compile(name, text);
    return null;
  } catch (error) {
    return { line: error.line ?? 1, text: error.text ?? error.message };
  }
}

// ---- scenes and files ----

async function openScene(name) {
  if (!(await project.openData(name))) return;
  state.scene = name;
  desk.ask('scene', { file: name });
  $('scene').replaceChildren(...project.names(SCENES).map((n) => el('option', { value: n, selected: n === name }, shortName(n))));
  showFile('');
  setLeft('scene');
  later();
}

/** The file whose fields are on the right: the scene or an open data file. */
const shownFile = () => (state.file.endsWith('.json') ? state.file : state.scene);

async function openFile(name) {
  if (name.startsWith(SCENES)) return openScene(name);
  if (name.startsWith('textures/')) return undefined;
  if (name.endsWith('.json') && !(await project.openData(name))) return undefined;
  if (!state.files.includes(name)) state.files.push(name);
  return showFile(name);
}

/** Shows an open file in the middle; '' is the 3D view. */
async function showFile(name) {
  state.file = name;
  const isScript = name.endsWith('.krew');
  $('view').hidden = isScript;
  $('code').hidden = !isScript;
  $('game').hidden = true;
  if (isScript) {
    const text = await project.script(name);
    code.open(name, text, (next) => project.changeScript(name, next));
  } else if (name) {
    dataTree.chosen = new Set();
    setLeft('data');
  }
  if (!name && state.left === 'data') setLeft('scene');
  showProperties();
  drawFiles();
  drawButtons();
}

function closeFile(name) {
  state.files = state.files.filter((n) => n !== name);
  if (state.file === name) showFile('');
  drawFiles();
}

function drawFiles() {
  const tab = (name, title) => {
    const changed = project.changed.has(name || state.scene);
    const shut = name ? el('span', { class: 'close', title: 'Zamknij', onclick: (event) => { event.stopPropagation(); closeFile(name); } }, '×') : null;
    return el('button', { class: state.file === name ? 'on' : '', onclick: () => showFile(name) }, title + (changed ? ' •' : ''), shut);
  };
  $('open-files').replaceChildren(tab('', `Scena: ${shortName(state.scene)}`), ...state.files.map((name) => tab(name, name)));
}

// ---- the left side ----

const LEFT = { scene: 'Scena', scripts: 'Skrypty', texts: 'Dane', things: 'Modele', textures: 'Tekstury', sounds: 'Dźwięki' };

function setLeft(name) {
  state.left = name;
  const tabs = name === 'data' ? { data: shortName(state.file), ...LEFT } : LEFT;
  $('left-tabs').replaceChildren(...Object.entries(tabs).map(([key, title]) =>
    el('button', { class: key === name ? 'on' : '', onclick: () => setLeft(key) }, title)));
  $('filter').value = '';
  sceneTree.words = dataTree.words = '';
  drawLeft();
}

function drawLeft() {
  const words = $('filter').value;
  const file = (name) => el('div', { class: `row${state.file === name ? ' chosen' : ''}`, title: name, onclick: () => openFile(name) },
    el('span', { class: 'open' }), el('span', { class: `kind ${project.changed.has(name) ? 'changed' : name.endsWith('.krew') ? 'script' : ''}` }),
    el('span', { class: 'title' }, name.slice(name.indexOf('/') + 1)));
  const fits = (name) => name.toLowerCase().includes(words.toLowerCase());
  const list = $('list');
  switch (state.left) {
    case 'scene': sceneTree.words = words.trim(); return sceneTree.show(state.scene);
    case 'data': dataTree.words = words.trim(); return dataTree.show(state.file);
    case 'scripts': return list.replaceChildren(newFile('Nowy skrypt', 'scripts/', '.krew'), ...project.names('scripts/').filter(fits).map(file));
    case 'texts': return list.replaceChildren(...project.names('texts/').filter(fits).map(file));
    case 'things': return list.replaceChildren(...project.names(MODELS).filter(fits).map((name) => modelRow(name)));
    case 'textures': return list.replaceChildren(textureImport(), assets.shelf(words, '', (name) => useTexture(name)));
    default: return list.replaceChildren(...Packs.list('sounds/').filter(fits).slice(0, 400).map((name) =>
      el('div', { class: 'row', title: name, onclick: () => assets.play(name) }, el('span', { class: 'open' }, '♪'), el('span', { class: 'title' }, name.slice(7)))));
  }
}

function newFile(title, folder, ending) {
  return el('div', { class: 'actions', style: 'padding: 0 8px' }, el('button', { onclick: () => {
    const name = prompt('Nazwa skryptu (może być z folderem, np. quests/bell):')?.trim().replace(/\.krew$/, '');
    if (!name) return;
    project.changeScript(`${folder}${name}${ending}`, '// \n');
    openFile(`${folder}${name}${ending}`);
  } }, title));
}

function modelRow(name) {
  const model = shortName(name);
  return el('div', { class: 'row', title: 'Dwa kliknięcia: wstaw do sceny', onclick: () => openFile(name), ondblclick: () => {
    showFile('');
    add('actors', '', { name: model, model, at: [0, 0, 0] });
  } }, el('span', { class: 'open' }), el('span', { class: 'kind model' }), el('span', { class: 'title' }, model),
  el('button', { class: 'quiet grow', style: 'text-align: right', onclick: (event) => {
    event.stopPropagation();
    showFile('');
    add('actors', '', { name: model, model, at: [0, 0, 0] });
  } }, 'wstaw'));
}

/** Puts the texture on the chosen shapes. */
function useTexture(name) {
  let some = 0;
  for (const path of state.chosen) {
    const node = desk.ask('get', { file: state.scene, path }).value;
    const shape = ['box', 'quad', 'lathe', 'tube', 'cross'].find((s) => node?.[s]);
    if (shape && desk.ask('put', { path: `${path}/${shape}/texture`, value: name, title: 'Tekstura' }).ok) some++;
  }
  say(some ? `Tekstura „${name}”` : 'Najpierw wybierz w scenie bryłę, która ma dostać teksturę.', !some);
}

function textureImport() {
  const input = el('input', { type: 'file', accept: 'image/png,image/jpeg', hidden: true, onchange: async () => {
    for (const file of input.files) {
      const name = file.name.replace(/\.\w+$/, '');
      const known = assets.pictures.get(name);
      const side = assets.pictures.values().next().value?.picture.width ?? 128;
      const canvas = el('canvas', { width: side, height: side });
      canvas.getContext('2d').drawImage(await createImageBitmap(file), 0, 0, side, side);
      const png = await new Promise((done) => canvas.toBlob(done, 'image/png'));
      const about = known ? Packs.info(known.file) : { texture: name, layer: assets.names.length, coverage: 1 };
      Packs.put(known?.file ?? `textures/${name}.png`, await png.arrayBuffer(), about);
      await Packs.save();
      say(`Tekstura „${name}” jest w paczce. Wczytaj edytor ponownie, żeby ją zobaczyć.`);
    }
  } });
  return el('div', { class: 'actions', style: 'padding: 0 8px' }, el('button', { onclick: () => input.click() }, 'Wgraj obrazek'), input);
}

// ---- the right side ----

function showData(paths) {
  dataTree.chosen = new Set(paths);
  dataTree.draw();
  showProperties();
}

function showProperties() {
  const file = shownFile();
  const paths = state.file.endsWith('.json') ? [...dataTree.chosen] : state.chosen;
  if (state.file.endsWith('.krew')) return properties.empty(el('h2', {}, state.file), el('p', { class: 'dim' }, 'Skrypt kompiluje się przy każdej zmianie. Opis języka: krew/JEZYK.md.'));
  if (!paths.length) return showHelp();
  const { value } = desk.ask('get', { file, path: paths[0] });
  const things = paths.length > 1 ? `${paths.length} rzeczy` : value?.name ?? value?.imie ?? value?.etykieta ?? paths[0].split('/').pop();
  const inScene = !state.file;
  const buttons = inScene ? el('div', { class: 'actions' }, ...actions().map(({ text, key, on }) => el('button', { title: key ?? '', onclick: on }, text))) : null;
  if (paths.length > 1) return properties.empty(el('h2', {}, things), buttons);
  return properties.show(things, paths[0], value, buttons ? [buttons] : []);
}

function showHelp() {
  const line = (key, what) => el('div', { class: 'field' }, el('label', {}, key), el('span', {}, what));
  properties.empty(el('h2', {}, 'Nic nie jest wybrane'), el('p', { class: 'dim' }, 'Kliknij rzecz w widoku albo w drzewie.'),
    line('prawy przycisk', 'rozglądanie; razem z W A S D Q E lot, kółko zmienia prędkość'),
    line('kółko', 'bliżej i dalej'), line('środkowy', 'przesuwanie widoku'), line('Alt + lewy', 'krążenie wokół rzeczy'),
    line('dwa kliknięcia', 'wejście do środka grupy'), line('Shift + klik', 'wybór kilku rzeczy'),
    line('W, E, R', 'przesuwanie, obrót, wielkość'), line('Alt + strzałka', 'przeciągnięcie kopii'), line('F', 'pokaż wybraną rzecz'), line('End', 'postaw na podłodze'));
}

// ---- deeds ----

function actions() {
  const deed = (name, rest) => () => desk.ask(name, rest);
  return [
    { text: 'Pokaż', key: 'F', on: deed('focus') },
    { text: 'Powiel', key: 'Ctrl+D', on: deed('duplicate') },
    { text: 'Postaw na podłodze', key: 'End', on: deed('drop') },
    { text: 'Zgrupuj', key: 'Ctrl+G', on: deed('group') },
    { text: 'Rozbij grupę', key: 'Ctrl+Shift+G', on: deed('ungroup') },
    { text: 'Zrób model…', on: makeModel },
    { text: 'Usuń', key: 'Delete', on: deed('take') },
  ];
}

function makeModel() {
  const name = prompt('Nazwa modelu:')?.trim();
  if (name && !desk.ask('model', { name }).ok) say('Model można zrobić z jednej wybranej rzeczy, a jego nazwa musi być wolna.', true);
}

const thingMenu = (place) => openMenu(place, actions());

function add(list, name, value) {
  if (!desk.ask('add', { list, name, value }).ok) say('Nie udało się dodać.', true);
}

function addMenu(event) {
  openMenu(event.currentTarget, NEW_THINGS.map((item) => {
    if (item === '-') return '-';
    const [text, list, name, value] = item;
    return { text, on: () => { showFile(''); add(list, name, structuredClone(value)); } };
  }).concat(['-', { text: 'Model z listy…', on: () => setLeft('things') }]));
}

// ---- the bar ----

const TOOLS = { choose: ['Wybór', 'Q'], move: ['Przesuń', 'W'], turn: ['Obróć', 'E'], scale: ['Wielkość', 'R'] };
const SHOWN = { light: ['Światło', true], fog: ['Mgła', false], points: ['Ludzie i miejsca', true], lamps: ['Lampy', true], solids: ['Przeszkody', false], floors: ['Podłogi', false], covers: ['Zasłony światła', false], grid: ['Siatka', true] };
const shown = Object.fromEntries(Object.entries(SHOWN).map(([key, [, on]]) => [key, on]));

function setTool(name) {
  desk.ask('tool', { tool: name });
  $('tools').replaceChildren(...Object.entries(TOOLS).map(([key, [title, letter]]) =>
    el('button', { class: key === name ? 'on' : '', title: `${title} (${letter})`, onclick: () => setTool(key) }, title)));
}

function toolbar() {
  setTool('move');
  const steps = { move: 0.05, turn: 15 };
  const choice = (key, unit, sizes) => el('select', { title: key === 'move' ? 'Skok przesuwania' : 'Skok obrotu', onchange: (event) => {
    steps[key] = Number(event.target.value);
    desk.ask('steps', steps);
  } }, ...sizes.map((size) => el('option', { value: size, selected: size === steps[key] }, size ? `${size} ${unit}` : 'płynnie')));
  $('steps').append('Skok', choice('move', 'm', [0, 0.01, 0.05, 0.1, 0.25, 0.5, 1]), choice('turn', '°', [0, 1, 5, 15, 45, 90]));
  desk.ask('steps', steps);
  $('scene').addEventListener('change', () => openScene($('scene').value));
  $('add').addEventListener('click', addMenu);
  $('show').addEventListener('click', (event) => openMenu(event.currentTarget, [
    ...Object.entries(SHOWN).map(([key, [text]]) => ({ text, checked: shown[key], on: (yes) => { shown[key] = yes; desk.ask('show', { [key]: yes }); } })),
    '-', { text: 'Duże punkty jak w grze', checked: view.sharpness < 1, on: (yes) => (view.sharpness = yes ? 0.4 : 1) },
  ]));
  $('undo').addEventListener('click', () => undo('undo'));
  $('redo').addEventListener('click', () => undo('redo'));
  $('save').addEventListener('click', save);
  $('play').addEventListener('click', play);
  $('export').addEventListener('click', (event) => openMenu(event.currentTarget, [
    { text: 'Zapisz pliki w folderze…', on: () => takeOut(() => project.writeToFolder(), 'Zapisane pliki') },
    { text: 'Pobierz zmienione paczki', on: () => takeOut(() => project.downloadPacks(), 'Pobrane paczki') },
    '-', { text: 'Porzuć wszystkie zmiany na tym komputerze…', on: forget },
  ]));
  addEventListener('keydown', keyboard);
  addEventListener('beforeunload', (event) => project.changed.size && event.preventDefault());
}

const undo = (deed) => desk.ask(deed, { file: shownFile() });

async function takeOut(work, title) {
  await save();
  if (!project.saved.size) return say('Nie ma jeszcze żadnych zmian do wyniesienia.');
  try {
    return say(`${title}: ${await work()}`);
  } catch (error) {
    return error.name === 'AbortError' ? undefined : say(`Nie udało się: ${error.message}`, true);
  }
}

async function forget() {
  if (!confirm('Porzucić wszystkie zmiany zapisane w tej przeglądarce i wrócić do wersji z serwera?')) return;
  await Packs.reset();
  project.changed.clear();
  location.reload();
}

async function save() {
  try {
    const count = await project.save();
    say(count ? `Zapisane pliki: ${count}` : 'Nie ma nic do zapisania');
  } catch (error) {
    say(`Nie udało się zapisać: ${error.message}`, true);
  }
}

/** Runs the game with everything that is saved, in the place of the view. */
async function play() {
  if (!$('game').hidden) {
    $('game').hidden = true;
    $('game').replaceChildren();
    $('play').textContent = 'Graj';
    return showFile(state.file);
  }
  await save();
  $('view').hidden = $('code').hidden = true;
  $('game').hidden = false;
  $('play').textContent = 'Zatrzymaj';
  const frame = el('iframe', { src: `index.html?packs=${encodeURIComponent(PACKS)}&scene=${shortName(state.scene)}`, allow: 'autoplay; fullscreen; pointer-lock' });
  $('game').replaceChildren(frame);
  return frame.focus();
}

function drawButtons() {
  const now = state.states[shownFile()] ?? {};
  $('undo').disabled = !now.undo;
  $('redo').disabled = !now.redo;
  $('undo').title = now.undo ? `Cofnij: ${now.undo} (Ctrl+Z)` : 'Nie ma czego cofnąć';
  $('redo').title = now.redo ? `Ponów: ${now.redo} (Ctrl+Y)` : 'Nie ma czego ponowić';
  $('save').disabled = !project.changed.size;
  $('save').textContent = project.changed.size ? `Zapisz (${project.changed.size})` : 'Zapisz';
}

function drawNumbers() {
  const { triangles, things, lamps, solids } = desk.ask('about');
  $('numbers').textContent = `${triangles.toLocaleString('pl')} trójkątów · rzeczy: ${things} · lampy: ${lamps} · przeszkody: ${solids}`;
}

function keyboard(event) {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  const control = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  const deed = control && key === 's' ? save
    : event.key === 'F5' ? play
    : typing ? null
    : control && key === 'z' ? () => undo(event.shiftKey ? 'redo' : 'undo')
    : control && key === 'y' ? () => undo('redo')
    : control && key === 'd' ? () => desk.ask('duplicate')
    : control && key === 'g' ? () => desk.ask(event.shiftKey ? 'ungroup' : 'group')
    : control ? null
    : event.key === 'Delete' || event.key === 'Backspace' ? () => (state.file ? desk.ask('take', { file: state.file, paths: [...dataTree.chosen] }) : desk.ask('take'))
    : event.key === 'End' ? () => desk.ask('drop')
    : event.key === 'Escape' ? () => desk.ask('choose', { paths: [] })
    : key === 'f' ? () => desk.ask('focus')
    : view?.looking ? null
    : { q: () => setTool('choose'), w: () => setTool('move'), e: () => setTool('turn'), r: () => setTool('scale') }[key];
  if (!deed) return;
  event.preventDefault();
  deed();
}

/** Sides of the page can be pulled wider. */
function sizes() {
  for (const bar of document.querySelectorAll('.splitter')) {
    const side = $(bar.dataset.for);
    bar.addEventListener('pointerdown', (event) => {
      const width = side.offsetWidth;
      const way = bar.dataset.for === 'left' ? 1 : -1;
      const move = (e) => (side.style.width = `${Math.max(180, Math.min(640, width + (e.clientX - event.clientX) * way))}px`);
      const up = () => removeEventListener('pointermove', move);
      addEventListener('pointermove', move);
      addEventListener('pointerup', up, { once: true });
    });
  }
}

start().catch((error) => {
  console.error(error);
  $('start-text').textContent = `Edytor nie wystartował: ${error.message}`;
});
