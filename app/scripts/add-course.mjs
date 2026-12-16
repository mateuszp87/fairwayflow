// Saves one course from OpenStreetMap into the app, so it opens at once and works without signal.
// Run: node scripts/add-course.mjs "Pine Ridge Springfield" pine-ridge America/Los_Angeles
import fs from 'node:fs';
import { searchCourses, loadCourse } from '../shared/osm.mjs';
const [text, id, tz = 'America/Los_Angeles'] = process.argv.slice(2), get = (u, o = {}) => fetch(u, { ...o, headers: { ...o.headers, 'User-Agent': 'FairwayFlow/0.1 (playfairwayflow.com)' } });
const [found] = await searchCourses(text, { get }); if (!found) throw new Error('No course by that name.');
const map = { ...(await loadCourse(found, { get })), id, tz };
fs.writeFileSync(new URL(`../public/maps/${id}.json`, import.meta.url), JSON.stringify(map));
console.log(map.name, map.region, `${map.holes.length} holes, par ${map.holes.reduce((n, h) => n + h.par, 0)}`, map.tees.map(t => `${t.name} ${t.yards.reduce((a, b) => a + b, 0)}`).join(', '), `${map.w} x ${map.h} m`);
