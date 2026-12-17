// Phone numbers for a course. A course on Fairway Flow types in its own. For any other, the public course list has one for most of them.
const API = 'https://api.opengolfapi.org/v1/courses/search', SMALL = new Set(['golf', 'course', 'club', 'country', 'the', 'and', 'at', 'of', 'links', 'cc', 'gc', 'resort', 'municipal']);
const words = s => [...new Set(String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !SMALL.has(w)))];

// "+15417479811", "541.747.9811" and "(541) 747-9811" are all the same number. Anything that is not a full number is nothing.
export function tidyPhone(v) {
  const m = /^(.*?)(?:\s*(?:ext\.?|x)\s*(\d{1,5}))?$/i.exec(String(v || '').trim()), d = m[1].replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return /^[2-9][0-8]\d[2-9]\d{6}$/.test(d) && !/^(\d)\1+$/.test(d) ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}${m[2] ? ` ext ${m[2]}` : ''}` : null;
}
export const dial = phone => { const [n, ext] = String(phone).split(' ext '); return `tel:+1${n.replace(/\D/g, '')}${ext ? `,${ext}` : ''}`; };

// Ringing a stranger is worse than having no number, so the name has to match and the place has to be the same one.
export async function findPhone(map, { get = fetch } = {}) {
  const o = map.origin, mine = words(map.name); if (!o || !mine.length) return null; const lat = o.lat - (map.h / 2 - o.pad) / o.my, lon = o.lon + (map.w / 2 - o.pad) / o.mx;
  const r = await get(`${API}?lat=${lat.toFixed(4)}&lng=${lon.toFixed(4)}&radius_mi=5&limit=50`); if (!r.ok) throw new Error(`phone ${r.status}`);
  const list = ((await r.json()).courses || []).map(c => { const w = words(c.name), both = w.filter(x => mine.includes(x)).length; return { phone: tidyPhone(c.phone), like: w.length ? both / Math.max(w.length, mine.length) : 0, part: w.length ? both / Math.min(w.length, mine.length) : 0, far: Math.hypot((c.latitude - lat) * 69, (c.longitude - lon) * 69 * Math.cos((lat * Math.PI) / 180)) }; });
  return list.filter(c => c.phone && c.part === 1 && c.far < (c.like === 1 ? 2.5 : 1)).sort((a, b) => b.like - a.like || a.far - b.far)[0]?.phone || null;
}
