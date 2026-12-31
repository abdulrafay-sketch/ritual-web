/* Ritual — offline cache. Change CACHE and the ?v= values in index.html for new releases. */
const CACHE = 'ritual-shell-v55';
const APP_SHELL = [
  './index.html',
  './widget.html',
  './admin.html',
  './styles.css?v=39',
  './js/core.js?v=27',
  './js/cloud.js?v=6',
  './js/sfx.js?v=3',
  './js/charts.js?v=6',
  './js/google.js?v=5',
  './js/games.js?v=5',
  './js/smart.js?v=2',
  './js/auto.js?v=3',
  './js/weather.js?v=5',
  './js/coach.js?v=7',
  './js/minigames.js?v=1',
  './js/home.js?v=6',
  './js/adaptive.js?v=3',
  './js/ui.js?v=20',
  './js/physics.js?v=1',
  './js/main.js?v=34',
  './manifest.webmanifest',
  './widget.webmanifest',
  './fonts/press-start-2p-latin.woff2',
  './fonts/space-mono-400-latin.woff2',
  './fonts/space-mono-700-latin.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

function looksRight(resp, req) {
  if (!resp || !resp.ok) return false;
  const type = (resp.headers.get('content-type') || '').toLowerCase();
  if (req.mode === 'navigate') return type.includes('text/html');
  const dest = req.destination;
  if (dest === 'script') return type.includes('javascript') || type.includes('ecmascript');
  if (dest === 'style') return type.includes('text/css');
  if (dest === 'font') return type.includes('font') || type.includes('woff');
  if (dest === 'image') return type.startsWith('image/');
  if (req.url.endsWith('manifest.webmanifest')) return type.includes('json') || type.includes('manifest');
  return true;
}

function pageCacheKey(req) {
  try {
    const url = new URL(req.url);
    if (url.pathname.endsWith('/widget.html')) return './widget.html';
  } catch (err) { /* use the app page */ }
  return './index.html';
}

async function fromCache(req) {
  const cache = await caches.open(CACHE);
  if (req.mode === 'navigate') return (await cache.match(pageCacheKey(req))) || null;
  return (await cache.match(req)) || null;
}

function offlineText() {
  return new Response('You are offline, and this app has not been saved yet. Open it once with internet first.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // database calls always go to the server

  // Pages and files: use the network when it gives a valid file, otherwise use the saved copy.
  event.respondWith(
    fetch(req)
      .then(async (resp) => {
        if (looksRight(resp, req)) {
          const copy = resp.clone();
          const key = req.mode === 'navigate' ? pageCacheKey(req) : req;
          caches.open(CACHE).then((cache) => cache.put(key, copy));
          return resp;
        }
        const saved = await fromCache(req);
        return saved || resp;
      })
      .catch(async () => {
        const saved = await fromCache(req);
        return saved || offlineText();
      })
  );
});
