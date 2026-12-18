/* The build (vite.config.ts) stamps a fresh version and the list of hashed files below,
   so every release gets its own cache and old ones are dropped on activate. */
const VERSION = '__BUILD_VERSION__';
const BUILD_FILES = /*__BUILD_FILES__*/[];
const CACHE_NAME = `warehouse-boss-${VERSION}`;
const SHELL = '/index.html';
const PRECACHE = ['/', SHELL, '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', ...BUILD_FILES];
const NAV_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function remember(req, res) {
  if (res && res.ok && res.type === 'basic') {
    const copy = res.clone();
    caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
  }
  return res;
}

// Pages: fresh from the network, but a weak connection falls back to the saved shell instead of a white screen.
function page(req) {
  const network = fetch(req).then((res) => {
    if (res.ok) remember(SHELL, res.clone());
    return res;
  });
  const slow = new Promise((resolve) => setTimeout(resolve, NAV_TIMEOUT_MS)).then(() => caches.match(SHELL));
  const saved = () => caches.match(SHELL).then((hit) => hit || caches.match('/'));
  return Promise.race([network.catch(saved), slow.then((hit) => hit || network)]).catch(saved);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Stock, debts and every other API answer always come from the server.
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(page(req));
    return;
  }
  // Hashed build files never change: the cache is enough.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => remember(req, res))));
    return;
  }
  // Icons, manifest and the rest: answer from cache, refresh in the background.
  event.respondWith(
    caches.match(req).then((hit) => {
      const fresh = fetch(req).then((res) => remember(req, res));
      return hit || fresh;
    }),
  );
});
