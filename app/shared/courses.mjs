// Every named golf course in the United States, kept with the app, so search is instant and works with no signal.
// scripts/get-courses.mjs makes the list from OpenStreetMap. Anywhere else, and anything missing, still goes to the online search in osm.mjs.
import { searchCourses as online, coursesNear as onlineNear } from './osm.mjs';

const plain = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '').replace(/&/g, ' and ').replace(/\bst\.?\s/g, 'saint ').replace(/[^a-z0-9]+/g, ' ').trim();
const FILLER = new Set(['golf', 'course', 'courses', 'club', 'country', 'the', 'and', 'at', 'of', 'links', 'cc', 'gc', 'resort', 'municipal']);
const miles = (a, b) => Math.hypot((a.lat - b.lat) * 69, (a.lon - b.lon) * 69 * Math.cos((a.lat * Math.PI) / 180));
let list = null, from = null;
export const listAt = url => { from = url; }; // where the app keeps the list
// A row is [id, name, city, state, south, west, height, width, holes drawn], with places in ten-thousandths of a degree.
export const unpack = ({ states, rows }) => rows.map(([id, name, city, st, s, w, h, l, holes]) => { const b = { s: s / 1e4, w: w / 1e4, n: (s + h) / 1e4, e: (w + l) / 1e4 }, state = states[st]; return { id, name, region: [city, state].filter(Boolean).join(', '), lat: (b.s + b.n) / 2, lon: (b.w + b.e) / 2, bounds: b, drawn: holes, find: plain(name).split(' '), where: plain(`${city} ${state}`).split(' ') }; });
export async function allCourses(get = fetch) { if (!from) return []; if (!list) { const r = await get(from); if (!r.ok) throw new Error('list'); list = unpack(await r.json()); } return list; }

// Every word has to match the start of a word in the name or the place. Small slips in longer words are forgiven.
const close = (a, b) => { if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false; let i = 0; while (a[i] === b[i] && i < a.length) i++; let x = a.length, y = b.length; while (x > i && y > i && a[x - 1] === b[y - 1]) { x--; y--; } return Math.max(x - i, y - i) <= 1 || (x - i === 2 && y - i === 2 && a[i] === b[i + 1] && a[i + 1] === b[i]); };
export function pickCourses(all, text, at = null, n = 12) { const exact = match(all, text, at, n, false); return exact.length ? exact : match(all, text, at, n, true); }
function match(all, text, at, n, loose) {
  const words = plain(text).split(' ').filter(Boolean), real = words.filter(w => !FILLER.has(w)), ask = real.length ? real : words; if (!ask.length) return [];
  const out = [];
  for (const c of all) { let score = 0; for (const w of ask) { const one = c.find.includes(w) ? 10 : c.find.some(x => x.startsWith(w)) ? 7 : c.where.includes(w) ? 4 : c.where.some(x => x.startsWith(w)) ? 3 : loose && c.find.some(x => close(w, x)) ? 3 : 0; if (!one) { score = 0; break; } score += one; }
    if (!score) continue; if (c.find[0]?.startsWith(ask[0])) score += 4; score -= c.find.filter(x => !FILLER.has(x) && !ask.some(w => x.startsWith(w))).length * 0.6; if (c.drawn >= 9) score += 3; const far = at ? miles(at, c) : 0; if (at) score += Math.max(0, 5 - far / 40); out.push({ ...c, score, ...(at ? { miles: far } : {}) }); }
  return out.sort((a, b) => b.score - a.score || b.drawn - a.drawn).slice(0, n);
}
export async function searchCourses(text, { get = fetch, at = null, all = null, early } = {}) {
  const here = pickCourses(all || (await allCourses(get).catch(() => [])), text, at); if (here.length >= 3) return here; if (here.length) early?.(here);
  const more = await online(text, { get, at }).catch(e => { if (here.length) return []; throw e; }); return [...here, ...more.filter(m => !here.some(h => h.id === m.id || (h.name === m.name && miles(h, m) < 3)))];
}
export async function coursesNear(lat, lon, { get = fetch, all = null } = {}) {
  const here = (all || (await allCourses(get).catch(() => []))).map(c => ({ ...c, miles: miles({ lat, lon }, c) })).filter(c => c.miles < 40).sort((a, b) => (b.drawn >= 9) - (a.drawn >= 9) || a.miles - b.miles).slice(0, 20);
  return here.length ? here : onlineNear(lat, lon, { get });
}
