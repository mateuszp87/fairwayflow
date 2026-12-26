// The course map both apps share. The ground is a real photo from above. Where there is none, or no signal, it is drawn from the layout instead.
// On top of it go the live parts: people, your spot, the target you drag, and distances.
import { HUES } from './badge.mjs';
import { WALKER } from './walkers.mjs';
import { html, useState, useEffect, useRef } from './vendor/preact.js';
import { beside, locate, rng } from '../shared/walk.mjs';
import { skyOver, inReach } from './sky.mjs';
// The golfer app reads in Inter; the course site keeps its own font.
const FACE = () => (typeof document !== 'undefined' && document.querySelector('.golfer,.a-home') ? '"Inter"' : '"DM Sans"');

const YD = 1.09361, TAU = Math.PI * 2, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Scoped presentation controls for the website walkthrough. Ordinary maps keep their native camera.
const scenes = new WeakMap();
export const sceneOf = root => scenes.get(root?.matches('.gmap') ? root : root?.querySelector('.gmap'));
export const lengthOf = path => path.slice(1).reduce((n, p, i) => n + dist(path[i], p), 0);
export const centre = p => [p.reduce((n, q) => n + q[0], 0) / p.length, p.reduce((n, q) => n + q[1], 0) / p.length];
export const cupOf = h => (h.green ? centre(h.green) : h.path.at(-1));
export const yards = (a, b) => Math.round(dist(a, b) * YD);
export const inside = (poly, [x, y]) => { let hit = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit; } return hit; };

// Where today's flag is, from what the grounds crew set: front, middle or back, and left, center or right.
export function pinAt(hole, pin) {
  if (pin?.at) return pin.at; const c = cupOf(hole); if (!pin || !hole.green) return c;
  const a = hole.path.at(-2) || hole.path[0], len = dist(a, c) || 1, ux = (c[0] - a[0]) / len, uy = (c[1] - a[1]) / len, r = Math.sqrt(Math.abs(hole.green.reduce((n, p, i) => { const q = hole.green[(i + 1) % hole.green.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2 / Math.PI) * 0.55;
  const f = { front: -r, middle: 0, back: r }[pin.depth], s = { left: -r, center: 0, right: r }[pin.side]; return [c[0] + ux * f - uy * s, c[1] + uy * f + ux * s];
}

// ---------- Ground ----------
// Drawn like a page in a yardage book: pale paper, quiet greens, fine lines, and real contours where the ground has been surveyed.
const LOOK = { rough: '#e9eedb', cut: '#d7e2bd', fairway: '#c3d69f', tee: '#b9cf92', fringe: '#b2cc88', green: '#93bd68', sand: '#f4e8bf', sandEdge: '#b39b58', water: '#b4d4de', waterEdge: '#6f9fb0', path: '#cfc8b1', house: '#d6d2c4', wood: '#d5e0be' };
const TREES = ['#b4c997', '#bacd9e', '#aec491'], INK = '#1d3328';
// Contour lines, one each metre and a heavier one each five. Worked out once for a course.
const lines = new WeakMap();
function contours(grid) {
  if (lines.has(grid)) return lines.get(grid); const thin = new Path2D(), bold = new Path2D(), { w, h, z, x0, y0, step } = grid; let lo = Infinity, hi = -Infinity; for (const v of z) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const gap = hi - lo > 90 ? 2 : 1, X = i => x0 + (i + 0.5) * step, Y = j => y0 + (j + 0.5) * step;
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const k = j * w + i, a = z[k], b = z[k + 1], c = z[k + w + 1], d = z[k + w], m0 = Math.min(a, b, c, d), m1 = Math.max(a, b, c, d); for (let v = Math.ceil(m0 / gap) * gap; v < m1; v += gap) { const at = []; if ((a < v) !== (b < v)) at.push([X(i + (v - a) / (b - a)), Y(j)]); if ((b < v) !== (c < v)) at.push([X(i + 1), Y(j + (v - b) / (c - b))]); if ((d < v) !== (c < v)) at.push([X(i + (v - d) / (c - d)), Y(j + 1)]); if ((a < v) !== (d < v)) at.push([X(i), Y(j + (v - a) / (d - a))]); const path = Math.round(v / gap) % 5 === 0 ? bold : thin; for (let n = 0; n + 1 < at.length; n += 2) { path.moveTo(...at[n]); path.lineTo(...at[n + 1]); } } }
  const out = { thin, bold }; lines.set(grid, out); return out;
}
const made = new WeakMap();
const poly = (path, p) => { p.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y))); path.closePath(); };

function ground(map) {
  if (made.has(map)) return made.get(map);
  const of = k => { const path = new Path2D(); for (const a of map.areas) if (a.k === k) poly(path, a.p); return path; }, rand = rng(map.w * 31 + map.h), trees = (map.trees || []).map(([x, y]) => [x, y, 3.1 + rand() * 2.4]);
  const clear = map.areas.filter(a => !['wood'].includes(a.k)).map(a => ({ p: a.p, b: [Math.min(...a.p.map(q => q[0])) - 4, Math.min(...a.p.map(q => q[1])) - 4, Math.max(...a.p.map(q => q[0])) + 4, Math.max(...a.p.map(q => q[1])) + 4] })), free = p => !clear.some(c => p[0] > c.b[0] && p[0] < c.b[2] && p[1] > c.b[1] && p[1] < c.b[3] && inside(c.p, p));
  // Woods on the map are just an outline, so fill them with trees. Close together at the edge, where people see them.
  for (const a of map.areas) if (a.k === 'wood') { const xs = a.p.map(p => p[0]), ys = a.p.map(p => p[1]), x0 = Math.max(-700, Math.min(...xs)), x1 = Math.min(map.w + 700, Math.max(...xs)), y0 = Math.max(-500, Math.min(...ys)), y1 = Math.min(map.h + 500, Math.max(...ys));
    for (let y = y0; y < y1; y += 11) for (let x = x0; x < x1; x += 11) { const far = x < -160 || x > map.w + 160 || y < -160 || y > map.h + 160, p = [x + (rand() - 0.5) * 8, y + (rand() - 0.5) * 8]; if (far && rand() < 0.45) continue; if (trees.length < 26000 && inside(a.p, p) && (far || free(p))) trees.push([...p, (far ? 5 : 3.6) + rand() * 3.2]); } }
  // Trees are drawn in squares, so a phone only draws the ones it is looking at.
  trees.sort((a, b) => a[1] - b[1]); const tiles = new Map();
  trees.forEach(([x, y, r], i) => { const k = i % 3, key = `${Math.floor(x / 160)},${Math.floor(y / 160)}`; let t = tiles.get(key); if (!t) tiles.set(key, (t = { x: (Math.floor(x / 160) + 0.5) * 160, y: (Math.floor(y / 160) + 0.5) * 160, tops: TREES.map(() => new Path2D()) })); t.tops[k].moveTo(x + r, y); t.tops[k].arc(x, y, r, 0, TAU); });
  // Mown stripes run across each fairway, square to the way the hole is played.
  const stripes = []; const fairways = map.areas.filter(a => a.k === 'fairway');
  const heading = c => { let best = null; for (const h of map.holes) { const at = locate(h.path, c); if (!best || at.d < best.d) { const a = beside(h.path, Math.max(0, at.frac * lengthOf(h.path) - 8)), b = beside(h.path, at.frac * lengthOf(h.path) + 8); best = { d: at.d, a: Math.atan2(b[1] - a[1], b[0] - a[0]) }; } } return best.a; };
  for (const f of fairways) { const c = centre(f.p), clip = new Path2D(); poly(clip, f.p); stripes.push({ clip, c, a: heading(c), r: Math.max(...f.p.map(p => dist(p, c))) + 8 }); }
  const bare = new Path2D(); for (const h of map.holes) if (h.par > 3 && !fairways.some(f => inside(f.p, beside(h.path, lengthOf(h.path) * 0.6)))) { const l = lengthOf(h.path), n = 8; for (let i = 0; i <= n; i++) { const p = beside(h.path, 60 + ((l - 85) * i) / n); i ? bare.lineTo(...p) : bare.moveTo(...p); } }
  const paths = new Path2D(); for (const p of map.paths || []) p.forEach((q, i) => (i ? paths.lineTo(...q) : paths.moveTo(...q)));
  const out = { wood: of('wood'), water: of('water'), fairway: of('fairway'), tee: of('tee'), sand: of('sand'), green: of('green'), house: of('house'), tiles: [...tiles.values()], stripes, bare, paths, trees: trees.length };
  made.set(map, out); return out;
}
let speckle;
function grain() { if (speckle) return; const t = document.createElement('canvas'); t.width = t.height = 96; const x = t.getContext('2d'), r = rng(5); for (let i = 0; i < 420; i++) { x.fillStyle = r() < 0.5 ? '#ffffff12' : '#1f3d1a14'; const q = 1 + r() * 3.4; x.beginPath(); x.arc(r() * 96, r() * 96, q, 0, TAU); x.fill(); } speckle = t; }
function paintGround(c, map, s, eye, grid = null) {
  const g = ground(map), big = 4000;
  c.fillStyle = LOOK.rough; c.fillRect(-big, -big, big * 2 + map.w, big * 2 + map.h);
  grain();
  if (s < 1.6) { const p = c.createPattern(speckle, 'repeat'); p.setTransform(new DOMMatrix().scale(0.45)); c.fillStyle = p; c.fillRect(-400, -400, map.w + 800, map.h + 800); }
  c.lineJoin = c.lineCap = 'round';
  c.fillStyle = LOOK.wood; c.fill(g.wood);
  c.strokeStyle = LOOK.waterEdge; c.lineWidth = 3; c.fillStyle = LOOK.water; c.fill(g.water); c.stroke(g.water);
  c.strokeStyle = LOOK.cut; c.lineWidth = 9; c.stroke(g.fairway); c.strokeStyle = LOOK.cut; c.lineWidth = 40; c.stroke(g.bare); c.strokeStyle = LOOK.fairway; c.lineWidth = 32; c.stroke(g.bare);
  c.fillStyle = LOOK.fairway; c.fill(g.fairway);
  if (s < 1.9) for (const f of g.stripes) { c.save(); c.clip(f.clip); c.translate(...f.c); c.rotate(f.a); c.fillStyle = '#ffffff38'; for (let x = -f.r; x < f.r; x += 18) c.fillRect(x, -f.r, 9, f.r * 2); c.restore(); }
  c.strokeStyle = LOOK.path; c.lineWidth = 2; c.stroke(g.paths);
  c.strokeStyle = LOOK.cut; c.lineWidth = 3; c.stroke(g.tee); c.fillStyle = LOOK.tee; c.fill(g.tee);
  c.strokeStyle = LOOK.fringe; c.lineWidth = 7; c.stroke(g.green); c.fillStyle = LOOK.green; c.fill(g.green); c.strokeStyle = '#4f7a34'; c.lineWidth = s; c.stroke(g.green); c.strokeStyle = '#8aa663'; c.lineWidth = 0.8 * s; c.stroke(g.fairway);
  c.fillStyle = LOOK.sand; c.fill(g.sand); c.strokeStyle = LOOK.sandEdge; c.lineWidth = Math.max(0.7, s * 0.7); c.stroke(g.sand);
  c.save(); c.translate(1.6, 2); c.fillStyle = '#1b2b1a40'; c.fill(g.house); c.restore(); c.fillStyle = LOOK.house; c.fill(g.house); c.strokeStyle = '#8f8a78'; c.lineWidth = 0.6; c.stroke(g.house);
  const see = g.tiles.filter(t => Math.hypot(t.x - eye[0], t.y - eye[1]) < eye[2] + 120); c.globalAlpha = 0.5; c.fillStyle = TREES[0]; for (const t of see) for (const p of t.tops) c.fill(p); c.globalAlpha = 1;
  if (grid) { const k = contours(grid); c.strokeStyle = '#7a6a3c'; c.globalAlpha = 0.5; c.lineWidth = 0.8 * s; c.stroke(k.thin); c.globalAlpha = 0.85; c.lineWidth = 1.3 * s; c.stroke(k.bold); c.globalAlpha = 1; }
}
export const hasPhoto = inReach, keepPhotos = map => skyOver(map).keep();

// On a photo, the land around the course is darkened a little, so the holes stand out.
const shades = new WeakMap(), STEP = 5, EDGE = 1400;
function shade(map) {
  if (shades.has(map)) return shades.get(map); const t = document.createElement('canvas'); t.width = Math.ceil((map.w + EDGE * 2) / STEP); t.height = Math.ceil((map.h + EDGE * 2) / STEP); const c = t.getContext('2d');
  c.fillStyle = '#0a1a12'; c.globalAlpha = 0.5; c.fillRect(0, 0, t.width, t.height); c.globalAlpha = 1; c.globalCompositeOperation = 'destination-out'; c.scale(1 / STEP, 1 / STEP); c.translate(EDGE, EDGE); c.lineCap = c.lineJoin = 'round';
  const all = new Path2D(); for (const h of map.holes) h.path.forEach((p, i) => (i ? all.lineTo(...p) : all.moveTo(...p))); const clear = new Path2D(); for (const a of map.areas) if (['green', 'fairway', 'tee'].includes(a.k)) poly(clear, a.p);
  for (let i = 0; i < 16; i++) { c.strokeStyle = c.fillStyle = `rgba(0,0,0,${0.09 + i * 0.012})`; c.lineWidth = 215 - i * 9; c.stroke(all); c.lineWidth = 120 - i * 7; c.stroke(clear); c.fill(clear); }
  shades.set(map, t); return t;
}

// Looking at one hole, everything that is not that hole steps back. Only the last few are kept.
const lamps = new Map();
function spot(map, hole, lit) {
  const key = `${map.id}/${hole}/${lit}`; if (lamps.has(key)) return lamps.get(key); const H = map.holes[hole - 1], L = lengthOf(H.path), xs = H.path.map(p => p[0]), ys = H.path.map(p => p[1]), m = 650, q = 6, x0 = Math.min(...xs) - m, y0 = Math.min(...ys) - m, w = Math.max(...xs) + m - x0, h = Math.max(...ys) + m - y0, t = document.createElement('canvas'); t.width = Math.ceil(w / q); t.height = Math.ceil(h / q); const c = t.getContext('2d');
  c.fillStyle = lit ? '#08150e' : '#f4f6ea'; c.fillRect(0, 0, t.width, t.height); c.globalCompositeOperation = 'destination-out'; c.scale(1 / q, 1 / q); c.translate(-x0, -y0); c.lineCap = c.lineJoin = 'round'; const way = new Path2D(); H.path.forEach((p, i) => (i ? way.lineTo(...p) : way.moveTo(...p)));
  const mine = new Path2D(); for (const a of map.areas) { if (!['green', 'fairway', 'tee', 'sand'].includes(a.k)) continue; const g = centre(a.p), at = locate(H.path, g); if (Math.abs(at.side) < (a.k === 'sand' ? 34 : 26) && (at.frac < 0.999 || dist(g, cupOf(H)) < 45) && !map.holes.some(o => o !== H && locate(o.path, g).d + 4 < at.d)) poly(mine, a.p); }
  for (let i = 0; i < 14; i++) { c.strokeStyle = c.fillStyle = `rgba(0,0,0,${0.1 + i * 0.016})`; c.lineWidth = 150 - i * 7.5; c.stroke(way); c.lineWidth = 62 - i * 4; c.stroke(mine); c.fill(mine); }
  const out = { t, x0, y0, w, h }; lamps.set(key, out); if (lamps.size > 4) lamps.delete(lamps.keys().next().value); return out;
}
// Close to a green the photo runs out of detail. The outlines of the green, its bunkers and the water do not, so they are drawn over it, crisp at any size.
export const soft = (path, p) => { const n = p.length, m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; path.moveTo(...m(p[n - 1], p[0])); for (let i = 0; i < n; i++) path.quadraticCurveTo(...p[i], ...m(p[i], p[(i + 1) % n])); path.closePath(); };
export const trim = p => (p.length > 3 && dist(p[0], p.at(-1)) < 0.2 ? p.slice(0, -1) : p);
export function greenAxis(hole) { // how deep and how wide it is, the way you come in
  const c = cupOf(hole), L = lengthOf(hole.path), b = beside(hole.path, Math.max(0, L - 60)), n = dist(c, b) || 1, u = [(c[0] - b[0]) / n, (c[1] - b[1]) / n], g = hole.green || [c], along = g.map(p => (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1]), across = g.map(p => (p[1] - c[1]) * u[0] - (p[0] - c[0]) * u[1]), at = (f, s) => [c[0] + u[0] * f - u[1] * s, c[1] + u[1] * f + u[0] * s];
  const f0 = Math.min(...along), f1 = Math.max(...along), s0 = Math.min(...across), s1 = Math.max(...across); return { u, c, front: at(f0, 0), back: at(f1, 0), left: at(0, s0), right: at(0, s1), deep: (f1 - f0) * YD, wide: (s1 - s0) * YD };
}
function paintGreen(c, map, hole, k) {
  grain();
  const at = cupOf(hole), near = map.areas.filter(a => ['sand', 'water', 'green'].includes(a.k) && a.p.some(p => dist(p, at) < 75)), shape = kind => { const path = new Path2D(); for (const a of near) if (a.k === kind) soft(path, trim(a.p)); return path; };
  const sand = shape('sand'), water = shape('water'), green = shape('green'), { u } = greenAxis(hole); c.save(); c.globalAlpha = k; c.lineJoin = 'round';
  c.fillStyle = '#3f84a6c7'; c.fill(water); c.strokeStyle = '#cfe9f5b3'; c.lineWidth = 0.35; c.stroke(water);
  c.strokeStyle = '#5f7c47'; for (const w of [15, 12.5, 10, 8, 6, 4.5]) { c.globalAlpha = k * 0.24; c.lineWidth = w; c.stroke(green); c.lineWidth = w * 0.8; c.stroke(sand); } c.globalAlpha = k * 0.75; c.strokeStyle = '#739a55'; c.lineWidth = 2.6; c.stroke(green); c.globalAlpha = k;
  c.save(); c.shadowColor = '#10240f73'; c.shadowBlur = 6; c.fillStyle = '#86bb68'; c.globalAlpha = k * 0.88; c.fill(green); c.restore();
  c.save(); c.clip(green); c.translate(...at); c.rotate(Math.atan2(u[1], u[0])); c.fillStyle = '#ffffff17'; for (let x = -42; x < 42; x += 3.4) c.fillRect(-60, x, 120, 1.7); const glow = c.createRadialGradient(0, 0, 2, 0, 0, 26); glow.addColorStop(0, '#f4ffdb2e'); glow.addColorStop(1, '#1d3d1a1f'); c.fillStyle = glow; c.fillRect(-60, -60, 120, 120); if (speckle) { const p = c.createPattern(speckle, 'repeat'); p.setTransform(new DOMMatrix().scale(0.05)); c.globalAlpha = k * 0.5; c.fillStyle = p; c.fillRect(-60, -60, 120, 120); } c.restore();
  c.fillStyle = '#e3d3aa'; c.fill(sand); c.save(); c.clip(sand); if (speckle) { const p = c.createPattern(speckle, 'repeat'); p.setTransform(new DOMMatrix().scale(0.07)); c.fillStyle = p; c.fillRect(at[0] - 90, at[1] - 90, 180, 180); } c.shadowColor = '#6b5427'; c.shadowBlur = 8; c.shadowOffsetX = 3; c.shadowOffsetY = 4; c.strokeStyle = '#8f7644'; c.lineWidth = 0.9; c.stroke(sand); c.restore(); c.strokeStyle = '#59743fb3'; c.lineWidth = 0.5; c.stroke(sand); c.restore();
}
// A still picture of one hole, for lists. It paints again when a sharper photo arrives, and only while it is on the screen.
export function HoleView({ map, hole, photo = true, flat = false, trail = null, grid = null, show = y => y }) {
  const ref = useRef(); useEffect(() => {
    const el = ref.current, sky = photo && inReach(map) ? skyOver(map) : null; let on = false, timer; const paint = () => {
      const w = el.clientWidth, h = el.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (!on || !w) return; el.width = w * d; el.height = h * d; const o = map.holes[hole - 1], c = el.getContext('2d'), cup = cupOf(o), t = o.path[0], up = flat ? el.parentElement.querySelector('.n-top p') : null, top = up ? up.offsetTop + up.offsetParent.offsetTop * (up.offsetParent !== el.parentElement) + up.offsetHeight + 4 : 0, room = h - 54 - top, a = (flat ? 0 : -Math.PI / 2) - Math.atan2(cup[1] - t[1], cup[0] - t[0]), q = [...o.path, ...(o.green || [])].map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]), xs = q.map(p => p[0]), ys = q.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), s = flat ? Math.max((x1 - x0 + 34) / w, (y1 - y0 + 16) / room) : Math.max((x1 - x0 + 46) / w, (y1 - y0 + 24) / (h - 44)), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, m = [mx * Math.cos(-a) - my * Math.sin(-a), mx * Math.sin(-a) + my * Math.cos(-a)], oy = flat ? top + room / 2 : (h - 34) / 2 + 2;
      c.setTransform(d, 0, 0, d, 0, 0); c.translate(w / 2, oy); c.rotate(a); c.scale(1 / s, 1 / s); c.translate(-m[0], -m[1]); const eye = [m[0], m[1], Math.hypot(w, h) * s * 0.72]; c.imageSmoothingQuality = 'high';
      if (!sky || sky.state === 'off') paintGround(c, map, s, eye, grid); else { c.fillStyle = '#46553f'; c.fillRect(m[0] - 2000, m[1] - 2000, 4000, 4000); sky.paint(c, s, d, eye, hole); }
      c.lineJoin = c.lineCap = 'round'; c.beginPath(); o.path.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); const way = trail?.length ? trail.flatMap((q, i) => (i === 0 ? [q.from, q.to] : [q.to])).filter(Boolean) : null; if (way) { c.globalAlpha = 0.35; } c.strokeStyle = '#f4f2e6e6'; c.lineWidth = 1.5 * s; c.stroke(); c.globalAlpha = 1; if (way) { for (const [w2, col] of [[5, '#0c1c1566'], [2.4, '#ffffff']]) { c.beginPath(); way.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.strokeStyle = col; c.lineWidth = w2 * s; c.stroke(); } for (const p of way.slice(1)) { c.beginPath(); c.arc(...p, 4 * s, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#0c1c15'; c.lineWidth = 1.4 * s; c.stroke(); } if (flat) trail.forEach(q => { if (!q.to || dist(q.from, q.to) < 46 * s) return; const m = [(q.from[0] + q.to[0]) / 2, (q.from[1] + q.to[1]) / 2], text = `${show(yards(q.from, q.to))}`; c.save(); c.translate(...m); c.rotate(-a); c.scale(s, s); c.font = NUM(17); c.textAlign = 'center'; c.textBaseline = 'middle'; const w2 = c.measureText(text).width + 14; c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(-w2 / 2, -11, w2, 22, 8); c.fill(); c.fillStyle = '#2a2006'; c.fillText(text, 0, 0.5); c.restore(); }); } for (const [p, r, col] of [[t, 2.6, '#f4f2e6'], [cup, 3.4, '#e0492f']]) { c.beginPath(); c.arc(...p, r * s, 0, TAU); c.fillStyle = col; c.fill(); }
    }, soon = () => { clearTimeout(timer); timer = setTimeout(paint, 160); }, eye = new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on) soon(); }, { rootMargin: '120px' }); eye.observe(el); sky?.watch.add(soon); return () => { eye.disconnect(); sky?.watch.delete(soon); clearTimeout(timer); };
  }, [map, hole, photo, flat, trail, grid]); return html`<canvas ref=${ref} aria-hidden="true"/>`;
}

// ---------- The part people touch ----------
const COLOUR = { front: '#ffffff', ok: '#22332a', me: '#1f6feb', ahead: '#22332a', other: '#22332a', bad: '#a5493a', wait: '#b5683a', late: '#5d6b62', unsure: '#8a948d' };
// The green view's slope colours: flat green, then yellow, orange and red as it gets steeper (slope as a fraction).
const mixc = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, k)))), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const slopeColour = s => { const A = [107, 199, 102], B = [250, 230, 102], C = [252, 148, 66], D = [224, 69, 61], c = s < 0.025 ? mixc(A, B, sm(0.008, 0.025, s)) : s < 0.045 ? mixc(B, C, sm(0.025, 0.045, s)) : mixc(C, D, sm(0.045, 0.07, s)); return `rgb(${c[0]},${c[1]},${c[2]})`; };
const NUM = n => `700 ${Math.round(n * 0.93 * 10) / 10}px ${FACE()},system-ui,sans-serif`, lil = () => `650 13px ${FACE()},system-ui,sans-serif`;
const easeOut = k => 1 - (1 - k) ** 3;
// Positions arrive in steps, a few times a second at best. Everything on the map glides after them with a little weight, so nothing jumps.
function glide(all, id, to, dt, lag, jump = 260) {
  let g = all.get(id); if (!g || dist([g.x, g.y], to) > jump || calm()) { g = { x: to[0], y: to[1], vx: 0, vy: 0, a: g ? 0.15 : all.ready ? 0 : 1 }; all.set(id, g); }
  if (dt > 0) { const w = 2 / lag, q = w * dt, k = 1 / (1 + q + 0.48 * q * q + 0.235 * q * q * q); for (const [p, v, t] of [['x', 'vx', to[0]], ['y', 'vy', to[1]]]) { const d = g[p] - t, m = (g[v] + w * d) * dt; g[v] = (g[v] - w * m) * k; g[p] = t + (d + m) * k; } g.a = Math.min(1, g.a + dt * 2.4); }
  return g;
}

// actors(): everyone to draw right now. { id, at: [x, y], people?, shots?, kind, label, strong, dim }
export function GolfMap({ onHold = null, slopes = null, onTag = null, map, hole = null, photo = true, pad = {}, loads, actors, you, spread, target, pin, onTarget, onYou, onHole, onPick, marks = true, touch = true, label, tall = true, ruler = null, ctl = null, show = y => y, club = null, close = null, hazards = null, credit = true, plays = null, teeMarks = null, onTee = null, trail = null, onGreen = null, grid = null, from = 0, track = null, onTeeMove = null, lamp = true, focus = null, reach = 1.7, ghost = false, routes = true }) {
  const box = useRef(), under = useRef(), over = useRef(), st = useRef({ view: null, goal: null, user: { z: 1, x: 0, y: 0 }, seen: new Map(), ptr: new Map(), last: 0 }), live = useRef({}), [moved, setMoved] = useState(false);
  live.current = { onHold, slopes, onTag, ghost, routes, grid, lamp, track, onTeeMove, plays, teeMarks, onTee, trail, onGreen, hazards, close, show, club, ruler, map, hole, photo, loads, actors, you, spread, target, pin, onTarget, onYou, onHole, onPick, marks, pad, touch, tall };
  const { top = 20, right = 20, bottom = 20, left = 20 } = pad;

  const aim = () => {
    const S = st.current, { w, h } = S; if (!w || !h) return;
    const fw = Math.max(50, w - left - right), fh = Math.max(50, h - top - bottom); let a = 0, pts;
    if (hole) { const o = map.holes[hole - 1], c = cupOf(o), t = o.path[0]; a = (tall || fw < fh * 1.6 ? -90 : 0) - (Math.atan2(c[1] - t[1], c[0] - t[0]) * 180) / Math.PI; const L = lengthOf(o.path), rest = from > 0.12 && (onTag || L * (1 - from) > 25) ? [beside(o.path, L * from), ...o.path.filter(p => locate(o.path, p).frac > from), ...(o.green || [])] : null; pts = rest || [...o.path, ...(o.green || [])]; }
    else { pts = map.making ? [[0, 0], [map.w, 0], [map.w, map.h], [0, map.h]] : map.holes.flatMap(o => o.path); }
    const room = hole ? 18 : 52, size = deg => { const t = (deg * Math.PI) / 180, X = pts.map(([x, y]) => x * Math.cos(t) - y * Math.sin(t)), Y = pts.map(([x, y]) => x * Math.sin(t) + y * Math.cos(t)); return Math.max((Math.max(...X) - Math.min(...X) + room) / fw, (Math.max(...Y) - Math.min(...Y) + room) / fh); };
    if (!hole && !map.making) { const north = size(0), best = [-90, -75, -60, -45, -30, -15, 0, 15, 30, 45, 60, 75].map(d => [d, size(d)]).sort((p, q) => p[1] - q[1])[0]; if (best[1] < north * 0.86) a = best[0]; }
    const r = (a * Math.PI) / 180, e = hole ? 7 : 26, q = pts.map(([x, y]) => [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]), xs = q.map(p => p[0]), ys = q.map(p => p[1]);
    const x0 = Math.min(...xs) - e, x1 = Math.max(...xs) + e, y0 = Math.min(...ys) - e, y1 = Math.max(...ys) + e, s = Math.max((x1 - x0) / fw, (y1 - y0) / fh, 0.16), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    if (close) { // just the green, or just where a tee shot lands, the way you play it
      const o = map.holes[hole - 1], c = close === 'green' ? cupOf(o) : beside(o.path, Math.min(215, lengthOf(o.path) * 0.6)), b = beside(o.path, Math.min(215, lengthOf(o.path) * 0.6) - 30), d = close === 'green' ? null : Math.atan2(c[1] - b[1], c[0] - b[0]);
      S.goal = { x: c[0], y: c[1], s: (close === 'green' ? 50 : 112) / Math.min(fw, fh), a: d === null ? a : -90 - (d * 180) / Math.PI, ox: left + fw / 2, oy: top + fh / 2 }; S.view = { ...S.goal }; S.from = null; S.dirty = true; return;
    }
    S.goal = { x: mx * Math.cos(-r) - my * Math.sin(-r), y: mx * Math.sin(-r) + my * Math.cos(-r), s, a, ox: left + fw / 2, oy: top + fh / 2 };
    if (!hole && focus) S.goal = { ...S.goal, x: focus[0] * 0.65 + S.goal.x * 0.35, y: focus[1] * 0.65 + S.goal.y * 0.35, s: s / reach }; // close enough to read, and leaning toward the rest of the course
    if (hole && pad.panel) { // slide the hole sideways if it would run under the yardages
      const [pw, ph] = pad.panel, g = S.goal, way = map.holes[hole - 1].path, len = lengthOf(way), on = [...Array(25)].map((_, i) => beside(way, (len * i) / 24)).map(([x, y]) => [g.ox + ((x - g.x) * Math.cos(r) - (y - g.y) * Math.sin(r)) / s, g.oy + ((x - g.x) * Math.sin(r) + (y - g.y) * Math.cos(r)) / s]);
      const need = Math.max(0, ...on.filter(q => q[1] < ph + 26).map(q => pw + 30 - q[0])), room = Math.max(0, w - right - Math.max(...on.map(q => q[0]))); g.ox += Math.min(need, room); }
    S.from = S.view; S.t0 = performance.now(); if (!S.view || calm()) { S.view = { ...S.goal }; S.from = null; } S.dirty = true;
  };
  useEffect(() => {
    const S = st.current, fit = new ResizeObserver(([e]) => { const { width: w, height: h } = e.contentRect; if (!w || !h) return; S.w = w; S.h = h; S.dpr = Math.min(2.5, devicePixelRatio || 1); for (const c of [under.current, over.current]) { c.width = Math.round(w * S.dpr); c.height = Math.round(h * S.dpr); } S.view = null; S.aim(); });
    const element = box.current;
    scenes.set(element, {
      read: () => S.view && { element, camera: { ...S.view, s: S.view.s / S.user.z, ox: S.view.ox + S.user.x, oy: S.view.oy + S.user.y }, width: S.w, ready: !!S.box && (!S.sky || S.sky.state !== 'wait') },
      present: (camera, mask = 1) => { S.presentation = camera ? { camera, mask } : null; S.dirty = true; if (!camera) S.aim(); },
      pause: on => { S.suspended = on; S.dirty = true; },
    });
    fit.observe(box.current); let on = true, seen = true; const eye = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }); eye.observe(box.current);
    const loop = () => { if (!on) return; if (seen && S.w) paint(); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    return () => { on = false; fit.disconnect(); eye.disconnect(); scenes.delete(element); };
  }, []);
  st.current.aim = aim;
  useEffect(() => { st.current.user = { z: 1, x: 0, y: 0 }; st.current.glide = null; setMoved(false); st.current.seen = new Map(); aim(); }, [map, hole]);
  useEffect(() => { aim(); }, [top, right, bottom, left, tall, from, focus && Math.round(focus[0] / 25), focus && Math.round(focus[1] / 25), reach]);
  const real = photo && inReach(map), [by, setBy] = useState(real);
  useEffect(() => { st.current.dirty = true; }, [grid]);
  useEffect(() => { const S = st.current; S.dirty = true; setBy(real); if (!real) { S.sky = null; return; } const sky = (S.sky = skyOver(map)), f = () => { S.dirty = true; setBy(sky.state !== 'off'); }; sky.watch.add(f); const late = setTimeout(f, 4100); return () => { sky.watch.delete(f); clearTimeout(late); }; }, [real, map]);
  useEffect(() => { if (real && hole) { const t = setTimeout(() => skyOver(map).ahead(hole), 1500); return () => clearTimeout(t); } }, [real, map, hole]);

  // Where a point on the course is on the screen, and back again.
  const eye = () => { const S = st.current, v = S.view, u = S.user, s = v.s / u.z, r = (v.a * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r), ox = v.ox + u.x, oy = v.oy + u.y; return { s, v, ox, oy, to: ([x, y]) => { const dx = (x - v.x) / s, dy = (y - v.y) / s; return [ox + dx * cos - dy * sin, oy + dx * sin + dy * cos]; }, back: ([px, py]) => { const dx = (px - ox) * s, dy = (py - oy) * s; return [v.x + dx * cos + dy * sin, v.y - dx * sin + dy * cos]; } }; };

  function paint() {
    if (st.current.suspended) return;
    const presentation = st.current.presentation;
    if (presentation) { const S = st.current; S.view = { ...presentation.camera }; S.from = null; S.glide = null; S.user = { z: 1, x: 0, y: 0 }; S.dirty = true; }
    const S = st.current, P = live.current; if (!S.groupPalette && box.current) { const theme = getComputedStyle(box.current); S.groupPalette = { surface: theme.getPropertyValue('--group-card-surface').trim() || COLOUR.ok, text: theme.getPropertyValue('--group-card-text').trim() || '#fff', detail: theme.getPropertyValue('--group-card-detail').trim() || '#e3e7e1' }; } if (!S.goal) return; if (!P.hole && !S.from && !S.glide && !S.ptr.size && !S.dirty && performance.now() - S.last < 30) return;
    if (S.from) { const k = Math.min(1, (performance.now() - S.t0) / 620), e = easeOut(k), f = S.from, g = S.goal, spin = ((((g.a - f.a) % 360) + 540) % 360) - 180, m = n => f[n] + (g[n] - f[n]) * e; S.view = { x: m('x'), y: m('y'), s: Math.exp(Math.log(f.s) + (Math.log(g.s) - Math.log(f.s)) * e), ox: m('ox'), oy: m('oy'), a: f.a + spin * e }; S.dirty = true; if (k >= 1) { S.view = { ...g }; S.from = null; } }
    if (S.glide) { const g = S.glide, u = S.user, k = calm() ? 1 : Math.min(1, (performance.now() - g.t0) / g.ms), e = easeOut(k), z = Math.exp(Math.log(g.from.z) + (Math.log(g.to.z) - Math.log(g.from.z)) * e); if (g.at) { const f = z / u.z; u.x = g.at[0] - S.view.ox - (g.at[0] - S.view.ox - u.x) * f; u.y = g.at[1] - S.view.oy - (g.at[1] - S.view.oy - u.y) * f; } else { const f = Math.abs(g.to.z - g.from.z) < 0.01 ? e : (z - g.from.z) / (g.to.z - g.from.z); u.x = g.from.x + (g.to.x - g.from.x) * f; u.y = g.from.y + (g.to.y - g.from.y) * f; } u.z = z; S.dirty = true; if (k >= 1) S.glide = null; }
    const E = eye(), d = S.dpr, clock = performance.now(), dt = Math.min(0.12, Math.max(0, (clock - S.last) / 1000)); S.last = clock;
    const ease = (id, to, lag, held) => { if (!to) return to; const g = glide(S.seen, id, to, held ? 0 : dt, lag); if (held) { g.x = to[0]; g.y = to[1]; g.vx = g.vy = 0; } return [g.x, g.y]; };
    const you = ease('you', P.you, 0.5, S.hold === 'you'), goal0 = ease('target', P.target, 0.45, S.hold === 'target'), goal = goal0;
    if (S.dirty) { S.dirty = false; const c = under.current.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.translate(E.ox, E.oy); c.rotate((E.v.a * Math.PI) / 180); c.scale(1 / E.s, 1 / E.s); c.translate(-E.v.x, -E.v.y); const mid = E.back([S.w / 2, S.h / 2]), eyeAt = [mid[0], mid[1], (Math.hypot(S.w, S.h) / 2) * E.s], state = S.sky?.state;
      if (!S.sky || state === 'off') { paintGround(c, P.map, E.s, eyeAt, P.grid); if (!S.sky && P.hole && P.lamp && !P.close && !P.map.making) { const l = spot(P.map, P.hole, false); c.globalAlpha = 0.6 * (presentation?.mask ?? 1); c.drawImage(l.t, l.x0, l.y0, l.w, l.h); c.globalAlpha = 1; } } else { c.fillStyle = '#46553f'; c.fillRect(mid[0] - eyeAt[2], mid[1] - eyeAt[2], eyeAt[2] * 2, eyeAt[2] * 2); } if (S.sky) { c.imageSmoothingQuality = S.from || S.glide || S.ptr.size ? 'low' : 'high'; S.sky.paint(c, E.s, d, eyeAt, P.hole); if (state === 'on' && !P.map.making && (!P.hole || (presentation && presentation.mask < 1))) { c.globalAlpha = 0.42 * (presentation ? 1 - presentation.mask : 1); c.drawImage(shade(P.map), -EDGE, -EDGE, P.map.w + EDGE * 2, P.map.h + EDGE * 2); c.globalAlpha = 1; } const k = Math.max(0, Math.min(1, (0.34 - E.s) / 0.14)); if (P.hole && P.lamp && !P.close && !P.map.making) { const l = spot(P.map, P.hole, !!S.sky && state !== 'off'), far = 4000; c.globalAlpha = (S.sky && state !== 'off' ? 0.66 : 0.62) * (presentation?.mask ?? 1); c.drawImage(l.t, l.x0, l.y0, l.w, l.h); c.fillStyle = S.sky && state !== 'off' ? '#08150e' : '#f4f6ea'; c.fillRect(l.x0 - far, l.y0 - far, far, l.h + far * 2); c.fillRect(l.x0 + l.w, l.y0 - far, far, l.h + far * 2); c.fillRect(l.x0, l.y0 - far, l.w, far); c.fillRect(l.x0, l.y0 + l.h, l.w, far); c.globalAlpha = 1; } if (P.hole && state === 'on' && (k || P.close === 'green')) paintGreen(c, P.map, P.map.holes[P.hole - 1], P.close === 'green' ? 1 : k); } }
    if (presentation) return; // The native UI supplies overlays during a walkthrough camera move.
    const c = over.current.getContext('2d'), lit = !!S.sky && S.sky.state !== 'off', PEN = lit ? '#f4f2e6' : INK, HALO = lit ? '#07140e99' : '#f4f6eae6', GLOW = lit ? '#07140e' : '#f4f6ea'; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, S.w, S.h); c.lineCap = c.lineJoin = 'round'; c.textAlign = 'center'; c.textBaseline = 'middle'; if (P.close) { S.hits = []; return; }
    const line = (pts, w, col, dash) => { c.beginPath(); pts.map(E.to).forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.lineWidth = w; c.strokeStyle = col; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); };
    const disc = ([x, y], r, fill, edge, w = 2) => { c.beginPath(); c.arc(x, y, r, 0, TAU); if (fill) { c.fillStyle = fill; c.fill(); } if (edge) { c.strokeStyle = edge; c.lineWidth = w; c.stroke(); } };
    const pill = (text, [x, y], bg, fg, size = 14, weight = 650) => { c.font = `${weight} ${size}px ${FACE()},system-ui,sans-serif`; const w = c.measureText(text).width + size * 1.15, h = size * 1.75; x = Math.max(w / 2 + 4, Math.min(S.w - w / 2 - 4, x)); c.fillStyle = '#0b1a1438'; c.beginPath(); c.roundRect(x - w / 2 - 0.5, y - h / 2 + 1.5, w + 1, h, h / 2); c.fill(); c.fillStyle = bg; c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, h / 2); c.fill(); c.fillStyle = fg; c.fillText(text, x, y + 0.5); return [x, y, w, h]; };
    const H = P.hole ? P.map.holes[P.hole - 1] : null, tiny = !H && Math.min(S.w, S.h) < 430; S.hits = [];
    // The holes only change when the view or a wait does, so they are drawn once and kept.
    { const key = H ? '' : `${E.s}|${E.ox}|${E.oy}|${E.v.x}|${E.v.y}|${E.v.a}|${S.w}|${S.h}|${lit}|${(P.loads || []).map(l => (l && (l.busy === 2 || l.waiting) ? 1 : 0)).join('')}`, hits = [], over1 = c;
      if (H || S.keptAs !== key) { const draw = c => { const line = (pts, w, col) => { c.beginPath(); pts.map(E.to).forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.lineWidth = w; c.strokeStyle = col; c.stroke(); }, disc = ([x, y], r, fill) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = fill; c.fill(); };
    // Holes
    P.map.holes.forEach(o => { if (!P.hole && P.routes === false) return; const load = P.loads?.[o.hole - 1], jam = load && (load.busy === 2 || load.waiting); if (P.hole && o.hole !== P.hole) return; if (jam && !P.hole) line(o.path, 7, '#b5683ae0'); else if (!P.hole) { line(o.path, 4, '#0b1a1433'); line(o.path, 1.6, `${PEN}b3`); disc(E.to(o.path[0]), 2.2, PEN); } });
    if (!H && P.routes !== false) for (const o of P.map.holes) { const load = P.loads?.[o.hole - 1], jam = load && (load.busy === 2 || load.waiting), p = E.to(o.path.at(-1)); if (jam) { disc(p, tiny ? 9 : 11, '#b5683a'); c.fillStyle = '#16221b'; c.font = `700 ${tiny ? 11 : 13}px ${FACE()},system-ui,sans-serif`; c.fillText(o.hole, p[0], p[1] + 0.5); } else { c.save(); c.font = `700 ${tiny ? 12.5 : 14.5}px ${FACE()},system-ui,sans-serif`; c.shadowColor = GLOW; c.shadowBlur = 5; c.lineWidth = 3; c.strokeStyle = HALO; c.strokeText(o.hole, p[0], p[1] + 0.5); c.fillStyle = PEN; c.fillText(o.hole, p[0], p[1] + 0.5); c.restore(); } hits.push({ p, r: 20, hole: o.hole }); }
      }; if (!H) { const k = (S.kept ||= document.createElement('canvas')); if (k.width !== over.current.width || k.height !== over.current.height) { k.width = over.current.width; k.height = over.current.height; } const kc = k.getContext('2d'); kc.setTransform(d, 0, 0, d, 0, 0); kc.clearRect(0, 0, S.w, S.h); kc.lineCap = kc.lineJoin = 'round'; kc.textAlign = 'center'; kc.textBaseline = 'middle'; draw(kc); S.keptAs = key; S.keptHits = hits; } }
      if (!H) { over1.drawImage(S.kept, 0, 0, S.w, S.h); S.hits.push(...S.keptHits); } }
    if (H) {
      const flag = pinAt(H, P.pin), from = you || H.path[0], aimAt = (!P.ruler && !P.track && !P.onTeeMove && (goal || (P.onTag ? flag : null))) || null; // close in there is no aim spot, just the line to the flag
      if (P.marks && !S.sky) for (const y of [100, 150, 200]) { const l = lengthOf(H.path) - y / YD; if (l > 70) { const [a, b] = [beside(H.path, l, -2.5), beside(H.path, l, 2.5)]; line([a, b], 3, { 100: '#d8452e', 150: '#ffffff', 200: '#2c66c9' }[y]); } }
      const way = aimAt ? [from, aimAt, flag] : null; if (way) { line(way, 3.8, '#0b1a1438'); line([from, aimAt], 1.7, PEN); line([aimAt, flag], 1.7, `${PEN}c8`); }
      const f = E.to(flag); c.save(); c.shadowColor = '#0b1a1499'; c.shadowBlur = 4; c.shadowOffsetY = 1; disc(f, 2.4, lit ? '#fff' : INK); c.strokeStyle = lit ? '#fff' : INK; c.lineWidth = 1.8; c.beginPath(); c.moveTo(...f); c.lineTo(f[0], f[1] - 25); c.stroke(); c.fillStyle = '#e0492f'; c.beginPath(); c.moveTo(f[0] + 0.8, f[1] - 25); c.quadraticCurveTo(f[0] + 8, f[1] - 25.5, f[0] + 15, f[1] - 20); c.quadraticCurveTo(f[0] + 8, f[1] - 17, f[0] + 0.8, f[1] - 14.5); c.fill(); c.restore();
    }
    if (H && P.teeMarks && !P.ruler) for (const t of P.teeMarks) { const p = E.to(t.at), off = Math.max(6, Math.min(13, 3.2 / E.s)), r = t.on ? 5 : 3.8, [a, b] = [E.to([t.at[0] - t.way[1], t.at[1] + t.way[0]]), E.to([t.at[0] + t.way[1], t.at[1] - t.way[0]])], n = dist(a, b) || 1, u = [(b[0] - a[0]) / n, (b[1] - a[1]) / n]; for (const k of [-1, 1]) { const q = [p[0] + u[0] * off * k, p[1] + u[1] * off * k]; c.save(); c.shadowColor = '#0b1a14a6'; c.shadowBlur = 4; disc(q, r, t.paint); c.restore(); disc(q, r, null, t.on ? '#fff' : '#ffffffa6', t.on ? 1.8 : 1.1); } S.hits.push({ p, r: P.onTeeMove ? 26 : 15, tee: t.name }); if (P.onTeeMove) pill(t.name, [p[0], p[1] + 20], PEN, lit ? INK : '#fff', 12.5); }
    if (H && P.trail?.length) { const t = P.trail; for (const [i, q] of t.entries()) { if (q.to) { line([q.from, q.to], 5, '#0c1c1566'); line([q.from, q.to], 2.4, '#ffffff', q.now ? [3, 6] : null); } } for (const [i, q] of t.entries()) { const p = E.to(q.from); disc(p, 9, '#0c1c15', '#ffffff', 2); c.fillStyle = '#fff'; c.font = NUM(13); c.fillText(i + 1, p[0], p[1] + 0.5); if (q.to) { const b = E.to(q.to); if (dist(p, b) > 46) { const m = [(p[0] + b[0]) / 2, (p[1] + b[1]) / 2], text = `${P.show(yards(q.from, q.to))}`; c.font = NUM(17); const w = c.measureText(text).width + 14; c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(m[0] - w / 2, m[1] - 11, w, 22, 8); c.fill(); c.fillStyle = '#2a2006'; c.fillText(text, m[0], m[1] + 0.5); } } } }
    if (H && P.track) { const t = P.track, start = t.from; if (start) disc(E.to(start), 6, '#fff', INK, 2); if (t.now) { const b = t.balls.at(-1)?.to || start; line([b, t.now], 5, '#0c1c1550'); line([b, t.now], 2.4, '#fff', [2, 7]); } let a = start; t.balls.forEach((b, i) => { line([a, b.to], 5, '#0c1c1566'); line([a, b.to], 2.6, '#ffffff'); a = b.to; }); a = start; t.balls.forEach((b, i) => { const p = E.to(b.to), q = E.to(a), on = S.hold === 'ball' && S.which === i; disc(p, on ? 24 : 13, on ? '#ffffff40' : '#ffffff', INK, on ? 1 : 2); if (!on) { c.fillStyle = INK; c.font = NUM(15); c.fillText(i + 1, p[0], p[1] + 0.5); } else disc(p, 3, '#fff', INK, 1.5); if (dist(p, q) > 54) pill(`${P.show(yards(a, b.to))}`, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], '#ffffff', INK, 13.5, 700); S.hits.push({ p, r: 28, ball: i }); a = b.to; }); }
    // People
    const list = P.actors?.() || [], near = E.s < 1.25, tags = [], fronts = [], badges = [];
    for (const g of list) {
      if (P.hole && g.hole !== P.hole && !g.always) continue;
      const him = glide(S.seen, g.id, g.people ? centre(g.people) : g.at, dt, g.people ? 0.5 : 1.3); let at = [him.x, him.y]; c.globalAlpha = him.a; const folk = g.people?.map((q, i) => { const m = glide(S.seen, `${g.id}/${i}`, q, dt, 0.5); return [m.x, m.y]; });
      const col = COLOUR[g.kind] || COLOUR.ok, p = E.to(at); if (!P.hole) for (const o of P.map.holes) { const f = E.to(o.path.at(-1)), d = dist(f, p); if (d < (tiny ? 14 : 19)) { const a = d > 1 ? Math.atan2(p[1] - f[1], p[0] - f[0]) : 2.4; p[0] = f[0] + Math.cos(a) * (tiny ? 14 : 19); p[1] = f[1] + Math.sin(a) * (tiny ? 14 : 19); } }
      if (g.shots) for (const q of g.shots) { const k = Math.min(1, q.age / 0.16), a = E.to(q.from), b = E.to(q.to), lift = Math.min(60, dist(a, b) * 0.22), fade = Math.max(0, 1 - Math.max(0, q.age - 0.3) / 0.7), arc = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * lift]; if (!near) continue; c.beginPath(); for (let i = 0; i <= 14; i++) { const z = arc((k * i) / 14); i ? c.lineTo(...z) : c.moveTo(...z); } c.strokeStyle = `rgba(255,255,255,${0.75 * fade})`; c.lineWidth = 1.8; c.stroke(); disc(arc(k), 2.6, `rgba(255,255,255,${Math.max(0.35, fade)})`); }
      if (g.kind === 'front') { fronts.push({ g, p, col }); S.hits.push({ p, r: 24, id: g.id }); c.globalAlpha = 1; continue; }
      if (folk && near) { for (const q of folk) { const z = E.to(q); disc([z[0] + 0.8, z[1] + 1.8], 4.6, '#0b1a1440'); disc(z, 4.6, col, '#fff', 1.6); } }
      else if (g.badge !== undefined && !P.hole) { const me = g.kind === 'me', R = (g.walk ? 20 : me ? 14.5 : 12.5) + (g.on ? 4 : 0), col2 = me ? '#1f6feb' : g.badge ? HUES[g.badge.c] || HUES[0] : '#45544b'; badges.push({ g, p: [...p], R, col: col2, me }); c.globalAlpha = 1; continue; }
      else { disc([p[0], p[1] + 1.5], (g.kind === 'me' ? 9 : tiny ? 5.5 : 7.5) + 1.2, '#0b1a143d'); disc(p, g.kind === 'me' ? 9 : tiny ? 5.5 : 7.5, g.dim ? '#ffffffb0' : col); disc(p, g.kind === 'me' ? 9 : tiny ? 5.5 : 7.5, null, '#fff', 2.4); }
      S.hits.push({ p, r: 24, id: g.id }); if (g.label && (g.strong || P.hole || g.kind === 'me' || g.tag)) tags.push({ g, p, col }); c.globalAlpha = 1;
    } S.seen.ready = true;
    // Everyone out today, each with their own letters. Badges nudge each other aside so none is hidden, and a thin line shows where they really are.
    if (P.focus) for (let i = badges.length - 1; i >= 0; i--) { const [x, y] = badges[i].p; if (x < 4 || y < 4 || x > S.w - 4 || y > S.h - 4) badges.splice(i, 1); } /* zoomed in, a group off the picture is left off, not piled up at the edge */ for (const q of badges) q.home = [...q.p]; for (let n = 0; n < 6; n++) for (let i = 0; i < badges.length; i++) for (let j = i + 1; j < badges.length; j++) { const A = badges[i], B = badges[j], dx = B.p[0] - A.p[0] || 0.1, dy = B.p[1] - A.p[1] || 0.1, d = Math.hypot(dx, dy), gap = A.R + B.R + 1 - d; if (gap > 0) { const k = gap / d / 2; A.p[0] -= dx * k; A.p[1] -= dy * k; B.p[0] += dx * k; B.p[1] += dy * k; } }
    badges.sort((a, b) => a.me - b.me || !!a.g.on - !!b.g.on || a.p[1] - b.p[1]); for (const { g, p, R, col, me, home } of badges) { p[0] = Math.max(R + 3, Math.min(S.w - R - 3, p[0])); const was = (S.nudge ||= new Map()).get(g.id) || [p[0] - home[0], p[1] - home[1]], k = calm() ? 1 : Math.min(1, dt * 7), off = [was[0] + (p[0] - home[0] - was[0]) * k, was[1] + (p[1] - home[1] - was[1]) * k]; S.nudge.set(g.id, off); p[0] = home[0] + off[0]; p[1] = home[1] + off[1];
      if (dist(home, p) > 5) { c.beginPath(); c.moveTo(...home); c.lineTo(...p); c.strokeStyle = '#fff'; c.lineWidth = 1.6; c.stroke(); disc(home, 2.6, '#fff'); } if ((g.live || me) && !calm()) { const b = (performance.now() / 2300 + (g.id === 'me' ? 0 : (g.id % 10) / 10)) % 1; disc(p, R + b * 9, null, me ? `rgba(80,150,255,${0.8 * (1 - b)})` : `rgba(255,255,255,${0.6 * (1 - b)})`, 1.8); }
      const text = g.badge ? g.badge.t : g.tag || String(g.size || ''), wide = !me && !g.walk && text.length > 3; /* a tee time or a name the group chose sits in a pill; a bare number fits a dot */
      if (wide) { c.font = `700 12px ${FACE()},system-ui,sans-serif`; const w = c.measureText(text).width + 14, h = R * 2; c.fillStyle = '#0a130f80'; c.beginPath(); c.roundRect(p[0] - w / 2 - 1, p[1] - h / 2 + 1, w + 2, h + 2, h / 2 + 1); c.fill(); c.fillStyle = col; c.beginPath(); c.roundRect(p[0] - w / 2, p[1] - h / 2, w, h, h / 2); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = g.on ? 2.6 : 1.9; c.stroke(); } else { disc([p[0], p[1] + 2], R + 1, '#0a130f80'); disc(p, R, col, '#fff', g.on || me ? 2.6 : 1.9); }
      c.fillStyle = '#fff'; c.font = wide ? `700 12px ${FACE()},system-ui,sans-serif` : `700 ${(text.length > 2 ? 10 : 12) + (me ? 1 : 0)}px ${FACE()},system-ui,sans-serif`; if (g.walk) { const k = (R * 1.5) / WALKER[3]; c.save(); c.translate(p[0] - (WALKER[2] * k) / 2, p[1] - (WALKER[3] * k) / 2); c.scale(k, k); c.fill(new Path2D(WALKER[4]), 'evenodd'); c.restore(); } else c.fillText(text, p[0], p[1] + 0.5); S.hits.push({ p, r: R + 10, id: g.id }); if (g.label) tags.push({ g, p: [p[0], p[1] - R + 7], col: me ? '#1f6feb' : col }); }
    tags.sort((a, b) => !!a.g.strong - !!b.g.strong || a.p[1] - b.p[1]); const put = []; for (const { g, p, col } of tags) { const small = !P.hole && !g.strong, gap = small ? 20 : 25; const aim = P.hole && goal && E.to(goal), under = aim && Math.abs(aim[0] - p[0]) < 70 && p[1] - aim[1] > -10 && p[1] - aim[1] < 62; let y = under ? p[1] + 25 : p[1] - (near && g.people ? 26 : small ? 20 : 23); if (!under) for (let n = 0; n < 4 && put.some(q => Math.abs(q[0] - p[0]) < (small ? 46 : 62) && Math.abs(q[1] - y) < gap); n++) y -= gap + 1; put.push([p[0], y]); pill(g.label, [p[0], y], S.groupPalette.surface, S.groupPalette.text, small ? 12 : 14); }
    // You, and the target you drag
    // Away from the course the start spot is a plain white tee marker; the blue dot means the phone really is there.
    if (you && P.ghost) { const p = E.to(you); c.save(); c.shadowColor = '#0b1a1480'; c.shadowBlur = 6; disc(p, 8, '#fff'); c.restore(); disc(p, 3.4, '#1b4d3e'); if (P.onYou) S.hits.push({ p, r: 30, you: true }); }
    else if (you) { const p = E.to(you), beat = calm() ? 0.5 : (clock / 2200) % 1; if (P.spread > 8) disc(p, P.spread / E.s, '#1f6feb1f'); disc(p, 8 + beat * 13, `rgba(60,139,255,${0.3 * (1 - beat)})`); c.save(); c.shadowColor = '#0b1a1480'; c.shadowBlur = 6; disc(p, 8.5, '#fff'); c.restore(); disc(p, 6, '#2478f2'); if (P.onYou) S.hits.push({ p, r: 30, you: true }); }
    if (H && (goal0 || P.onTag) && !P.ruler && !P.track && !P.onTeeMove) { // without an aim spot, only the golfer's hole screen draws the line and yards to the flag
      const aiming = !!goal0, goal = aiming ? goal0 : pinAt(H, P.pin), p = E.to(goal), from = you || H.path[0], a = E.to(from), pinned = pinAt(H, P.pin), f = E.to(pinned), R = (S.grown = (S.grown || 17) + ((S.hold === 'target' ? 30 : 17) - (S.grown || 17)) * Math.min(1, dt * 12));
      if (aiming) { disc(p, R, '#ffffff14', PEN, 1.4); disc(p, 1.8, PEN); for (const [x, y] of [[0.7, -0.7], [0.7, 0.7], [-0.7, 0.7], [-0.7, -0.7]]) { c.beginPath(); c.moveTo(p[0] + x * R, p[1] + y * R); c.lineTo(p[0] + x * (R - 5), p[1] + y * (R - 5)); c.strokeStyle = PEN; c.lineWidth = 1.4; c.stroke(); } }
      // How far, beside the line and never on it. What to hit shows while you move the target, then gets out of the way.
      if (S.hold === 'target') S.held = clock; const asking = P.club && clock - (S.held || -9e9) < 2200;
      // How far, as a two-piece label beside the spot it measures to: the number on top, what it plays like underneath.
      // Tap it to see why (the aim one) or to peek at the green (the green one). What to hit shows while you move the target.
      const tag = (m, gap, n, from2, to2, kind) => {
        const metres = P.plays?.(from2, to2) ?? null, like = metres === null ? null : P.show(metres * YD), text = `${P.show(n)}`, club = asking && P.club ? P.club(metres === null ? n : metres * YD) : '', low = club || (like !== null ? `plays ${like}` : ''), caret = !club && low && P.onTag;
        c.font = NUM(29); const w1 = c.measureText(text).width; c.font = `600 13.5px ${FACE()},system-ui,sans-serif`; const w2 = low ? c.measureText(low).width + (caret ? 13 : 0) : 0, w = Math.max(84, w1, w2) + 26, top = 35, bot = low ? 22 : 0, h = top + bot;
        const room = x => x - w / 2 > 6 && x + w / 2 < S.w - (P.pad?.right || 0) - 6 && !fronts.some(o => Math.abs(o.p[0] - x) < w / 2 + 26 && Math.abs(o.p[1] - m[1]) < 40), side = [-1, 1].find(k => room(m[0] + k * (w / 2 + gap))) || -1, x = m[0] + side * (w / 2 + gap);
        let y = m[1]; for (const o of S.tags) if (x - w / 2 < o[2] && x + w / 2 > o[0] && y - h / 2 < o[3] + 10 && y + h / 2 > o[1] - 10) y = o[1] - 10 - h / 2;
        y = Math.max((P.pad?.top || 0) + h / 2 + 4, y); const L = x - w / 2, T = y - h / 2;
        c.save(); c.shadowColor = '#0b1a1466'; c.shadowBlur = 8; c.shadowOffsetY = 2; c.fillStyle = '#0a0f0cec'; c.beginPath(); c.roundRect(L, T, w, h, 15); c.fill(); c.restore();
        if (low) { c.save(); c.beginPath(); c.roundRect(L, T, w, h, 15); c.clip(); c.fillStyle = '#26342df2'; c.fillRect(L, T + top, w, bot); c.restore(); }
        c.fillStyle = '#fff'; c.font = NUM(29); c.fillText(text, x, T + top / 2 + 2);
        if (low) { c.font = `600 13.5px ${FACE()},system-ui,sans-serif`; c.fillStyle = club ? '#fff' : '#bfe3cf'; const tx = caret ? x - 6 : x; c.fillText(low, tx, T + top + bot / 2 - 1); if (caret) { const cx = tx + c.measureText(low).width / 2 + 8, cy = T + top + bot / 2 - 1; c.fillStyle = '#8fb7a2'; c.beginPath(); c.moveTo(cx - 4, cy - 2); c.lineTo(cx + 4, cy - 2); c.lineTo(cx, cy + 3); c.fill(); } }
        const box = [L, T, x + w / 2, y + h / 2]; if (P.onTag) S.hits.push({ p: [x, y], r: Math.max(w, h) / 2 + 4, tag: kind, box, from: from2, to: to2, n, like }); return box; };
      // From 150 yards in, the green wears its slope: flat green to yellow, orange and red where it is steepest, the same colours as the green view. Chevrons point downhill.
      if (P.slopes && H.green) { const st = P.slopes.step, h0 = E.to([0, 0]), h1 = E.to([st, 0]), px = dist(h0, h1);
        if (px >= 1.4 && P.slopes.heat?.length) { const gp = new Path2D(); H.green.map(E.to).forEach((q, i) => (i ? gp.lineTo(...q) : gp.moveTo(...q))); gp.closePath(); const buckets = new Map(), half = st * 0.52;
          for (const o of P.slopes.heat) { const b = Math.min(11, Math.round(o.m / 0.0065)); let path = buckets.get(b); if (!path) buckets.set(b, (path = new Path2D())); const [x, y] = o.p, q = [[x - half, y - half], [x + half, y - half], [x + half, y + half], [x - half, y + half]].map(E.to); path.moveTo(...q[0]); path.lineTo(...q[1]); path.lineTo(...q[2]); path.lineTo(...q[3]); path.closePath(); }
          c.save(); c.clip(gp); c.globalAlpha = 0.6; for (const [b, path] of buckets) { c.fillStyle = slopeColour(b * 0.0065); c.fill(path); } c.restore();
          c.save(); c.strokeStyle = '#ffffffb0'; c.lineWidth = 1.2; c.stroke(gp); c.restore();
          const f2 = E.to(pinAt(H, P.pin)); c.save(); c.shadowColor = '#0b1a1499'; c.shadowBlur = 4; c.strokeStyle = '#fff'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(...f2); c.lineTo(f2[0], f2[1] - 25); c.stroke(); c.fillStyle = '#e0492f'; c.beginPath(); c.moveTo(f2[0] + 0.8, f2[1] - 25); c.quadraticCurveTo(f2[0] + 8, f2[1] - 25.5, f2[0] + 15, f2[1] - 20); c.quadraticCurveTo(f2[0] + 8, f2[1] - 17, f2[0] + 0.8, f2[1] - 14.5); c.fill(); c.restore(); }
        const ar = P.slopes.arrows || []; if (ar.length && px * (5 / st) >= 12) { c.save(); c.lineCap = c.lineJoin = 'round'; for (const o of ar) { const q = E.to(o.p), q2 = E.to([o.p[0] + o.d[0], o.p[1] + o.d[1]]), l = dist(q, q2) || 1, v = [(q2[0] - q[0]) / l, (q2[1] - q[1]) / l], n = [-v[1], v[0]]; c.beginPath(); c.moveTo(q[0] - v[0] * 3 + n[0] * 4.5, q[1] - v[1] * 3 + n[1] * 4.5); c.lineTo(q[0] + v[0] * 3, q[1] + v[1] * 3); c.lineTo(q[0] - v[0] * 3 - n[0] * 4.5, q[1] - v[1] * 3 - n[1] * 4.5); c.strokeStyle = `rgba(255,255,255,${0.55 + 0.4 * o.k})`; c.lineWidth = 2; c.shadowColor = '#0008'; c.shadowBlur = 2; c.stroke(); } c.restore(); } }
      S.tags = []; const two = !P.hazards && dist(p, f) > 60, onIt = H.green && inside(H.green, from); /* on the green the card reads the putt in feet; no yards on the map */
      if (!onIt && !P.hazards && dist(p, a) > 60) S.tags.push(tag(two ? p : f, two ? R + 12 : 18, yards(from, two ? goal : pinned), from, two ? goal : pinned, two ? 'aim' : 'green'));
      if (two) S.tags.push(tag(f, 18, yards(goal, pinned), goal, pinned, 'green')); if (aiming) S.hits.push({ p, r: 34, target: true });
      if (P.onTag && !onIt && !two && !P.hazards && H.green && H.green.length > 2) { const from3 = you || H.path[0], d = dist(from3, pinned) || 1, u = [(pinned[0] - from3[0]) / d, (pinned[1] - from3[1]) / d], hits = []; H.green.forEach((q, i) => { const r2 = H.green[(i + 1) % H.green.length], ex = r2[0] - q[0], ey = r2[1] - q[1], det = ex * u[1] - ey * u[0]; if (!det) return; const t = (u[0] * (q[1] - from3[1]) - u[1] * (q[0] - from3[0])) / det, k = (ex * (q[1] - from3[1]) - ey * (q[0] - from3[0])) / det; if (t >= 0 && t <= 1 && k > 0) hits.push(k); /* the same sums as the yards card */ });
        if (hits.length > 1) { const near2 = Math.min(...hits), far2 = Math.max(...hits), F = E.to([from3[0] + u[0] * near2, from3[1] + u[1] * near2]), B = E.to([from3[0] + u[0] * far2, from3[1] + u[1] * far2]); if (dist(F, B) > 22) { const right = Math.max(...H.green.map(q => E.to(q)[0])) + 8, note = (q, n, word) => { c.save(); c.font = `700 12.5px ${FACE()},system-ui,sans-serif`; c.textAlign = 'left'; c.shadowColor = '#000c'; c.shadowBlur = 4; disc([right, q[1]], 3.5, '#fff'); c.fillStyle = '#fff'; const t1 = P.show(n * YD); c.fillText(t1, right + 8, q[1] + 1); const w1 = c.measureText(t1).width; c.font = `500 12.5px ${FACE()},system-ui,sans-serif`; c.fillStyle = '#e3ebe6'; c.fillText(word, right + 12 + w1, q[1] + 1); c.restore(); }; note(B, far2, 'back'); note(F, near2, 'front'); } } }
    } else S.tags = [];
    // A group ahead on your hole: how many players, roughly where, and how far. Its label goes wherever nothing else is.
    const taken = [[0, 0, (P.pad?.panel?.[0] ?? 0) + 6, P.pad?.panel?.[1] ?? 0], ...fronts.map(({ p }) => [p[0] - 24, p[1] - 24, p[0] + 24, p[1] + 24]), ...(S.tags || []), ...(H && goal && !P.ruler ? [goal].map(t => { const q = E.to(t); return [q[0] - 18, q[1] - 18, q[0] + 18, q[1] + 18]; }) : [])], floor = S.h - (P.pad?.bottom || 0) + 20;
    for (const { g, p, col } of fronts) {
      const r = Math.max(19, Math.min(34, 11 / E.s)), n = Math.min(5, g.size || 1), beat = calm() ? 1 : (performance.now() / 2400) % 1; if (g.sure && !calm()) disc(p, r + beat * 16, null, `rgba(255,207,82,${0.75 * (1 - beat)})`, 2); if (!g.sure) c.setLineDash([5, 5]); disc(p, r, '#0c1c15b3', col, 2.8); c.setLineDash([]);
      for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i / n) * TAU + (n === 2 ? 0.9 : 0), k = n === 1 ? 0 : r * 0.46; disc([p[0] + Math.cos(a) * k, p[1] + Math.sin(a) * k], r * 0.21, col, '#fff', 1.4); }
      const bold = `600 13.5px ${FACE()},system-ui,sans-serif`, thin = `500 12.5px ${FACE()},system-ui,sans-serif`; c.font = bold; const w1 = c.measureText(g.label).width; c.font = thin; const w = Math.max(w1, c.measureText(g.note).width) + 18, h = 37, far = r + 9;
      const spots = [[p[0] + far + w / 2, p[1]], [p[0] - far - w / 2, p[1]], [p[0], p[1] + far + h / 2], [p[0], p[1] - far - h / 2], [p[0] + far + w / 2 - 14, p[1] + 34], [p[0] - far - w / 2 + 14, p[1] + 34]].map(([x, y]) => [Math.abs(x - p[0]) < 1 ? Math.max((y - h / 2 < taken[0][3] ? taken[0][2] : 0) + w / 2 + 6, Math.min(S.w - (P.pad?.right || 0) - w / 2 - 6, x)) : x, y]);
      const cost = ([x, y]) => { const b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2]; return (b[0] < 5 || b[2] > S.w - (P.pad?.right || 0) - 4 || b[1] < 8 || b[3] > floor ? 9 : 0) + taken.reduce((sum, t, i) => sum + (fronts[i - 1]?.g !== g && b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1] ? (i > fronts.length ? 1 : 4) : 0), 0); };
      const [x, y] = spots.reduce((best, q) => (cost(q) < cost(best) ? q : best)); taken.push([x - w / 2, y - h / 2, x + w / 2, y + h / 2]);
      c.save(); c.shadowColor = '#0b1a1466'; c.shadowBlur = 9; c.shadowOffsetY = 3; c.fillStyle = S.groupPalette.surface; c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, 12); c.fill(); c.restore(); c.fillStyle = S.groupPalette.text; c.font = bold; c.fillText(g.label, x, y - 7.5); c.fillStyle = S.groupPalette.detail; c.font = thin; c.fillText(g.note, x, y + 8.5);
    }
    if (P.hazards) { // each one lit up, with the yards to reach it and the yards to clear it
      const put = []; const clear = (x, y, w) => !taken.slice(1).some(t => t[3] - t[1] < 60 && x + w / 2 > t[0] && x - w / 2 < t[2] && y + 11 > t[1] && y - 11 < t[3]); for (const h of P.hazards) { const water = h.k === 'water', col = water ? '#7cc8f5' : '#ffdc8f'; for (const q of h.shapes) { c.beginPath(); q.map(E.to).forEach((z, i) => (i ? c.lineTo(...z) : c.moveTo(...z))); c.closePath(); c.fillStyle = `${col}59`; c.fill(); c.strokeStyle = col; c.lineWidth = 1.6; c.stroke(); }
        const pts = h.shapes.flat().map(E.to).filter(z => z[0] > 0 && z[0] < S.w && z[1] > 0 && z[1] < S.h - (P.pad?.bottom || 0) + 20); if (!pts.length) continue; const m = centre(pts), r = Math.max(...pts.map(z => Math.abs(z[0] - m[0]))), near = P.show(h.reach * YD), past = P.show(h.clear * YD), text = past - near < 3 ? `${near}` : `${near} to ${past}`; c.font = NUM(16.5); const w = c.measureText(text).width + 14, hh = 22;
        const fits = [[m[0] - r - w / 2 - 7, m[1]], [m[0] + r + w / 2 + 7, m[1]], [m[0], m[1] - 24], [m[0], m[1] + 24], [m[0] - r - w / 2 - 7, m[1] + 24], [m[0] + r + w / 2 + 7, m[1] - 24]].find(([x, y]) => x - w / 2 > 4 && x + w / 2 < S.w - (P.pad?.right || 0) + 12 && y > (P.pad?.top || 0) - 22 && !put.some(o => Math.abs(o[0] - x) < (o[2] + w) / 2 + 3 && Math.abs(o[1] - y) < hh + 2) && clear(x, y, w)); if (!fits) continue; put.push([...fits, w]);
        c.fillStyle = '#0c1f17c7'; c.beginPath(); c.roundRect(fits[0] - w / 2, fits[1] - hh / 2, w, hh, 11); c.fill(); c.fillStyle = col; c.fillText(text, fits[0], fits[1] + 0.5); } }
    if (H && H.green && E.s < 0.24 && !P.ruler) { // the size of the green, and the yards to its edges
      const g = greenAxis(H), from = you || H.path[0], cup = cupOf(H), away = dist(from, cup) || 1, dir = [(cup[0] - from[0]) / away, (cup[1] - from[1]) / away], cuts = H.green.map((a, i) => { const b = H.green[(i + 1) % H.green.length], ex = b[0] - a[0], ey = b[1] - a[1], det = ex * dir[1] - ey * dir[0]; if (!det) return null; const k = (dir[0] * (a[1] - from[1]) - dir[1] * (a[0] - from[0])) / det, t = (ex * (a[1] - from[1]) - ey * (a[0] - from[0])) / det; return k >= 0 && k <= 1 && t > 0 ? t : null; }).filter(t => t !== null), edge = t => [from[0] + dir[0] * t, from[1] + dir[1] * t], lip = cuts.length > 1 ? [edge(Math.min(...cuts)), edge(Math.max(...cuts))] : null, mark = (at, text, dx, dy) => { const p = E.to(at); disc(p, 2.4, PEN); c.font = `600 13.5px ${FACE()},system-ui,sans-serif`; const w = c.measureText(text).width + 14; c.fillStyle = '#0c1f17b3'; c.beginPath(); c.roundRect(p[0] + dx - w / 2, p[1] + dy - 11, w, 22, 11); c.fill(); c.fillStyle = PEN; c.fillText(text, p[0] + dx, p[1] + dy + 0.5); }; c.save(); c.globalAlpha = Math.min(1, (0.24 - E.s) / 0.06);
      line([g.left, g.right], 1, '#f4f2e68c', [3, 4]); if (lip) { line(lip, 1, '#f4f2e68c', [3, 4]); if (!P.onTag) { mark(lip[0], `Front ${P.show(yards(from, lip[0]))}`, 0, 20); mark(lip[1], `Back ${P.show(yards(from, lip[1]))}`, 0, -20); } } if (!P.onTag) mark(g.right, `${P.show(g.deep)} deep, ${P.show(g.wide)} wide`, 0, 22); /* on the golfer's hole screen, front and back are written beside the green at every distance */ c.restore(); }
    if (P.ruler) { const q = P.ruler.points; if (q.length > 1) { line(q, 6, '#0c1c1580'); line(q, 3, '#ffffff'); } q.forEach((m, i) => { const p = E.to(m), on = S.hold === 'point' && S.which === i; disc(p, on ? 26 : 15, '#ffffff2e', '#ffffff', 2.6); disc(p, 3, '#fff'); S.hits.push({ p, r: 28, point: i }); }); for (let i = 1; i < q.length; i++) { const a = E.to(q[i - 1]), b = E.to(q[i]); pill(P.ruler.show(yards(q[i - 1], q[i])), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], '#ffffff', '#2a2006', 17, 700); } }
    S.box = E;
  }

  // Tap, drag, and pinch.
  const at = e => { const r = over.current.getBoundingClientRect(); return [(e.clientX - r.left) * (st.current.w / r.width), (e.clientY - r.top) * (st.current.h / r.height)]; };
  const down = e => { const S = st.current, P = live.current, p = at(e); if (!S.hits) return; S.glide = null; S.ptr.set(e.pointerId, p); S.start = p; S.far = false; const h = S.hits.filter(h => (P.track ? h.ball !== undefined : P.onTeeMove ? h.tee : P.ruler ? h.point !== undefined : (h.target && P.onTarget) || (h.you && P.onYou))).filter(h => dist(h.p, p) < h.r).sort((a, b) => dist(a.p, p) - dist(b.p, p))[0]; if (S.ptr.size > 1) S.far = true; S.hold = h && S.ptr.size === 1 ? (h.ball !== undefined ? 'ball' : h.tee ? 'tee' : h.point !== undefined ? 'point' : h.target ? 'target' : 'you') : null; S.which = h?.ball ?? h?.tee ?? h?.point; S.grip = h ? [h.p[0] - p[0], h.p[1] - p[1]] : null; clearTimeout(S.press); S.longed = false; if (!S.hold && P.onHold && P.hole && !P.track && !P.ruler && !P.onTeeMove && S.ptr.size === 1) S.press = setTimeout(() => { if (!S.far && S.ptr.size === 1) { S.longed = true; navigator.vibrate?.(12); P.onHold(S.box.back(p)); } }, 550); if (S.hold || P.touch) { try { over.current.setPointerCapture(e.pointerId); } catch { /* the walkthrough uses a pretend finger */ } if (S.hold) e.preventDefault(); } };
  const move = e => {
    const S = st.current, P = live.current; if (!S.ptr.has(e.pointerId)) return; const was = S.ptr.get(e.pointerId), p = at(e); S.ptr.set(e.pointerId, p); if (dist(p, S.start) > 7) { S.far = true; clearTimeout(S.press); }
    if (S.hold) { if (!S.far) return; const q = S.box.back([p[0] + S.grip[0], p[1] + S.grip[1]]); S.hold === 'ball' ? P.track.onMove(S.which, q) : S.hold === 'tee' ? P.onTeeMove(S.which, q) : S.hold === 'point' ? P.ruler.onMove(S.which, q) : (S.hold === 'target' ? P.onTarget : P.onYou)(q); return; } if (!P.touch || !S.far) return;
    const other = [...S.ptr].find(([id]) => id !== e.pointerId)?.[1], u = S.user;
    if (other) { const k = dist(p, other) / Math.max(1, dist(was, other)); u.x += (p[0] - was[0]) / 2; u.y += (p[1] - was[1]) / 2; zoom(k, [(p[0] + other[0]) / 2, (p[1] + other[1]) / 2]); } else { u.x += p[0] - was[0]; u.y += p[1] - was[1]; }
    S.dirty = true; if (!moved) setMoved(true);
  };
  const most = () => Math.max(2, st.current.view.s / 0.055), clampZ = z => Math.max(0.6, Math.min(most(), z)); // close enough to see a divot, far enough to see the next holes
  const zoom = (k, p) => { const S = st.current, u = S.user, z = clampZ(u.z * k), f = z / u.z, ox = S.view.ox, oy = S.view.oy; u.x = p[0] - ox - (p[0] - ox - u.x) * f; u.y = p[1] - oy - (p[1] - oy - u.y) * f; u.z = z; S.dirty = true; setMoved(true); };
  const ease = (k, p) => { const S = st.current; if (!S.view) return; const now = S.glide?.to.z || S.user.z; S.glide = { from: { ...S.user }, to: { z: clampZ(now * k) }, at: p || [S.goal.ox, top + (S.h - top - bottom) / 2], t0: performance.now(), ms: 260 }; setMoved(true); };
  // Fill the screen with one spot: the green, or a hole.
  const closeUp = (pts, metres) => { const S = st.current, v = S.view; if (!v) return; const m = centre(pts), z = clampZ((v.s * Math.min(S.w - 60, S.h - top - bottom)) / metres), r = (v.a * Math.PI) / 180, k = v.s / z, dx = (m[0] - v.x) / k, dy = (m[1] - v.y) / k, want = [S.w / 2 + (left - right) / 2, top + (S.h - top - bottom) / 2]; S.glide = { from: { ...S.user }, to: { z, x: want[0] - v.ox - (dx * Math.cos(r) - dy * Math.sin(r)), y: want[1] - v.oy - (dx * Math.sin(r) + dy * Math.cos(r)) }, t0: performance.now(), ms: 620 }; setMoved(true); };
  const home = () => { const S = st.current; S.glide = { from: { ...S.user }, to: { z: 1, x: 0, y: 0 }, t0: performance.now(), ms: 420 }; setMoved(false); };
  const greenUp = () => { const H = live.current.map.holes[live.current.hole - 1]; if (H) closeUp(H.green || [cupOf(H)], 46); };
  if (ctl) ctl.current = { in: () => ease(1.7), out: () => ease(1 / 1.7), reset: home, green: greenUp };
  const up = e => {
    const S = st.current, P = live.current; S.dirty = true; clearTimeout(S.press); if (!S.ptr.delete(e.pointerId)) return; const p = at(e); if (S.longed) { S.longed = false; S.tapped = null; return; }
    if (S.hold) { const was = S.hold; S.hold = null; if (S.far || was !== 'target') return; }
    if (S.ptr.size || S.far || e.type === 'pointercancel') { S.tapped = null; return; }
    // Two quick taps zoom in. The first one may have moved the target, so put it back.
    if (P.touch && S.tapped && performance.now() - S.tapped.t < 320 && dist(S.tapped.p, p) < 34) { const l = S.tapped; S.tapped = null; l.undo?.(); return ease(2.1, p); }
    const tagged = P.onTag && !P.track && !P.ruler && !P.onTeeMove && S.hits.find(h => h.tag && p[0] >= h.box[0] - 4 && p[0] <= h.box[2] + 4 && p[1] >= h.box[1] - 4 && p[1] <= h.box[3] + 4); if (tagged) { S.tapped = null; return P.onTag(tagged.tag, { box: tagged.box, from: tagged.from, to: tagged.to, n: tagged.n, like: tagged.like }); }
    const hit = S.hits.filter(h => h.id !== undefined || h.hole).filter(h => dist(h.p, p) < h.r && (h.hole ? P.onHole : P.onPick)).sort((a, b) => dist(a.p, p) - dist(b.p, p))[0]; if (hit) return hit.hole ? P.onHole(hit.hole) : P.onPick(hit.id);
    if (P.onTeeMove) return; if (P.track) { S.tapped = { t: performance.now(), p, undo: P.track.onUndo }; return P.track.onAdd(S.box.back(p)); }
    if (P.ruler) { S.tapped = { t: performance.now(), p, undo: P.ruler.onUndo }; return P.ruler.onAdd(S.box.back(p)); }
    if (P.hole && P.touch && S.user.z < 1.5) { const f = S.box.to(pinAt(P.map.holes[P.hole - 1], P.pin)); if (dist([f[0] + 4, f[1] - 12], p) < 24) return P.onGreen ? P.onGreen() : greenUp(); const t = P.onTee && S.hits.filter(h => h.tee && dist(h.p, p) < h.r).sort((a, b) => dist(a.p, p) - dist(b.p, p))[0]; if (t) return P.onTee(t.tee); }
    if (P.onTarget) { const before = P.target; S.tapped = { t: performance.now(), p, undo: before && P.hole ? () => P.onTarget(before) : null }; P.onTarget(S.box.back(p)); }
  };
  const wheel = e => { if (!live.current.touch || !(e.ctrlKey || live.current.touch === 'wheel')) return; e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0016), at(e)); };
  useEffect(() => { const c = over.current; c.addEventListener('wheel', wheel, { passive: false }); return () => c.removeEventListener('wheel', wheel); }, []);
  return html`<div class=${`gmap${by ? ' real' : ''}`} ref=${box}><canvas ref=${under}/><canvas ref=${over} class="top" role="img" aria-label=${label || (hole ? `Map of hole ${hole}` : `Map of ${map.name}`)} style=${`touch-action:${touch ? 'none' : onTarget ? 'pan-y' : 'auto'}`} onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up}/>
    ${moved && html`<button class="recentre" onClick=${home}>Reset view</button>`}
    ${!close && credit && html`<${Credit} text=${by ? `Photo: ${skyOver(map).by}. ` : ''} bottom=${pad.credit}/>`}</div>`;
}

// Who made the photo and the map. It shows for a few seconds, then folds into a small button in the corner.
function Credit({ text, bottom }) {
  const [open, set] = useState(!globalThis.FF_PREVIEW); useEffect(() => { if (!open) return; const t = setTimeout(() => set(false), 5000); return () => clearTimeout(t); }, [open]);
  return html`<small class=${`credit${open ? ' open' : ''}`} style=${bottom ? `bottom:${bottom}px` : undefined}><button aria-expanded=${open} aria-label="Who made this map" onClick=${() => set(!open)}>i</button>${open && html`<span>${text}Map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></span>`}</small>`;
}
