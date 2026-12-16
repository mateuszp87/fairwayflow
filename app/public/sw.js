// Keeps the app opening on a weak signal. Always tries the network first, so updates show up right away. Live data is never saved.
const CACHE = 'fairway-flow-2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || /\/manage\/?$/.test(url.pathname) || e.request.headers.has('range')) return;
  // A page address can carry today's code, so save it without that part.
  const key = e.request.mode === 'navigate' ? url.origin + url.pathname : e.request;
  e.respondWith(fetch(e.request).then(res => { if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy))); } return res; }).catch(() => caches.match(key).then(hit => hit || Response.error())));
});
