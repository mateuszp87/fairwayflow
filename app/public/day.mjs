// A pretend day of golf that runs inside the page, on the same engine the live server uses. Every day is different.
// The golfer app and the course screen both connect to it, so what happens on one shows up on the other.
import * as E from '../shared/engine.mjs';
import { Sim } from '../shared/sim.mjs';
import { Walkers, beside, locate, rng } from '../shared/walk.mjs';
import { clockText } from './ui.mjs';

// Six spots on a green, front to back, left and right of the line in. Only for the pretend day; a real course sets its own.
function spotsOf(h) { if (!h.green || h.green.length < 3) return []; const c = [h.green.reduce((n, p) => n + p[0], 0) / h.green.length, h.green.reduce((n, p) => n + p[1], 0) / h.green.length], a = h.path.at(-2) || h.path[0], len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, ux = (c[0] - a[0]) / len, uy = (c[1] - a[1]) / len, area = Math.abs(h.green.reduce((n, p, i) => { const q = h.green[(i + 1) % h.green.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2, r = Math.sqrt(area / Math.PI) * 0.55, out = []; let n = 1; for (const f of [-r, 0, r]) for (const s of [-r * 0.7, r * 0.7]) out.push({ n: n++, at: [c[0] + ux * f - uy * s, c[1] + uy * f + ux * s].map(v => Math.round(v * 10) / 10) }); return out; }

const { MIN } = E, TZ = 'America/Los_Angeles', MIDNIGHT = Date.UTC(2026, 5, 13, 7), time = t => clockText(t, TZ);
// What each situation sets up. `skip` is how many minutes of play have gone by when it opens.
export const SCENES = {
  normal: { every: 11, groups: 20, skip: [150, 185], share: 0.75, quiet: 0.06 },
  slow: { every: 11, groups: 18, skip: [125, 140], share: 0.8, quiet: 0.05, slow: true },
  packed: { every: 8, groups: 30, skip: [165, 190], share: 0.7, quiet: 0.06, size: 4 },
  few: { every: 10, groups: 22, skip: [150, 180], share: 0.25, quiet: 0.55 },
  storm: { every: 11, groups: 22, skip: [150, 175], share: 0.75, quiet: 0.06, storm: true },
  shotgun: { every: 0, groups: 18, skip: [70, 95], share: 0.8, quiet: 0, shotgun: true },
};
const NAMES = ['Sam', 'Priya', 'Chris', 'Maya', 'Leo', 'Nina', 'Omar', 'Jess', 'Theo', 'Ruth', 'Ben', 'Ana'];

export class Day {
  constructor(map, { scene = 'normal', seed = Math.floor(Math.random() * 1e6), speed = 8, place = null, run = true } = {}) {
    this.map = map; this.course = E.makeCourse(map); this.subs = new Set(); this.speed = speed; this.scene = scene; this.begin(seed, place);
    if (run) { let last = performance.now(), n = 0; this.timer = setInterval(() => { const t = performance.now(), real = Math.min(1500, t - last); last = t; if (document.hidden || !this.speed) return; this.go(this.now + real * this.speed); this.stamp = performance.now(); if (++n % 3 === 0) this.push(); }, 250); }
  }
  stop() { clearInterval(this.timer); }
  // Skip ahead to the next time our group stands on the tee of a longer hole, which shows the most on the phone.
  toTee(among) { for (let i = 0; i < 500; i++) { this.go(this.now + 20000); this.cache = {}; const w = this.where(); if (!w) continue; const h = this.map.holes[w.hole - 1]; if ((!among || among.includes(w.hole)) && h.par > 3 && Math.hypot(w.at[0] - h.path[0][0], w.at[1] - h.path[0][1]) < 25 && this.view('golfer').me?.lastHole === w.hole) break; } this.stamp = performance.now(); this.push(); return this; }
  begin(seed, place) {
    const s = SCENES[this.scene], r = this.rand = rng(seed), first = MIDNIGHT + (7 * 60 + 30) * MIN, pick = (a, b) => Math.round(a + r() * (b - a)); this.seed = seed;
    const day = this.day = E.newDay('2026-06-13', 'DEMO', this.map.holes.length), N = this.map.holes.length;
    const rows = []; let at = first; for (let i = 0; i < s.groups; i++) { rows.push({ tee: s.shotgun ? first + 30 * MIN : at, start: s.shotgun ? (i % N) + 1 : 1, size: s.size || [4, 4, 4, 3, 4, 2, 4][pick(0, 6)], holes: !s.shotgun && !s.size && r() < 0.08 ? 9 : 18 }); at += (s.every + (s.size ? 0 : r() < 0.12 ? s.every : 0)) * MIN; }
    E.setTeeSheet(day, rows);
    const skip = pick(...s.skip), slowAt = s.slow || (this.scene === 'normal' && r() < 0.5) ? pick(4, 7) : null, from = slowAt === null ? 0 : Math.max(3, Math.round((skip - slowAt * s.every) / 14) - pick(2, 4));
    this.walk = new Walkers(this.map, seed % 9973); this.settings = E.newSettings(); this.settings.food.on = true; this.settings.phones = { shop: '(503) 555-0142', kitchen: '(503) 555-0143' }; this.settings.rules = ['Cart path only on holes 3 and 7 today', 'Fix your ball mark and one more', 'Rake the bunker after you play out']; this.settings.spots = [{ k: 'restroom', at: [300, 1050] }, { k: 'water', at: [225, 1390] }, { k: 'restroom', at: [380, 125] }, { k: 'water', at: [380, 125] }]; /* pretend course details for the demo */
    // Sample numbered pin spots, the way Pine Ridge numbers its greens: 1 and 2 at the front, 3 and 4 in the middle, 5 and 6 at the back. Each morning's pin is one of them.
    for (const h of this.map.holes) { const areas = spotsOf(h); if (areas.length) { this.settings.pinAreas[h.hole] = areas; const a = areas[pick(0, areas.length - 1)]; this.settings.pins[h.hole] = { area: a.n, at: a.at, on: day.date }; } else this.settings.pins[h.hole] = { depth: ['front', 'middle', 'back'][pick(0, 2)], side: ['left', 'center', 'right'][pick(0, 2)], on: day.date }; }
    const sim = this.sim = new Sim(this.course, day, { seed: pick(1, 9999), checkRate: 0.96, walkers: this.walk, slow: slowAt === null ? null : { index: slowAt, from, to: from + (s.slow ? 11 : pick(5, 8)), times: (s.slow ? 1.6 : 1.35) + r() * 0.25 } });
    this.phones = new Map(); day.groups.forEach((g, i) => { const p = sim.players[i], mine = r(); p.quiet = mine < s.quiet; const n = !p.quiet && r() < s.share ? pick(Math.min(2, g.size), g.size) : 0; this.phones.set(g.id, n); });
    if (slowAt !== null) for (const i of [slowAt - 1, slowAt]) { sim.players[i].quiet = false; this.phones.set(day.groups[i].id, day.groups[i].size); }
    const own = rng(seed + 77); for (const g of day.groups) if (this.phones.get(g.id)) { const a = NAMES[Math.floor(own() * NAMES.length)][0], b = 'ABCDGHJKLMNPRSTW'[Math.floor(own() * 16)]; E.badge(day, g.id, a + b, Math.floor(own() * E.COLOURS)); }
    this.todoList = this.plan(r, first, skip); this.now = first; this.weather = s.storm ? first + (skip + pick(6, 9)) * MIN : null; this.quiet = true;
    const end = first + skip * MIN; this.coarse = 4; this.go(end - 14 * MIN, 0.5); this.coarse = 0.5; this.go(end);
    // A day about a slow group waits until there is one to deal with.
    for (let n = 0; s.slow && n < 50 && !E.staffView(this.course, day, this.now, time, this.settings).todo.some(t => t.kind === 'slow'); n++) this.go(this.now + MIN); this.quiet = false;
    // The visitor's group: one with a bit of everything ahead of it, unless the page asks for a place.
    const out = day.groups.map((g, i) => ({ g, p: sim.players[i] })).filter(x => x.p.state !== 'in' && !x.p.quiet && x.g.checks.length && (x.g.n || N) === N && x.g.size > 2 && !x.p.slow), want = place || pick(5, 8), mine = out.sort((a, b) => Math.abs(a.p.hole + 1 - want) - Math.abs(b.p.hole + 1 - want))[0] || { g: day.groups[0] };
    this.follow(mine.g.id); this.cache = {}; this.stamp = performance.now();
  }
  // People doing ordinary things through the day: food, a lost club, a cart that will not start.
  plan(r, first, skip) { const list = []; for (const g of this.day.groups) { const p = this.sim.players.find(p => p.id === g.id); if (p.quiet) continue; if (r() < 0.4) list.push({ is: 'food', g: g.id, place: r() < 0.75 ? 6 : 15 }); if (r() < 0.07) list.push({ is: 'tell', g: g.id, place: 2 + Math.floor(r() * 14), kind: ['gear', 'course', 'hand', 'gear', 'slow'][Math.floor(r() * 5)] }); } return list; }
  follow(id) { this.mine = id; const g = this.day.groups.find(g => g.id === id), r = rng(this.seed + id * 7); if (!g) return; g.joined = true; this.phones.set(id, g.size); const names = [...NAMES].sort(() => r() - 0.5); this.players = ['You', ...names.slice(0, g.size - 1)]; this.skill = this.players.map(() => 0.5 + r() * 0.9); }
  scoreFor = (hole, par) => { const r = rng(this.seed * 3 + hole * 101 + this.mine), strokes = this.skill.map(s => Math.max(par - 1, Math.min(par + 3, par + Math.round((r() + r() - 0.72) * 1.6 * (1.4 - s * 0.5))))), putts = Math.max(1, Math.min(3, 2 + Math.round((r() - 0.45) * 1.4))); const p = Math.min(putts, strokes[0] - 1), on = strokes[0] - p <= par - 2, way = ['left', 'right', 'short', 'short', 'long'][Math.floor(r() * 5)], sand = !on && r() < 0.22 ? 1 : null, pen = strokes[0] > par + 1 && r() < 0.5 ? 1 : null; return { strokes, putts: p, fairway: par > 3 ? (r() < 0.55 ? 'hit' : r() < 0.5 ? 'left' : 'right') : null, green: on ? 'hit' : way, chips: on || sand ? null : 1, sand, pen, shots: this.shotsFor(hole, strokes[0] - p, par, on ? 'hit' : way, r) }; };
  // Where those shots went, so the card can show them on the photo.
  shotsFor(hole, n, par, way, r) { const H = this.map.holes[hole - 1], L = H.path.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - H.path[i][0], p[1] - H.path[i][1]), 0), c = H.path.at(-1), out = [], off = { hit: [0, 0], left: [0, -16], right: [0, 16], short: [-19, 4], long: [17, -3] }[way], end = beside(H.path, Math.min(L, L + off[0]), off[1]), near = way === 'hit' ? [c[0] + (r() - 0.5) * 9, c[1] + (r() - 0.5) * 9] : way === 'long' ? [c[0] + (c[0] - beside(H.path, L - 20)[0]) * 0.8, c[1] + (c[1] - beside(H.path, L - 20)[1]) * 0.8] : end; let at = [...H.path[0]], d = 0; const long = par === 3 ? 1 : Math.max(2, par - 2); for (let i = 1; i <= long; i++) { const to = i === long ? near : beside(H.path, (d += Math.min(205 - i * 18 + r() * 18, (L - d) * 0.72)), (r() - 0.5) * 26); out.push({ from: at, to }); at = to; } if (n > long && way !== 'hit') out.push({ from: at, to: [c[0] + (r() - 0.5) * 7, c[1] + (r() - 0.5) * 7] }); return out; }

  go(to, step = 0.25) {
    while (this.now < to) {
      this.now = Math.min(to, this.now + step * MIN); this.sim.run(this.now, 0.25 * MIN);
      if (this.now - (this.spotted || 0) > (this.coarse || 0.5) * MIN || this.now < this.spotted) { this.spotted = this.now; this.report(); this.happen(); E.watch(this.course, this.day, this.now, this.settings, time); E.tick(this.course, this.day, this.now); }
    }
  }
  // Phones that share location send their hole and roughly where on it they are, the same as the real app does.
  report() { for (const p of this.sim.players) { const n = this.phones.get(p.id), g = this.day.groups.find(g => g.id === p.id); if (!n || !g || p.state === 'in') continue; const w = this.walk.group(p, g.size, this.now); if (!w) continue; w.people.slice(0, n).forEach((q, i) => { const at = locate(this.map.holes[w.hole - 1].path, q); E.spot(this.day, p.id, w.hole, at.frac, this.now, at.side, i); }); } }
  happen() {
    const r = this.rand;
    for (const x of this.todoList) { if (x.done) continue; const p = this.sim.players.find(p => p.id === x.g); if (!p || p.state === 'in') { x.done = true; continue; } if ((p.place ?? 0) < x.place || x.g === this.mine) continue; x.done = true; try { if (x.is === 'food') { const m = this.settings.food.menu, n = 1 + Math.floor(r() * 3); E.order(this.day, this.settings, x.g, Array.from({ length: n }, () => ({ name: m[Math.floor(r() * m.length)], n: 1 + Math.floor(r() * 3) })).filter((a, i, l) => l.findIndex(b => b.name === a.name) === i), this.now, x.place < 9 ? 9 : 18); } else E.report(this.day, x.g, x.kind, this.now, p.hole + 1); } catch { /* that group went home */ } }
    // Nobody in the pretend kitchen until the visitor opens it, so older orders clear by themselves.
    for (const o of this.day.orders) { const p = this.sim.players.find(p => p.id === o.group), past = p.state === 'in' || (o.after === 9 && (p.place ?? 0) >= 10); if (past && o.state !== 'done') o.state = 'done'; }
    if (this.quiet) for (const x of this.day.reports) x.done ||= this.now;
    if (this.weather && this.now > this.weather) { this.weather = null; E.holdCourse(this.day, true, this.now, 'lightning nearby'); }
  }
  push() { this.cache = {}; for (const f of this.subs) f(); }
  // The clock between ticks, so people move smoothly.
  at() { return this.day.holds?.some(h => !h.to) || !this.speed || document.hidden ? this.now : this.now + Math.min(700, performance.now() - this.stamp) * this.speed; }
  // Everyone whose phone shares location, drawn where they stand. `all` is for the visitor's own group.
  people(id) { const p = this.sim.players.find(p => p.id === id), g = this.day.groups.find(g => g.id === id); if (!p || !g) return null; const w = this.walk.group(p, g.size, this.at()), n = this.phones.get(id); return w && n ? { hole: w.hole, people: w.people.slice(0, n), shots: w.shots, words: w.words } : null; }
  // Let the visitor move their own group: nobody walks for them, and the map lets them drag their dot.
  self(on) { this.byHand = on; const p = this.sim.players.find(p => p.id === this.mine); for (const x of this.sim.players) x.held = false; if (p) p.held = on; }
  where = () => { if (this.byHand) return null; const w = this.mine && this.people(this.mine); return w ? { hole: w.hole, at: w.people[0], people: w.people.slice(1), shots: w.shots, words: w.words } : null; };
  view(as) { return (this.cache ||= {})[as] ||= this.work(as); }
  work(as) { const base = { tz: TZ, demo: true }, { course, day, now, settings } = this; if (as === 'staff') return { ...base, ...E.staffView(course, day, now, time, settings, settings.closes === null ? null : MIDNIGHT + settings.closes * MIN) }; return { ...base, ...(this.mine && day.groups.some(g => g.id === this.mine) ? E.playerView(course, day, this.mine, now, settings) : { ...E.publicView(course, day, now), posted: true }) }; }
  api(as) { return { subscribe: (onView, onLink) => { const f = () => { onLink(true); onView(this.view(as)); }; f(); this.subs.add(f); return () => this.subs.delete(f); }, post: async (action, b = {}) => { const out = this.run(action, b); E.watch(this.course, this.day, this.now, this.settings, time); this.done?.({ action, body: b }); this.push(); return out || {}; }, ...(as === 'golfer' ? { out: async () => E.outNow(this.course, this.day, this.now), where: () => this.where(), scoreFor: this.scoreFor, names: () => this.players, air: () => ({ mph: 7, from: 225, side: 'SW', f: 61 }) } : { people: id => this.people(id), history: async () => this.history() }) }; }
  // Two earlier weeks, so the reports have something to show. Pretend days too, from the same simulation.
  history() { if (this.past) return this.past; const out = []; for (let d = 13; d >= 1; d--) { const r = rng(this.seed + d * 97), date = new Date(Date.UTC(2026, 5, 13 - d)), busy = [0, 6, 5].includes(date.getUTCDay()), day = E.newDay(date.toISOString().slice(0, 10), 'X', this.map.holes.length), first = MIDNIGHT - d * 864e5 + 450 * MIN, n = Math.round((busy ? 30 : 20) + r() * 8); E.setTeeSheet(day, Array.from({ length: n }, (_, i) => ({ tee: first + i * (busy ? 12 : 14.5) * MIN, size: r() < 0.7 ? 4 : 3 }))); const sim = new Sim(this.course, day, { seed: d * 13 + (this.seed % 50), checkRate: 0.9, slow: r() < 0.4 ? { index: 3 + Math.floor(r() * 12), from: 4, to: 10, times: 1.2 + r() * 0.2 } : null }); sim.run(first + 900 * MIN, MIN); out.push(E.summary(this.course, day, first + 900 * MIN)); } return (this.past = out); }

  run(action, b) {
    const { day, sim, now, mine, settings, course } = this;
    switch (action) {
      case 'sheet': return { groups: day.groups.filter(g => !g.finished).map(g => ({ id: g.id, tee: g.tee, size: g.size, joined: g.joined, start: g.start || 1 })) };
      case 'join': return void this.follow(E.findGroup(day, b.group).id);
      case 'leave': this.mine = null; return;
      case 'check': E.checkIn(day, mine, b.hole, now); return sim.jump(mine, b.hole, now);
      case 'stop': E.stopRound(day, mine, now); return sim.jump(mine, 19, now);
      case 'plan': return E.setPlan(day, mine, b.holes, b.start);
      case 'report': return E.report(day, mine, b.kind, now, b.hole);
      case 'spot': return;
      case 'pin': return E.reportPin(day, mine, b.hole, b.at, now);
      case 'badge': return E.badge(day, mine, b.t, b.hue);
      case 'order': return E.order(day, settings, mine, b.items, now, b.after);
      case 'seen': return E.seenMessage(day, mine, b.id);
      case 'finishby': return E.finishBy(day, mine, b.minutes === null ? null : MIDNIGHT + b.minutes * MIN);
      case 'feedback': return E.feedback(day, mine, b.enjoy, b.rushed, b.note);
      case 'staff/handle': { this.cache = {}; const t = this.view('staff').todo.find(t => t.key === b.key); E.handle(course, day, b.key, b.did, now, 'You', time); if (t?.kind === 'slow') sim.encourage(t.group); return; }
      case 'staff/message': E.message(day, b.to === 'all' ? 'all' : +b.to, b.text, now, 'You'); if (b.to !== 'all') sim.encourage(+b.to); return;
      case 'staff/move': E.checkIn(day, b.group, b.hole, now, 'staff'); return sim.jump(b.group, b.hole, now);
      case 'staff/undo': return E.undoCheckIn(day, b.group);
      case 'staff/hold': return E.holdStart(day, b.group, b.minutes);
      case 'staff/course': return E.holdCourse(day, b.on, now, b.why);
      case 'staff/plan': return E.setPlan(day, b.group, b.holes, b.start, 'staff');
      case 'staff/remove': return E.removeGroup(day, b.group);
      case 'staff/pin': return E.setPin(settings, b.hole, b.depth, b.side, { area: b.area, at: b.at, on: this.day.date });
      case 'staff/pinareas': return E.setPinAreas(settings, b.hole, b.areas);
      case 'staff/food': return E.setFood(settings, b.on, b.menu);
      case 'staff/phones': return E.setPhones(settings, b.shop, b.kitchen);
      case 'staff/anywhere': settings.anywhere = !!b.on; return;
      case 'staff/rules': return E.setRules(settings, b.flagAfter, b.closes);
      case 'staff/orderstate': return E.orderState(day, b.id, b.state);
      case 'staff/newkey': day.key = Math.random().toString(36).slice(2, 8).toUpperCase(); return;
      case 'staff/teesheet': return E.setTeeSheet(day, b.rows.map(r => ({ tee: MIDNIGHT + r.minutes * MIN, size: r.size, start: r.start, holes: r.holes })));
    }
  }
}
