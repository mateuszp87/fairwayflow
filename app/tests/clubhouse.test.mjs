// Ringing the course, food from the hole to the grill, and the notes golfers send us.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tidyPhone, dial, findPhone } from '../shared/phone.mjs';
import * as E from '../shared/engine.mjs';
import { createApp } from '../server.mjs';

test('a phone number is tidied, and anything that is not one is nothing', () => {
  for (const v of ['+15417479811', '541.747.9811', '(541) 747-9811', '1 541 747 9811']) assert.equal(tidyPhone(v), '(541) 747-9811');
  for (const v of ['', null, '747-9811', '999-999-9999', '000 000 0000', '+44 20 7946 0958', 'ask inside']) assert.equal(tidyPhone(v), null);
  assert.equal(dial('(541) 747-9811'), 'tel:+15417479811'); assert.equal(dial(tidyPhone('541 747 9811 x12')), 'tel:+15417479811,12');
});
test('the number has to belong to the same course, not a neighbour or a namesake', async () => {
  const map = { name: 'Pine Ridge Golf Club', w: 0, h: 0, origin: { lat: 44.12, lon: -122.92, mx: 1, my: 1, pad: 0 } }, at = (name, phone, d = 0) => ({ name, phone, latitude: 44.12 + d, longitude: -122.92 }), ask = list => findPhone(map, { get: async () => ({ ok: true, json: async () => ({ courses: list }) }) });
  assert.equal(await ask([at('River Bend Golf Course', '541 555 0111'), at('Pine Ridge Golf Course', '541 555 0122', 0.01)]), '(541) 555-0122');
  assert.equal(await ask([at('Oak Ridge Golf Course', '541 555 0111'), at('Pine Ridge Golf Course', '541 555 0122', 0.06)]), null);
});
test('a course sets its own numbers, and golfers are nudged to call when there is no ordering', () => {
  const s = E.newSettings(); assert.throws(() => E.setPhones(s, '', '555'), /kitchen number/); E.setPhones(s, '', '541-555-0143'); assert.deepEqual(s.phones, { shop: null, kitchen: '(541) 555-0143' });
  const course = E.makeCourse({ id: 'x', name: 'X', target: 250, holes: Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, par: 4 })) }), T0 = Date.UTC(2026, 5, 1, 15), day = E.newDay('2026-06-01', 'K'); E.setTeeSheet(day, [{ tee: T0, size: 4 }]); const g = day.groups[0]; g.joined = true;
  for (let h = 1; h <= 8; h++) { const at = T0 + (h - 1) * 14 * E.MIN; E.checkIn(day, g.id, h, at); E.watch(course, day, at, s); }
  const p = g.pings.find(p => p.kind === 'food'); assert.match(p.text, /Call the kitchen/); assert.equal(E.playerView(course, day, g.id, T0 + 99 * E.MIN, s).phones.kitchen, '(541) 555-0143');
});
test('the kitchen can say it has an order, and then it cannot be changed', () => {
  const s = E.newSettings(); E.setFood(s, true, ['Hot dog']); const day = E.newDay('2026-06-01', 'K'); E.setTeeSheet(day, [{ tee: 1e12, size: 4 }]); const id = day.groups[0].id;
  E.order(day, s, id, [{ name: 'Hot dog', n: 1 }], 1e12, 9); E.order(day, s, id, [{ name: 'Hot dog', n: 2 }], 1e12, 9); E.orderState(day, day.orders[0].id, 'seen'); assert.equal(day.orders[0].items[0].n, 2); assert.throws(() => E.order(day, s, id, [{ name: 'Hot dog', n: 3 }], 1e12, 9), /already started/);
});
test('map fixes need no email, and only the owner can read what people send', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-')), app = createApp({ staffCode: 'owner-code', staffCodes: 'pine-ridge:manager:shopcode', dataDir: dir, secure: false, log() {} }); await new Promise(r => app.server.listen(0, r)); const base = `http://localhost:${app.server.address().port}`;
  const post = (p, b, cookie) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(b) }), login = async code => (await post('/api/staff/login', { code })).headers.get('set-cookie').split(';')[0];
  try {
    assert.equal((await post('/api/contact', { kind: 'map', course: 'X', note: '' })).status, 400); assert.equal((await post('/api/contact', { kind: 'map', course: 'X', note: 'Hole 4 is 380' })).status, 200); assert.equal((await post('/api/contact', { kind: 'course', course: 'X' })).status, 400);
    assert.equal((await fetch(`${base}/api/staff/inbox`)).status, 401); assert.equal((await fetch(`${base}/api/staff/inbox`, { headers: { cookie: await login('shopcode') } })).status, 403);
    const { list } = await (await fetch(`${base}/api/staff/inbox`, { headers: { cookie: await login('owner-code') } })).json(); assert.equal(list.length, 1); assert.equal(list[0].note, 'Hole 4 is 380');
  } finally { await app.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});
