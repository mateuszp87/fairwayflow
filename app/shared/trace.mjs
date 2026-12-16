// Works out which tee goes with which green. At hundreds of courses somebody has drawn the greens and tees on the open map, but not the holes.
// The scorecard says how long each hole is and its par, and golfers walk from a green to a tee close by. One order usually fits all of that, and the rest do not.
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), YD = 1.09361;
const mid = p => [p.reduce((n, q) => n + q[0], 0) / p.length, p.reduce((n, q) => n + q[1], 0) / p.length];
function inside(poly, [x, y]) { let hit = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit; } return hit; }

// Two holes' lines should not cross. Golf courses are built so that they do not.
const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cross = (p, q) => turn(p.a, p.b, q.a) * turn(p.a, p.b, q.b) < 0 && turn(q.a, q.b, p.a) * turn(q.a, q.b, p.b) < 0;
export const W = { par3: 9, over: 11, bend4: 5, bend5: 3.6, set: 0.12, rough: 1.1, other: 1.2, near: 260, jump: 0.27, hop: 130, turnHop: 1.1, cross: 0.8, sameTee: 0.8, home: 330, nine: 900 };

// How badly a tee and a green, this far apart in a straight line, fit a hole of this length. A bend makes the straight line shorter, never longer.
function misfit(d, yards, par) { const r = d / yards - 1; return par === 3 ? Math.abs(r) * W.par3 : r > 0 ? r * W.over : Math.max(0, -r - 0.02) * (par === 4 ? W.bend4 : W.bend5); }

// greens and fairways are outlines, tees are points, in metres. `tees` on the card: every set of yards it has, because any of them could be the box on the map.
export function trace({ greens, tees, fairways = [], rough = [] }, card, { beam = 700 } = {}) {
  const N = card.pars.length, G = greens.map(p => (p.length > 2 ? mid(p) : p[0])); if (G.length < N || tees.length < N * 0.6) return null;
  const box = fairways.map(p => ({ p, b: [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))] })), mown = q => box.some(f => q[0] >= f.b[0] && q[0] <= f.b[2] && q[1] >= f.b[1] && q[1] <= f.b[3] && inside(f.p, q)), wet = q => rough.some(p => inside(p, q));
  // Every tee and green that could be a hole, once: how far, and how much of the way is mown.
  const pairs = []; for (const [t, a] of tees.entries()) for (const [g, b] of G.entries()) { const d = dist(a, b); if (d < 55 || d > 590) continue; let cut = 0, n = 0, other = 0; for (let k = 0.3; k < 0.92; k += 0.1) { n++; const q = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; if (box.length && mown(q)) cut++; } for (const [o, c] of G.entries()) if (o !== g) { const k = ((c[0] - a[0]) * (b[0] - a[0]) + (c[1] - a[1]) * (b[1] - a[1])) / (d * d); if (k > 0.12 && k < 0.95 && dist(c, [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]) < 16) other++; } pairs.push({ t, g, a, b, yd: d * YD, cut: box.length ? cut / n : 0.5, other }); }
  const choices = card.pars.map((par, i) => pairs.map(p => { const e = Math.min(...card.yards.map((set, k) => misfit(p.yd, set[i], par) + k * W.set)); return { ...p, cost: e + (par > 3 ? (1 - p.cut) * W.rough : 0) + p.other * W.other }; }).filter(p => p.cost < 2.6).sort((a, b) => a.cost - b.cost).slice(0, 90));
  if (choices.filter(c => !c.length).length) return null;
  const walk = (from, to) => { const d = dist(from, to); return d < 70 ? d / W.near : W.jump + (d - 70) / W.hop; };
  let best = [{ cost: 0, used: 0n, way: [] }];
  for (let i = 0; i < N; i++) {
    const next = []; for (const s of best) { const last = s.way.at(-1); for (const p of choices[i]) { const bit = 1n << BigInt(p.g); if (s.used & bit) continue; const hop = last ? (i === 9 && N === 18 ? Math.min(W.turnHop, walk(last.b, p.a)) : Math.min(3, walk(last.b, p.a))) : 0; let clash = 0; for (const o of s.way) { if (cross(o, p)) clash += W.cross; if (o.t === p.t || dist(o.a, p.a) < 12) clash += W.sameTee; } next.push({ cost: s.cost + p.cost + hop + clash, used: s.used | bit, way: [...s.way, p] }); } }
    if (!next.length) return null; next.sort((a, b) => a.cost - b.cost);
    // Keep different ideas alive, not seven hundred copies of the same one with another tee box.
    const seen = new Map(); best = []; for (const s of next) { const k = `${s.used}/${s.way.at(-1).g}`, n = seen.get(k) || 0; if (n >= 2) continue; seen.set(k, n + 1); best.push(s); if (best.length >= beam) break; }
  }
  // Play comes back to the clubhouse: the first tee, the ninth green and the last green are usually near each other.
  for (const s of best) { const first = s.way[0].a; s.cost += Math.min(1.2, dist(s.way.at(-1).b, first) / W.home) + (N === 18 ? Math.min(0.6, dist(s.way[8].b, first) / W.nine) : 0); }
  best.sort((a, b) => a.cost - b.cost); const top = best[0], order = s => s.way.map(p => p.g).join(), rival = best.find(s => order(s) !== order(top)), differ = rival ? rival.way.filter((p, i) => p.g !== top.way[i].g).length : 0;
  return { holes: top.way.map(p => ({ tee: p.t, green: p.g, yards: p.yd })), cost: top.cost / N, margin: rival ? rival.cost - top.cost : 9, differ };
}
