// The smart caddie. It hits a few hundred pretend shots with each club, using how far this golfer really hits it and how much that varies,
// looks at where they land on this hole's map, and picks the club and line that should leave the lowest score. It is an estimate, and it says so.
import { beside, locate } from './walk.mjs';
const YD = 1.09361, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), lengthOf = p => p.slice(1).reduce((n, q, i) => n + dist(q, p[i]), 0);
const inside = (p, [x, y]) => { let on = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) on = !on; return on; };
const cupOf = h => { const g = h.green; if (!g?.length) return h.path.at(-1); return [g.reduce((n, p) => n + p[0], 0) / g.length, g.reduce((n, p) => n + p[1], 0) / g.length]; };
// Even spread without luck: the same question always gets the same answer.
const NORMAL = (() => { const out = []; for (let i = 0; i < 240; i++) { const a = Math.sqrt(-2 * Math.log((i + 0.5) / 240)), b = i * 2.399963; out.push([a * Math.cos(b), a * Math.sin(b)]); } return out; })();

// How much a club varies. Their own shots say it once there are five. Until then, what is usual for an everyday golfer.
export function spreadOf(shots, club, yards) {
  const mine = shots.filter(s => s.club === club).slice(0, 20), n = mine.length, usual = { long: yards * 0.075 + 3, wide: yards * 0.072 + 2, n };
  if (n < 5) return usual;
  const mean = mine.reduce((a, s) => a + s.yards, 0) / n, sd = Math.sqrt(mine.reduce((a, s) => a + (s.yards - mean) ** 2, 0) / (n - 1)), sides = mine.filter(s => typeof s.side === 'number'), w = Math.min(1, n / 15);
  const wide = sides.length >= 5 ? Math.sqrt(sides.reduce((a, s) => a + s.side ** 2, 0) / sides.length) : null, lean = sides.length >= 5 ? sides.reduce((a, s) => a + s.side, 0) / sides.length : 0;
  return { long: usual.long * (1 - w) + Math.max(4, sd) * w, wide: wide === null ? usual.wide : usual.wide * (1 - w) + Math.max(4, wide) * w, lean: lean * w, n };
}
// Shots left from a spot, for an everyday golfer. Only the differences between two places matter here.
const left = (yards, lie) => (lie === 'green' ? 1.2 + Math.min(1.1, Math.sqrt(Math.max(1, yards * 3)) * 0.1) : (yards < 30 ? 2.55 + yards * 0.012 : 2.72 + yards * 0.0078) + { fairway: 0, tee: 0, rough: 0.17, sand: 0.5, trees: 0.65, water: 1.15 }[lie]);
// Downhill or downwind it goes further than its number, so it lands further along.
const carried = (H, from, start, L, reach, plays) => { let out = reach; if (plays) for (let i = 0; i < 5; i++) { const to = beside(H.path, Math.min(L, start + out)); if (!to) break; out = Math.max(reach * 0.7, Math.min(reach * 1.4, out + (reach - plays(from, to)) * 0.8)); } return out; };
export function lieAt(near, p, hole) {
  for (const k of ['green', 'sand', 'water', 'fairway', 'tee', 'wood']) if (near[k].some(a => inside(a, p))) return k === 'wood' ? 'trees' : k;
  const at = locate(hole.path, p), L = lengthOf(hole.path); if (!near.fairway.length && Math.abs(at.side) < 16 && at.frac * L > 60) return 'fairway';
  return Math.abs(at.side) > 48 ? 'trees' : 'rough';
}
export const around = (map, hole) => { const out = { green: hole.green ? [hole.green] : [], sand: [], water: [], fairway: [], tee: [], wood: [] }; for (const a of map.areas) if (out[a.k] && a.k !== 'green' && a.p.some(p => Math.abs(locate(hole.path, p).side) < 110)) out[a.k].push(a.p); return out; };

// clubs: [{ name, yards }] they carry, with real distances where known. `plays(a, b)` turns ground distance into played metres, when hills and wind are known.
export function advise({ map, hole, from, clubs, shots = [], plays = null }) {
  const H = map.holes[hole - 1], cup = cupOf(H), L = lengthOf(H.path), start = locate(H.path, from).frac * L, away = dist(from, cup), near = around(map, H), tries = [], tee = start < 25; if (away * YD < 30) return null;
  for (const c of clubs) {
    if (!(c.yards > 0)) continue; const reach = c.yards / YD; if (c.name === 'Driver' && !tee) continue; if (reach > (plays ? plays(from, cup) : away) * 1.16 && reach > 60) continue;
    const s = spreadOf(shots, c.name, c.yards), green = Math.abs((plays ? plays(from, cup) : away) - reach) < 16, ground = carried(H, from, start, L, reach, plays), where = beside(H.path, Math.min(L, start + ground)), lines = green ? [[cup, 'the middle of the green']] : [0, -11, 11].map(side => [beside(H.path, Math.min(L - 5, start + ground), side), side === 0 ? 'the middle' : side < 0 ? 'the left side' : 'the right side']); if (!where) continue;
    for (const [to, name] of lines) {
      const d = dist(from, to) || 1, u = [(to[0] - from[0]) / d, (to[1] - from[1]) / d], slope = plays ? plays(from, to) / d : 1, go = reach / Math.max(0.7, Math.min(1.4, slope)), hit = { green: 0, fairway: 0, rough: 0, sand: 0, water: 0, trees: 0, tee: 0 }; let sum = 0;
      for (const [a, b] of NORMAL) { const f = go + (a * s.long) / YD, w = ((b * s.wide) + (s.lean || 0)) / YD, p = [from[0] + u[0] * f - u[1] * w, from[1] + u[1] * f + u[0] * w], lie = lieAt(near, p, H); hit[lie]++; sum += 1 + left(dist(p, cup) * YD, lie); }
      const n = NORMAL.length, pc = k => hit[k] / n; tries.push({ club: c.name, yards: c.yards, at: to, aim: name, side: name, carry: go, score: sum / n, good: pc('fairway') + pc('green') + pc('tee'), green: pc('green'), water: pc('water'), sand: pc('sand'), trees: pc('trees'), shots: s.n, toGreen: green });
    }
  }
  tries.sort((a, b) => a.score - b.score); const best = tries[0]; if (!best) return null;
  const others = []; for (const t of tries) if (t.club !== best.club && !others.some(o => o.club === t.club)) others.push(t);
  return { ...best, others: others.slice(0, 2), why: why(best, others[0]), known: best.shots >= 5 };
}
const odds = p => (p < 0.04 ? null : p < 0.5 ? `1 in ${Math.max(2, Math.round(1 / p))}` : 'half');
export function why(a, b) {
  const wet = b && b.water - a.water > 0.05 && odds(b.water), sand = b && b.sand - a.sand > 0.08 && odds(b.sand), trees = b && b.trees - a.trees > 0.08 && odds(b.trees), said = b?.club.toLowerCase();
  if (wet) return `About ${wet} ${said} shots would find the water.`; if (sand) return `About ${sand} ${said} shots would find sand.`; if (trees) return `About ${trees} ${said} shots would end up in the trees.`;
  if (a.toGreen) return `About ${Math.round(a.green * 10)} in 10 should finish on the green.`;
  return a.good >= 0.95 ? 'It should nearly always stay in play.' : `About ${Math.max(1, Math.round(a.good * 10))} in 10 should find the fairway.`;
}
