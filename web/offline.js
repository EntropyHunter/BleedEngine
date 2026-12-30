/*
 * Everything works from this computer once it is loaded. Right after the start all files of the page (listed in
 * offline.json, made by tools/make-offline.js) are fetched in the background and kept; every later fetch of the page
 * is answered from what is kept. The page goes on without waiting and says quietly how much is still missing.
 *
 * For a next visit without network the files are also put into the browser's cache and a service worker is asked
 * for (offline-worker.js). Where the browser refuses either, for example in a sandboxed frame, the page just works
 * without them.
 */
'use strict';

const Offline = (() => {
  const CACHE = 'bleed-engine-offline';
  const LIST = 'offline.json';
  /** How many files are fetched at once in the background. */
  const AT_ONCE = 3;
  /** The background starts after the page has asked for nothing this long (ms), or at the latest after the other. */
  const QUIET = 1500;
  const LONGEST_WAIT = 30000;
  /** The note in the corner; the page can give its own words in `data-saving` and `data-no-network` of this script. */
  const { saving = 'Saving for offline use: {size} MB left', noNetwork = 'No network, {size} MB not saved yet' } = document.currentScript?.dataset ?? {};

  const network = window.fetch.bind(window);
  /** The store of the page around this one (the editor), when it holds the same files. */
  let around = null;
  try {
    if (window.parent !== window) around = window.parent.Offline ?? null;
  } catch {
    // a page from elsewhere around this one: nothing to share
  }

  /** address → { size, sum } from offline.json. */
  const listed = new Map();
  /** address → promise of the file as a Blob. */
  const kept = new Map();
  const missing = new Set();
  /** Files the page itself is waiting for, and when it last got one. */
  let asked = 0;
  let lastAnswer = 0;
  let note = null;
  let cachePromise = null;

  const addressOf = (input) => {
    const url = new URL(input?.url ?? String(input), document.baseURI);
    url.search = '';
    url.hash = '';
    return url.href;
  };

  function cache() {
    cachePromise ??= Promise.resolve()
      .then(() => caches.open(CACHE))
      .catch(() => null);
    return cachePromise;
  }

  /** The kept copy from an earlier visit, when the list says it is still the same file. */
  async function fromCache(address, sum) {
    const found = await (await cache())?.match(address);
    return found && found.headers.get('x-bleed-engine-sum') === sum ? found.blob() : null;
  }

  async function intoCache(address, blob, sum) {
    const headers = { 'content-type': blob.type, 'x-bleed-engine-sum': sum };
    await (await cache())?.put(address, new Response(blob, { headers })).catch(() => {});
  }

  async function obtain(address) {
    const { sum } = listed.get(address);
    const earlier = await fromCache(address, sum);
    if (earlier) return earlier;
    const answer = await network(address);
    if (!answer.ok) throw new Error(`There is no file ${address} (${answer.status})`);
    const blob = await answer.blob();
    await intoCache(address, blob, sum);
    return blob;
  }

  /** The file, fetched once however many ask for it. */
  function take(address) {
    if (around?.has(address)) return around.take(address);
    let file = kept.get(address);
    if (!file) {
      file = obtain(address);
      kept.set(address, file);
      file.then(
        () => {
          missing.delete(address);
          show();
        },
        () => kept.delete(address),
      );
    }
    return file;
  }

  /** The list of files; null when the page has none. */
  const list = (async () => {
    try {
      const answer = await network(LIST, { cache: 'no-cache' }).catch(() => null);
      const text = answer?.ok ? await answer.clone().text() : await (await cache())?.match(addressOf(LIST)).then((r) => r?.text());
      if (!text) return null;
      if (answer?.ok) await (await cache())?.put(addressOf(LIST), answer).catch(() => {});
      for (const [name, size, sum] of JSON.parse(text).files) listed.set(addressOf(name), { size, sum });
      return listed;
    } catch {
      return null;
    }
  })();

  window.fetch = async (input, options) => {
    const method = options?.method ?? input?.method ?? 'GET';
    if (method === 'GET' && (await list)) {
      const address = addressOf(input);
      if (listed.has(address)) {
        asked++;
        const blob = await take(address).catch(() => null);
        asked--;
        lastAnswer = performance.now();
        if (blob) return new Response(blob, { headers: { 'content-type': blob.type } });
      }
    }
    return network(input, options);
  };

  // ---- the background ----

  /** Bytes that are not here yet. */
  function left() {
    let bytes = 0;
    for (const address of missing) bytes += listed.get(address).size;
    return bytes;
  }

  function show() {
    if (around || !document.body) return;
    if (!missing.size || left() < 1e5) {
      note?.remove();
      return;
    }
    if (!note?.isConnected) {
      note = document.createElement('div');
      note.id = 'offlineNote';
      note.style.cssText =
        'position:fixed;left:6px;bottom:4px;z-index:99;font:11px system-ui,sans-serif;color:#fff;opacity:.45;pointer-events:none';
      document.body.append(note);
    }
    const size = (left() / 1e6).toFixed(left() < 1e7 ? 1 : 0);
    note.textContent = (navigator.onLine ? saving : noNetwork).replace('{size}', size);
  }

  /** Waits until the page has what it asked for itself, so the background does not slow down its start. */
  async function pageIsServed() {
    const began = performance.now();
    while (performance.now() - began < LONGEST_WAIT) {
      if (document.readyState === 'complete' && !asked && performance.now() - Math.max(began, lastAnswer) > QUIET) return;
      await new Promise((done) => setTimeout(done, 100));
    }
  }

  /** The editor comes last when the page is the game. */
  const isForEditor = (address) => /\/(editor\.[a-z]+|desk\/.*|ui\/.*)$/.test(address);

  async function fetchAll() {
    const queue = [...missing];
    if (!isForEditor(location.pathname)) queue.sort((a, b) => isForEditor(a) - isForEditor(b));
    const worker = async () => {
      for (let address = queue.shift(); address; address = queue.shift()) {
        await take(address).catch(() => {});
        show();
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    show();
  }

  /** Fonts are fetched only when a letter needs them: ask for all of them now, with accented letters. */
  function loadFonts() {
    const sample = 'The quick brown fox àéîõü ąćęłńóśźż 0123';
    document.fonts?.forEach((face) => face.load().catch(() => {}));
    document.fonts?.ready.then(() => {
      for (const face of document.fonts) document.fonts.load(`16px ${face.family}`, sample).catch(() => {});
    });
  }

  const ready = (async () => {
    if (!(await list)) return false;
    for (const address of listed.keys()) if (!around?.has(address)) missing.add(address);
    navigator.serviceWorker?.register('offline-worker.js').catch(() => {});
    window.addEventListener('online', fetchAll);
    window.addEventListener('offline', show);
    loadFonts();
    await pageIsServed();
    await fetchAll();
    return !missing.size;
  })();

  return {
    take,
    has: (address) => listed.has(address),
    /** Settles when the background has done what it could: true when everything is here. */
    ready,
    /** { files, bytes } still missing. */
    status: () => ({ files: missing.size, bytes: left() }),
  };
})();
window.Offline = Offline;
