// A pretend day of golf, used for the demo and to test the forecasts.
// Groups really block each other here: nobody tees off until the group ahead is clear.
import { MIN, checkIn } from './engine.mjs';
import { rng } from './walk.mjs';

export { rng };

export class Sim {
  // slow: { index, from, to, times } makes one group struggle on some holes.
  constructor(course, day, { seed = 7, checkRate = 0.9, slow = null, manual = null, walkers = null } = {}) {
    this.course = course; this.day = day; this.rand = rng(seed); this.checkRate = checkRate; this.manual = manual; this.walkers = walkers;
    this.players = day.groups.map((g, i) => ({ id: g.id, speed: 0.9 + this.rand() * 0.2, quiet: this.rand() > checkRate + 0.08, slow: slow && slow.index === i ? slow : null, hole: 0, state: 'tee', arr: [], off: [], done: [] }));
    this.now = null;
  }
  noise() { return 0.85 + this.rand() * 0.3; }
  run(to, step = 0.25 * MIN) {
    if (this.now === null) this.now = Math.min(...this.day.groups.map(g => g.tee)) - MIN;
    while (this.now < to) { this.now = Math.min(to, this.now + step); this.step(this.now); }
  }
  // Where a group is in its own round, and which hole that is. p.hole counts from 0, like the course.
  seq(g) { const N = this.course.holes.length; return { N, start: (g.start || 1) - 1, n: Math.min(N, g.n || N) }; }
  step(t) {
    const { holes } = this.course, on = new Map(this.day.groups.map(g => [g.id, g]));
    if (this.day.holds?.some(h => !h.to)) { const dt = t - (this.stepped ?? t); this.stepped = t; for (const p of this.players) { if (p.state === 'play') { p.off[p.hole] += dt; p.end[p.hole] += dt; } p.paused = true; } return; }
    this.stepped = t;
    this.players.forEach((p, i) => {
      const g = on.get(p.id);
      if (!g || p.state === 'in' || p.held) return;
      const { N, start, n } = this.seq(g); p.paused = false; p.place ??= 0; if (p.place === 0 && p.arr[start] === undefined) p.hole = start;
      const h = p.hole;
      if (p.state === 'tee') {
        if (p.place === 0 && t < g.tee) return;
        if (p.arr[h] === undefined) this.arrive(p, g, h, t);
        // Whoever reached this tee before them goes first, and has to be clear of the landing area.
        const ahead = this.ahead(p, i, h, on);
        if (ahead) { if (ahead.off[h] === undefined) return; if (t < ahead.off[h] + (ahead.end[h] - ahead.off[h]) * holes[h].clear) return; }
        const struggling = p.slow && h + 1 >= p.slow.from && h + 1 <= p.slow.to ? p.slow.times : 1;
        p.off[h] = t; p.end = p.end || []; p.end[h] = t + holes[h].target * p.speed * (this.walkers ? this.walkers.share(p.id, h, g.size) : this.noise()) * struggling * MIN; p.state = 'play';
      } else if (t >= p.end[h]) {
        // Nobody putts out until the group ahead is off that green.
        const ahead = this.ahead(p, i, h, on);
        if (ahead && (ahead.done[h] === undefined || t < ahead.done[h] + 2 * MIN)) return;
        p.done[h] = t; p.place++; p.state = 'tee';
        if (p.place >= n) { p.state = 'in'; p.finish = t; if (!p.quiet || this.rand() < 0.5) this.check(g, 19, t); } else { p.hole = (start + p.place) % N; this.arrive(p, g, p.hole, t); }
      }
    });
  }
  ahead(p, i, h, on) {
    if (!this.mixed) return this.players.slice(0, i).reverse().find(a => on.has(a.id) && !(a.state === 'in' && a.off[h] === undefined));
    let best = null; for (const a of this.players) { if (a === p || !on.has(a.id) || a.arr[h] === undefined) continue; if (a.arr[h] < p.arr[h] || (a.arr[h] === p.arr[h] && this.players.indexOf(a) < i)) if (!best || a.arr[h] >= best.arr[h]) best = a; } return best;
  }
  get mixed() { return this.day.groups.some(g => (g.start || 1) > 1 || g.n); }
  arrive(p, g, h, t) {
    p.arr[h] = t;
    if (this.manual === p.id) return;
    const { N, start } = this.seq(g), k = (h - start + N) % N, c = g.checks.at(-1), last = c ? (c.hole - 1 - start + N) % N : -1;
    if (k > last && (k === 0 || (!p.quiet && this.rand() < this.checkRate))) this.check(g, h + 1, t);
  }
  check(g, hole, t) { if (g.finished) return; try { g.joined = true; checkIn(this.day, g.id, hole, t, 'golfer'); } catch { /* a person moved this group by hand */ } }
  // Staff talked to a struggling group: they pick it up from here.
  encourage(id) {
    const p = this.players.find(p => p.id === id); if (!p || p.keen) return; if (!p.slow && !this.walkers) return;
    p.slow = null; p.keen = true; p.speed = Math.min(p.speed, 0.74);
    if (p.state === 'play') { const left = p.end[p.hole] - this.now; if (left > 0) p.end[p.hole] = this.now + left * 0.5; }
  }
  // Someone moved this group by hand, so the pretend group goes there too.
  jump(id, hole, t) {
    const p = this.players.find(p => p.id === id), g = this.day.groups.find(g => g.id === id);
    if (!p || !g || p.state === 'in') return;
    const { N, start, n } = this.seq(g), to = hole === 19 ? n : (hole - 1 - start + N) % N; p.end = p.end || [];
    for (let k = p.place ?? 0; k < to; k++) { const h = (start + k) % N; p.arr[h] ??= t; p.off[h] ??= t; p.end[h] = t; p.done[h] = t; }
    p.place = to;
    if (hole === 19) { p.state = 'in'; p.finish = t; } else { p.hole = hole - 1; p.state = 'tee'; p.arr[p.hole] = t; p.off[p.hole] = undefined; p.done[p.hole] = undefined; }
  }
}
