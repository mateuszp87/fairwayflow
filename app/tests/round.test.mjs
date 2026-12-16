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
