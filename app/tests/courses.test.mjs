import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { unpack, pickCourses, searchCourses, coursesNear } from '../shared/courses.mjs';
import { blank, finish } from '../public/draw-maths.mjs';
const all = unpack(JSON.parse(fs.readFileSync(new URL('../public/courses-us.json', import.meta.url)))), names = (t, at) => pickCourses(all, t, at).map(c => c.name);

test('the list has courses in every state', () => { assert.ok(all.length > 11000, String(all.length)); assert.equal(new Set(all.map(c => c.region.split(', ').at(-1))).size >= 50, true); assert.ok(all.every(c => c.name && c.bounds.n > c.bounds.s && c.bounds.e > c.bounds.w)); });
test('typing a name, a town or a slip of the finger finds the course', () => {
  assert.ok(names('torrey pin').some(n => /Torrey Pines/.test(n))); assert.match(names('pebble beach')[0], /Pebble Beach/); assert.ok(names('bethpage').some(n => /Bethpage/i.test(n))); assert.ok(names('springfield oregon').length > 0); assert.match(names('torey pines')[0], /Torrey Pines/); assert.equal(names('zzqqxx').length, 0);
});
test('search is quick enough to run on every letter', () => { const t = performance.now(); for (const q of ['p', 'pe', 'peb', 'pebble', 'san jose', 'country club']) pickCourses(all, q); assert.ok((performance.now() - t) / 6 < 60); });
test('courses near you come from the list, closest first among those with holes drawn', async () => { const r = await coursesNear(37.2638, -122.023, { all }); assert.ok(r.length > 5 && r[0].drawn >= 9 && r[0].miles < 20); });
test('a name that is not in the list goes to the online search', async () => { let asked = 0; await searchCourses('zzqqxx', { all, get: async () => { asked++; return { ok: true, json: async () => ({ features: [] }) }; } }); assert.ok(asked > 0); });
test('marking tees and greens by hand makes a course that can be played', () => {
  const c = { id: 'w1', name: 'Test', region: 'Here', bounds: { s: 44, n: 44.01, w: -123, e: -122.99 } }, base = blank(c), holes = [...Array(9)].map((_, i) => ({ hole: i + 1, par: i % 3 + 3, path: [[100, 100 + i * 90], [100 + 150 + i * 30, 120 + i * 90]] })), map = finish(c, base, holes, []);
  assert.equal(map.holes.length, 9); assert.deepEqual(map.holes.map(h => h.par), holes.map(h => h.par)); const len = p => Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]); map.holes.forEach((h, i) => assert.ok(Math.abs(len(h.path) - len(holes[i].path)) < 1.5, `hole ${i + 1}`)); assert.equal(map.tees.length, 1);
});
