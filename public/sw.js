// Lets the installed app open quickly and without a connection. Only the app's own files are kept: the account,
// MyAnimeList and every /api/ call always go to the network, untouched.
const CACHE = 'atl-app-v1';
const KEEP_ASSETS = 80; // built files carry a hash in their name, so old ones are only ever left over

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.registration.navigationPreload?.enable()) // the page is asked for while this worker still wakes up
    .then(() => self.clients.claim()));
});

async function trim(cache) {
  const assets = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith('/assets/'));
  await Promise.all(assets.slice(0, Math.max(0, assets.length - KEEP_ASSETS)).map((r) => cache.delete(r)));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Pages: always the newest from the network; the last copy only when offline.
  if (request.mode === 'navigate') {
    event.respondWith(Promise.resolve(event.preloadResponse).then((early) => early ?? fetch(request)).then((response) => {
      // Every page of the app is the same file, so whichever was asked for is the copy to keep.
      if (response.ok && !response.redirected && response.headers.get('content-type')?.startsWith('text/html')) {
        const copy = response.clone();
        caches.open(CACHE).then((c) => c.put('/', copy));
      }
      return response;
    }).catch(async () => (await caches.match('/')) ?? Response.error()));
    return;
  }

  // Built files never change under the same name: from the cache when there, else fetched and kept.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then(async (c) => { await c.put(request, copy); await trim(c); });
      }
      return response;
    })));
    return;
  }

  // Icons and the manifest: the cached copy at once, refreshed in the background.
  if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest') {
    event.respondWith(caches.match(request).then((hit) => {
      const fresh = fetch(request).then((response) => {
        if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); }
        return response;
      });
      return hit ?? fresh;
    }));
  }
});
