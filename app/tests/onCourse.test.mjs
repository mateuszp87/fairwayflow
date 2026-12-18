// A group only counts once a phone has put it on the course, and two phones from one group do not make two groups.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as E from '../shared/engine.mjs';
import { createApp } from '../server.mjs';

const course = E.makeCourse({ id: 'x', name: 'X', target: 250, holes: Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, par: 4 })) }), T0 = Date.UTC(2026, 5, 1, 15);
test('groups that started at home are not on the course for anyone else', () => {
  const day = E.newDay('2026-06-01', 'K'); for (let i = 0; i < 30; i++) E.walkOn(day, { tee: T0, size: 4 });
  const real = E.walkOn(day, { tee: T0, size: 4 }); E.here(day, real.id, T0);
  assert.equal(E.outNow(course, day, T0 + 5 * E.MIN).groups, 0, 'nobody has teed off yet');
  E.checkIn(day, real.id, 1, T0 + E.MIN); for (const g of day.groups.slice(0, 30)) E.checkIn(day, g.id, 1, T0 + E.MIN);
  assert.equal(E.outNow(course, day, T0 + 5 * E.MIN).groups, 1, 'only the one a phone saw out there');
  assert.equal(E.publicView(course, day, T0 + 5 * E.MIN).playing, 1);
  const lone = day.groups[0], v = E.playerView(course, day, lone.id, T0 + 5 * E.MIN); assert.equal(v.seen, false); assert.ok(v.me, 'they still get their own round');
  E.spot(day, lone.id, 1, 0.3, T0 + 6 * E.MIN); assert.equal(E.playerView(course, day, lone.id, T0 + 6 * E.MIN).seen, true, 'a position on the hole puts them out there');
  assert.equal(E.outNow(course, day, T0 + 6 * E.MIN + 61 * E.MIN).groups < 31, true); assert.equal(E.counts(lone, T0 + 6 * E.MIN + 61 * E.MIN), false, 'an hour with nothing and they drop out');
  assert.ok(E.staffView(course, day, T0 + 6 * E.MIN).unseen >= 29);
});
test('the server checks the phone is at the course and asks before making a second group', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-')), app = createApp({ staffCode: 'owner-code', dataDir: dir, secure: false, log() {} }); await new Promise(r => app.server.listen(0, r)); const base = `http://localhost:${app.server.address().port}`;
  const map = JSON.parse(fs.readFileSync(new URL('../public/maps/pine-ridge.json', import.meta.url))), o = map.origin, mid = { lat: o.lat - (map.h / 2 - o.pad) / o.my, lon: o.lon + (map.w / 2 - o.pad) / o.mx, acc: 12 };
  const post = (p, b, cookie) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ c: 'pine-ridge', ...b }) }).then(async r => ({ status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }));
  try {
    const home = await post('/api/start', { size: 2, where: { lat: 45.5, lon: -122.6, acc: 10 } }); assert.equal(home.status, 200); assert.equal(home.body.seen, false);
    const a = await post('/api/start', { size: 2, where: mid }); assert.equal(a.body.seen, true);
    const b = await post('/api/start', { size: 2, where: { ...mid, lat: mid.lat + 0.0002 } }); assert.ok(b.body.near?.length === 1, 'a second phone a few steps away is asked');
    const joined = await post('/api/start', { size: 2, where: mid, with: b.body.near[0].id }); assert.equal(joined.body.joined, true);
    const apart = await post('/api/start', { size: 4, where: mid, alone: true }); assert.equal(apart.body.seen, true);
    const now = await (await fetch(`${base}/api/now?c=pine-ridge`)).json(); assert.equal(now.groups, 0, 'nobody has teed off');
  } finally { await app.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});
