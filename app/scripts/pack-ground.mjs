// Saves the heights of a course that comes with the app: node scripts/pack-ground.mjs pine-ridge
import fs from 'node:fs';
import { address, read, courseGrid, greenBox, heightAt } from '../shared/ground.mjs';
const id = process.argv[2], file = new URL(`../public/maps/${id}.json`, import.meta.url), map = JSON.parse(fs.readFileSync(file)), mid = p => [p.reduce((n, q) => n + q[0], 0) / p.length, p.reduce((n, q) => n + q[1], 0) / p.length];
const ask = async g => { for (let n = 0; n < 30; n++) { try { const r = await fetch(address(map, g, n)); if (r.ok) { const out = read(await r.arrayBuffer(), g); if (out) return out; } console.log('again', r.status); } catch (e) { console.log('again', e.message); } await new Promise(r => setTimeout(r, 2000 + n * 1500)); } throw new Error('gave up'); };
const course = await ask(courseGrid(map)), greens = []; for (const h of map.holes) { greens.push(await ask(greenBox(h.green ? mid(h.green) : h.path.at(-1)))); console.log('green', h.hole); }
const base = Math.round(course.z.reduce((a, b) => a + b, 0) / course.z.length), mids = greens.map(g => +heightAt(g, [g.x0 + g.w * g.step / 2, g.y0 + g.h * g.step / 2]).toFixed(3)), fit = v => Math.max(-32767, Math.min(32767, Math.round(v)));
const out = Int16Array.from([...[...course.z].map(z => fit((z - base) * 100)), ...greens.flatMap((g, i) => [...g.z].map(z => fit((z - mids[i]) * 1000)))]), r = v => +v.toFixed(3), shape = g => ({ step: r(g.step), w: g.w, h: g.h });
fs.mkdirSync(new URL('../public/ground/', import.meta.url), { recursive: true }); fs.writeFileSync(new URL(`../public/ground/${id}.bin`, import.meta.url), Buffer.from(out.buffer));
map.ground = { file: `${id}.bin`, base, course: { x0: r(course.x0), y0: r(course.y0), ...shape(course) }, green: shape(greens[0]), greens: greens.map((g, i) => [r(g.x0), r(g.y0), mids[i]]) }; fs.writeFileSync(file, JSON.stringify(map)); console.log('saved', out.byteLength, 'bytes');
