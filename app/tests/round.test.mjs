import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { courseFromOsm, searchCourses, loadCourse } from '../shared/osm.mjs';
import { readTimes } from '../public/manage.mjs';
import * as R from '../public/round.mjs';

const map = JSON.parse(fs.readFileSync(new URL('../public/maps/pine-ridge.json', import.meta.url)));

// A tiny made-up club: nine straight holes side by side, drawn the way OpenStreetMap does it.
const club = (holes, name = () => ({})) => { let id = 1; const out = [], way = (pts, tags, closed) => { const nodes = pts.map(([x, y]) => { out.push({ type: 'node', id: ++id, lat: 44 + y / 111320, lon: -123 + x / 80000 }); return id; }); if (closed) nodes.push(nodes[0]); out.push({ type: 'way', id: ++id, nodes, tags }); }; const box = (x, y, r) => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]];
  for (let i = 0; i < holes; i++) { const x = i * 120, up = i % 2 === 0, tee = up ? 0 : 330, green = up ? 330 : 0; way([[x, tee], [x, green]], { golf: 'hole', ref: String((i % 18) + 1), par: '4', ...name(i) }); way(box(x, green, 12), { golf: 'green' }, true); way(box(x, tee, 4), { golf: 'tee' }, true); way(box(x + 25, 200, 6), { golf: 'bunker' }, true); } return out; };

test('a course from the open map gets holes, greens and yardages', () => {
  const m = courseFromOsm(club(9), { id: 'w1', name: 'Test' });
  assert.equal(m.holes.length, 9); assert.ok(m.holes.every(h => h.par === 4 && h.green)); assert.ok(m.tees[0].yards.every(y => Math.abs(y - 361) < 3), String(m.tees[0].yards));
  assert.equal(m.areas.filter(a => a.k === 'sand').length, 9); assert.equal(courseFromOsm(club(5), { id: 'w2', name: 'Short' }), null, 'too few holes to play');
});
test('a club with two courses keeps them apart', () => {
  const m = courseFromOsm(club(36, i => ({ 'golf:course:name': i < 18 ? 'North' : 'South' })), { id: 'w3', name: 'Big' }), south = courseFromOsm(club(36, i => ({ 'golf:course:name': i < 18 ? 'North' : 'South' })), { id: 'w3', name: 'Big', which: 1 });
  assert.equal(m.holes.length, 18); assert.deepEqual(m.rounds, ['North', 'South']); assert.equal(south.which, 1);
});
test('course search uses the other service when the first one is down, and says when there is no map', async () => {
  const get = async u => { if (/photon/.test(u)) throw new Error('down'); if (/nominatim/.test(u)) return { ok: true, json: async () => [{ type: 'golf_course', name: 'Spare Links', osm_type: 'way', osm_id: 9, lat: '44', lon: '-123', boundingbox: ['44', '44.01', '-123', '-122.99'], address: { town: 'Here', state: 'Oregon' } }] }; return { ok: true, json: async () => ({ elements: club(3) }) }; };
  const [c] = await searchCourses('spare', { get }); assert.deepEqual([c.name, c.region], ['Spare Links', 'Here, Oregon']); await assert.rejects(loadCourse(c, { get }), /none/);
});
test('distances, hazards and clubs make sense on a real layout', () => {
  const h = map.holes[0], tee = h.path[0], to = R.toGreen(h, tee); assert.ok(to.front < to.middle && to.middle < to.back && to.back - to.front < 50);
  const list = R.hazards(map, h, tee); assert.ok(list.length && list.every((x, i) => x.clear >= x.reach && (!i || x.reach >= list[i - 1].reach)));
  assert.equal(R.clubFor(150), '7 iron'); assert.equal(R.clubFor(10), null); assert.ok(R.aim(h, tee)); assert.equal(R.aim(map.holes[3], map.holes[3].path[0]), null, 'no target on a par 3');
});
test('the card adds up, and skins carry over on ties', () => {
  const r = { ...R.newRound(map, { start: 10, plan: 9, players: ['You', 'Sam'] }) }; assert.deepEqual(R.seqOf(r), [10, 11, 12, 13, 14, 15, 16, 17, 18]);
  r.scores = { 10: { strokes: [3, 3], putts: 2 }, 11: { strokes: [4, 6], putts: 1, fairway: 'hit' }, 12: { strokes: [5, 4], putts: 2, fairway: 'left' } };
  assert.deepEqual(R.totals(map, r), { holes: 3, strokes: 12, par: 12, to: 0 }); assert.deepEqual(R.skins(map, r), { won: [2, 1], carry: 0 });
  const s = R.stats(map, r); assert.deepEqual([s.putts, s.fairways, s.greens], [5, [1, 2], [2, 3]]);
});
test('tee sheets are read from pasted lists and booking files', () => {
  assert.deepEqual(readTimes('Time,Players\n7:30 AM,4\n1:10 PM,2\n8:10 4 hole 10\n8:20 3 9 holes'), [{ minutes: 450, size: 4 }, { minutes: 790, size: 2 }, { minutes: 490, size: 4, start: 10 }, { minutes: 500, size: 3, holes: 9 }]);
  assert.ok(readTimes('8:10 4\nlunch')[1].line);
});
test('measured shots teach the app a club only after three, and a bad one does not skew it', () => {
  const kept = globalThis.localStorage, box = new Map(); globalThis.localStorage = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k) };
  try {
    assert.equal(R.addShot('7 iron', 4), null, 'too short to be a shot'); assert.equal(R.addShot(null, 150), null);
    R.addShot('7 iron', 150); assert.equal(R.addShot('7 iron', 40).n, 2); assert.deepEqual(R.learned(), []); assert.deepEqual(R.addShot('7 iron', 146), { n: 3, middle: 146 }); assert.deepEqual(R.learned(), [{ name: '7 iron', n: 3, yards: 146 }]);
  } finally { if (kept) globalThis.localStorage = kept; else delete globalThis.localStorage; }
});
test('the handicap estimate needs three full rounds and follows the published table', () => {
  const g = (...x) => x.map(gap => ({ gap })); assert.equal(R.index(g(15, 12)), null); assert.equal(R.index(g(15, null, 12, undefined)), null, 'rounds with no rating do not count');
  assert.equal(R.index(g(15, 12, 18)).value, '10.0', 'lowest one, less two'); assert.equal(R.index(g(15, 12, 18, 20, 14)).value, '12.0'); assert.equal(R.index(g(13.1, 17.4, 15.2, 20.3, 16.8, 22.1)).value, '13.2', 'lowest two of six, less one');
  assert.equal(R.index(Array.from({ length: 25 }, (_, i) => ({ gap: i + 1 }))).value, '4.5', 'best eight of the last twenty'); assert.equal(R.index(g(-1, 0, 3)).value, '+3.0');
});
test('a round is compared with the rating of its tees, and one awful hole is capped', () => {
  const m = { ...map, tees: [{ name: 'Blue', yards: map.tees[0].yards, men: [72, 113] }] }, par = h => R.parOf(m, h), v = { ...R.newRound(m, { tee: 'Blue' }) };
  const full = extra => ({ ...v, scores: Object.fromEntries(R.seqOf(v).map((h, i) => [h, { strokes: [par(h) + (i ? 0 : extra)] }])) }), total = R.seqOf(v).reduce((n, h) => n + par(h), 0);
  assert.equal(R.seqOf(v).length, 18); assert.equal(R.gap(m, full(0)), total - 72); assert.equal(R.gap(m, full(12)), total - 72 + 5); const short = full(0); delete short.scores[R.seqOf(v)[4]]; assert.equal(R.gap(m, short), null); assert.equal(R.gap({ ...m, tees: [{ name: 'Blue' }] }, full(0)), null, 'no rating, no estimate');
});
test('my game says which side you miss only when there is enough to go on', () => {
  const r = { holes: 18, strokes: 90, par: 72, putts: 34, puttHoles: 17, fairways: [7, 14], greens: [6, 18], greenMiss: { left: 1, right: 2, short: 8, long: 1 } }, s = R.season([r]);
  assert.deepEqual([s.average, s.best, s.putts, s.fairways, s.greens], [90, 90, 36, 50, 33]); assert.deepEqual(s.miss, { what: 'greens', side: 'short', n: 8, of: 12 });
  assert.equal(R.season([{ ...r, greenMiss: { short: 2 } }]).miss, null); assert.equal(R.season([{ ...r, holes: 9, strokes: 45 }]).average, null);
});
test('holes that say which course they are on keep the courses apart, and golfers can pick one', () => {
  const els = club(36, i => ({ name: `${i < 18 ? 'North Dunes' : 'South Dunes'} Hole ${(i % 18) + 1}` })), first = courseFromOsm(els, { id: 'w4', name: 'South Dunes Golf Club' }), other = courseFromOsm(els, { id: 'w4_0', name: 'Windy Resort', which: 0 });
  assert.deepEqual(first.rounds, ['North Dunes', 'South Dunes']); assert.equal(first.which, 1, 'the one with the same name opens first'); assert.equal(first.name, 'South Dunes Golf Club'); assert.equal(other.name, 'Windy Resort, North Dunes');
  assert.equal(courseFromOsm(club(18, i => ({ name: `Oak Hole ${i + 1}` })), { id: 'w5', name: 'X' }).holes.length, 18); assert.equal(courseFromOsm(club(18, i => ({ name: `Tree${'abcdefghijklmnopqrs'[i]} Hole ${i + 1}` })), { id: 'w6', name: 'X' }).holes.length, 18, 'a name for every hole is not a course name');
});
test('a course that is only a dot opens the round with its name, and never a neighbour', async () => {
  const els = club(36, i => ({ ref: `${i < 18 ? 'Black' : 'Red'} - ${(i % 18) + 1}` })), dot = name => ({ id: 'n1', name, bounds: { s: 44, n: 44.0001, w: -123.0001, e: -123 } }); let asked = 0;
  const get = async u => { asked++; const [w, , e] = /bbox=([^&]+)/.exec(u)?.[1].split(',').map(Number) || []; return e - w > 0.02 ? { ok: false, status: 400 } : { ok: true, json: async () => ({ elements: els }) }; };
  const m = await loadCourse(dot('Bigtown Red'), { get }); assert.equal(m.rounds[m.which], 'Red'); assert.equal(m.holes.length, 18); assert.equal(asked, 5, 'too much at once, so it asked in quarters');
  await assert.rejects(loadCourse(dot('Faraway Links'), { get }), /none/);
});
test('at a resort where holes are written "7 - #2", the seventh hole goes to course two', () => {
  const els = club(36, i => ({ ref: `${(i % 18) + 1} - #${i < 18 ? 4 : 2}` })), m = courseFromOsm(els, { id: 'w7', name: 'Pinetown No. 2' });
  assert.deepEqual(m.rounds, ['No. 4', 'No. 2']); assert.equal(m.which, 1); assert.equal(m.holes.length, 18);
});

test('games: points, match play and the tees that suit a drive', async () => {
  const { timing } = await import('../public/pace.mjs'), r = R.newRound(map, { players: ['You', 'Sam'] }); r.scores = { 1: { strokes: [4, 5] }, 2: { strokes: [5, 5] }, 3: { strokes: [6, 4] } };
  const want = h => Math.max(0, 2 + map.holes[h - 1].par - r.scores[h].strokes[0]); assert.equal(R.points(map, r), want(1) + want(2) + want(3)); assert.deepEqual({ up: R.match(map, r).up, left: R.match(map, r).left }, { up: 0, left: 15 });
  // Alone, the phone keeps time: what each hole took, when the rest come up, and a finish that matches the last one.
  const now = 1e12, M = 60000, seq = [...Array(18)].map((_, i) => i + 1), solo = { ...R.newRound(map, {}), began: now - 60 * M, hole: 4, marks: { 1: now - 60 * M, 2: now - 45 * M, 3: now - 25 * M, 4: now - 6 * M } }, T = timing({ map, r: solo, me: null, view: null, seq, now });
  assert.deepEqual([T.took.get(1), T.took.get(2), T.took.get(3), T.here, T.played], [15, 20, 19, 6, 60]); assert.equal([...T.rest.keys()].length, 14); assert.ok(T.behind > 5); assert.ok(T.finish > T.rest.get(18).at && T.finish - now > 180 * M); assert.equal(T.wait, null); assert.deepEqual(T.clear, []);
  // Joined to a course, the waits and the open holes come from there.
  const view = { holes: seq.map(h => ({ hole: h, busy: h === 7 ? 2 : 0, wait: 0, target: 14 })), rest: [{ hole: 5, at: now + 8 * M, wait: 0 }, { hole: 6, at: now + 22 * M, wait: 0 }, { hole: 7, at: now + 36 * M, wait: 8 }] }, me = { order: seq, hole: 4, here: 6, elapsed: 60, behind: 1, finish: [now + 190 * M, now + 210 * M], took: [{ hole: 1, min: 15 }] }, L = timing({ map, r: null, me, view, seq, now });
  assert.deepEqual([L.wait.hole, L.wait.wait, L.clear, L.want(4), L.finish], [7, 8, [5, 6], 14, now + 200 * M]);
});

test('a hole can take as many strokes as it took', async () => {
  const r = R.newRound(map, {}); r.scores = { 1: { strokes: [23] } }; assert.equal(R.totals(map, r).strokes, 23); assert.equal(R.nameOf(23, 4), '19 over');
  const src = (await import('node:fs')).readFileSync(new URL('../public/card.mjs', import.meta.url), 'utf8'); assert.doesNotMatch(src, /Math\.min\((9|15),/);
});

test('walking past the forward tees does not move where the drive started', () => {
  let at; for (const y of [-12, -2, 1, 14, 40, 60, 210]) at = R.teedFrom(at, [0, y], [0, 0]); assert.deepEqual(at, [0, 1]);
  assert.equal(R.teedFrom(undefined, [0, 40], [0, 0]), undefined);
});

test('restrooms and drinking water on the map come with the course', () => {
  const els = club(9); els.push({ type: 'node', id: 9001, lat: 44 + 100 / 111320, lon: -123 + 60 / 80000, tags: { amenity: 'toilets' } }, { type: 'node', id: 9002, lat: 44 + 200 / 111320, lon: -123 + 300 / 80000, tags: { amenity: 'drinking_water' } }, { type: 'node', id: 9003, lat: 45, lon: -120, tags: { amenity: 'toilets' } });
  const m = courseFromOsm(els, { id: 'w9', name: 'Test' });
  assert.deepEqual(m.spots.map(s => s.k).sort(), ['restroom', 'water'], 'the far-away one is left out');
  assert.equal(courseFromOsm(club(9), { id: 'w10', name: 'Test' }).spots, undefined);
});

test('club phone, website, hours and access come from the course outline, checked', async () => {
  const { clubInfo } = await import('../shared/osm.mjs');
  const els = [{ type: 'node', id: 1, lat: 0, lon: 0 }, { type: 'node', id: 2, lat: 0, lon: 1 }, { type: 'node', id: 3, lat: 1, lon: 1 }, { type: 'node', id: 4, lat: 1, lon: 0 },
    { type: 'way', id: 9, nodes: [1, 2, 3, 4, 1], tags: { leisure: 'golf_course', name: 'Oak Hills', phone: '+1 541-555-0100', website: 'oakhills.example.com', opening_hours: 'Mo-Su 07:00-19:00', access: 'yes' } }];
  assert.deepEqual(clubInfo(els, 'Oak Hills', [0.5, 0.5]), { phone: '+1 541-555-0100', web: 'https://oakhills.example.com', hours: 'Mo-Su 07:00-19:00', oh: 'Mo-Su 07:00-19:00', who: 'public' });
  els[4].tags.opening_hours = 'Mo 10:00-19:00; Tu-Su 07:00-19:00'; assert.equal(clubInfo(els, 'Oak Hills', [0.5, 0.5]).oh, 'Mo 10:00-19:00; Tu-Su 07:00-19:00', 'every rule is kept');
  els[4].tags.phone = 'call the shop'; els[4].tags.website = 'javascript:alert(1)'; assert.equal(clubInfo(els, 'Oak Hills', [0.5, 0.5]).phone, undefined, 'not a number'); assert.equal(clubInfo(els, 'Oak Hills', [0.5, 0.5]).web, undefined, 'not a web address');
});
