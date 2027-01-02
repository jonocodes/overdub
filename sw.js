// Offline play: network first so a new deploy always wins, with the last copy of each file as the fallback.
// LATER lists files the page only fetches on demand (a theme, the estimate worker, install icons).
const CACHE = 'overdub';

const LATER = ['manifest.webmanifest', 'src/estimate-worker.js', 'src/themes/steampunk/gears-tl.svg', 'src/themes/steampunk/gears-br.svg', 'src/icons/icon-192.png', 'src/icons/icon-512.png', 'src/icons/maskable-512.png', 'src/icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(LATER)).catch(() => {}));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

/** The page sends the files it loaded before this worker took over. */
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'cache') return;
  const same = e.data.urls.filter((u) => new URL(u).origin === location.origin);
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(same.map((u) => c.match(u).then((hit) => hit || c.add(u).catch(() => {}))))));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then((hit) => hit || Response.error())),
  );
});
