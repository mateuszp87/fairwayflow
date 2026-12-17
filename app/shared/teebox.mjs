// Where each set of tees really is. The scorecard says how long the hole plays from the blues. The map has the tee boxes drawn from the air.
// Put the two together and every colour lands on the right box. A golfer can drag one that is wrong, and that always wins.
import { beside, locate } from './walk.mjs';
const YD = 1.09361, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), lengthOf = p => p.slice(1).reduce((n, q, i) => n + dist(q, p[i]), 0);
const centre = p => [p.reduce((n, q) => n + q[0], 0) / p.length, p.reduce((n, q) => n + q[1], 0) / p.length], words = s => String(s || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);

// The boxes that belong to a hole: near its line, before its middle, and not closer to another hole's start.
export function boxesOf(map, hole) {
  const H = map.holes[hole - 1], path = H.path, L = lengthOf(path), a = path[0], b = beside(path, Math.min(L, 60)), n = dist(a, b) || 1, u = [(b[0] - a[0]) / n, (b[1] - a[1]) / n], out = [];
  for (const z of map.areas) {
    if (z.k !== 'tee') continue; const c = centre(z.p), at = locate(path, c), back = (c[0] - a[0]) * u[0] + (c[1] - a[1]) * u[1], along = at.frac > 0 ? at.frac * L : Math.min(0, back), side = at.frac > 0 ? at.side : (c[1] - a[1]) * u[0] - (c[0] - a[0]) * u[1];
    if (Math.abs(side) > 34 || along < -90 || along > L * 0.6) continue;
    if (map.holes.some(o => o !== H && dist(o.path[0], c) + 6 < Math.min(dist(a, c), Math.abs(side) + 12))) continue;
    const spots = z.p.map(p => { const q = locate(path, p); return q.frac > 0 ? q.frac * L : Math.min(0, (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]); }); out.push({ p: z.p, c, along, side, from: Math.min(...spots), to: Math.max(...spots), label: words(z.tee) });
  }
  return out.sort((x, y) => x.along - y.along);
}
const point = (path, along, side) => { if (along >= 0) return beside(path, along, side); const a = path[0], b = beside(path, 40), n = dist(a, b) || 1, u = [(b[0] - a[0]) / n, (b[1] - a[1]) / n]; return [a[0] + u[0] * along - u[1] * side, a[1] + u[1] * along + u[0] * side]; };

const holds = (p, [x, y]) => { let on = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) on = !on; return on; };
// A box that bends can leave the spot just off the grass. Slide it toward the middle until it is on.
const onto = (b, at) => { for (let k = 0; k <= 1; k += 0.1) { const q = [at[0] + (b.c[0] - at[0]) * k, at[1] + (b.c[1] - at[1]) * k]; if (holds(b.p, q)) return q; } return at; };

// One spot for each set: { name, at, yards, how }. how is 'box' on a mapped tee box, 'yards' measured back from the green, 'moved' when someone put it right.
export function teeSpots(map, hole, moved = {}) {
  const H = map.holes[hole - 1], L = lengthOf(H.path), boxes = boxesOf(map, hole);
  return map.tees.map(t => {
    const yards = t.yards[hole - 1], mine = moved[`${t.name}|${hole}`]; if (mine) return { name: t.name, at: mine, yards, how: 'moved' };
    const want = L - yards / YD, name = words(t.name); let best = null;
    for (const b of boxes) { const near = want < b.from ? b.from - want : want > b.to ? want - b.to : 0, said = b.label.length && b.label.some(w => name.includes(w)), cost = said ? near * 0.3 : b.label.length ? near + 12 : near; if (near < (said ? 60 : 26) && (!best || cost < best.cost)) best = { b, cost }; }
    if (!best) return { name: t.name, at: point(H.path, want, 0), yards, how: 'yards' };
    const { b } = best, pad = Math.min(2, (b.to - b.from) / 3), along = Math.max(b.from + pad, Math.min(b.to - pad, want)); return { name: t.name, at: onto(b, point(H.path, along, b.side)), yards, how: 'box' };
  });
}
