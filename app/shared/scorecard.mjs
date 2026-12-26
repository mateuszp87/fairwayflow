// Finds the real scorecard of a course: tee names, yards, par and handicap for each hole, rating and slope.
// The cards come from OpenGolfAPI (opengolfapi.org, ODbL), an open list anyone can correct. Cards get mixed up between courses with the same
// name, so nothing is used on trust. A card has to fit the holes on the map: the same pars, and yards that rise and fall with the real holes.
import { YARDS, lengthOf } from './osm.mjs';

// They moved to /api/v1 in 2026; the old /v1 address still answers but always with an empty list. Ask the new one, then the old.
const API = 'https://api.opengolfapi.org/api/v1/courses', OLD = 'https://api.opengolfapi.org/v1/courses', SMALL = new Set(['golf', 'course', 'club', 'country', 'the', 'and', 'at', 'of', 'links', 'cc', 'gc', 'resort', 'municipal']);
export const CARD_HOST = 'https://api.opengolfapi.org', CARD_BY = 'OpenGolfAPI';
const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !SMALL.has(w));
const middle = list => { const a = [...list].sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : NaN; };
// A tee keeps the name on its own card: Blue, One/Two, Tortoise, VI. Only the spelling is tidied.
const title = s => String(s || '').replace(/[^\p{L}\p{N} /.'&+-]/gu, '').replace(/\s+/g, ' ').replace(/\s+(tees?|tee box(es)?)$/i, '').replace(/([a-z])(senior|family|member)/gi, '$1 $2').trim().slice(0, 26).replace(/(^|[\s/-])\p{Ll}/gu, c => c.toUpperCase()).replace(/(^|[\s/])([ivx]+)(?=$|[\s/])/gi, (all, a, n) => (/^(x{0,1})(ix|iv|v?i{0,3})$/i.test(n) ? a + n.toUpperCase() : all));

// Does this card belong to these holes? 0 is no. Higher is surer.
export function fits(map, card, named = false) {
  const n = map.holes.length, rows = card.holes; if (!rows || rows.length < n) return 0;
  const same = map.holes.filter((h, i) => h.par === rows[i].par).length / n, long = map.holes.map(h => lengthOf(h.path) * YARDS);
  const back = card.tees.filter(t => t.yards).sort((a, b) => sum(b.yards) - sum(a.yards))[0]; if (!back) return n >= 18 && same >= 0.94 ? same * 0.5 : 0;
  const ratio = back.yards.slice(0, n).map((y, i) => y / long[i]), m = middle(ratio), off = middle(ratio.map(r => Math.abs(r / m - 1))), wild = ratio.filter(r => Math.abs(r / m - 1) > 0.2).length / n;
  // Some maps are drawn from a forward tee, so a card that agrees on every par, at a course of that name, may run longer.
  const far = named && same === 1; return same >= 0.72 && m > 0.8 && m < (far ? 1.32 : 1.16) && off < (far ? 0.09 : 0.07) && wild <= 0.23 ? same + Math.max(0, 0.07 - off) * 6 + 0.5 : 0;
}
const sum = a => a.reduce((x, y) => x + y, 0);

// Sometimes the map has the right holes in the wrong order: the nines are swapped, or the numbers are one out. The card knows the order.
// This pairs each hole on the card with the hole on the map it is, by par and length, and only says yes when nearly every one is a close match
// and the walk from green to next tee gets shorter. The answer is a list: for each hole on the card, which hole on the map.
export function reorder(map, card) {
  const n = map.holes.length, back = card.tees.filter(t => t.yards).sort((a, b) => sum(b.yards) - sum(a.yards))[0]; if (!back || card.holes.length < n || n < 9) return null;
  const long = map.holes.map(h => lengthOf(h.path) * YARDS), mid = a => middle(a), scale = mid([...back.yards.slice(0, n)].sort((a, b) => a - b).map((y, i) => y / [...long].sort((a, b) => a - b)[i])); if (!(scale > 0.85 && scale < 1.2)) return null;
  const off = (i, j) => Math.abs(Math.log(back.yards[i] / (long[j] * scale))), step = (a, b) => Math.hypot(map.holes[a].path.at(-1)[0] - map.holes[b].path[0][0], map.holes[a].path.at(-1)[1] - map.holes[b].path[0][1]), walk = o => sum(o.slice(1).map((b, i) => Math.min(600, step(o[i], b))));
  const pay = o => sum(o.map((j, i) => Math.min(0.6, off(i, j)) * 10 + (card.holes[i].par === map.holes[j].par ? 0 : 3))) + walk(o) / 150, same = map.holes.map((_, i) => i);
  // Start from the likely slips, then swap pairs and move runs until nothing gets better.
  const turn = (a, k) => a.map((_, i) => a[(i + k + a.length) % a.length]), half = n / 2, starts = [same, turn(same, 1), turn(same, -1), ...(n === 18 ? [[...same.slice(9), ...same.slice(0, 9)], ...[-1, 1].flatMap(k => [[...turn(same.slice(0, 9), k), ...turn(same.slice(9), k)], [...turn(same.slice(9), k), ...turn(same.slice(0, 9), k)]])] : [])]; let best = null;
  for (const first of starts) { let o = [...first], v = pay(o); for (let more = true; more; ) { more = false; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if (i === j) continue; const a = [...o]; [a[i], a[j]] = [a[j], a[i]]; const b = [...o]; b.splice(j, 0, b.splice(i, 1)[0]); for (const t of [a, b]) { const w = pay(t); if (w < v - 1e-6) { o = t; v = w; more = true; } } } } if (!best || v < best.v) best = { o, v }; }
  const o = best.o, miss = o.map((j, i) => off(i, j)), pars = o.filter((j, i) => card.holes[i].par === map.holes[j].par).length;
  return o.some((j, i) => j !== i) && pars >= n - 1 && middle(miss) < 0.06 && miss.filter(m => m > 0.14).length <= 2 && Math.max(...miss) < 0.32 && walk(o) <= walk(same) + 250 ? o : null;
}

// Their two answers (holes, and tees) as one tidy card.
export function readCard(holes, tees, n) {
  const rows = (holes?.holes || []).filter(h => h.number >= 1 && h.number <= 18).sort((a, b) => a.number - b.number); if (rows.length < n || rows.some((h, i) => h.number !== i + 1 || !(h.par >= 3 && h.par <= 6))) return null;
  const use = rows.slice(0, n), names = new Map(); for (const t of tees?.tees || []) { const key = String(t.tee_key || '').replace(/-(fe)?male$/, ''); if (!key) continue; const at = names.get(key) || { name: title(t.tee_name || key), color: t.tee_color || null }; const who = /^f/i.test(t.gender || '') ? 'women' : 'men'; if (t.course_rating > 20 && t.slope > 50 && t.slope < 160) at[who] = [t.course_rating, t.slope]; at.total ||= t.yardage; names.set(key, at); }
  for (const h of use) for (const k of Object.keys(h.yardages || {})) if (!names.has(k)) names.set(k, { name: title(k), color: k });
  const out = []; for (const [key, t] of names) { const yards = use.map(h => Math.round(+h.yardages?.[key])); if (yards.every(y => y >= 40 && y <= 800)) out.push({ ...t, yards, total: sum(yards) }); else if (t.total > n * 70) out.push({ ...t, yards: null }); }
  // "Web" is a leftover label in the list, and "White W" is the women's rating of the white tees.
  for (const t of [...out]) { const men = /^(.+?)[ -]+(w|l|women|ladies)$/i.exec(t.name), same = men && out.find(x => x !== t && x.name.toLowerCase() === men[1].toLowerCase() && Math.abs(x.total - t.total) < 5); if (same) { same.women ||= t.women || t.men; out.splice(out.indexOf(t), 1); } }
  const web = out.find(t => t.name === 'Web'); if (web) { const twin = out.find(t => t !== web && Math.abs(t.total - web.total) < 60); if (twin) { twin.yards ||= web.yards; out.splice(out.indexOf(web), 1); } else web.name = out.length > 1 ? 'Back' : 'Course'; web.color = null; }
  const hcp = use.map(h => h.handicap_index), fair = new Set(hcp).size === n && hcp.every(x => x >= 1 && x <= 18);
  return { holes: use.map((h, i) => ({ par: Math.min(5, h.par), ...(fair ? { hcp: hcp[i] } : {}) })), tees: out };
}

// Puts a card on a map. Tees the card lists only as a total get their hole yards from the map, scaled to add up, and say so.
export function withCard(map, card, from = {}) {
  if (card.order) map = { ...map, holes: card.order.map((j, i) => ({ ...map.holes[j], hole: i + 1 })) };
  const n = map.holes.length, long = map.holes.map(h => lengthOf(h.path) * YARDS), all = sum(long), full = card.tees.filter(t => t.yards), shape = full.length ? full.sort((a, b) => b.total - a.total)[0].yards : long, whole = sum(shape);
  const tees = card.tees.map(t => (t.yards ? t : t.total > all * 0.5 && t.total < all * 1.2 ? { ...t, yards: shape.map(y => Math.round((y * t.total) / whole)), about: true } : null)).filter(Boolean).sort((a, b) => sum(b.yards) - sum(a.yards));
  // Longer tees cannot rate easier than much shorter ones. Where the list says so, show no rating instead of a wrong one.
  for (const who of ['men', 'women']) for (const t of tees) if (t[who] && tees.some(x => x !== t && x[who] && sum(t.yards) - sum(x.yards) > 150 && x[who][0] > t[who][0] + 0.5 && tees.filter(y => y[who] && y !== x && sum(y.yards) < sum(t.yards) && y[who][0] > t[who][0]).length > 0)) delete t[who];
  const seen = new Set(), keep = tees.filter(t => { const k = t.name.toLowerCase().replace(/[^a-z0-9]/g, ''); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8); if (!keep.length) return map;
  return { ...map, holes: map.holes.map((h, i) => ({ ...h, par: card.holes[i]?.par || h.par, ...(card.holes[i]?.hcp ? { hcp: card.holes[i].hcp } : {}) })), tees: keep.map(({ name, color, yards, men, women, about }) => ({ name, ...(color ? { color } : {}), yards: yards.slice(0, n), ...(men ? { men } : {}), ...(women ? { women } : {}), ...(about ? { about } : {}) })), card: { by: CARD_BY, ...from } };
}

// Clubs with several courses tell them apart by a word: Black and Green at Bethpage, North and South, No. 2 and No. 4.
// A card that names a different one of those than the map does is another course at the same club.
const SIDE = /^(black|green|red|blue|yellow|white|gold|orange|silver|north|south|east|west|old|new|lakes?|hills?|links|dunes|ocean|valley|mountain|championship|executive|[1-9]|no[1-9])$/;
export const otherCourse = (a, b) => { const tag = s => new Set(String(s || '').toLowerCase().replace(/no\.?\s*(\d)/g, 'no$1').replace(/#\s*(\d)/g, 'no$1').split(/[^a-z0-9]+/).filter(w => SIDE.test(w)).map(w => w.replace(/^no/, ''))), x = tag(a), y = tag(b); return x.size > 0 && y.size > 0 && ![...x].some(w => y.has(w)); };
// Either shape of reply: a bare list or one inside holes/tees, with number or hole for the hole's number.
const holesOf = j => j && { holes: (Array.isArray(j) ? j : j.holes || []).map(h => ({ ...h, number: h.number ?? h.hole, handicap_index: h.handicap_index ?? h.handicap })) };
const teesOf = j => j && { tees: Array.isArray(j) ? j : j.tees || [] };
export async function findCard(map, { get = fetch, say } = {}) {
  const o = map.origin; if (!o) return null; const lat = o.lat - (map.h / 2 - o.pad) / o.my, lon = o.lon + (map.w / 2 - o.pad) / o.mx, ask = async u => { const r = await get(u); if (!r.ok) throw new Error(`card ${r.status}`); return r.json(); };
  // The new list calls them course_name, lat and lng; the old one name, latitude and longitude.
  const tidy = j => (j?.courses || []).map(c => ({ ...c, name: c.name ?? c.course_name, latitude: c.latitude ?? c.lat, longitude: c.longitude ?? c.lng }));
  let base = API, near; try { near = tidy(await ask(`${API}/search?lat=${lat.toFixed(4)}&lng=${lon.toFixed(4)}&radius_mi=5&limit=50`)); } catch { near = []; }
  if (!near.length) { base = OLD; near = tidy(await ask(`${OLD}/search?lat=${lat.toFixed(4)}&lng=${lon.toFixed(4)}&radius_mi=5&limit=50`)); }
  const words = new Set(plain(map.name));
  const far = c => Math.hypot((c.latitude - lat) * 69, (c.longitude - lon) * 69 * Math.cos((lat * Math.PI) / 180)), like = c => { const w = plain(c.name); return w.filter(x => words.has(x)).length / Math.max(1, Math.min(w.length, words.size)); };
  // The list by place can miss one in a busy golf town, so ask by name too.
  if (words.size && !near.some(c => like(c) > 0.6 && far(c) < 4)) for (const c of tidy(await ask(`${base}/search?q=${encodeURIComponent([...words].join(' '))}&limit=50`).catch(() => ({})))) if (far(c) < 8 && !near.some(x => x.id === c.id)) near.push(c);
  const order = near.map(c => ({ c, score: like(c) * 3 - far(c) })).filter(x => x.score > -2.5).sort((a, b) => b.score - a.score).slice(0, 4); let best = null;
  for (const { c, score } of order) {
    if (otherCourse(map.name, c.name)) { say?.(c.name, 'a different course at the same club'); continue; }
    const holes = holesOf(await ask(`${base}/${c.id}/holes`).catch(() => null)); if (!holes?.holes?.length) { say?.(c.name, 'no holes'); continue; }
    const bare = readCard(holes, null, map.holes.length); if (!bare) { say?.(c.name, 'holes do not line up'); continue; }
    const tees = teesOf(await ask(`${base}/${c.id}/tees`).catch(() => null)), card = readCard(holes, tees, map.holes.length); let fit = fits(map, card, like(c) > 0.9); if (!fit && like(c) > 0.6) { const order = reorder(map, card); if (order) { card.order = order; fit = 1; } } say?.(c.name, fit ? `fits ${fit.toFixed(2)}` : 'does not fit');
    if (fit && (!best || fit + score * 0.1 > best.rank)) best = { card, id: c.id, name: c.name, rank: fit + score * 0.1 }; if (fit > 1.2 && like(c) > 0.6) break;
  }
  return best;
}
