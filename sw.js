// Offline app shell. The two lines below are written by tools/update-sw.mjs:
// run `npm run update-sw` after changing ANY file in public/ (deploy does it for you).
const VERSION = '087c33835236';
const FILES = ["css/app.css","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","index.html","js/app.js","js/backup.js","js/charts.js","js/config.js","js/db.js","js/ledger.js","js/money.js","js/screens/forms.js","js/screens/galla.js","js/screens/home.js","js/screens/quick.js","js/screens/reports.js","js/screens/settings.js","js/screens/txns.js","js/screens/udhaar.js","js/store.js","js/sync.js","js/time.js","js/ui.js","manifest.webmanifest","vendor/firebase/firebase-app.js","vendor/firebase/firebase-auth.js","vendor/firebase/firebase-firestore-lite.js"];

const CACHE = 'galla-' + VERSION;

self.addEventListener('install', (e) => {
  // All files or none: a half-downloaded update is never used.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('galla-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Firebase traffic is never cached
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' ? './index.html' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
