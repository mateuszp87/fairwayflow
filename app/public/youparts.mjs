// The You tab's newer parts: are you getting better, milestones, your year in golf, and every course you've played on a map.
// All of it is worked out from the rounds on this phone. Nothing here is sent anywhere.
import { html, useState, useMemo, useRef, useEffect } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { Sheet, duration } from './ui.mjs';
import * as R from './round.mjs';

const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1), one = n => (Math.round(n * 10) / 10).toFixed(1), day = ms => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const short = n => String(n || '').replace(/\s+(golf (club|course|links|resort)|country club|g\.?c\.?|c\.?c\.?)$/i, '');
const full18 = list => list.filter(r => r.holes === 18 && r.type !== 'practice');

// ---------- Are you getting better? ----------
// The last five 18-hole rounds against the five before. Kind words either way, and plain numbers.
export function better(list, hc) {
  const f = full18(list); // newest first
  if (f.length < 2) return null;
  const n = Math.min(5, Math.floor(f.length / 2)), now = mean(f.slice(0, n).map(r => r.strokes)), was = mean(f.slice(n, n * 2).map(r => r.strokes)), by = was - now;
  const num = v => (Number.isInteger(Math.round(v * 10) / 10) ? String(Math.round(v)) : one(v)), shots = v => `${num(Math.abs(v))} ${num(Math.abs(v)) === '1' ? 'shot' : 'shots'}`;
  const head = Math.abs(by) < 0.75 ? 'Holding steady' : by > 0 ? `${shots(by)} better` : `${shots(by)} higher`;
  const body = n === 1 ? `${num(now)} last time, ${num(was)} the round before.` : Math.abs(by) < 0.75 ? `Averaging ${num(now)} over your last ${n}, about the same as before.` : `Averaging ${num(now)} over your last ${n}, ${by > 0 ? 'down' : 'up'} from ${num(was)}.`;
  const mv = hc?.history?.filter(h => h.hi !== null) || [], hcLine = mv.length >= 2 && Math.abs(mv.at(-1).hi - mv[Math.max(0, mv.length - 6)].hi) >= 0.1 ? `Handicap ${mv.at(-1).hi < mv[Math.max(0, mv.length - 6)].hi ? 'down' : 'up'} ${one(Math.abs(mv.at(-1).hi - mv[Math.max(0, mv.length - 6)].hi))}.` : '';
  return { head, body, hcLine, tone: Math.abs(by) < 0.75 ? 'even' : by > 0 ? 'up' : 'down' };
}

// ---------- Milestones ----------
// Earned once, dated, and quiet. The next one shows how close you are.
const STEPS = [
  ['first', 'First round', 'Logged a round', 'flag', l => l.length >= 1],
  ['birdie', 'First birdie', 'One under on a hole', 'bird', (l, r) => (r.line || []).some(h => h[2] && h[2] < h[1])],
  ['eagle', 'First eagle', 'Two under on a hole', 'circle-dot', (l, r) => (r.line || []).some(h => h[2] && h[2] <= h[1] - 2)],
  ...[100, 90, 80, 70].map(n => [`b${n}`, `Broke ${n}`, `18 holes in ${n - 1} or fewer`, 'trending-down', (l, r) => r.holes === 18 && r.strokes < n]),
  ...[10, 25, 50, 100].map(n => [`r${n}`, `${n} rounds`, `${n} rounds logged`, 'calendar-check', l => l.length >= n]),
  ...[5, 10, 25].map(n => [`c${n}`, `${n} courses`, `Played ${n} different courses`, 'map', l => new Set(l.map(x => x.course)).size >= n]),
];
export function milestones(list) {
  const old = [...list].sort((a, b) => a.when - b.when), got = [];
  for (const [k, name, what, pic, test] of STEPS) { for (let i = 0; i < old.length; i++) if (test(old.slice(0, i + 1), old[i])) { got.push({ k, name, what, pic, when: old[i].when, where: short(old[i].name) }); break; } }
  const best = full18(list).length ? Math.min(...full18(list).map(r => r.strokes)) : null, rounds = list.length, courses = new Set(list.map(x => x.course)).size, has = k => got.some(g => g.k === k);
  const next = [...[100, 90, 80, 70].filter(n => !has(`b${n}`) && best !== null).slice(0, 1).map(n => ({ name: `Break ${n}`, left: `Your best is ${best}`, part: Math.max(0.05, Math.min(0.95, 1 - (best - n + 1) / 15)) })),
    ...[10, 25, 50, 100].filter(n => !has(`r${n}`)).slice(0, 1).map(n => ({ name: `${n} rounds`, left: `${rounds} of ${n}`, part: rounds / n })),
    ...[5, 10, 25].filter(n => !has(`c${n}`)).slice(0, 1).map(n => ({ name: `${n} courses`, left: `${courses} of ${n}`, part: courses / n }))].sort((a, b) => b.part - a.part).slice(0, 2);
  return { got: got.sort((a, b) => b.when - a.when), next };
}
export function Milestones({ list }) {
  const m = useMemo(() => milestones(list), [list]), [all, setAll] = useState(false);
  if (!m.got.length && !m.next.length) return null;
  return html`<section class="ms"><h3>Milestones<small>${m.got.length} earned</small></h3>
    <ul class="ms-got">${m.got.slice(0, all ? 40 : 3).map(g => html`<li key=${g.k}><i><${Icon} name=${g.pic}/></i><span><b>${g.name}</b>${g.what}</span><small>${day(g.when)}${g.where ? html`<br/>${g.where}` : ''}</small></li>`)}</ul>
    ${m.got.length > 3 && html`<button class="plain ms-more" onClick=${() => setAll(!all)}>${all ? 'Show fewer' : `Show all ${m.got.length}`}</button>`}
    ${m.next.length > 0 && html`<div class="ms-next">${m.next.map(n => html`<p key=${n.name}><span><b>${n.name}</b>${n.left}</span><i><u style=${`width:${Math.round(n.part * 100)}%`}></u></i></p>`)}</div>`}</section>`;
}

// ---------- Your year in golf ----------
export function yearOf(list, y = new Date().getFullYear()) {
  const rs = list.filter(r => new Date(r.when).getFullYear() === y && r.type !== 'practice'); if (!rs.length) return null;
  const f = full18(rs), best = f.length ? f.reduce((a, b) => (b.strokes < a.strokes ? b : a)) : null, by = {}; for (const r of rs) by[r.name] = (by[r.name] || 0) + 1;
  const most = Object.entries(by).sort((a, b) => b[1] - a[1])[0], old = [...f].sort((a, b) => a.when - b.when), n = Math.min(5, Math.floor(old.length / 2));
  const holes = rs.flatMap(r => (r.line || []).filter(h => h[2])), birdies = holes.filter(h => h[2] < h[1]).length, pars = holes.filter(h => h[2] === h[1]).length;
  return { y, rounds: rs.length, holes: holes.length, minutes: rs.reduce((t, r) => t + (r.minutes || 0), 0), best, most: most && { name: short(most[0]), n: most[1] }, courses: Object.keys(by).length, birdies, pars, avg: f.length ? mean(f.map(r => r.strokes)) : null, better: n >= 2 ? mean(old.slice(0, n).map(r => r.strokes)) - mean(old.slice(-n).map(r => r.strokes)) : null, n };
}
export function YearCard({ list, onOpen }) {
  const Y = useMemo(() => yearOf(list), [list]); if (!Y) return null;
  return html`<button class="yr-card" onClick=${onOpen}><span class="yr-y">${Y.y}</span><span class="yr-h">Your year in golf</span><dl>${[[Y.rounds, Y.rounds === 1 ? 'round' : 'rounds'], [Y.best ? Y.best.strokes : '–', 'best 18'], [Y.birdies, Y.birdies === 1 ? 'birdie' : 'birdies']].map(([v, k]) => html`<div key=${k}><dd>${v}</dd><dt>${k}</dt></div>`)}</dl><span class="yr-go">See your year<${Icon} name="chevron-right"/></span></button>`;
}
export function YearSheet({ list, onClose }) {
  const Y = yearOf(list); if (!Y) return null;
  const rows = [['Rounds', Y.rounds], ['Holes', Y.holes], ['On the course', Y.minutes ? duration(Y.minutes) : '–'], ['Courses', Y.courses], ['Birdies or better', Y.birdies], ['Pars', Y.pars], ...(Y.avg ? [['Average for 18', one(Y.avg)]] : [])];
  return html`<${Sheet} title=${`${Y.y} in golf`} onClose=${onClose}><div class="yr">
    ${Y.best && html`<div class="yr-best"><span>Best round</span><b>${Y.best.strokes}</b><em>${R.toPar(Y.best.strokes - Y.best.par)}</em><small>${short(Y.best.name)}, ${day(Y.best.when)}</small></div>`}
    ${Y.better !== null && Math.abs(Y.better) >= 0.75 && Y.better > 0 && html`<p class="yr-line">Your last ${Y.n} rounds this year were <b>${one(Y.better)} shots better</b> than your first ${Y.n}.</p>`}
    ${Y.most && html`<p class="yr-line">Most played: <b>${Y.most.name}</b>, ${Y.most.n} ${Y.most.n === 1 ? 'round' : 'rounds'}.</p>`}
    <dl class="yr-all">${rows.map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl></div></${Sheet}>`;
}

// ---------- Every course you've played ----------
// A small map from the USGS (public domain), fitted to your courses, a dot on each with your best score there.
const TILE = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}';
const wx = (lon, z) => ((lon + 180) / 360) * 256 * 2 ** z, wy = (lat, z) => { const s = Math.sin((lat * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z; };
export function placesOf(list) {
  const kept = R.read('ff-courses', []), at = new Map(kept.filter(c => c.lat != null).map(c => [c.id, c])), by = new Map();
  for (const r of list) { const c = at.get(r.course); if (!c) continue; const p = by.get(r.course) || { key: r.course, id: r.course, name: r.name, region: r.region || c.region, lat: c.lat, lon: c.lon, rounds: [], best: null }; p.rounds.push(r); if (r.holes === 18 && (p.best === null || r.strokes < p.best)) p.best = r.strokes; by.set(r.course, p); }
  return [...by.values()].sort((a, b) => b.rounds.length - a.rounds.length);
}
export function CourseMap({ list, onPick }) {
  const pts = useMemo(() => placesOf(list), [list]), box = useRef(), [w, setW] = useState(360); useEffect(() => { const b = box.current; if (!b) return; const ro = new ResizeObserver(() => setW(b.clientWidth || 360)); ro.observe(b); return () => ro.disconnect(); }, []);
  if (!pts.length) return null;
  const H = 210, pad = 36, lats = pts.map(p => p.lat), lons = pts.map(p => p.lon);
  let z = 13; while (z > 3 && (wx(Math.max(...lons), z) - wx(Math.min(...lons), z) > w - pad * 2 || wy(Math.min(...lats), z) - wy(Math.max(...lats), z) > H - pad * 2)) z--;
  if (pts.length === 1) z = 10;
  const cx = (wx(Math.min(...lons), z) + wx(Math.max(...lons), z)) / 2, cy = (wy(Math.min(...lats), z) + wy(Math.max(...lats), z)) / 2, x0 = cx - w / 2, y0 = cy - H / 2, tiles = [];
  for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + w) / 256); tx++) for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + H) / 256); ty++) tiles.push([tx, ty]);
  // Courses close together would sit on top of each other, so nudge them apart until every number can be read.
  const at = pts.map(p => ({ p, x: wx(p.lon, z) - x0, y: wy(p.lat, z) - y0 }));
  for (let k = 0; k < 40; k++) for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) { const a = at[i], b = at[j], dx = b.x - a.x || 0.5, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d < 38) { const m = (38 - d) / 2 / d; a.x -= dx * m; a.y -= dy * m; b.x += dx * m; b.y += dy * m; } }
  for (const a of at) { a.x = Math.max(20, Math.min(w - 20, a.x)); a.y = Math.max(20, Math.min(H - 20, a.y)); }
  return html`<section class="cm"><h3>Where you've played<small>${pts.length} ${pts.length === 1 ? 'course' : 'courses'}</small></h3><div class="cm-map" ref=${box} style=${`height:${H}px`} role="img" aria-label=${`Map of ${pts.length} courses you have played`}>
    ${tiles.map(([tx, ty]) => html`<img key=${`${tx}-${ty}`} alt="" loading="lazy" src=${TILE.replace('{z}', z).replace('{x}', ((tx % 2 ** z) + 2 ** z) % 2 ** z).replace('{y}', ty)} style=${`left:${tx * 256 - x0}px;top:${ty * 256 - y0}px`}/>`)}
    ${at.map(({ p, x, y }) => html`<button key=${p.id} class="cm-dot" style=${`left:${x}px;top:${y}px`} aria-label=${`${short(p.name)}, ${p.rounds.length} ${p.rounds.length === 1 ? 'round' : 'rounds'}${p.best ? `, best ${p.best}` : ''}`} onClick=${() => onPick?.(p)}><b>${p.best ?? p.rounds.length}</b></button>`)}
    <small class="cm-credit">Map: USGS</small></div>
    <ul class="cm-list">${pts.slice(0, 6).map(p => html`<li key=${p.id}><button onClick=${() => onPick?.(p)}><span><b>${short(p.name)}</b><small>${p.rounds.length} ${p.rounds.length === 1 ? 'round' : 'rounds'}${p.region ? `, ${p.region}` : ''}</small></span><strong>${p.best ?? '–'}<em>${p.best ? 'best' : ''}</em></strong><${Icon} name="chevron-right"/></button></li>`)}</ul></section>`;
}
