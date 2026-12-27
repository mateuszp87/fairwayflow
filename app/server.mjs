// Fairway Flow server for any computer. Node 20 or newer, no packages to install. The live part is backend/backend.mjs; this file adds pages, files and saving to disk.
//   npm start        real clock, data saved in app/data
//   npm run demo     pretend morning, sped up, nothing saved
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import http2 from 'node:http2';
import { createBackend } from './backend/backend.mjs';
import { apns } from './backend/push.mjs';
import { findAnywhere } from './backend/find-map.mjs';
import { createGolfers, GOLFER_PATHS } from './backend/golfers.mjs';
import { compose, PAGES } from './site/compose.mjs';
export { atLocal, localTime, localDate } from './backend/backend.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), MAPS = path.join(here, 'public', 'maps');
const INSIDE = fs.readdirSync(MAPS).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)); // one file each in public/maps
const TYPES = { '.bin': 'application/octet-stream', '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.vtt': 'text/vtt; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
export const CSP = "default-src 'self'; script-src 'self' https://accounts.google.com https://appleid.cdn-apple.com https://static.cloudflareinsights.com; frame-src https://accounts.google.com https://appleid.apple.com; img-src 'self' data: blob: https://tiles.openfreemap.org https://planetarycomputer.microsoft.com https://basemap.nationalmap.gov; connect-src 'self' https://cloudflareinsights.com https://tiles.openfreemap.org https://elevation.nationalmap.gov https://api.weather.gov https://photon.komoot.io https://nominatim.openstreetmap.org https://api.openstreetmap.org https://overpass-api.de https://api.opengolfapi.org https://planetarycomputer.microsoft.com https://basemap.nationalmap.gov https://accounts.google.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

// Saves each course as a file. A file is written next to the old one and then swapped in, so a power cut cannot leave half a file.
export function folderStore(dir) {
  const file = key => path.join(dir, `${String(key).replace(/[^\w.-]/g, '_')}.json`);
  return {
    async get(key) { try { return JSON.parse(fs.readFileSync(file(key), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') { console.error(`Could not read ${file(key)}. It is kept as .bad and the course starts fresh.`, e.message); try { fs.renameSync(file(key), `${file(key)}.bad`); } catch { /* leave it */ } } return null; } },
    async put(key, value) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(`${file(key)}.tmp`, JSON.stringify(value)); fs.renameSync(`${file(key)}.tmp`, file(key)); },
    async list(prefix) { return fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.startsWith(prefix) && f.endsWith('.json')).map(f => f.slice(0, -5)) : []; },
    async all(key) { try { return fs.readFileSync(path.join(dir, `${key}.jsonl`), 'utf8').split('\n').filter(Boolean).slice(-200).map(l => JSON.parse(l)); } catch { return []; } },
    async del(key) { try { fs.unlinkSync(file(key)); } catch { /* already gone */ } },
    async append(key, value) { fs.mkdirSync(dir, { recursive: true }); fs.appendFileSync(path.join(dir, `${key}.jsonl`), `${JSON.stringify(value)}\n`); },
  };
}

// Apple only takes push requests over HTTP/2, which Node's fetch does not speak, so this one request uses node:http2.
const h2post = (url, headers, body) => new Promise((done, fail) => {
  const u = new URL(url), conn = http2.connect(u.origin), req = conn.request({ ':method': 'POST', ':path': u.pathname, 'content-type': 'application/json', ...headers });
  let status = 0, text = ''; req.on('response', h => { status = h[':status']; }); req.setEncoding('utf8'); req.on('data', c => { text += c; });
  req.on('end', () => { conn.close(); done({ status, json: async () => JSON.parse(text || '{}'), text: async () => text }); }); req.on('error', e => { conn.close(); fail(e); }); req.end(body);
});
export function createApp({ demo = false, staffCode = process.env.STAFF_CODE, staffCodes = process.env.STAFF_CODES || '', teeSyncConnections = process.env.TEE_SYNC_CONNECTIONS || '', dataDir = process.env.DATA_DIR || path.join(here, 'data'), speed = Number(process.env.DEMO_SPEED) || 20, secure = process.env.INSECURE_COOKIES !== '1' && !demo, trustProxy = process.env.TRUST_PROXY === '1', findMap, log = console.log } = {}) {
  if (demo) staffCode ||= 'demo';
  if (!staffCode) { staffCode = randomBytes(5).toString('hex'); log(`No STAFF_CODE set. Staff code for this run: ${staffCode}`); }
  // The key that signs logins is made once and kept with the data.
  const keyFile = path.join(dataDir, 'secret.txt'), secret = demo ? randomBytes(24).toString('hex') : fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : (() => { const k = randomBytes(32).toString('hex'); fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(keyFile, k, { mode: 0o600 }); return k; })();
  const anywhere = findMap || findAnywhere(async () => JSON.parse(fs.readFileSync(path.join(here, 'public', 'courses-us.json'))));
  const back = createBackend({ demo, speed, secure, staffCode, staffCodes, staffAuthUrl: process.env.STAFF_AUTH_URL, staffAuthKey: process.env.STAFF_AUTH_SERVICE_KEY, teeSyncConnections, secret, log, pushSend: apns({ keyP8: process.env.APNS_KEY_P8, keyId: process.env.APNS_KEY_ID, teamId: process.env.APPLE_TEAM_ID, topic: process.env.APNS_TOPIC || undefined, sandbox: process.env.APNS_SANDBOX === '1', post: h2post, log }), inside: INSIDE, store: folderStore(dataDir), origins: (process.env.APP_ORIGINS || 'capacitor://localhost,https://localhost').split(','), findMap: async (id, hint) => (INSIDE.includes(id) ? JSON.parse(fs.readFileSync(path.join(MAPS, `${id}.json`))) : anywhere(id, hint)) });

  // Golfer accounts are optional. GOOGLE_CLIENT_ID / APPLE_SERVICE_ID switch sign-in on; the demo also has test accounts (GOLFER_DEV=1 elsewhere).
  const mem = new Map(), golfers = createGolfers({ store: demo ? { get: async k => (mem.has(k) ? structuredClone(mem.get(k)) : null), put: async (k, v) => void mem.set(k, structuredClone(v)), del: async k => void mem.delete(k) } : folderStore(path.join(dataDir, 'golfers')), google: process.env.GOOGLE_CLIENT_ID || '', apple: process.env.APPLE_SERVICE_ID || '', dev: demo || process.env.GOLFER_DEV === '1', adminCode: process.env.ADMIN_CODE || '', origins: (process.env.APP_ORIGINS || 'capacitor://localhost,https://localhost').split(',') });

  // Web requests in, web answers out.
  async function api(req, res) {
    const headers = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const ip = (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim()) || req.socket.remoteAddress, has = req.method !== 'GET' && req.method !== 'HEAD';
    const answer = await (GOLFER_PATHS.test(new URL(req.url, 'http://x').pathname) ? golfers : back).handle(new Request(`http://${req.headers.host || 'x'}${req.url}`, { method: req.method, headers, ...(has ? { body: Readable.toWeb(req), duplex: 'half' } : {}) }), ip);
    const out = {}; for (const [k, v] of answer.headers) if (k !== 'set-cookie') out[k] = v; const cookies = answer.headers.getSetCookie(); if (cookies.length) out['set-cookie'] = cookies;
    res.writeHead(answer.status, out); if (!answer.body) return res.end();
    const reader = answer.body.getReader(); res.on('close', () => reader.cancel().catch(() => {}));
    for (;;) { const { done, value } = await reader.read().catch(() => ({ done: true })); if (done) break; res.write(value); } res.end();
  }

  const statics = { '/play': 'public/play.html', '/manage': 'public/manage.html' };
  const pages = Object.fromEntries(Object.keys(PAGES).map(p => [p, compose(p)]));
  async function route(req, res) {
    const url = new URL(req.url, 'http://x'), p = url.pathname;
    if (p.startsWith('/api/')) return api(req, res);
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin'); res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', CSP);
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
    const json = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { error: 'Not allowed.' });
    if (Object.hasOwn(pages, p)) { res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' }); return res.end(demo || process.env.NODE_ENV === 'development' ? compose(p) : pages[p]); }
    const rel = statics[p] || (p.startsWith('/shared/') ? p.slice(1) : `public${p}`), full = path.normalize(path.join(here, decodeURIComponent(rel)));
    const allowed = ['public', 'shared'].some(d => full.startsWith(path.join(here, d) + path.sep));
    if (!allowed || !TYPES[path.extname(full)] || !fs.existsSync(full)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Page not found'); }
    const type = { 'Content-Type': TYPES[path.extname(full)], 'Cache-Control': /\.(woff2|png|webp|mp4|bin)$/.test(full) ? 'public, max-age=604800' : 'no-cache' };
    // Safari only plays film from a server that can send it in parts.
    const part = path.extname(full) === '.mp4' && /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), size = part && fs.statSync(full).size;
    if (part && +part[1] < size) { const from = +part[1], to = Math.min(part[2] ? +part[2] : size - 1, size - 1); if (to >= from) { res.writeHead(206, { ...type, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${from}-${to}/${size}`, 'Content-Length': to - from + 1 }); return fs.createReadStream(full, { start: from, end: to }).pipe(res); } }
    res.writeHead(200, type);
    fs.createReadStream(full).pipe(res);
  }
  const server = http.createServer((req, res) => route(req, res).catch(e => {
    const status = e.status || (e.expected ? 400 : 500); if (status === 500) log(e);
    if (!res.headersSent) { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); }
    res.end(JSON.stringify({ error: status === 500 ? 'Something went wrong on our side. Try again.' : e.message }));
  }));
  const clean = setInterval(() => back.tidy().catch(log), 3600e3); clean.unref();
  return { server, back, club: back.club, stop: async () => { clearInterval(clean); await back.close(); server.close(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const demo = process.argv.includes('--demo'), port = Number(process.env.PORT) || 8080, app = createApp({ demo });
  // A host asks the server to stop before it restarts it. Save first.
  for (const s of ['SIGTERM', 'SIGINT']) process.once(s, () => app.stop().finally(() => process.exit(0)));
  app.server.listen(port, () => {
    console.log(`Site:    http://localhost:${port}/`);
    console.log(`Golfers: http://localhost:${port}/play?c=bandon${demo ? '&k=DEMO' : ''}`);
    console.log(`Course:  http://localhost:${port}/manage?c=bandon${demo ? '   (staff code: demo)' : ''}`);
  });
}
