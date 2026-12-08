const CACHE = 'math-quest-free-v1';
const BASE = new URL('./', self.location.href).pathname;
const CORE = [
  '',
  'index.html',
  'free.js',
  'styles.css',
  'manifest.webmanifest',
  'icon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'fonts/cairo-arabic.woff2',
  'fonts/cairo-latin.woff2',
  'fonts/messiri-arabic.woff2',
  'fonts/messiri-latin.woff2',
].map((path) => `${BASE}${path}`);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
      .then((response) => {
          if (response.ok) caches.open(CACHE).then((cache) => cache.put(`${BASE}index.html`, response.clone()));
          return response;
        })
        .catch(() => caches.match(`${BASE}index.html`).then((cached) => (
          cached ?? caches.match(BASE).then((root) => root ?? Response.error())
        ))),
    );
    return;
  }

  event.respondWith(
    caches.match(request)
      .then((cached) => cached ?? fetch(request).then((response) => {
        if (response.ok) caches.open(CACHE).then((cache) => cache.put(request, response.clone()));
        return response;
      })),
  );
});
