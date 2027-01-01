/* The editor's page: only what a browser must do. What is shown and what happens is decided in Blood (desk/). */
import { EV } from '../ui/abi.js';
import { openWindow } from '../ui/window.js';
import { renderer } from '../ui/render.js';
import { semantics, ensureOverlayCanvases, ensureHostStyle } from '../ui/host.js';
import { Editor } from './wasm.js';
import { listen, setTyping } from './input.js';
import { Files, inGame } from './files.js';
import { Places } from './places.js';
import { TimelineAudio } from './timeline.js';
import { Tuner } from './tune.js';
import { Importer } from './importing.js';
import { Takes } from './takes.js';
import { Pace } from './pace.js';
import { Painted } from './painted.js';
import { Meter } from './meter.js';

const byId = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const PACKS = query.get('packs') ?? 'packs/packs.json';

const surface = byId('surface');
const access = byId('access');
const view3d = byId('view3d');
const labels = byId('labels');

/** Ready situations to start the game from, when its packs have them. */
async function situations() {
  const name = 'data/situations.json';
  return Packs.info(name) ? JSON.parse(new TextDecoder().decode(await Packs.bytes(name))) : [];
}

const decoder = new TextDecoder();

async function start() {
  // The letters must be there before the first text is measured and drawn.
  const letters = [300, 400, 500, 600, 700].map((weight) => `${weight} 13px EditorSans`);
  await Promise.all([...letters, '400 13px EditorMono'].map((font) => document.fonts.load(font, 'aąę')));
  const { overlayBack, overlayLabels, accessOverlay } = ensureOverlayCanvases(surface, access);
  ensureHostStyle();
  const files = new Files();
  const audio = new TimelineAudio(files);
  const gl = view3d.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('This browser has no WebGL2.');
  const module = await Editor.load('editor.wasm');
  const editor = await Editor.start(module, gl, files.pictures);
  await files.open(PACKS);
  await SoundEdits.open(module);
  await SoundEdits.load();
  const ui = await openWindow(editor.surface(), innerWidth, innerHeight, false);
  const [, draw] = await renderer(byId('back'), (error) => console.error(error), overlayBack);
  // Over the game's page, for the mouse on the performance overlay; the window draws what is seen there.
  const perfHit = document.createElement('div');
  perfHit.style.cssText = 'position:absolute;display:none';
  byId('game').after(perfHit);
  const places = new Places(files, view3d, byId('game'), byId('thumbs'), byId('long'), perfHit);
  const long = byId('long');
  long.addEventListener('change', () => hear({ do: 'longtext', key: long.dataset.key, text: long.value }));
  const inks = { baseInk: labels.getContext('2d'), overlayInk: overlayLabels.getContext('2d'), showShapes: true, showLabels: true };

  let width = 0;
  let height = 0;
  let timer = 0;
  let waiting = 0;
  let viewing = 0;
  let last = 0;
  let unsaved = false;
  let syncControls = null;
  const pace = new Pace(() => {
    fit();
    look();
  });
  const painted = new Painted();
  const meter = new Meter(editor, byId('game'), () => step());
  /** When the window was last painted, how long that took, and the wait for a painting that was put off. */
  let paintedAt = 0;
  let painting = 0;
  let putOff = 0;
  const stats = { steps: 0, step: 0, views: 0, view: 0, paints: 0, pace, moving: { frames: 0, all: 0, longest: 0 } };
  // Only here: its first answer draws, and drawing needs everything above.
  editor.countApart(module, () => look());

  const resizeView = (w, h) => editor.wasm.desk_view(editor.handle, w, h);
  function fit() {
    places.ease = pace.scale;
    places.fit(resizeView);
  }

  /** Paints the window when it looks different. While the 3D picture is turned, a slow painting may skip a frame. */
  function paint(frame) {
    const from = performance.now();
    if (painting > 5 && pace.watching && from - paintedAt < 30) {
      putOff ||= setTimeout(() => {
        putOff = 0;
        step();
      }, 30);
      return;
    }
    clearTimeout(putOff);
    putOff = 0;
    if (painted.same(frame, `${width}x${height}x${devicePixelRatio}`)) return;
    draw(frame, width, height, devicePixelRatio, inks);
    stats.paints++;
    paintedAt = performance.now();
    painting = paintedAt - from;
  }

  function step(kind = 0, mods = 0, a = 0, b = 0) {
    const from = performance.now();
    const frame = ui.step(from, kind, mods, a, b);
    frame.pointerFocus = true;
    paint(frame);
    syncControls(frame, kind === EV.down);
    places.put(frame.surfaces, resizeView);
    stats.steps++;
    stats.step = performance.now() - from;
    clearTimeout(timer);
    cancelAnimationFrame(waiting);
    if (frame.wakeup.kind === 'now') waiting = requestAnimationFrame(() => step());
    else if (frame.wakeup.kind === 'at') timer = setTimeout(step, Math.max(0, frame.wakeup.deadline - performance.now()));
    obey();
    look();
    pace.worked(performance.now() - from);
    meter.spent(performance.now() - from);
    return frame;
  }

  /** The 3D picture is drawn only when something changed, and while it changes by itself. */
  function look() {
    if (viewing) return;
    meter.ask();
    viewing = requestAnimationFrame((now) => {
      viewing = 0;
      meter.start();
      // Pictures of the catalogue are drawn in the same view and copied before the scene is drawn over them.
      let pictured = 0;
      let shot = false;
      for (let slot; pictured < 4 && (slot = editor.wasm.desk_portrait(editor.handle)); pictured++) shot = places.portrait(slot) || shot;
      places.drawViews(editor);
      fit();
      const passed = last ? Math.min((now - last) / 1000, 0.1) : 0.016;
      // What the Animation tab reads of the movements, measured: all of it and its longest frame, in ms.
      const began = performance.now();
      const moving = editor.wasm.desk_moving(editor.handle);
      if (moving) {
        const took = performance.now() - began;
        stats.moving.frames++;
        stats.moving.all += took;
        stats.moving.longest = Math.max(stats.moving.longest, took);
      }
      const from = performance.now();
      meter.begin();
      const state = editor.wasm.desk_frame(editor.handle, passed);
      meter.end((state & 4) !== 0);
      editor.sendLight();
      if (state & 4) {
        stats.views++;
        stats.view = performance.now() - from;
        pace.drew((state & 8) !== 0);
      }
      last = state & 1 ? now : 0;
      if (state & 2 || moving === 2 || shot) step();
      if (state & 1 || pictured) look();
      meter.done(now);
    });
  }

  /** The whole project or only the changes, out to a file and back from one. */
  async function project(what) {
    if (what === 'save') files.offer('project.bleed', await Packs.exportProject());
    else if (what === 'saveChanges') files.offer('changes.bleed', await Packs.exportChanges());
    else {
      const file = await files.pick('.bleed');
      if (!file) return;
      if (what === 'load') await Packs.importProject(file);
      else await Packs.importChanges(file);
      // Conflicts that a file brought are worded differently from those a new version of the game brought.
      localStorage.setItem(placeOf('bleed-engine-editor-conflicts'), what === 'load' ? 'game' : 'file');
      location.reload();
    }
  }

  /** Tells the window which files wait for a choice between the person's version and the new one. */
  async function disputes() {
    const list = [];
    const text = async (name, side) => {
      if (!/\.(json|bleed)$/.test(name)) return '';
      const bytes = await Packs.conflictBytes(name, side);
      return bytes ? new TextDecoder().decode(bytes) : '';
    };
    for (const { name } of Packs.conflicts()) list.push({ name, mine: await text(name, 'mine'), theirs: await text(name, 'theirs') });
    if (list.length || Packs.problem) hear({ do: 'disputes', list, problem: Packs.problem ?? '', fromFile: localStorage.getItem(placeOf('bleed-engine-editor-conflicts')) === 'file' });
  }

  /** The places of boards remembered on this computer. */
  function remembered() {
    try {
      return JSON.parse(localStorage.getItem(placeOf('bleed-engine-editor-marks'))) ?? [];
    } catch {
      return [];
    }
  }

  // ---- the running game (see docs/PLAY.md) ----

  const tuner = new Tuner(files, editor, (what) => hear(what), () => step());

  const importer = new Importer(files, editor, (what) => hear(what));
  /** Recordings of lines; files dropped on the window come through here and go on to the importer. */
  const takes = new Takes(files, importer, (what) => hear(what));
  takes.listen(window);

  /** The order to start, waiting until the game's page is ready for it. */
  let starting = null;
  addEventListener('message', async (event) => {
    const game = byId('game');
    if (event.origin !== location.origin || event.source !== game.contentWindow || !event.data) return;
    if (event.data.type === 'ready' && starting) {
      const { message, files: unsaved } = starting;
      starting = null;
      message.files = { ...(await files.forGame()), ...inGame(unsaved) };
      game.contentWindow.postMessage(message, location.origin);
    } else if (event.data.type === 'perf') {
      meter.hear(event.data);
    } else {
      if (event.data.type === 'started') meter.started();
      hear({ do: 'game', message: event.data });
    }
  });
  setInterval(() => byId('game').hasAttribute('src') && hear({ do: 'tick' }), 500);

  /** Why the last file to be written was refused. */
  let unwritten = null;
  // One deed after another, so that files arrive in the order they were asked for.
  const deeds = [];
  let working = false;
  function obey() {
    deeds.push(...editor.take());
    work();
  }
  async function work() {
    if (working) return;
    working = true;
    while (deeds.length) {
      await deed(deeds.shift()).catch((error) => tell(`${error.message}`, true));
    }
    working = false;
  }

  function hear(what) {
    editor.say(what);
    step();
  }

  const tell = (text, bad = false) => hear({ do: 'toast', text, bad });

  /** Blood has no clock of its own: the page says what time it is. */
  const moment = (more) => {
    const now = new Date();
    const stamp = now.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return { ...more, do: 'moment', time: now.getTime(), stamp };
  };
  setInterval(() => unsaved && hear(moment({ why: 'auto' })), 60000);

  /** Gives the engine a file and lets its bytes go at once: a browser may keep thousands of such buffers for long. */
  async function give(name) {
    const content = await files.read(name);
    editor.file(name, content);
    content.transfer?.(0);
  }

  async function deed(order) {
    const { do: name, file } = order;
    const taken = takes.obey(order, tell);
    if (taken) return taken;
    if (name === 'readall') {
      for (const one of order.files) await give(one);
      step();
      // The whole project has been given over: neither the pieces of the packs nor their engine need stay.
      Packs.rest();
    } else if (name === 'read') {
      await give(file);
      step();
    } else if (name === 'write') {
      try {
        files.write(file, order.raw === undefined ? order.text : editor.raw(order.raw));
      } catch (error) {
        unwritten = `${file}: ${error.message}`;
      }
    } else if (name === 'save') {
      // a file that was refused must not be reported as saved
      const refused = unwritten;
      unwritten = null;
      await (refused ? Promise.reject(new Error(refused)) : files.save()).then(
        () => hear({ do: 'saved' }),
        (error) => hear({ do: 'saved', error: error.message }),
      );
    } else if (name === 'folder') {
      const count = await files.toFolder();
      tell(`Files saved: ${count}`);
    } else if (name === 'download') {
      const count = await files.download();
      tell(count ? `Packs downloaded: ${count}` : 'There are no changes to export yet.');
    } else if (name === 'keep') {
      await files.keep(decoder.decode(editor.raw(order.raw)));
    } else if (name === 'moment') {
      hear(moment(order));
    } else if (name === 'reset') {
      unsaved = false;
      await files.reset();
      location.reload();
    } else if (name === 'mix') {
      await audio.mix(order.sounds);
    } else if (name === 'hush') {
      audio.hush();
    } else if (name === 'wave') {
      const { rate, bytes } = await audio.samples(file);
      editor.file(`wave:${rate}:${file}`, bytes);
      step();
    } else if (name === 'points') {
      const { width, height, bytes } = await files.points(file);
      editor.file(`points:${width}:${height}:${file}`, bytes);
      step();
    } else if (name === 'caption') {
      places.caption(order.slot, order);
    } else if (name === 'picture') {
      places.picture(editor.picture(), order.width, order.height, order.part);
    } else if (name === 'wear') {
      const textures = await files.wear(file, order.layer, places.last, order.save);
      places.repainted();
      hear({ do: 'repaint', textures, side: files.side, layer: order.layer });
      files.dropPictures();
    } else if (name === 'project') {
      await project(order.what);
    } else if (name === 'resolve') {
      await Packs.resolve(order.name, order.side);
      location.reload();
    } else if (name === 'marks') {
      localStorage.setItem(placeOf('bleed-engine-editor-marks'), JSON.stringify(order.list));
    } else if (name === 'pins') {
      localStorage.setItem('bleed-engine-editor-pins', JSON.stringify(order.list));
    } else if (name === 'scrolling') {
      localStorage.setItem('bleed-engine-editor-scrolling', order.text);
    } else if (name === 'layout') {
      localStorage.setItem('bleed-engine-editor-layout', order.text);
    } else if (name === 'sound') {
      const seconds = await files.play(file);
      if (!order.quiet) tell(`${file} – ${seconds.toFixed(1)} s`);
    } else if (name === 'recipes') {
      SoundEdits.read(order.text);
      audio.buffers.clear();
    } else if (name === 'tuneOpen') {
      // not awaited: reading a long recording must not hold up the other deeds
      tuner.open(file);
    } else if (name === 'tuneBefore') {
      tuner.sendBefore();
    } else if (name === 'tuneRender') {
      tuner.render(order);
    } else if (name === 'tunePlay') {
      tuner.play(order).catch((error) => tell(error.message, true));
    } else if (name === 'tuneStop') {
      tuner.stop();
    } else if (name === 'tuneClose') {
      tuner.close();
    } else if (name === 'tuneExport') {
      tuner.export(order).catch((error) => tell(error.message, true));
    } else if (name === 'tuneImport') {
      // the file dialog may stay open for long
      tuner.import().catch((error) => tell(error.message, true));
    } else if (name === 'import') {
      // not awaited: the file dialog may stay open for long
      importer.pick(order.pictures).catch((error) => tell(error.message, true));
    } else if (name === 'imported') {
      importer.imported(order);
    } else if (name === 'basic') {
      importer.basic(order.kind, order.name).catch((error) => tell(error.message, true));
    } else if (name === 'perf') {
      meter.turn(order.on);
    } else if (name === 'play') {
      starting = order;
      meter.source(true);
      byId('game').src = `index.html?play&packs=${encodeURIComponent(PACKS)}&start=${Date.now()}`;
    } else if (name === 'tell') {
      byId('game').contentWindow?.postMessage(order.message, location.origin);
    } else if (name === 'stop') {
      starting = null;
      meter.source(false);
      byId('game').removeAttribute('src');
      surface.focus();
    } else if (name === 'blunt') {
      places.sharp = places.sharp === 1 ? 0.4 : 1;
      places.size = '';
      step();
    } else if (name === 'longtext') {
      const long = byId('long');
      long.dataset.key = order.key;
      long.value = order.text;
    } else if (name === 'type') {
      const field = document.querySelector(`input[aria-label="${order.label}"]`);
      field?.focus({ preventScroll: true });
      field?.select();
      // After a text was put in for the person, typing goes on behind it: once the window has written it.
      if (order.end) setTimeout(() => field?.setSelectionRange(field.value.length, field.value.length), 60);
    } else if (name === 'dirty') {
      unsaved = order.on;
    } else if (name === 'typing') {
      setTyping(order.on);
    } else if (name === 'clipboard') {
      await navigator.clipboard.writeText(order.text);
    }
  }

  const send = (kind, mods, a, b) => {
    if (kind === EV.down) pace.hold(true);
    else if (kind === EV.up || kind === EV.blur) pace.hold(false);
    else if (kind === EV.scroll) pace.wheel();
    step(kind, mods, a, b);
  };
  // The mouse left the overlay for the game, whose page says nothing: the window hears where it went.
  perfHit.addEventListener('pointerleave', (e) => send(EV.move, 0, Math.round(e.clientX * 16), Math.round(e.clientY * 16)));
  syncControls = semantics(access, accessOverlay, send, (id, op, anchor, caret, text, basis) => {
    const done = ui.edit(performance.now(), id, op, anchor, caret, text, basis);
    step();
    return done;
  }, () => true);

  function resize() {
    width = innerWidth;
    height = innerHeight;
    // Without WebGPU the renderer puts new canvases in place of the ones it was given.
    if (!byId("back") || !byId("overlay")) console.log("ids", [...surface.children].map((c) => c.tagName + "#" + c.id).join());
    for (const canvas of [byId("back"), labels, byId("overlay"), overlayLabels]) {
      canvas.width = Math.round(width * devicePixelRatio);
      canvas.height = Math.round(height * devicePixelRatio);
    }
    // New canvases are empty.
    painted.words = '';
    step(EV.resize, 0, width * 16, height * 16);
  }

  listen(surface, send, hear);
  addEventListener('resize', resize);
  addEventListener('beforeunload', (e) => {
    if (unsaved) e.preventDefault();
  });
  resize();
  const list = await fetch('scripts.json').then((answer) => answer.json()).catch(() => ({}));
  const extras = list.play ?? {};
  hear({ do: 'start', basics: await importer.loadBasics(), files: files.list(), textures: await files.readTextures(), side: files.side, scene: query.get('scene') ?? extras.scene ?? '', sequence: query.get('sequence') ?? '', history: await files.recall(), situations: await situations(), marks: remembered(), pins: JSON.parse(localStorage.getItem('bleed-engine-editor-pins') || '[]'), layout: localStorage.getItem('bleed-engine-editor-layout') ?? '', scrolling: localStorage.getItem('bleed-engine-editor-scrolling') ?? '' });
  files.dropPictures();
  takes.tell();
  byId('start').hidden = true;
  await disputes();
  surface.focus();
  // For tests of the page.
  window.desk = { stats, editor };
}

start().catch((error) => {
  console.error(error);
  byId('start-text').textContent = `The editor did not start: ${error.message}`;
});
