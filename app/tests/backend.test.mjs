import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createBackend, handId } from '../backend/backend.mjs'; import { cleanMap } from '../backend/clean-map.mjs'; import { folderStore } from '../server.mjs'; import { findAnywhere } from '../backend/find-map.mjs';
const pine = JSON.parse(fs.readFileSync(new URL('../public/maps/pine-ridge.json', import.meta.url))), MIN = 60000;
const memory = () => { const m = new Map(); return { m, get: async k => (m.has(k) ? JSON.parse(m.get(k)) : null), put: async (k, v) => { m.set(k, JSON.stringify(v)); }, list: async p => [...m.keys()].filter(k => k.startsWith(p)), append: async (k, v) => { m.set(`${k}/${m.size}`, JSON.stringify(v)); } }; };
const make = (store, o = {}) => createBackend({ store, inside: ['pine-ridge'], staffCode: 'owner-code', secret: 'k'.repeat(32), secure: false, log: e => { throw e; }, findMap: async id => { if (id === 'pine-ridge') return pine; if (id === 'w404') throw new Error('none'); if (id === 'w500') throw new Error('offline'); return { ...pine, id, name: 'Some Course' }; }, ...o });
const phone = back => { let jar = {}; const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const post = async (action, body, headers = {}) => { const r = await back.handle(new Request(`http://ff.test/api/${action}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookie(), ...headers }, body: JSON.stringify(body) }), '1.1.1.1'); for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split(/=(.*)/s); jar[k] = v; } return { status: r.status, ...(await r.json()) }; };
  const live = async (c, as = '') => { const r = await back.handle(new Request(`http://ff.test/api/live?c=${c}&as=${as}`, { headers: { cookie: cookie() } }), '1.1.1.1'); if (r.status !== 200) return { status: r.status }; const rd = r.body.getReader(), { value } = await rd.read(); await rd.cancel(); return JSON.parse(new TextDecoder().decode(value).slice(6)); };
  return { post, live, jar: () => jar, wear: j => { jar = j; } }; };

test('two friends and a stranger play a course nobody set up, and the course screen sees all of them', async () => {
  const store = memory(), back = make(store), a = phone(back), b = phone(back), c = phone(back), staff = phone(back);
  assert.equal((await a.post('start', { c: 'w77', size: 2 })).status, 404, 'a course has to be opened first');
  assert.equal((await a.post('open', { c: 'w77', tz: 'America/New_York' })).c, 'w77');
  assert.equal((await a.post('start', { c: 'w77', size: 2 })).status, 200); assert.equal((await a.post('check', { c: 'w77', hole: 1, by: 'gps' })).status, 200);
  const mine = await a.live('w77'); assert.equal(mine.role, 'player'); assert.equal(mine.tz, 'America/New_York'); assert.match(mine.invite, /^[A-Z2-9]{6}$/);
  assert.equal((await b.post('mate', { c: 'w77', code: 'WRONG1' })).status, 403); assert.equal((await b.post('mate', { c: 'w77', code: mine.invite.toLowerCase() })).status, 200);
  await a.post('card', { c: 'w77', name: 'Mateusz', scores: { 1: 4 } }); await b.post('card', { c: 'w77', name: 'Kai <b>', scores: { 1: 5, 99: 3, 2: 'x' } });
  const both = await b.live('w77'); assert.deepEqual(both.cards.map(x => [x.name, x.scores, x.mine]).sort((x, y) => y[0].localeCompare(x[0])), [['Mateusz', { 1: 4 }, false], ['Kai b', { 1: 5 }, true]]); // they can join in the same instant, so the order is not promised assert.equal(both.me.id, mine.me.id);
  // A phone can score friends with no phone; the group sees them, and once that friend joins with their own phone the copy goes.
  await a.post('card', { c: 'w77', name: 'Mateusz', hi: 8.4, scores: { 1: 4 }, extras: [{ name: 'Dad', scores: { 1: 6 }, hi: 'x' }, { name: 'kai b', scores: { 1: 7 } }] });
  const seen = await b.live('w77'); assert.deepEqual(seen.cards.filter(x => !x.mine).map(x => [x.name, x.scores, x.hi, x.by || null]), [['Mateusz', { 1: 4 }, 8.4, null], ['Dad', { 1: 6 }, null, 'Mateusz']], 'Kai is not shown twice');
  assert.equal((await a.post('card', { c: 'w77', name: 'Mateusz', hi: null, scores: { 1: 4 } })).status, 200); assert.equal((await b.live('w77')).cards.find(x => x.name === 'Mateusz').hi, null, 'no handicap is not a handicap of 0');
  // Kai heads in early: only his card ends, Mateusz's round goes on.
  assert.equal((await b.post('stop', { c: 'w77' })).left, true); assert.notEqual((await a.live('w77')).me.status, 'done');
  await c.post('start', { c: 'w77', size: 1 }); await c.post('check', { c: 'w77', hole: 1, by: 'gps' }); const other = await c.live('w77'); assert.equal(other.others.length, 1); assert.ok(!JSON.stringify(other).includes('Mateusz'), 'names stay in the group');
  await staff.post('staff/login', { code: 'owner-code' }); const desk = await staff.live('w77', 'staff'); assert.equal(desk.groups.length, 2); assert.ok(!JSON.stringify(desk).includes('Mateusz') && !JSON.stringify(desk).includes(mine.invite), 'staff see groups, not names or invite codes');
  await back.close();
});
test('a round that was opened but never started does not worry staff, and clears itself', async () => {
  const back = make(memory()), a = phone(back), staff = phone(back); await a.post('start', { c: 'pine-ridge', size: 4 }); const club = await back.club('pine-ridge'), g = club.day.groups[0]; await staff.post('staff/login', { code: 'owner-code' });
  const b = phone(back); await b.post('start', { c: 'pine-ridge', size: 2 }); await b.post('check', { c: 'pine-ridge', hole: 1 }); { club.seen = null; const v = club.view('staff'); assert.equal(v.todo.length, 0, 'a group that went first is not stuck behind them'); assert.equal((await b.live('pine-ridge')).ahead, null); } await b.post('stop', { c: 'pine-ridge' });
  const real = Date.now; try { Date.now = () => real() + 40 * MIN; club.seen = null; const v = club.view('staff'); assert.equal(v.todo.length, 0); assert.equal(v.onCourse, 0); Date.now = () => real() + 61 * MIN; club.seen = null; club.view('staff'); assert.deepEqual(club.day.groups.map(x => !!x.checks.length), [true]); } finally { Date.now = real; } assert.ok(g); await back.close();
});
test('once a course posts tee times, joining needs the day’s code', async () => {
  const back = make(memory()), a = phone(back), staff = phone(back); await staff.post('staff/login', { code: 'owner-code' }); await staff.post('staff/teesheet', { c: 'pine-ridge', rows: [{ minutes: 600, size: 4 }] });
  assert.equal((await a.live('pine-ridge')).posted, true); assert.equal((await a.post('start', { c: 'pine-ridge', size: 2 })).status, 403); await back.close();
});
test('a restart keeps the round, and everyone stays signed in', async () => {
  const store = memory(), first = make(store), a = phone(first); await a.post('open', { c: 'w5' }); await a.post('start', { c: 'w5', size: 1 }); await a.post('check', { c: 'w5', hole: 1 }); await first.close();
  const second = make(store), again = phone(second); again.wear(a.jar()); const v = await again.live('w5'); assert.equal(v.role, 'player'); assert.equal(v.me.lastHole, 1); await second.close();
});
test('a pass only opens its own group, course and day, and cannot be made up', async () => {
  const back = make(memory()), a = phone(back), b = phone(back); await a.post('open', { c: 'w1' }); await a.post('open', { c: 'w2' }); await a.post('start', { c: 'w1', size: 1 }); const pass = a.jar().ff_w1;
  b.wear({ ff_w2: pass }); assert.equal((await b.post('check', { c: 'w2', hole: 1 })).status, 401); b.wear({ ff_w1: pass.replace('~1~', '~2~') }); assert.equal((await b.post('check', { c: 'w1', hole: 1 })).status, 401); b.wear({ ff_staff: `s~~~${Date.now() + 1e9}.${'a'.repeat(32)}` }); assert.equal((await b.live('w1', 'staff')).status, 401);
  const other = phone(make(memory(), { secret: 'z'.repeat(32) })); other.wear({ ff_staff: pass }); assert.equal((await other.live('pine-ridge', 'staff')).status, 401); await back.close();
});
test('another website cannot press buttons for somebody who is logged in', async () => {
  const back = make(memory()), staff = phone(back); await staff.post('staff/login', { code: 'owner-code' }); assert.equal((await staff.post('staff/newkey', { c: 'pine-ridge' }, { origin: 'https://evil.example' })).status, 403); assert.equal((await staff.post('staff/newkey', { c: 'pine-ridge' }, { origin: 'http://ff.test' })).status, 200); await back.close();
});
test('a course marked by hand can be shared, and a bad map is turned away', async () => {
  const back = make(memory()), a = phone(back), marked = { ...pine, id: 'w9', mine: true }, r = await a.post('open', { c: 'w9', map: marked }); assert.match(r.c, /^x[0-9a-f]{12}$/); assert.equal(r.c, await handId(cleanMap(marked)));
  const got = await (await back.handle(new Request(`http://ff.test/api/map?c=${r.c}`))).json(); assert.equal(got.holes.length, 18); assert.equal((await a.post('start', { c: r.c, size: 1 })).status, 200);
  for (const bad of [{ ...marked, holes: marked.holes.slice(0, 5) }, { ...marked, origin: { lat: 'x' } }, { ...marked, holes: marked.holes.map(h => ({ ...h, path: [[0, 1e99], [1, 1]] })) }]) assert.equal((await a.post('open', { c: 'w9', map: bad })).status, 400);
  assert.equal((await a.post('open', { c: 'w404' })).status, 404); assert.equal((await a.post('open', { c: 'w500' })).status, 503); assert.equal((await a.post('open', { c: 'w500', map: pine })).status, 200, 'the phone’s copy is used when the map service is down'); assert.equal((await a.post('open', { c: '../etc' })).status, 404); await back.close();
});
// A day later, at an hour when the course has already rolled over. That happens at 3 in the morning, so these passed or failed by the time of day.
const nextDay = (() => { const h = t => +new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' }).format(t), now = Date.now(); return [30, 36, 42].find(k => h(now + k * 3600e3) > 6 && h(now + k * 3600e3) < 21) * 3600e3; })();
test('yesterday is kept for reports without names, codes or places', async () => {
  const store = memory(), back = make(store), a = phone(back); await a.post('start', { c: 'pine-ridge', size: 1 }); await a.post('check', { c: 'pine-ridge', hole: 1 }); await a.post('card', { c: 'pine-ridge', name: 'Mateusz', scores: { 1: 4 } }); await a.post('spot', { c: 'pine-ridge', hole: 1, frac: 0.5 });
  const club = await back.club('pine-ridge'), real = Date.now; try { Date.now = () => real() + nextDay; club.today(); } finally { Date.now = real; } const old = [...store.m].find(([k]) => /^pine-ridge-2/.test(k))[1]; assert.ok(!/Mateusz|"spot|"code|"cards/.test(old)); await back.close();
});
test('names are cleared the next day even if nobody opens the course again', async () => {
  const store = memory(), back = make(store), a = phone(back); await a.post('open', { c: 'w3' }); await a.post('start', { c: 'w3', size: 1 }); await a.post('check', { c: 'w3', hole: 1 }); await a.post('card', { c: 'w3', name: 'Mateusz', scores: { 1: 4 } }); await back.close(); assert.ok(store.m.get('w3').includes('Mateusz'));
  const later = make(store), real = Date.now; try { Date.now = () => real() + nextDay; assert.equal(await later.tidy(), false); } finally { Date.now = real; } assert.ok(![...store.m.values()].some(v => v.includes('Mateusz'))); await later.close();
});
test('a damaged save file is set aside instead of stopping the server', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-')); fs.writeFileSync(path.join(dir, 'pine-ridge.json'), '{"day":'); const was = console.error; console.error = () => {}; try { assert.equal(await folderStore(dir).get('pine-ridge'), null); } finally { console.error = was; } assert.ok(fs.existsSync(path.join(dir, 'pine-ridge.json.bad'))); fs.rmSync(dir, { recursive: true });
});
test('the server looks a course up in the list, not by what the phone says', async () => {
  let asked; const find = findAnywhere(async () => ({ states: ['Oregon'], rows: [['w8', 'Real Name', 'Town', 0, 440000, -1230000, 90, 120, 18]] }), async url => { asked = url; return { ok: true, json: async () => ({ elements: [{ type: 'node', id: 1, lat: 44, lon: -123 }] }) }; });
  await assert.rejects(find('w8', { bounds: { s: 1, n: 1.01, w: 1, e: 1.01 } }), /none/); assert.match(asked, /bbox=-123\.0/); await assert.rejects(find('w999', {}), /none/);
});
test('the list of courses for Cloudflare matches the maps in the app', () => { assert.deepEqual(JSON.parse(fs.readFileSync(new URL('../backend/inside.json', import.meta.url))).sort(), fs.readdirSync(new URL('../public/maps/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort()); });
test('the work behind a busy course stays light', async () => {
  const back = make(memory(), { demo: true, inside: ['pine-ridge'], staffCode: 'demo' }), club = await back.club('pine-ridge'); club.sim.run(club.now()); let t = performance.now(); for (let i = 0; i < 20; i++) { club.seen = null; club.view('staff'); } const each = (performance.now() - t) / 20; assert.ok(each < 60, `${each.toFixed(1)} ms`); console.log(`# a staff screen takes ${each.toFixed(1)} ms`); await back.close();
});

test('course messages have kinds: weather always reaches a phone, the rest can be muted, pace notes are capped, dead push addresses are dropped', async () => {
  const sent = [], back = make(memory(), { pushSend: async (token, m) => { sent.push([token.slice(0, 4), m.title, m.text]); return token.startsWith('dead') ? 'gone' : 'sent'; } });
  const a = phone(back), b = phone(back), staff = phone(back), wait = () => new Promise(r => setTimeout(r, 30));
  await a.post('open', { c: 'w77', tz: 'America/New_York' }); await a.post('start', { c: 'w77', size: 2 }); await a.post('check', { c: 'w77', hole: 1, by: 'gps' });
  const code = (await a.live('w77')).invite; await b.post('mate', { c: 'w77', code });
  assert.equal((await a.post('push', { c: 'w77', token: 'nothex', platform: 'ios' })).status, 400);
  assert.equal((await a.post('push', { c: 'w77', token: 'a'.repeat(64), platform: 'ios', off: ['course-note', 'course-pace'] })).status, 200);
  assert.equal((await b.post('push', { c: 'w77', token: 'dead'.repeat(16), platform: 'ios', off: [] })).status, 200);
  await staff.post('staff/login', { code: 'owner-code' }); const id = (await staff.live('w77', 'staff')).groups[0].id, say = (text, kind) => staff.post('staff/message', { c: 'w77', to: id, text, kind });
  assert.equal((await say('Hi', 'party')).status, 400, 'only the four kinds');
  assert.equal((await say('Cart path only on 7', 'note')).status, 200); await wait();
  assert.deepEqual(sent.filter(x => x[2] === 'Cart path only on 7').map(x => x[0]), ['dead'], 'muted for one golfer, sent to the other');
  assert.equal((await say('Lightning in the area. Head in now.', 'weather')).status, 200); await wait();
  assert.deepEqual(sent.filter(x => x[2].startsWith('Lightning')).map(x => [x[0], x[1]]), [['aaaa', 'Weather and safety']], 'weather ignores mutes, and the dead address was dropped after the last one');
  assert.equal((await say('The hole ahead is clear', 'pace')).status, 200); assert.equal((await say('Still clear ahead', 'pace')).status, 200);
  assert.equal((await say('Third one', 'pace')).status, 400, 'two pace notes a round, then a ranger');
  assert.equal((await staff.post('staff/message', { c: 'w77', to: 'all', text: 'Everyone speed up', kind: 'pace' })).status, 400, 'pace notes go to one group');
  assert.ok(!JSON.stringify(await staff.live('w77', 'staff')).includes('aaaaaaaa'), 'push addresses never reach the course screen');
  await back.close();
});

test('a pilot morning at Pine Ridge: tee sheet in, groups check in with the day code, live spots, a weather alert, and the pilot numbers add up', async t => {
  // It books tee times half an hour back, so it cannot run in the 40 minutes either side of midnight at the course.
  { const l = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })), mm = l.getHours() * 60 + l.getMinutes(); if (mm < 40 || mm > 1390) return t.skip('too close to midnight at the course'); }
  const back = make(memory(), { staffCodes: 'pine-ridge:manager:mgr-pine,other-course:manager:mgr-other' }), C = 'pine-ridge';
  const owner = phone(back), mgr = phone(back), stranger = phone(back), a = phone(back), b = phone(back), c = phone(back), walk = phone(back);
  await owner.post('staff/login', { code: 'owner-code' });
  const local = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })), m = local.getHours() * 60 + local.getMinutes();
  const rows = [-30, -20, -10, 40].map(d => ({ minutes: Math.max(0, Math.min(1439, Math.floor((m + d) / 10) * 10)), size: 4, start: 1, holes: 18 }));
  assert.equal((await owner.post('staff/teesheet', { c: C, rows })).status, 200);
  const desk = await owner.live(C, 'staff'), key = desk.key, [g1, g2] = (await a.post('sheet', { c: C, key })).groups;
  assert.equal((await a.post('join', { c: C, key: 'WRONG1', group: g1.id })).status, 403, 'only with the code from the sign');
  assert.equal((await a.post('join', { c: C, key, group: g1.id })).status, 200); assert.equal((await b.post('join', { c: C, key, group: g2.id })).status, 200);
  assert.equal((await walk.post('start', { c: C, size: 2 })).status, 403, 'a course with a tee sheet does not take walk-ups without it');
  for (const [hole, frac] of [[1, 0.3], [2, 0.6], [3, null]]) { await a.post('check', { c: C, hole, by: 'gps' }); if (frac !== null) await a.post('spot', { c: C, hole, frac, side: 0 }); }
  await b.post('check', { c: C, hole: 1, by: 'golfer' });
  const seen = await c.post('sheet', { c: C, key }); assert.ok(seen.groups.find(g => g.id === g1.id).joined, 'the tee-time list shows who already checked in');
  const mine = await b.live(C); assert.equal(mine.others.find(o => o.tee === g1.tee)?.sure, false, 'b sees a by tee time; a moved to hole 3 with no new spot, so it is shown as estimated, not live'); assert.ok(!JSON.stringify(mine).includes('"name"'));
  assert.equal((await owner.post('staff/message', { c: C, to: 'all', text: 'Lightning nearby. Head in.', kind: 'weather' })).status, 200);
  assert.ok((await a.live(C)).pings.some(p => /^course-weather-/.test(p.kind)), 'the weather alert reached the group');
  assert.equal((await stranger.live(C, 'staff')).status, 401);
  const report = async who => { const r = await back.handle(new Request(`http://ff.test/api/staff/pilot?c=${C}`, { headers: { cookie: Object.entries(who.jar()).map(([k, v]) => `${k}=${v}`).join('; ') } }), '1.1.1.1'); return [r.status, r.status === 200 ? await r.json() : null]; };
  assert.equal((await report(stranger))[0], 401);
  await mgr.post('staff/login', { code: 'mgr-other' }); assert.equal((await report(mgr))[0], 403, 'another course’s manager cannot see these');
  const pine = phone(back); await pine.post('staff/login', { code: 'mgr-pine' }); const [ok, r] = await report(pine); assert.equal(ok, 200);
  assert.equal(r.teeTimes, 4); assert.equal(r.checkedIn, 2); assert.equal(r.withPhoneSpot, 1); assert.equal(r.onMap, 33, 'a had a spot on 2 of 3 holes, b on none'); assert.equal(typeof r.minutesBeforeTee, 'number');
  assert.deepEqual(Object.keys(r).sort(), ['asOf', 'checkedIn', 'date', 'minutesBeforeTee', 'noPhone', 'onMap', 'teeTimes', 'walkUps', 'withPhoneSpot'], 'only counts, nothing personal');
  await back.close();
});
