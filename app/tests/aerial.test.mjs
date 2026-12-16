import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { tileAt, tileBox, tilesOver, toLonLat, toPlace, inReach, holeBox, metresPerPixel, quick, survey } from '../shared/aerial.mjs';
const map = JSON.parse(fs.readFileSync(new URL('../public/maps/pine-ridge.json', import.meta.url)));

test('a spot on the course turns into a map address and back', () => {
  for (const p of [[0, 0], [400, 900], [map.w, map.h]]) { const q = toPlace(map, toLonLat(map, p)); assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.01); }
});
test('photo tiles land where the course is, to within a metre', () => {
  for (const h of map.holes) { const p = h.path[0], [x, y] = tileAt(toLonLat(map, p), 17), b = tileBox(map, 17, Math.floor(x), Math.floor(y)); const at = [b[0] + (x % 1) * (b[2] - b[0]), b[1] + (y % 1) * (b[3] - b[1])]; assert.ok(Math.hypot(at[0] - p[0], at[1] - p[1]) < 1, `hole ${h.hole}`); }
});
test('the tiles for a hole cover all of it, and there are not too many', () => {
  for (const h of map.holes) { const box = holeBox(map, h.hole, 70), all = tilesOver(map, box, 17), bs = all.map(t => tileBox(map, ...t)); assert.ok(all.length <= 24, `hole ${h.hole}: ${all.length}`); assert.ok(Math.min(...bs.map(b => b[0])) <= box[0] && Math.max(...bs.map(b => b[2])) >= box[2] && Math.min(...bs.map(b => b[1])) <= box[1] && Math.max(...bs.map(b => b[3])) >= box[3]); }
  assert.ok(metresPerPixel(map, 17, 512) < 0.5);
});
test('photos are offered in the lower 48 states, and the app draws the course elsewhere', () => {
  const at = (lat, lon) => ({ origin: { lat, lon } }); assert.ok(inReach(at(40.7, -73.4)) && inReach(at(32.9, -117.2))); assert.ok(!inReach(at(56.3, -2.8)) && !inReach(at(21.3, -157.8)));
});
test('the photo service is asked for the newest flights over the course', async () => {
  let sent; const s = await survey({ ...map, air: null }, async (url, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ searchid: 'abc' }) }; });
  const [w, so, e, n] = sent.bbox, [lon, lat] = toLonLat(map, map.holes[0].path[0]); assert.ok(w < lon && lon < e && so < lat && lat < n); assert.equal(sent.sortby[0].direction, 'desc'); assert.match(s.url([17, 1, 2]), /\/abc\/tiles\/WebMercatorQuad\/17\/1\/2@2x\.jpg/); assert.match(quick.url([16, 1, 2]), /tile\/16\/2\/1$/);
});
test('every saved photo is in the app and covers its hole', () => {
  for (const [name, b] of Object.entries(map.air.files)) { assert.ok(fs.existsSync(new URL(`../public/photos/air/pine-ridge/${name}.webp`, import.meta.url)), name); const h = /^h(\d+)$/.exec(name); if (h) for (const [x, y] of map.holes[h[1] - 1].path) assert.ok(x > b[0] && x < b[2] && y > b[1] && y < b[3], name); }
});
