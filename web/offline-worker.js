/*
 * Answers the page when there is no network: with what offline.js put into the browser's cache. With network the
 * page's requests go to the server as always.
 */
'use strict';

const CACHE = 'bleed-engine-offline';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  event.respondWith(
    fetch(request).catch(async (error) => {
      const address = new URL(request.url);
      // our own pages take their settings from the address: the file is the same
      if (address.origin === location.origin) {
        address.search = '';
        if (address.pathname.endsWith('/')) address.pathname += 'index.html';
      }
      const found = await (await caches.open(CACHE)).match(address.href);
      if (found) return found;
      throw error;
    }),
  );
});
