// App files: always checked with the server, so a new version never mixes with an old one. Recordings, fonts and
// notation: cached once, in a cache that survives app updates. Works offline after one visit.
const APP = 'quartet-5', MEDIA = 'rosin-media-1', heavy = /\/(samples|fonts|vendor)\//; // raise MEDIA when those files change
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of (await caches.keys()).filter(k => k.startsWith('quartet-') && k !== APP)) {
    const old = await caches.open(k), media = await caches.open(MEDIA); // keep recordings that were already downloaded
    for (const r of await old.keys()) if (heavy.test(new URL(r.url).pathname) && !await media.match(r)) { const x = await old.match(r); if (x) await media.put(r, x).catch(() => {}); }
    await caches.delete(k);
  }
  await clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return; const big = heavy.test(u.pathname);
  const net = async () => { const r = await fetch(u.href, { cache: big ? 'default' : 'no-cache' }); if (r.ok) { const copy = r.clone(); e.waitUntil(store(copy, u, big).catch(() => {})); } return r; };
  e.respondWith(big ? caches.match(u.href).then(r => r || net()) : net().catch(async () => await caches.match(u.href) || Response.error()));
});
async function store(r, u, big) {
  const c = await caches.open(big ? MEDIA : APP); await c.put(u.href, r);
  if (!big) for (const k of await c.keys()) { const o = new URL(k.url); if (o.pathname === u.pathname && o.search !== u.search) await c.delete(k); } // drop older versions of this file
}
