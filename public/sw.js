// Keeps the app working offline once it has been opened: pages come from the
// network when there is one, built files (which have unique names) from the cache.
// The build fills this in: its version, all its files, and the ones to fetch straight away.
const BUILD = { version: 'dev', files: [], core: [] };
const CACHE = `argument-mapper-${BUILD.version}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(['./', './manifest.webmanifest', './icons/icon-192.png', ...BUILD.core]))
      .then(() => self.skipWaiting()),
  );
});

/** After an update, keep the fonts already fetched and drop files the new version doesn't use. */
async function replaceOldCaches() {
  const wanted = new Set(BUILD.files.map((f) => new URL(f, self.registration.scope).href));
  const cache = await caches.open(CACHE);
  for (const key of await caches.keys()) {
    if (key === CACHE || !key.startsWith('argument-mapper-')) continue;
    const old = await caches.open(key);
    for (const req of await old.keys()) {
      if (!wanted.has(req.url) || (await cache.match(req))) continue;
      const res = await old.match(req);
      if (res) await cache.put(req, res);
    }
    await caches.delete(key);
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(replaceOldCaches().then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // Joining a shared map talks to the host: its answers must never come from the cache.
  if (url.pathname.includes('/api/')) return;
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          void caches.open(CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(() => caches.match('./')),
    );
    return;
  }
  event.respondWith(
    // File names are unique, so a copy fits however it was asked for (some servers send Vary: Origin).
    caches.match(req, { ignoreVary: true }).then((hit) => hit ?? fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        void caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    })),
  );
});
