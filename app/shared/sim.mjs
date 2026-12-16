// A pretend day of golf, used for the demo and to test the forecasts.
// Groups really block each other here: nobody tees off until the group ahead is clear.
import { MIN, checkIn } from './engine.mjs';

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Sim {
  // slow: { index, from, to, times } makes one group struggle on some holes.
  constructor(course, day, { seed = 7, checkRate = 0.9, slow = null, manual = null } = {}) {
    this.course = course; this.day = day; this.rand = rng(seed); this.checkRate = checkRate; this.manual = manual;
    this.players = day.groups.map((g, i) => ({ id: g.id, speed: 0.9 + this.rand() * 0.2, quiet: this.rand() > checkRate + 0.08, slow: slow && slow.index === i ? slow : null, hole: 0, state: 'tee', arr: [], off: [], done: [] }));
    this.now = null;
  }
  noise() { return 0.85 + this.rand() * 0.3; }
  run(to, step = 0.25 * MIN) {
    if (this.now === null) this.now = Math.min(...this.day.groups.map(g => g.tee)) - MIN;
    while (this.now < to) { this.now = Math.min(to, this.now + step); this.step(this.now); }
  }
  step(t) {
    const { holes } = this.course;
    this.players.forEach((p, i) => {
      const g = this.day.groups.find(g => g.id === p.id);
      if (!g || p.state === 'in') return;
      if (p.state === 'tee') {
        const h = p.hole;
        if (h === 0 && t < g.tee) return;
        if (p.arr[h] === undefined) this.arrive(p, g, h, t);
        // The nearest group ahead that is still on the sheet.
        const ahead = this.players.slice(0, i).reverse().find(a => this.day.groups.some(g => g.id === a.id));
        if (ahead) {
          if (ahead.off[h] === undefined) return;
          const clear = ahead.off[h] + (ahead.end[h] - ahead.off[h]) * holes[h].clear;
          if (t < clear) return;
        }
        const struggling = p.slow && h + 1 >= p.slow.from && h + 1 <= p.slow.to ? p.slow.times : 1;
        p.off[h] = t; p.end = p.end || []; p.end[h] = t + holes[h].target * p.speed * this.noise() * struggling * MIN; p.state = 'play';
      } else if (t >= p.end[p.hole]) {
        // Nobody putts out until the group ahead is off that green.
        const ahead = this.players.slice(0, i).reverse().find(a => this.day.groups.some(g => g.id === a.id));
        if (ahead && (ahead.done[p.hole] === undefined || t < ahead.done[p.hole] + 2 * MIN)) return;
        p.done[p.hole] = t; p.hole++; p.state = 'tee';
        if (p.hole === holes.length) { p.state = 'in'; p.finish = t; if (!p.quiet || this.rand() < 0.5) this.check(g, 19, t); } else this.arrive(p, g, p.hole, t);
      }
    });
  }
  arrive(p, g, h, t) {
    p.arr[h] = t;
    if (this.manual === p.id) return;
    const last = g.checks.at(-1)?.hole || 0;
    if (h + 1 > last && (h === 0 || (!p.quiet && this.rand() < this.checkRate))) this.check(g, h + 1, t);
  }
  check(g, hole, t) { if (g.finished) return; try { g.joined = true; checkIn(this.day, g.id, hole, t, 'golfer'); } catch { /* a person moved this group by hand */ } }
  // Staff talked to a struggling group: they pick it up from here.
  encourage(id) {
    const p = this.players.find(p => p.id === id);
    if (!p?.slow) return;
    p.slow = null; p.speed = Math.min(p.speed, 0.74);
    if (p.state === 'play') { const left = p.end[p.hole] - this.now; if (left > 0) p.end[p.hole] = this.now + left * 0.5; }
  }
  // Someone moved this group by hand, so the pretend group goes there too.
  jump(id, hole, t) {
    const p = this.players.find(p => p.id === id);
    if (!p || p.state === 'in') return;
    for (let h = p.hole; h < Math.min(hole - 1, this.course.holes.length); h++) { p.arr[h] ??= t; p.off[h] ??= t; p.end = p.end || []; p.end[h] = t; p.done[h] = t; }
    p.hole = hole - 1;
    if (hole === 19) { p.state = 'in'; p.finish = t; } else { p.state = 'tee'; p.arr[p.hole] = t; p.off[p.hole] = undefined; }
  }
}
