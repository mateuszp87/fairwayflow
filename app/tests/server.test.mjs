import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp, atLocal, localTime, localDate } from '../server.mjs';

const open = async options => { const app = createApp({ log: () => {}, secure: false, ...options }); await new Promise(r => app.server.listen(0, r)); const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (p, body, cookie = '', headers = {}) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: JSON.stringify(body) }); return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], body: await r.json() }; };
  const live = async (q, cookie = '') => { const stop = new AbortController(), r = await fetch(`${base}/api/live?${q}`, { headers: { cookie }, signal: stop.signal }); if (r.status !== 200) return { status: r.status }; const { value } = await r.body.getReader().read(); stop.abort(); return JSON.parse(new TextDecoder().decode(value).slice(6)); };
  return { app, base, call, live }; };

test('a full morning: staff post tee times, a golfer joins, checks in, and staff see it', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-')), { app, call, live } = await open({ staffCode: 'right', dataDir });
  try {
    assert.equal((await call('/api/staff/login', { code: 'wrong' })).status, 401);
    assert.equal((await call('/api/staff/teesheet', { c: 'bandon', rows: [] })).status, 401);
    assert.equal((await live('c=bandon&as=staff')).status, 401);
    const staff = (await call('/api/staff/login', { code: 'right' })).cookie, tz = 'America/Los_Angeles';
    const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(Date.now()).split(':').map(Number);
    const first = Math.max(0, h * 60 + m - 5);
    assert.equal((await call('/api/staff/teesheet', { c: 'bandon', rows: [{ minutes: first, size: 4 }, { minutes: Math.min(1439, first + 10), size: 2 }] }, staff)).status, 200);
    const view = await live('c=bandon&as=staff', staff), g = view.groups[0].id;
    assert.equal((await call('/api/sheet', { c: 'bandon', key: 'NOPE' })).status, 403);
    assert.equal((await call('/api/check', { c: 'bandon', hole: 1 })).status, 401);
    const golfer = (await call('/api/join', { c: 'bandon', key: view.key, group: g })).cookie;
    assert.equal((await call('/api/check', { c: 'bandon', hole: 1 }, golfer)).status, 200);
    assert.equal((await live('c=bandon', golfer)).me.lastHole, 1);
    assert.equal((await live('c=bandon&as=staff', golfer)).status, 401, 'a golfer cannot open the staff feed');
    assert.equal((await live('c=bandon')).role, 'public');
    assert.equal((await live('c=bandon&as=staff', staff)).groups[0].started, true);
    await call('/api/report', { c: 'bandon', kind: 'hand', hole: 1 }, golfer);
    assert.match((await live('c=bandon&as=staff', staff)).todo[0].title, /needs a hand/);
    await new Promise(r => setTimeout(r, 400));
    const saved = fs.readFileSync(path.join(dataDir, 'bandon.json'), 'utf8');
    assert.ok(!saved.includes(golfer.split('=')[1]), 'passes are never saved');
    const again = createApp({ staffCode: 'right', dataDir, secure: false, log: () => {} }); await new Promise(r => again.server.listen(0, r));
    assert.equal((await again.club('bandon')).today().groups[0].checks.length, 1, 'a restart keeps the day');
    const me = await (await fetch(`http://127.0.0.1:${again.server.address().port}/api/staff/me`, { headers: { cookie: staff } })).json(); assert.equal(me.staff, true, 'and nobody is signed out'); await again.stop();
  } finally { app.stop(); }
});

test('the phone apps sign in with a token, and a check-in saved without signal keeps its real time', async () => {
  const { app, base } = await open({ demo: true });
  try {
    const origin = 'capacitor://localhost', post = (p, body, token) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Fairway-App': '1', origin, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ c: 'bandon', ...body }) });
    const pre = await fetch(`${base}/api/join`, { method: 'OPTIONS', headers: { origin } });
    assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), origin);
    assert.equal((await fetch(`${base}/api/courses`, { headers: { origin: 'https://evil.example' } })).headers.get('access-control-allow-origin'), null);
    assert.equal((await fetch(`${base}/api/staff/login`, { method: 'OPTIONS', headers: { origin } })).headers.get('access-control-allow-origin'), null, 'staff actions are not open to the apps');
    const g = (await app.club('bandon')).day.groups.at(-1), joined = await post('/api/join', { key: 'DEMO', group: g.id });
    assert.equal(joined.headers.get('set-cookie'), null);
    const { token } = await joined.json(), hole = g.checks.at(-1).hole + 1, before = g.checks.at(-1).at;
    assert.equal((await post('/api/check', { hole, ago: 5 }, token)).status, 200);
    const gap = (await app.club('bandon')).now() - g.checks.at(-1).at;
    assert.ok(gap >= 95_000 && gap < 130_000, `recorded ${gap} ms of demo time ago`); assert.ok(g.checks.at(-1).at > before);
    assert.equal((await post('/api/check', { hole: hole + 1 }, 'x'.repeat(24))).status, 401);
  } finally { app.stop(); }
});

test('the public site, and the contact form', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-')), { app, base, call } = await open({ staffCode: 'x', dataDir });
  try {
    for (const p of ['/', '/courses', '/golfers', '/get-app', '/demo', '/privacy', '/play', '/manage']) {
      const page = await (await fetch(base + p)).text(); assert.ok(!page.includes('{{'), p);
      for (const [, link] of page.matchAll(/(?:href|src)="(\/[^"#]*)/g)) assert.equal((await fetch(base + link)).status, 200, `${p} links to ${link}`);
      for (const [, to, id] of page.matchAll(/href="(\/[^"#]*)#([^"]+)"/g)) assert.ok((await (await fetch(base + to)).text()).includes(`id="${id}"`), `${to}#${id}`);
    }
    assert.equal((await call('/api/contact', { email: 'nope' })).status, 400);
    assert.equal((await call('/api/contact', { email: 'pro@club.com', course: 'Test GC' })).status, 200);
    await call('/api/contact', { email: 'bot@spam.com', website: 'x' });
    const saved = fs.readFileSync(path.join(dataDir, 'contacts.jsonl'), 'utf8');
    assert.ok(saved.includes('pro@club.com') && !saved.includes('spam'));
    assert.equal((await fetch(`${base}/data/contacts.jsonl`)).status, 404);
  } finally { app.stop(); }
});

test('bad requests get a clear answer', async () => {
  const { app, base, call } = await open({ demo: true });
  try {
    assert.equal((await call('/api/sheet', { c: '__proto__', key: 'x' })).status, 404);
    assert.equal((await call('/api/constructor', { c: 'bandon' })).status, 404);
    assert.equal((await fetch(`${base}/api/join`)).status, 405);
    assert.equal((await fetch(`${base}/api/join`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
    assert.equal((await fetch(`${base}/api/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' })).status, 400);
    for (const p of ['/../server.mjs', '/%2e%2e/server.mjs', '/shared/..%2fserver.mjs', '/data/bandon.json', '/package.json']) assert.equal((await fetch(base + p)).status, 404, p);
    for (const p of ['/', '/manage', '/app.css', '/golfer.mjs', '/maps/pebble.json']) assert.equal((await fetch(base + p)).status, 200, p);
    for (let i = 0; i < 10; i++) await call('/api/staff/login', { code: 'guess' });
    assert.equal((await call('/api/staff/login', { code: 'demo' })).status, 429, 'guessing the staff code is slowed down');
  } finally { app.stop(); }
});

test('tee times use the course clock, in winter and summer', () => {
  for (const [date, tz] of [['2026-01-15', 'America/Los_Angeles'], ['2026-07-15', 'America/Los_Angeles'], ['2026-03-08', 'America/New_York']]) { const t = atLocal(date, 8 * 60 + 10, tz); assert.equal(localTime(t, tz), '8:10'); assert.equal(localDate(t, tz), date); }
});

test('each job has its own log in, for its own course, and earlier days can be compared', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-')), old = { date: '2026-06-01', key: 'K', size: 18, groups: [{ id: 1, tee: 1e12, size: 4, checks: Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, at: 1e12 + i * 14 * 60000 })), finished: 1e12 + 252 * 60000 }], messages: [], reports: [], handled: {}, log: [], nextId: 2 };
  fs.writeFileSync(path.join(dataDir, 'pine-ridge-2026-06-01.json'), JSON.stringify(old));
  const app = createApp({ staffCode: 'owner', staffCodes: 'pine-ridge:kitchen:soup,pine-ridge:manager:boss', dataDir, secure: false, log: () => {} }); await new Promise(r => app.server.listen(0, r)); const base = `http://localhost:${app.server.address().port}`;
  const post = (u, b, cookie = '') => fetch(base + u, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(b) }), enter = async code => { const r = await post('/api/staff/login', { code }); return { out: await r.json(), status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
  const cook = await enter('soup'), boss = await enter('boss'); assert.deepEqual(cook.out, { course: 'pine-ridge', role: 'kitchen' }); assert.equal((await enter('nope')).status, 401);
  assert.equal((await post('/api/staff/food', { c: 'pine-ridge', on: true, menu: ['Soup'] }, cook.cookie)).status, 200); assert.equal((await post('/api/staff/newkey', { c: 'pine-ridge' }, cook.cookie)).status, 403); assert.equal((await post('/api/staff/food', { c: 'bandon', on: true, menu: ['Soup'] }, cook.cookie)).status, 403);
  const days = (await (await post('/api/staff/history', { c: 'pine-ridge' }, boss.cookie)).json()).days; assert.deepEqual([days.length, days[0].round, days[0].players], [1, 252, 4]);
  app.stop(); fs.rmSync(dataDir, { recursive: true });
});

test('two groups at a course with no tee sheet see each other, and so does someone who is only looking', async () => {
  const { app, base, call, live } = await open({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'ff-')) });
  try {
    const a = (await call('/api/start', { c: 'pine-ridge', size: 2, start: 1, holes: 18 })).cookie, b = (await call('/api/start', { c: 'pine-ridge', size: 4, start: 1, holes: 18 })).cookie;
    for (const who of [a, b]) assert.equal((await call('/api/check', { c: 'pine-ridge', hole: 1, by: 'gps' }, who)).status, 200); // their phones found them on the first tee
    assert.equal((await call('/api/badge', { c: 'pine-ridge', t: 'mp', hue: 4 }, a)).status, 200); assert.equal((await call('/api/badge', { c: 'pine-ridge', t: 'no' })).status, 401);
    const seen = (await live('c=pine-ridge', b)).others; assert.equal(seen.length, 1); assert.deepEqual(seen[0].badge, { t: 'MP', c: 4 });
    const now = await (await fetch(`${base}/api/now?c=pine-ridge`)).json(); assert.deepEqual([now.groups, now.players], [2, 6]); assert.ok(!JSON.stringify(now).includes('tee"'));
  } finally { app.server.close(); app.server.closeAllConnections?.(); }
});
