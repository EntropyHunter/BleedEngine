/*
 * Everything works from this computer once it is loaded. Right after the start all files of the page (listed in
 * offline.json, made by tools/make-offline.js) are fetched in the background and kept; every later fetch of the page
 * is answered from what is kept. The page goes on without waiting and says quietly how much is still missing.
 *
 * For a next visit without network the files are also put into the browser's cache and a service worker is asked
 * for (offline-worker.js). When the list says the page is newer than on the last visit, the browser is made to fetch the
 * changed parts anew first: it may hold them for some minutes and would run old scripts with a new engine. Where the browser refuses either, for example in a sandboxed frame, the page just works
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
  /** Files the page (or a page inside it) is waiting for, and when it last got one. */
  let asked = 0;
  const awaited = new Map();
  /** address → bytes of it that have come so far, while it is being fetched. */
  const come = new Map();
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

  /** Whether the browser refused to store more: from then on files stay in memory. */
  let full = false;

  /**
   * Puts an answer into the store as it comes, so that it never lies in memory as a whole; true when it is there.
   * False when the browser stores nothing or has no more room.
   */
  async function intoCache(address, answer, sum) {
    const store = full ? null : await cache();
    if (!store || !answer.body?.pipeThrough) return false;
    const headers = { 'content-type': answer.headers.get('content-type') ?? '', 'x-bleed-engine-sum': sum };
    let broken = null;
    const pieces = counted(address, answer.body, (error) => { broken = error; });
    try {
      await store.put(address, new Response(pieces, { headers }));
      return true;
    } catch {
      // The network failed: nothing is wrong with the store.
      if (broken) throw broken;
      full = true;
      return false;
    }
  }

  /** The same stream, with its bytes counted as they pass. */
  function counted(address, body, failed) {
    const reader = body.getReader();
    let bytes = 0;
    return new ReadableStream({
      async pull(out) {
        try {
          const { done, value } = await reader.read();
          if (!done) {
            bytes += value.length;
            come.set(address, bytes);
            out.enqueue(value);
            return;
          }
          come.delete(address);
          out.close();
        } catch (error) {
          come.delete(address);
          failed?.(error);
          out.error(error);
        }
      },
      cancel(reason) {
        come.delete(address);
        return reader.cancel(reason);
      },
    });
  }

  async function obtain(address, priority) {
    const { sum } = listed.get(address);
    const earlier = await fromCache(address, sum).catch(() => null);
    if (earlier) return earlier;
    // The browser may still hold the file of an earlier version: ask the server.
    const ask = async () => {
      const answer = await network(address, { priority, cache: 'no-cache' });
      if (!answer.ok) throw new Error(`There is no file ${address} (${answer.status})`);
      return answer;
    };
    let answer = await ask();
    if (await intoCache(address, answer, sum)) {
      const stored = await fromCache(address, sum).catch(() => null);
      if (stored) return stored;
    }
    // Part of the answer may have gone into the store that then refused it.
    if (answer.bodyUsed) answer = await ask();
    if (!answer.body?.getReader) return answer.blob();
    return new Response(counted(address, answer.body), { headers: { 'content-type': answer.headers.get('content-type') ?? '' } }).blob();
  }

  /** The file, fetched once however many ask for it. */
  function take(address, priority = 'auto') {
    if (around?.has(address)) return around.take(address, priority);
    let file = kept.get(address);
    if (!file) {
      file = obtain(address, priority);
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

  /** The file for a page that waits for it; null when it can't be had. */
  async function serve(address) {
    if (around?.has(address)) return around.serve(address);
    asked++;
    awaited.set(address, (awaited.get(address) ?? 0) + 1);
    const blob = await take(address).catch(() => null);
    const others = awaited.get(address) - 1;
    if (others) awaited.set(address, others);
    else awaited.delete(address);
    asked--;
    lastAnswer = performance.now();
    return blob;
  }

  /** Bytes of the awaited files that have not come yet. */
  function waiting() {
    if (around) return around.waiting();
    let bytes = 0;
    for (const address of awaited.keys()) bytes += Math.max(0, listed.get(address).size - (come.get(address) ?? 0));
    return bytes;
  }

  const keptList = async () => (await (await cache())?.match(addressOf(LIST)))?.text();

  /** Fetches the parts of the page that changed since the last visit and begins again with them; false when none did. */
  async function begunAgain(before, now) {
    const old = new Map(JSON.parse(before).files.map(([name, , sum]) => [name, sum]));
    const changed = JSON.parse(now).files.filter(([name, , sum]) => /\.(html|js|css)$/.test(name) && old.get(name) !== sum);
    if (!changed.length) return false;
    const answers = await Promise.all(changed.map(([name]) => network(name, { cache: 'reload' })));
    if (!answers.every((answer) => answer.ok)) return false;
    await Promise.all(answers.map((answer) => answer.arrayBuffer()));
    await (await cache()).put(addressOf(LIST), new Response(now));
    // Without a kept list every visit would begin again.
    if ((await keptList()) !== now) return false;
    location.reload();
    return true;
  }

  /** The text of the list, for a page inside this one. */
  let listText = null;

  /** The list of files; null when the page has none. */
  const list = (async () => {
    try {
      const answer = await network(LIST, { cache: 'no-cache' }).catch(() => null);
      const before = await keptList();
      const text = answer?.ok ? await answer.text() : before;
      if (!text) return null;
      // The page around this one was opened before a new version came: its files are not the ones this page needs.
      if (around && around.listText() !== text) around = null;
      if (answer?.ok && before !== text) {
        if (before && (await begunAgain(before, text).catch(() => false))) return new Promise(() => {});
        await (await cache())?.put(addressOf(LIST), new Response(text)).catch(() => {});
      }
      listText = text;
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
        const blob = await serve(address);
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
        // A page that waits for a file goes first.
        while (asked) await new Promise((done) => setTimeout(done, 100));
        await take(address, 'low').catch(() => {});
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
    serve,
    waiting,
    listText: () => listText,
    has: (address) => listed.has(address),
    /** Settles when the background has done what it could: true when everything is here. */
    ready,
    /** { files, bytes } still missing. */
    status: () => ({ files: missing.size, bytes: left() }),
  };
})();
window.Offline = Offline;
