// A course map can come from a phone, so nothing in it is taken on trust. This keeps the parts the app knows, checks each one, and drops the rest.
const num = (v, lo = -1e5, hi = 1e5) => (Number.isFinite(v) && v >= lo && v <= hi ? v : null), say = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').slice(0, n);
const point = p => Array.isArray(p) && num(p[0]) !== null && num(p[1]) !== null && [p[0], p[1]], line = (l, least, most) => { if (!Array.isArray(l) || l.length < least || l.length > most) return null; const out = l.map(point); return out.every(Boolean) ? out : null; };
const KINDS = new Set(['green', 'tee', 'fairway', 'sand', 'water', 'wood', 'house']);
const rate = r => Array.isArray(r) && r.length === 2 && num(r[0], 20, 90) !== null && num(r[1], 50, 160) !== null;
export function cleanMap(m) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.holes) || ![9, 18].includes(m.holes.length)) return null;
  const o = m.origin || {}, origin = { lat: num(o.lat, -85, 85), lon: num(o.lon, -180, 180), mx: num(o.mx, 1, 2e5), my: num(o.my, 1, 2e5), pad: num(o.pad ?? 0, 0, 5000) }; if (Object.values(origin).includes(null)) return null;
  const holes = m.holes.map((h, i) => { const path = line(h?.path, 2, 80), par = num(h?.par, 3, 6); if (!path || h.hole !== i + 1 || !Number.isInteger(par)) return null; const hcp = num(h.hcp, 1, 18); return { hole: i + 1, par, ...(hcp ? { hcp } : {}), path, green: h.green ? line(h.green, 3, 400) : null }; }); if (holes.includes(null)) return null;
  const tees = (Array.isArray(m.tees) ? m.tees : []).slice(0, 8).map(t => (Array.isArray(t?.yards) && t.yards.length === holes.length && t.yards.every(y => num(y, 10, 1000) !== null) ? { name: say(t.name, 20), yards: t.yards, ...(/^[a-z ]{3,12}$/i.test(t.color || '') ? { color: t.color } : {}), ...(rate(t.men) ? { men: t.men } : {}), ...(rate(t.women) ? { women: t.women } : {}), ...(t.about ? { about: true } : {}) } : null)).filter(Boolean); if (!tees.length) return null;
  const w = num(m.w, 50, 9000), h = num(m.h, 50, 9000), target = num(m.target, 60, 420); if (!w || !h || !target) return null;
  return { id: say(m.id, 20), name: say(m.name, 80) || 'Golf course', region: say(m.region, 80), target, w, h, origin, holes, tees, ...(m.card ? { card: { by: say(m.card.by, 30) } } : {}),
    areas: (Array.isArray(m.areas) ? m.areas : []).slice(0, 2500).map(a => { const p = KINDS.has(a?.k) && line(a.p, 3, 1200); return p ? { k: a.k, p } : null; }).filter(Boolean), trees: (Array.isArray(m.trees) ? m.trees : []).slice(0, 6000).map(t => (Array.isArray(t) && t.length <= 3 && t.every(v => num(v) !== null) ? t : null)).filter(Boolean), paths: (Array.isArray(m.paths) ? m.paths : []).slice(0, 1500).map(p => line(p, 2, 1200)).filter(Boolean) };
}
