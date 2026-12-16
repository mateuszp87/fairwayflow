// Makes the list of US golf courses the app searches. Data © OpenStreetMap contributors (ODbL), read through a public Overpass server.
//   node app/scripts/get-courses.mjs [server]      takes about an hour, because the free servers are slow. Run it every few months.
// It asks for one block of the country at a time: every named course, and the middle of every hole, to know which courses have their holes drawn.
import fs from 'node:fs';
const SERVER = process.argv[2] || 'https://overpass-api.de/api/interpreter', BLOCKS = [[24, -125, 50, -66], [18, -161, 23, -154], [56, -155, 66, -145]], wait = ms => new Promise(r => setTimeout(r, ms));
const file = new URL('../public/courses-us.json', import.meta.url), old = JSON.parse(fs.readFileSync(file)), todo = [], courses = new Map(), holes = new Map();
for (const [s, w, n, e] of BLOCKS) for (let a = s; a < n; a += 6) for (let o = w; o < e; o += 8) todo.push([a, o, Math.min(a + 6, n), Math.min(o + 8, e)]);
while (todo.length) {
  const b = todo.shift(), box = `(${b})`; let got = null;
  for (let n = 0; n < 30 && !got; n++) { const r = await fetch(SERVER, { method: 'POST', body: new URLSearchParams({ data: `[out:json][timeout:110];nwr[leisure=golf_course][name]${box};out tags bb;way[golf=hole]${box};out ids center;` }) }).catch(() => null); const j = r?.ok ? await r.json().catch(() => null) : null; if (j && !j.remark) got = j; else await wait(5000); }
  if (!got) throw new Error(`No answer for ${box}`);
  for (const x of got.elements) { if (x.center) holes.set(x.id, [x.center.lat, x.center.lon]); else { const q = x.bounds || { minlat: x.lat, minlon: x.lon, maxlat: x.lat, maxlon: x.lon }; courses.set(x.type[0] + x.id, { tags: x.tags, b: [q.minlat, q.minlon, q.maxlat, q.maxlon] }); } }
  console.log(`${todo.length} blocks left, ${courses.size} courses, ${holes.size} holes`);
}
// The town of a course comes from its address, or from the nearest course that has one.
const known = new Map(old.rows.map(r => [r[0], r])), byCell = new Map(), cell = (a, o) => `${Math.floor(a * 20)},${Math.floor(o * 20)}`; for (const [a, o] of holes.values()) { const k = cell(a, o); byCell.has(k) ? byCell.get(k).push([a, o]) : byCell.set(k, [[a, o]]); }
const rows = []; for (const [id, { tags, b }] of courses) {
  let n = 0; for (let a = Math.floor(b[0] * 20); a <= Math.floor(b[2] * 20); a++) for (let o = Math.floor(b[1] * 20); o <= Math.floor(b[3] * 20); o++) for (const h of byCell.get(`${a},${o}`) || []) if (h[0] >= b[0] && h[0] <= b[2] && h[1] >= b[1] && h[1] <= b[3]) n++;
  const near = known.get(id) || old.rows.reduce((best, r) => { const d = Math.hypot(r[4] / 1e4 - b[0], r[5] / 1e4 - b[1]); return d < best[0] ? [d, r] : best; }, [0.5, null])[1]; if (!near) continue; // not in the United States
  rows.push([id, tags.name, tags['addr:city'] || near[2], near[3], Math.floor(b[0] * 1e4), Math.floor(b[1] * 1e4), Math.ceil((b[2] - b[0]) * 1e4) || 1, Math.ceil((b[3] - b[1]) * 1e4) || 1, n]);
}
fs.writeFileSync(file, JSON.stringify({ made: new Date().toISOString().slice(0, 10), states: old.states, rows: rows.sort((a, b) => a[1].localeCompare(b[1])) })); console.log(`${rows.length} courses saved`);
