// Lets the game open without a connection. Always prefers the newest version when online.
const CACHE = 'homestead';
const FILES = ['./', 'config.js', 'sync.js', 'firebase.js', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(r, { ignoreSearch: true });
    const fresh = fetch(r.url, { cache: 'no-cache' }).then(res => { if (res.ok) cache.put(r, res.clone()); return res; });
    if (!saved) return fresh;
    fresh.catch(() => {});
    // On a very slow connection, open the saved copy instead of waiting.
    return Promise.race([fresh, new Promise(ok => setTimeout(ok, 4000, saved))]).catch(() => saved);
  })());
});
