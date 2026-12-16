// How four golfers really get down a hole, for the demo. Nobody walks a straight line: balls go left and right,
// people search, wait their turn, mill about on the tee and wander round the green.
//
// A plan is worked out shot by shot for one group on one hole, from the real shapes on the map.
// It is then stretched to fit however long the group takes, so the dots always agree with the clock.

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
function inside(poly, [x, y]) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit; }
  return hit;
}
const middle = poly => [poly.reduce((n, p) => n + p[0], 0) / poly.length, poly.reduce((n, p) => n + p[1], 0) / poly.length];

// A point some way along a hole, and how far to the side of it.
export function beside(path, along, side = 0) {
  let left = along;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1], len = dist(a, b) || 1;
    if (left <= len || i + 2 === path.length) { const k = Math.min(1.05, left / len), ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len; return [a[0] + ux * len * k - uy * side, a[1] + uy * len * k + ux * side]; }
    left -= len;
  }
  return path[0];
}
// The other way round: how far along a hole a point is (0 to 1), and how many metres to the side. Right of the line is positive.
export function locate(path, p) {
  let best = null, run = 0; const total = path.slice(1).reduce((n, q, i) => n + dist(path[i], q), 0);
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1], len = dist(a, b) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, t = Math.max(0, Math.min(len, (p[0] - a[0]) * ux + (p[1] - a[1]) * uy)), d = dist(p, [a[0] + ux * t, a[1] + uy * t]);
    if (!best || d < best.d) best = { d, frac: (run + t) / total, side: (p[0] - a[0]) * -uy + (p[1] - a[1]) * ux };
    run += len;
  }
  return best;
}

// Between two spots people speed up, keep going through a bend, and slow down again before they stop.
function pace(q) {
  const k = q.keys, still = (a, b) => dist([a[1], a[2]], [b[1], b[2]]) < 0.4 || b[0] - a[0] < 0.01;
  return (q.v = k.map((p, i) => { const a = k[i - 1], b = k[i + 1]; if (!a || !b || still(a, p) || still(p, b)) return [0, 0]; const n = b[0] - a[0]; return [(b[1] - a[1]) / n, (b[2] - a[2]) / n]; }));
}
function stand(q, t) {
  const k = q.keys, v = q.v || pace(q); let lo = 0, hi = k.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (k[m][0] <= t) lo = m; else hi = m - 1; }
  const a = k[lo], b = k[Math.min(lo + 1, k.length - 1)], n = b[0] - a[0]; if (n <= 0.01) return [b[1], b[2]];
  const u = Math.max(0, Math.min(1, (t - a[0]) / n)), u2 = u * u, u3 = u2 * u, p = 2 * u3 - 3 * u2 + 1, r = u3 - 2 * u2 + u, s = 3 * u2 - 2 * u3, w = u3 - u2, A = v[lo], B = v[Math.min(lo + 1, k.length - 1)];
  return [1, 2].map(d => p * a[d] + r * n * A[d - 1] + s * b[d] + w * n * B[d - 1]);
}

const WORDS = { tee: 'Teeing off', walk: 'Walking to their balls', cart: 'Riding to their balls', hit: 'Playing up the hole', sand: 'In a bunker', search: 'Looking for a ball', green: 'On the green', next: 'Heading to the next tee', hold: 'Waiting for the green to clear', tee_wait: 'Waiting on the tee' };

export class Walkers {
  constructor(map, seed = 1) {
    this.map = map; this.seed = seed; this.plans = new Map(); this.mean = [];
    this.byHole = map.holes.map(h => {
      const xs = h.path.map(p => p[0]), ys = h.path.map(p => p[1]), box = [Math.min(...xs) - 70, Math.min(...ys) - 70, Math.max(...xs) + 70, Math.max(...ys) + 70];
      const near = map.areas.filter(a => ['sand', 'wood', 'water'].includes(a.k) && a.p.some(([x, y]) => x > box[0] && x < box[2] && y > box[1] && y < box[3]));
      const green = h.green || null, length = h.path.slice(1).reduce((n, p, i) => n + dist(h.path[i], p), 0);
      return { near, green, cup: green ? middle(green) : h.path.at(-1), length, radius: green ? Math.max(7, Math.min(16, Math.sqrt(green.reduce((n, p) => n + dist(p, middle(green)), 0) / green.length) * 3)) : 11 };
    });
    // What each hole usually takes, so one plan can be called quick or slow.
    for (let h = 0; h < map.holes.length; h++) { let n = 0; for (let k = 0; k < 14; k++) n += this.make(h, 4, rng(9001 + h * 97 + k * 13), k % 2 === 0).length; this.mean[h] = (n / 14) * 0.95; }
  }
  ground(h, p) { for (const a of this.byHole[h].near) if (inside(a.p, p)) return a.k; return null; }

  make(h, size, rand, carts) {
    const { path } = this.map.holes[h], { cup, length, radius } = this.byHole[h], par = this.map.holes[h].par, after = this.map.holes[h + 1]?.path[0] || null;
    const normal = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(6.2832 * rand()), speed = carts ? 3.6 : 1.35; // metres a second
    const pin = [cup[0] + normal() * radius * 0.3, cup[1] + normal() * radius * 0.3], marks = [];
    const people = Array.from({ length: size }, (_, i) => {
      const spot = beside(path, 2 + rand() * 3, (i - (size - 1) / 2) * 4 + normal());
      return { skill: 0.82 + rand() * 0.36, at: spot, along: 0, ball: beside(path, 4, 0), free: 0, on: false, holed: false, keys: [[0, ...spot]], shots: [] };
    });
    const go = (p, t, to, pace = speed) => { // walk there, bending a little on the way
      t = Math.max(t, p.keys.at(-1)[0]); const d = dist(p.at, to), time = d / pace; p.keys.push([t, ...p.at]);
      if (d > 25) { const m = mix(p.at, to, 0.35 + rand() * 0.3), bend = normal() * Math.min(14, d * 0.1); p.keys.push([t + time * 0.5, m[0] + ((to[1] - p.at[1]) / d) * bend, m[1] - ((to[0] - p.at[0]) / d) * bend]); }
      p.keys.push([t + time, ...to]); p.at = to; return t + time;
    };
    const strike = (p, t, first) => {
      const left = Math.max(0, length - p.along), reach = (first ? (par === 3 ? left : 205) : 165) * p.skill * (0.88 + rand() * 0.2), full = left > reach * 1.08;
      const dist2 = full ? reach : left + normal() * Math.max(3, left * 0.07), side = normal() * (first ? 17 : 5 + Math.min(left, reach) * 0.07) / p.skill, from = p.ball;
      p.along = Math.min(length + 14, p.along + Math.max(8, dist2));
      let to = beside(path, Math.min(p.along, length), side); if (p.along >= length - radius * 1.4) to = [pin[0] + normal() * radius * 0.75, pin[1] + normal() * radius * 0.75];
      let lie = this.ground(h, to), tries = 0;
      while (lie === 'water' && tries++ < 5) { to = beside(path, Math.max(0, p.along - 12 * tries), side * (1 - tries * 0.22)); lie = this.ground(h, to); }
      p.ball = to; p.lie = lie; p.on = dist(to, pin) < radius * 1.1 && lie !== 'sand'; p.shots.push([t, from, to]);
      return t;
    };
    // Tee shots, one at a time. Everyone else hangs about beside the tee.
    let t = 15 + rand() * 25; marks.push([0, 'tee']);
    for (const p of [...people].sort(() => rand() - 0.5)) { const home = p.at; go(p, t - 8, beside(path, 4, 0), 1.2); strike(p, t + 22 + rand() * 12, true); t += 30 + rand() * 16; go(p, t, [home[0] + normal() * 2, home[1] + normal() * 2], 1.2); }
    t += 8; marks.push([t, carts ? 'cart' : 'walk']);
    // Up the hole. Furthest from the cup plays first, and everyone walks to their own ball.
    for (let round = 0; round < 7; round++) {
      const playing = people.filter(p => !p.on); if (!playing.length) break;
      let start = t; const arrive = playing.map(p => [p, go(p, t + rand() * 12, [p.ball[0] + normal() * 1.5, p.ball[1] + normal() * 1.5])]);
      for (const p of people.filter(p => p.on)) go(p, t + 10 + rand() * 20, [pin[0] + normal() * radius * 1.2, pin[1] + normal() * radius * 1.2]);
      const lost = arrive.find(([p]) => p.lie === 'wood' && rand() < 0.4) || (rand() < 0.035 ? arrive[Math.floor(rand() * arrive.length)] : null);
      start = Math.min(...arrive.map(a => a[1]));
      if (lost) { // everybody helps look
        const from = lost[1], until = from + 70 + rand() * 110; marks.push([from, 'search']);
        for (const p of people) { let s = Math.max(from, p.keys.at(-1)[0]); s = go(p, s, [lost[0].ball[0] + normal() * 9, lost[0].ball[1] + normal() * 9]); while (s < until) s = go(p, s, [lost[0].ball[0] + normal() * 12, lost[0].ball[1] + normal() * 12], 0.8); }
        t = until; for (const [p] of arrive) if (p !== lost[0]) go(p, t, [p.ball[0] + normal(), p.ball[1] + normal()]); marks.push([t, 'hit']); start = t;
      }
      for (const [p, when] of arrive.sort((a, b) => dist(b[0].ball, pin) - dist(a[0].ball, pin))) {
        const ready = Math.max(start, lost ? start : when, p.keys.at(-1)[0]) + 14 + rand() * 18; if (p.lie === 'sand') marks.push([ready - 12, 'sand']); else if (!lost) marks.push([ready - 10, 'hit']);
        strike(p, ready, false); start = Math.max(start, ready) + 4;
      }
      t = start + 6; if (people.some(p => !p.on)) marks.push([t, carts ? 'cart' : 'walk']);
    }
    for (const p of people) if (!p.on) { p.ball = [pin[0] + normal() * 3, pin[1] + normal() * 3]; p.on = true; }
    // On the green: read it, putt, tap in, step aside.
    const bag = [pin[0] + normal() * 3 + radius * 1.3, pin[1] + radius * 0.8];
    let g = Math.max(...people.map(p => go(p, Math.max(t, p.keys.at(-1)[0]), [p.ball[0] + normal(), p.ball[1] + normal()]))); marks.push([g - 4, 'green']);
    for (const p of [...people].sort((a, b) => dist(b.ball, pin) - dist(a.ball, pin))) {
      const d = dist(p.ball, pin); g = go(p, g, [p.ball[0] + (p.ball[0] - pin[0]) * 0.3, p.ball[1] + (p.ball[1] - pin[1]) * 0.3], 1); g += 12 + rand() * 12; g = go(p, g, [pin[0] + normal() * 0.6, pin[1] + normal() * 0.6], 0.9); if (d > 5 && rand() < 0.5) g += 14; g += 8;
      go(p, g, [pin[0] + normal() * radius * 0.8, pin[1] + normal() * radius * 0.8], 0.9);
    }
    g += 6; marks.push([g, 'next']); let end = g;
    for (const p of people) { let s = Math.max(g, p.keys.at(-1)[0]); s = go(p, s, [bag[0] + normal() * 2, bag[1] + normal() * 2]); if (after) s = go(p, s + 10 + rand() * 12, [after[0] + normal() * 4, after[1] + normal() * 4], Math.max(speed, dist(bag, after) / 170)); end = Math.max(end, s); }
    return { length: end, people: people.map(p => ({ keys: p.keys, shots: p.shots })), marks: marks.sort((a, b) => a[0] - b[0]), carts, leave: g };
  }

  plan(id, h, size = 4) {
    const k = `${id}-${h}`; if (!this.plans.has(k)) this.plans.set(k, this.make(h, size, rng(this.seed * 7919 + id * 131 + h * 17), rng(this.seed + id * 31)() < 0.6));
    return this.plans.get(k);
  }
  // Longer or shorter than this hole usually takes. 1 is usual.
  share(id, h, size) { return Math.max(0.72, Math.min(1.7, this.plan(id, h, size).length / this.mean[h])); }

  // Where everyone in a group is. `p` is their row in the pretend day.
  group(p, size, now) {
    const h = Math.min(17, p.hole), MS = 1000;
    if (p.state === 'in' || p.arr[h] === undefined) return null;
    if (p.state === 'tee') { // standing about, never quite still
      const { path } = this.map.holes[h], t = now / 60000;
      const people = Array.from({ length: size }, (_, i) => { const a = i * 2.4 + p.id + Math.sin(t * 0.5 + i * 1.7) * 0.9, r = 4.5 + i * 1.3 + Math.sin(t * 0.37 + i) * 1.6; return [path[0][0] + Math.cos(a) * r, path[0][1] + Math.sin(a) * r]; });
      return { hole: h + 1, people, doing: 'tee_wait', words: WORDS.tee_wait, shots: [], carts: this.plan(p.id, h, size).carts };
    }
    const plan = this.plan(p.id, h, size), span = p.end[h] - p.off[h], over = now > p.end[h], u = Math.max(0, Math.min(1, (now - p.off[h]) / span));
    // If the green is still busy, hold in the fairway short of it, or stay on the green until it is their turn to leave.
    const t = over ? plan.leave - 1 : u * plan.length, wobble = over ? now / 60000 : 0;
    const beat = now / 9000, people = plan.people.map((q, i) => { const [x, y] = stand(q, t), far = over ? 2 : 0.35; return [x + Math.sin((over ? wobble * 1.3 : beat) + i * 2) * far, y + Math.cos((over ? wobble : beat * 0.8) + i * 1.4) * far]; }); // nobody is ever quite still
    const mark = over ? 'hold' : plan.marks.filter(m => m[0] <= t).at(-1)?.[1] || 'tee', scale = span / plan.length;
    const shots = over ? [] : plan.people.flatMap(q => q.shots.filter(s => t >= s[0] && (t - s[0]) * scale < 45 * MS).map(s => ({ from: s[1], to: s[2], age: ((t - s[0]) * scale) / (45 * MS) })));
    return { hole: h + 1, people, doing: mark, words: WORDS[mark], shots, carts: plan.carts };
  }
}
