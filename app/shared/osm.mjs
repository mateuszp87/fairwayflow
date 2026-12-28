// Turns OpenStreetMap data into a course the app can play: holes, greens, bunkers, water, trees and paths, in metres.
// Runs the same in the browser, when a golfer searches for a course, and in scripts. Data (c) OpenStreetMap contributors, ODbL.

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const YARDS = 1.09361;
export const centre = p => [p.reduce((n, q) => n + q[0], 0) / p.length, p.reduce((n, q) => n + q[1], 0) / p.length];
export const lengthOf = path => path.slice(1).reduce((n, p, i) => n + dist(path[i], p), 0);

export function simplify(points, tolerance) {
  if (points.length < 4) return points;
  const keep = new Set([0, points.length - 1]), todo = [[0, points.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop(), [ax, ay] = points[a], [bx, by] = points[b], len = Math.hypot(bx - ax, by - ay); let far = 0, at = 0;
    for (let i = a + 1; i < b; i++) { const [x, y] = points[i], d = len ? Math.abs((by - ay) * x - (bx - ax) * y + bx * ay - by * ax) / len : Math.hypot(x - ax, y - ay); if (d > far) { far = d; at = i; } }
    if (far > tolerance) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return points.filter((_, i) => keep.has(i));
}
export function inside(poly, [x, y]) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit; }
  return hit;
}

const KIND = t => ({ fairway: 'fairway', green: 'green', tee: 'tee', bunker: 'sand', water_hazard: 'water', lateral_water_hazard: 'water' }[t.golf] || ({ water: 'water', wood: 'wood', sand: 'sand', beach: 'sand' }[t.natural]) || (t.landuse === 'forest' ? 'wood' : t.water || t.waterway === 'riverbank' ? 'water' : t.building ? 'house' : null));
const RANK = { wood: 0, water: 1, fairway: 2, tee: 3, sand: 4, green: 5, house: 6 };

// What the map's course outline says about the club: phone, website, hours, who may play. Only plain, checked values.
// The outline that holds the first tee wins, else one with the same name. Nothing here is guessed.
export function clubInfo(elements, name, tee) {
  const nodes = new Map(elements.filter(e => e.type === 'node').map(e => [e.id, [e.lat, e.lon]])), want = String(name || '').toLowerCase();
  const all = elements.filter(e => (e.type === 'way' || e.type === 'relation') && e.tags?.leisure === 'golf_course');
  const holds = e => e.type === 'way' && tee && inside((e.nodes || []).map(n => nodes.get(n)).filter(Boolean), tee);
  const c = all.find(holds) || all.find(e => String(e.tags.name || '').toLowerCase() === want) || (all.length === 1 ? all[0] : null); if (!c) return null;
  const t = c.tags, pick = (...k) => k.map(x => t[x]).find(v => typeof v === 'string' && v.trim())?.trim().split(';')[0].trim();
  let phone = pick('phone', 'contact:phone'); if (phone && !/^\+?[\d\s().-]{7,20}$/.test(phone)) phone = null;
  let web = pick('website', 'contact:website', 'url'); if (web && !/^https?:\/\//i.test(web)) web = /^[\w.-]+\.[a-z]{2,}(\/.*)?$/i.test(web) ? `https://${web}` : null; if (web && !/^https?:\/\/[^\s"<>]+$/i.test(web)) web = null;
  // Opening hours keep every rule: "Mo 10:00-19:00; Tu-Su 07:00-19:00" is one value, so it is not cut at the first ';'.
  const hours = typeof t.opening_hours === 'string' ? t.opening_hours.trim() : null, access = pick('access'), fee = pick('fee'), holes = +pick('golf:holes', 'holes') || null;
  const who = access === 'private' || access === 'members' || (access === 'customers' && fee === 'no') ? 'private' : access === 'yes' || access === 'public' || fee === 'yes' ? 'public' : null;
  const out = { ...(phone ? { phone } : {}), ...(web ? { web: web.slice(0, 200) } : {}), ...(hours && hours.length < 160 ? { hours, oh: hours } : {}), ...(who ? { who } : {}), ...(holes ? { holes } : {}) };
  return Object.keys(out).length ? out : null;
}

// `elements` is the list both map services return: nodes, ways and relations. `near` is where the course is, for picking between neighbours.
export function courseFromOsm(elements, { id, name, region = '', tz = null, outline = null, which = null, at = null } = {}) {
  const nodes = new Map(elements.filter(e => e.type === 'node').map(e => [e.id, [e.lat, e.lon]])), ways = new Map(elements.filter(e => e.type === 'way').map(e => [e.id, e]));
  const line = w => (w?.nodes || []).map(n => nodes.get(n)).filter(Boolean);
  const lines = [...ways.values()].filter(w => w.tags?.golf === 'hole' && line(w).length > 1);
  // A course outline from the map keeps out the neighbours. Otherwise use every hole that came back.
  const club = outline || [...ways.values()].filter(w => w.tags?.leisure === 'golf_course' && (!name || w.tags.name === name)).map(line)[0] || null;
  const mine = club ? lines.filter(w => { const p = line(w); return inside(club, p[0]) || inside(club, p.at(-1)); }) : lines, all = rounds(mine.length >= 9 ? mine : lines, line), chosen = all[which] || (at ? nearest(all, line, name, at, ways) : named(all, name)) || (at ? null : all[0]);
  if (!chosen) return null;
  const holes18 = chosen.ways.map(way => ({ way }));
  const pts = holes18.flatMap(h => line(h.way)), pad = 110, lat0 = Math.max(...pts.map(p => p[0])), lon0 = Math.min(...pts.map(p => p[1]));
  const my = 111_320, mx = my * Math.cos((lat0 * Math.PI) / 180), xy = ([lat, lon]) => [Math.round(((lon - lon0) * mx + pad) * 10) / 10, Math.round(((lat0 - lat) * my + pad) * 10) / 10];
  const w = Math.round(Math.max(...pts.map(p => xy(p)[0])) + pad), h = Math.round(Math.max(...pts.map(p => xy(p)[1])) + pad), on = ([x, y]) => x > -40 && y > -40 && x < w + 40 && y < h + 40;
  const areas = [], trees = [], paths = [];
  const add = (k, p, tee) => { const q = simplify(p.map(xy), k === 'green' ? 0.4 : 1); if (q.length > 2 && q.some(on)) areas.push({ k, p: q, ...(tee ? { tee } : {}) }); };
  for (const way of ways.values()) { const t = way.tags || {}, p = line(way), k = KIND(t); if (p.length < 2) continue;
    if (t.golf === 'cartpath' || (t.highway && /path|service|track|footway/.test(t.highway)) || t.golf === 'path') { const q = simplify(p.map(xy), 1); if (q.some(on)) paths.push(q); }
    else if (k && p.length > 3 && (way.nodes[0] === way.nodes.at(-1))) add(k, p, k === 'tee' ? t.tee || t.colour || t.name : undefined); }
  // Lakes and woods with holes in them are relations. Their outer lines, joined end to end, are enough for us.
  for (const r of elements) if (r.type === 'relation' && KIND(r.tags || {})) { const left = r.members.filter(m => m.type === 'way' && m.role !== 'inner').map(m => ways.get(m.ref)?.nodes).filter(n => n?.length > 1).map(n => n.slice());
    while (left.length) { let ring = left.shift(); for (let found = true; found && ring[0] !== ring.at(-1);) { found = false; for (let i = 0; i < left.length; i++) { const n = left[i]; if (n[0] === ring.at(-1)) ring = ring.concat(n.slice(1)); else if (n.at(-1) === ring.at(-1)) ring = ring.concat(n.slice(0, -1).reverse()); else continue; left.splice(i, 1); found = true; break; } } const p = ring.map(n => nodes.get(n)).filter(Boolean); if (p.length > 3) add(KIND(r.tags), p); } }
  for (const e of elements) if (e.type === 'node' && e.tags?.natural === 'tree') { const p = xy([e.lat, e.lon]); if (on(p)) trees.push(p.map(Math.round)); }
  // Restrooms and drinking water, where the map lists them. A building counts by its middle.
  const spots = []; for (const e of elements) { const t = e.tags || {}, k = t.amenity === 'toilets' || t.building === 'toilets' ? 'restroom' : t.amenity === 'drinking_water' ? 'water' : null; if (!k) continue; const p = e.type === 'node' ? xy([e.lat, e.lon]) : e.type === 'way' && line(e).length ? centre(line(e).map(xy)) : null; if (p && on(p)) spots.push({ k, at: p.map(v => Math.round(v)) }); }
  areas.sort((a, b) => RANK[a.k] - RANK[b.k]);
  const greens = areas.filter(a => a.k === 'green').map(a => a.p), boxes = areas.filter(a => a.k === 'tee').map(a => centre(a.p));
  const holes = holes18.map((o, i) => {
    let path = line(o.way).map(xy); const green = p => greens.map(g => ({ g, d: dist(centre(g), p) })).sort((a, b) => a.d - b.d)[0];
    // Some lines were drawn from the green back to the tee.
    const a = green(path[0]), b = green(path.at(-1)); if (a && b && a.d < 15 && b.d > 40) path = path.reverse();
    const g = green(path.at(-1)), yards = Math.round(lengthOf(path) * YARDS), par = (+o.way.tags.par >= 3 && +o.way.tags.par <= 6 && +o.way.tags.par) || (yards < 245 ? 3 : yards < 475 ? 4 : 5);
    return { hole: i + 1, par: Math.max(3, Math.min(5, par)), ...(+o.way.tags.handicap ? { hcp: +o.way.tags.handicap } : {}), path, green: g && g.d < 32 ? g.g : null, yards };
  });
  const label = (c, i) => c.name.replace(/^#\s*(\d+)$/, 'No. $1') || `Course ${i + 1}, ${c.ways.length} holes`, full = which !== null && chosen.name ? (shared(chosen.name, name) ? chosen.name : `${name}, ${chosen.name}`) : name;
  const info = clubInfo(elements, name, line(holes18[0].way)[0]);
  return { id, name: full, region, tz, ...(info ? { info } : {}), ...(all.length > 1 ? { which: all.indexOf(chosen), rounds: all.map(label) } : {}), w, h, target: Math.round(holes.reduce((n, o) => n + { 3: 11.2, 4: 13.6, 5: 16.2 }[o.par], 0)), origin: { lat: lat0, lon: lon0, mx: Math.round(mx), my, pad }, holes: holes.map(({ yards, ...o }) => o), tees: teeSets(holes, boxes), areas, trees, paths, ...(spots.length ? { spots } : {}) };
}

// Clubs with 27 or 36 holes have several of each number. Use the course names on the map when it has them.
// Otherwise follow the shortest walk from each green to the next tee.
// People write "7", "Hole 7", "Black - 7", and at places with many courses "7 - #2", which is the seventh hole of number two.
const lead = w => String(w.tags.ref || '').match(/^\s*(\d{1,2})\s*[-–:/]\s*(\S.*)$/);
const number = w => { const l = lead(w); if (l) return +l[1]; const m = String(w.tags.ref || w.tags.name || '').match(/(\d+)(?!.*\d)/); return m ? +m[1] : NaN; };
const words = s => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').split(/\s+/).filter(x => x && !/^(the|golf|course|courses|club|country|resort|links|at|of|and|gc|cc)$/.test(x))), shared = (a, b) => { const A = words(a), B = words(b); return [...A].filter(x => B.has(x)).length; };
// "Pacific Dunes Hole 7" says which course the hole is on.
const spoken = w => (String(w.tags.name || '').match(/^(.*[A-Za-z]{3}.*?)[\s,:-]*\b(?:hole|#|no\.?)\s*\d+$/i)?.[1] || '').trim();
const named = (all, name) => all.map(c => ({ c, n: c.name ? shared(c.name, name) - words(c.name).size / 10 : 0 })).filter(x => x.n > 0).sort((a, b) => b.n - a.n)[0]?.c;
// Some courses are only a dot on the map. Take the round with the same name, or the closest one whose club shares the name, and never a neighbour's.
function nearest(all, line, name, at, ways) {
  const byName = named(all, name); if (byName) return byName;
  const clubs = [...ways.values()].filter(w => w.tags?.leisure === 'golf_course' && shared(w.tags.name, name)).map(line);
  return all.map(c => { const tee = line(c.ways[0])[0]; return { c, tee, d: dist(tee, [at.lat, at.lon]) }; }).filter(x => clubs.some(p => inside(p, x.tee))).sort((a, b) => a.d - b.d)[0]?.c;
}
const title = w => w.tags['golf:course:name'] || w.tags['course:name'] || lead(w)?.[2].trim() || (String(w.tags.ref || '').match(/^([A-Za-z][A-Za-z ]+)/)?.[1] || '').trim();
function rounds(ways, line) {
  const said = new Map(); for (const w of ways) { const k = spoken(w); if (k) said.set(k, (said.get(k) || 0) + 1); }
  const sets = new Map(); for (const w of ways) { const k = title(w) || (said.get(spoken(w)) >= 9 ? spoken(w) : ''); (sets.get(k) || sets.set(k, []).get(k)).push(w); }
  const out = [];
  for (const [name, list] of sets) {
    const by = new Map(); for (const w of list) { const n = number(w); if (n >= 1 && n <= 36) (by.get(n) || by.set(n, []).get(n)).push(w); }
    while (by.get(1)?.length) {
      const run = [by.get(1).shift()];
      for (let n = 2; n <= 18; n++) {
        const end = line(run.at(-1)).at(-1), walk = w => dist(line(w)[0], end) * 111_320; let from = by.get(n) || [];
        // One wrong number should not cost half the course. If a hole is missing but the next one is there, use a spare hole that starts close by.
        if (!from.length && (n === 18 || by.get(n + 1)?.length)) from = [...by].filter(([k]) => k < n).flatMap(([, l]) => l).filter(w => walk(w) < 350);
        if (!from.length) break; const best = from.map(w => ({ w, d: walk(w) })).sort((a, b) => a.d - b.d)[0].w; run.push(best); for (const [k, l] of by) by.set(k, l.filter(w => w !== best));
      }
      const n = run.length >= 18 ? 18 : run.length >= 9 ? 9 : 0; if (n) out.push({ name, ways: run.slice(0, n) });
    }
  }
  return out.sort((a, b) => b.ways.length - a.ways.length);
}

const mixAlong = ([a, b], m) => { const len = dist(a, b) || 1, k = Math.min(1, m / len); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
// Yards from each tee box, worked out from where the boxes are. Up to three sets, furthest back first.
function teeSets(holes, boxes) {
  const owner = c => holes.map((o, i) => ({ i, d: Math.min(dist(c, o.path[0]), dist(c, mixAlong(o.path, 45)), dist(c, mixAlong(o.path, 90)) + 10) })).sort((a, b) => a.d - b.d)[0].i, mine = boxes.map(owner);
  const rows = holes.map((o, at) => {
    const [a, b] = o.path, full = lengthOf(o.path), len = dist(a, b) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, found = [0];
    for (const [i, c] of boxes.entries()) { if (mine[i] !== at) continue; const along = (c[0] - a[0]) * ux + (c[1] - a[1]) * uy, side = Math.abs((c[0] - a[0]) * -uy + (c[1] - a[1]) * ux); if (side < 28 && along > -45 && along < Math.min(150, full * 0.45)) found.push(along); }
    found.sort((x, y) => x - y); return { back: full - Math.min(0, found[0]), mid: full - found[Math.floor(found.length / 2)], front: full - Math.max(0, found.at(-1)) };
  });
  const set = (name, k) => ({ name, yards: rows.map(r => Math.round(r[k] * YARDS)) }), all = [set('Forward', 'front'), set('Middle', 'mid'), set('Back', 'back')], sum = s => s.yards.reduce((a, b) => a + b, 0);
  const sets = all.filter((s, i) => !i || sum(s) - sum(all[i - 1]) > 120 * (holes.length / 18)); return sets.length > 1 ? sets : [{ ...sets[0], name: 'Main' }];
}

// ---------- Finding a course. One search per tap on the button, and each course is fetched once and kept. ----------
const FIND = 'https://photon.komoot.io', SPARE = 'https://nominatim.openstreetmap.org/search', MAP = 'https://api.openstreetmap.org/api/0.6/map.json', OVER = 'https://overpass-api.de/api/interpreter';
const place = f => { const p = f.properties, [lon, lat] = f.geometry.coordinates, [w, n, e, s] = p.extent || [lon - 0.008, lat + 0.008, lon + 0.008, lat - 0.008]; return { id: `${p.osm_type}${p.osm_id}`.toLowerCase(), name: p.name, region: [p.city || p.town || p.village || p.district || p.county, p.state || p.country].filter(Boolean).join(', '), lat, lon, bounds: { s, n, w, e } }; };
const miles = (a, b) => Math.hypot((a.lat - b.lat) * 69, (a.lon - b.lon) * 69 * Math.cos((a.lat * Math.PI) / 180));
const one = list => { const seen = new Set(); return list.filter(c => c.name && !seen.has(c.name + c.region) && seen.add(c.name + c.region)); };
// These are free public services, so try twice, then try the other one.
async function ask(path, params, get, spare) {
  for (let n = 0; n < 2; n++) { try { const r = await within(6000, get(`${FIND}/${path}?${new URLSearchParams({ osm_tag: 'leisure:golf_course', lang: 'en', ...params })}`)); if (r.ok) return one((await r.json()).features.map(place)); } catch { /* try again */ } await new Promise(ok => setTimeout(ok, 500)); }
  const r = await within(8000, get(`${SPARE}?${new URLSearchParams({ format: 'jsonv2', addressdetails: '1', limit: '20', ...spare })}`)); if (!r.ok) throw new Error('search');
  return one((await r.json()).filter(x => x.type === 'golf_course').map(x => { const a = x.address || {}, b = x.boundingbox.map(Number); return { id: `${x.osm_type[0]}${x.osm_id}`, name: x.name, region: [a.city || a.town || a.village || a.hamlet || a.county, a.state || a.country].filter(Boolean).join(', '), lat: +x.lat, lon: +x.lon, bounds: { s: b[0], n: b[1], w: b[2], e: b[3] } }; }));
}
const within = (ms, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms))]);
// `at` is where the golfer is, if they shared it, so nearby courses come first.
export const searchCourses = async (text, { get = fetch, at = null } = {}) => (await ask('api/', { q: text, limit: '15', ...(at ? { lat: at.lat, lon: at.lon } : {}) }, get, { q: /golf/i.test(text) ? text : `${text} golf` })).map(c => (at ? { ...c, miles: miles(at, c) } : c)).slice(0, 10);
export const coursesNear = async (lat, lon, { get = fetch } = {}) => (await ask('reverse', { lat, lon, radius: '40', limit: '20' }, get, { q: 'golf course', bounded: '1', viewbox: `${lon - 0.45},${lat + 0.33},${lon + 0.45},${lat - 0.33}` })).map(c => ({ ...c, miles: miles({ lat, lon }, c) })).sort((a, b) => a.miles - b.miles).slice(0, 10);
// The course map. Throws 'none' when nobody has drawn the holes yet.
export async function loadCourse(c, { get = fetch, first = 7000 } = {}) {
  // A course that is only a dot needs a wider look around it.
  const dot = c.bounds.n - c.bounds.s < 0.001, g = dot ? 0.0115 : 0.0012, b = c.bounds, s = b.s - g, n = b.n + g, w = b.w - g * (dot ? 1.35 : 1), e = b.e + g * (dot ? 1.35 : 1); let elements = null;
  if ((n - s) * (e - w) > 0.02) throw new Error('big');
  const box = `(${s},${w},${n},${e})`, q = `[out:json][timeout:20];(nwr["golf"]${box};way["leisure"="golf_course"]${box};nwr["natural"~"^(wood|water|tree|sand|beach)$"]${box};way["landuse"="forest"]${box};way["highway"~"^(path|service|track|footway)$"]${box};way["building"]${box};nwr["amenity"~"^(toilets|drinking_water)$"]${box};);out body;>;out skel qt;`;
  const four = async (w, s, e, n, deep) => { // busy places are more than the map hands out at once, so ask in quarters
    const r = await get(`${MAP}?bbox=${[w, s, e, n].map(x => x.toFixed(5))}`); if (r.status !== 400 || deep > 1) return r;
    const x = (w + e) / 2, y = (s + n) / 2, all = new Map(); for (const b of [[w, s, x, y], [x, s, e, y], [w, y, x, n], [x, y, e, n]]) { const q = await four(...b, deep + 1); if (!q.ok) return q; for (const i of (await q.json()).elements) all.set(i.type + i.id, i); }
    return { ok: true, json: async () => ({ elements: [...all.values()] }) };
  };
  const tries = [() => four(w, s, e, n, 0), () => get(OVER, { method: 'POST', body: new URLSearchParams({ data: q }) })];
  for (const go of tries) { try { const r = await within(first * 3, go()); if (r.ok) { elements = (await r.json()).elements; if (elements?.length) break; } } catch { /* try the next one */ } }
  if (!elements) throw new Error('offline');
  const map = courseFromOsm(elements, dot ? { ...c, at: { lat: (b.s + b.n) / 2, lon: (b.w + b.e) / 2 } } : c); if (!map || map.holes.length < 9) throw Object.assign(new Error('none'), { elements });
  return map;
}
