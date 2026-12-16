// Turns the OpenStreetMap course data in dist/data into small drawings in metres for the app.
// Run: npm run maps. Data (c) OpenStreetMap contributors, ODbL.
import fs from 'node:fs';
import { previewCourses } from '../../dist/preview-courses.js';

const root = new URL('../../', import.meta.url), out = new URL('../public/maps/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
// The maps are examples, so visitors see where a course is and never whose it is.
const NAME = {'bandon': 'Oregon coast', 'pebble': 'California coast', 'pinehurst': 'North Carolina pines', 'sawgrass': 'Florida lakes'};
const ZONE = { bandon: 'America/Los_Angeles', pebble: 'America/Los_Angeles', pinehurst: 'America/New_York', sawgrass: 'America/New_York' };
const KIND = { fairway: 'fairway', green: 'green', tee: 'tee', bunker: 'sand', sand: 'sand', water: 'water', wood: 'wood', forest: 'wood' };

function simplify(points, tolerance) {
  if (points.length < 4) return points;
  const keep = new Set([0, points.length - 1]), todo = [[0, points.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop(), [ax, ay] = points[a], [bx, by] = points[b], len = Math.hypot(bx - ax, by - ay);
    let far = 0, at = 0;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = points[i], d = len ? Math.abs((by - ay) * x - (bx - ax) * y + bx * ay - by * ax) / len : Math.hypot(x - ax, y - ay);
      if (d > far) { far = d; at = i; }
    }
    if (far > tolerance) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return points.filter((_, i) => keep.has(i));
}

for (const id of ['bandon', 'pinehurst', 'pebble', 'sawgrass']) {
  const d = JSON.parse(fs.readFileSync(new URL(`dist/data/${id}.json`, root)));
  const pts = d.holes.flatMap(h => h.route), pad = 90;
  const lat0 = Math.max(...pts.map(p => p[0])), lon0 = Math.min(...pts.map(p => p[1]));
  const my = 111_320, mx = my * Math.cos((lat0 * Math.PI) / 180);
  const xy = ([lat, lon]) => [Math.round((lon - lon0) * mx + pad), Math.round((lat0 - lat) * my + pad)];
  const w = Math.max(...pts.map(p => xy(p)[0])) + pad, h = Math.max(...pts.map(p => xy(p)[1])) + pad;
  const areas = d.terrain.filter(t => KIND[t.kind]).map(t => ({ k: KIND[t.kind], p: simplify(t.points.map(xy), 2) }))
    .filter(a => a.p.length > 2 && a.p.some(([x, y]) => x > 0 && y > 0 && x < w && y < h));
  const rank = { wood: 0, water: 1, fairway: 2, tee: 3, sand: 4, green: 5 };
  areas.sort((a, b) => rank[a.k] - rank[b.k]);
  // Scorecard facts: yards from each tee, shortest to longest, and stroke index.
  const card = previewCourses.find(c => c.id === id), rows = card.teeNames.map((name, i) => ({ name, yards: Array.from({ length: 18 }, (_, h) => card.data.yardages[i + 1][h + 1]) })).sort((a, b) => a.yards.reduce((x, y) => x + y, 0) - b.yards.reduce((x, y) => x + y, 0));
  // The outline of each green, for front, middle and back distances.
  const greens = areas.filter(a => a.k === 'green');
  const centre = p => [p.reduce((n, q) => n + q[0], 0) / p.length, p.reduce((n, q) => n + q[1], 0) / p.length];
  const greenFor = path => { const end = path.at(-1), best = greens.map(g => ({ g, d: Math.hypot(centre(g.p)[0] - end[0], centre(g.p)[1] - end[1]) })).sort((a, b) => a.d - b.d)[0]; return best && best.d < 30 ? best.g.p : null; };
  const map = { id, name: NAME[id], region: 'Example course', target: d.target, tz: ZONE[id], tees: rows, w, h, origin: { lat: lat0, lon: lon0, mx: Math.round(mx), my, pad }, holes: d.holes.map(x => ({ hole: x.hole, par: x.par, path: x.route.map(xy), green: greenFor(x.route.map(xy)) })), areas };
  fs.writeFileSync(new URL(`${id}.json`, out), JSON.stringify(map));
  console.log(id, `${w} x ${h} m`, `${(JSON.stringify(map).length / 1024).toFixed(0)} KB`);
}
