// Keeps the app opening on a weak signal. Always tries the network first, so updates show up right away. Live data is never saved.
const CACHE = 'fairway-flow-3', PHOTOS = 'fairway-flow-photos', GROUND = 'ff-ground-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => ![CACHE, PHOTOS, GROUND].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Photos of the course never change, so the saved copy is used first. The oldest go once there are about 25 courses' worth.
const photo = async (request, key) => {
  const box = await caches.open(PHOTOS), hit = await box.match(key); if (hit) return hit;
  const res = await fetch(request); if (res.ok && res.type === 'cors') { await box.put(key, res.clone()).catch(() => {}); if (Math.random() < 0.02) { const all = await box.keys(); await Promise.all(all.slice(0, Math.max(0, all.length - 2500)).map(k => box.delete(k))); } } return res;
};
// The first visit loads before this file is in charge, so the page sends the list of what it used. Then one visit is enough to open with no signal.
self.addEventListener('message', e => { if (!Array.isArray(e.data?.keep)) return; e.waitUntil(caches.open(CACHE).then(c => Promise.all(e.data.keep.filter(u => u.startsWith(location.origin) && !u.includes('/api/')).slice(0, 200).map(async u => { if (!(await c.match(u))) await c.add(u).catch(() => {}); })))); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), tile = url.href.match(/^https:\/\/(planetarycomputer)\.microsoft\.com\/.*\/WebMercatorQuad\/(\d+\/\d+\/\d+)@|^https:\/\/(basemap)\.nationalmap\.gov\/.*\/tile\/(\d+\/\d+\/\d+)/);
  if (tile && e.request.method === 'GET') return e.respondWith(photo(e.request, `https://photos.invalid/${tile[1] || tile[3]}/${tile[2] || tile[4]}`));
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || /\/manage\/?$/.test(url.pathname) || e.request.headers.has('range')) return;
  // A page address can carry today's code, so save it without that part.
  const key = e.request.mode === 'navigate' ? url.origin + url.pathname : e.request;
  e.respondWith(fetch(e.request).then(res => { if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy))); } return res; }).catch(() => caches.match(key).then(hit => hit || Response.error())));
});
