// The same pretend morning, played twice: once where nobody does anything, and once where the slow group gets one message. node scripts/make-morning.mjs
// The front page plays the two side by side from this small file, so a visitor's browser does not have to run two whole courses.
import fs from 'node:fs';
import { beside } from '../shared/walk.mjs';
globalThis.matchMedia ??= () => ({ matches: false });
const { Day } = await import('../public/day.mjs'), map = JSON.parse(fs.readFileSync(new URL('../public/maps/pine-ridge.json', import.meta.url))), len = p => p.slice(1).reduce((n, q, i) => n + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
// The page also says how usual this is. Over 40 mornings (numbers 1 to 40, 130 minutes each, with --try), the middle one saved 106 golfer minutes, and 10 saved nothing or got a little worse. Number 23 is one of the better ones.
const SEED = +(process.argv[2] || 23), STEP = 30, MINUTES = +(process.argv[3] || 130), SEND = 4; // seconds a frame, minutes in all, minutes before the message goes
let words = '';
const play = note => {
  const d = new Day(map, { scene: 'slow', seed: SEED, speed: 1 }), from = d.now, frames = [], waits = []; let base = null, sent = null, slow = null, people = {};
  for (let n = 0; n <= (MINUTES * 60) / STEP; n++) {
    d.cache = {}; const v = d.view('staff'); slow ??= v.todo.find(t => t.kind === 'slow')?.group; if (note && !sent && n * STEP >= SEND * 60) { const t = v.todo.find(x => x.kind === 'slow'); if (t) { words = t.text; d.run('staff/message', { to: t.group, text: t.text }); d.run('staff/handle', { key: t.key, did: 'Sent a message' }); sent = n; } }
    for (const g of v.groups) people[g.id] = g.size; const lost = v.groups.reduce((m, g) => m + (g.waited || 0) * g.size, 0); base ??= lost;
    frames.push(v.groups.filter(g => g.started && !g.finished).map(g => { const p = map.holes[g.hole - 1].path, at = beside(p, len(p) * Math.min(0.985, g.frac), g.side); return [g.id, Math.round(at[0]), Math.round(at[1]), g.id === slow && (g.gapOpen >= 2) ? 2 : g.waiting >= 2 || v.holes[g.hole - 1].waiting > 0 && g.frac < 0.04 ? 1 : 0]; }));
    waits.push([lost - base, v.holes.reduce((a, h) => a + h.waiting, 0), v.pace?.round || 0]); d.go(d.now + STEP * 1000, 1);
  }
  const v = d.view('staff'), done = v.groups.map(g => [g.id, Math.round(((g.finish[0] + g.finish[1]) / 2 - from) / 60000)]); return { from, frames, waits, sent, slow, done, tees: Object.fromEntries(v.groups.map(g => [g.id, g.tee])), people };
};
const a = play(false), b = play(true), out = { step: STEP, from: a.from, slow: a.slow, sent: b.sent, text: words, tees: a.tees, people: a.people, a: { f: a.frames, w: a.waits }, b: { f: b.frames, w: b.waits } };
const end = x => x.waits.at(-1), gap = a.done.map(([id, t]) => t - b.done.find(y => y[0] === id)[1]); console.log(`seed ${SEED}: lost ${end(a)[0]} against ${end(b)[0]} golfer minutes, waiting at the end ${end(a)[1]} and ${end(b)[1]}, last group in ${gap.at(-1)} min sooner, most ${Math.max(...gap)}`);
console.log(a.waits.filter((_, i) => i % 20 === 0).map(w => w.join('/')).join('  ')); console.log(b.waits.filter((_, i) => i % 20 === 0).map(w => w.join('/')).join('  '));
if (!process.argv.includes('--try')) fs.writeFileSync(new URL('../public/morning.json', import.meta.url), JSON.stringify(out));
process.exit(0);
