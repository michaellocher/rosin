// App files: network first. Heavy, unchanging files: cache first. Works offline after one visit.
const C = 'quartet-4', heavy = /\/(samples|fonts|vendor)\//;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('quartet-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const net = async () => { const r = await fetch(e.request); if (r.ok) (await caches.open(C)).put(e.request, r.clone()); return r; };
  e.respondWith(heavy.test(u.pathname) ? caches.match(e.request).then(r => r || net()) : net().catch(() => caches.match(e.request)));
});
