// What the Apple Watch needs to work on its own: the course in a small package, and the rules for
// taking in what was entered on the watch while the phone was asleep. Pure functions, so they are tested.
import { watchScore } from './watch-score.mjs';

const r1 = n => Math.round(n * 10) / 10;
const pt = p => [r1(p[0]), r1(p[1])];
// Keep at most `max` points of an outline, spread evenly, so distances stay right without the bulk.
export function thin(poly, max) {
  if (!Array.isArray(poly) || poly.length < 3) return [];
  if (poly.length <= max) return poly.map(pt);
  const step = poly.length / max, out = [];
  for (let i = 0; i < max; i++) out.push(pt(poly[Math.floor(i * step)]));
  return out;
}

// One course for the watch. Distances on the watch use the same flat course coordinates as the phone,
// with the origin so the watch can turn its own GPS fix into them.
// helpers: teeSpots(h) -> [{ name, at }], cup(h) -> [x, y] (today's pin), hazards(h, from) -> [{ k, shapes }]
export function coursePack(map, { tee, units = 'yards', phone = null, teeSpots, cup, hazards, rate = () => null, pinFrom = () => null }) {
  if (!map?.origin || !map.holes?.length) return null;
  const o = map.origin;
  return {
    v: 1, id: String(map.id), name: map.name, region: map.region || '', phone: phone || null, units,
    origin: { lat: o.lat, lon: o.lon, mx: o.mx, my: o.my, pad: o.pad },
    tee: tee?.name || map.tees?.[0]?.name || '',
    tees: (map.tees || []).map(t => { const r = rate(t); return { name: t.name, yards: (t.yards || []).map(y => Math.round(y || 0)), ...(Array.isArray(r) && r.length >= 2 ? { cr: r[0], slope: r[1] } : {}) }; }),
    holes: map.holes.map((H, i) => {
      const h = i + 1, spots = teeSpots(h) || [], mine = spots.find(s => s.name === tee?.name) || spots[0], from = mine?.at || H.path?.[0];
      const trouble = (hazards(h, from) || []).flatMap(z => (z.shapes || []).slice(0, 2).map(p => ({ k: z.k === 'water' ? 'water' : 'sand', p: thin(p, 12) }))).filter(z => z.p.length >= 3).slice(0, 6);
      return { hole: h, par: H.par, si: H.si || H.hcp || null, cup: pt(cup(h)), pin: pinFrom(h) || null, green: thin(H.green, 24), boxes: spots.map(s => ({ name: s.name, at: pt(s.at) })), hazards: trouble };
    }),
  };
}

// Items the watch queued: { id, kind: 'score' | 'shot' | 'hole' | 'start', roundId, hole, at, ... }.
// The newest edit of a hole wins, whichever device made it. Returns what to change and which items are done.
export function takeQueued(r, map, items, { startOf = () => null, addBall = null, now = Date.now() } = {}) {
  const out = { scores: {}, shots: {}, hole: null, done: [] };
  if (!r || !Array.isArray(items)) return out;
  const mine = String(r.id), shots = {};
  const sorted = [...items].filter(x => x && typeof x.id === 'string').sort((a, b) => (a.at || 0) - (b.at || 0));
  for (const item of sorted) {
    if (item.roundId !== mine) { if (now - (item.at || 0) > 2 * 864e5) out.done.push(item.id); continue; } // another round's, kept a while in case that round opens
    const h = Number(item.hole), H = map.holes[h - 1];
    if (item.kind === 'start') { out.done.push(item.id); continue; }
    if (!H) { out.done.push(item.id); continue; }
    if (item.kind === 'score') {
      const before = out.scores[h] || r.scores?.[h] || null;
      if (before?.at && before.at > (item.at || 0)) { out.done.push(item.id); continue; } // changed on the phone since
      const s = watchScore(item, before || {}, H.par);
      if (s) out.scores[h] = { ...s, at: item.at || now };
      out.done.push(item.id);
    } else if (item.kind === 'shot' && addBall && Array.isArray(item.to) && item.to.length === 2 && item.to.every(Number.isFinite)) {
      const list = shots[h] || (r.shots?.[h] || []).filter(q => q.to), from = startOf(h);
      if (from && !list.some(q => q.at && q.to && q.to[0] === item.to[0] && q.to[1] === item.to[1])) shots[h] = addBall(list, from, item.to);
      out.done.push(item.id);
    } else if (item.kind === 'unshot' && Array.isArray(item.to)) {
      const list = shots[h] || (r.shots?.[h] || []).filter(q => q.to), i = list.findLastIndex(q => q.to && q.to[0] === item.to[0] && q.to[1] === item.to[1]);
      if (i >= 0) shots[h] = list.filter((_, j) => j !== i).map((q, j, l) => (j && l[j - 1].to ? { ...q, at: l[j - 1].to } : j === 0 ? { ...q, at: startOf(h) || q.at } : q));
      out.done.push(item.id);
    } else if (item.kind === 'hole') {
      if (h >= 1 && h <= map.holes.length) out.hole = h;
      out.done.push(item.id);
    } else out.done.push(item.id);
  }
  out.shots = shots;
  return out;
}

// A round the watch started on its own, made the way the phone makes one, with the watch's id kept.
export function watchRound(newRound, map, item) {
  const id = Number(item.roundId), at = Number(item.at) || Date.now();
  if (!Number.isFinite(id) || !map?.holes?.length) return null;
  const tee = map.tees?.find(t => t.name === item.tee)?.name;
  const start = Math.min(Math.max(1, Number(item.start) || 1), map.holes.length);
  return { ...newRound(map, { tee, start, plan: map.holes.length }), id, began: at, marks: { [start]: at }, hole: start, from: 'watch' };
}

// The slope of each green, for the putt read on the watch. These are the same smoothed heights the
// phone reads putts from (only greens where the survey is fine enough), so both give the same read.
// Heights go as whole millimetres from the middle of each green: 72 x 72 numbers, about 10 KB a green.
export function groundPack(id, greens) {
  const list = (greens || []).filter(Boolean); if (!list.length) return null;
  const { step, w, h } = list[0], n = w * h, out = new Int16Array(n * greens.length), heads = [];
  greens.forEach((g, i) => {
    if (!g || g.w !== w || g.h !== h || g.step !== step) { heads.push(null); return; }
    const mid = g.z[Math.floor(h / 2) * w + Math.floor(w / 2)];
    heads.push([r3(g.x0), r3(g.y0), r3(mid)]);
    for (let k = 0; k < n; k++) out[i * n + k] = Math.max(-32767, Math.min(32767, Math.round((g.z[k] - mid) * 1000)));
  });
  return { v: 1, id: String(id), step, w, h, greens: heads, data: b64(new Uint8Array(out.buffer)) };
}
const r3 = n => Math.round(n * 1000) / 1000;
function b64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
// Reads it back, the way the watch does. Used by the tests to check nothing is lost on the way.
export function groundUnpack(p) {
  const bytes = typeof Buffer !== 'undefined' ? Buffer.from(p.data, 'base64') : Uint8Array.from(atob(p.data), c => c.charCodeAt(0));
  const v = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2), n = p.w * p.h;
  return p.greens.map((g, i) => g && { x0: g[0], y0: g[1], step: p.step, w: p.w, h: p.h, z: Float32Array.from(v.subarray(i * n, (i + 1) * n), x => g[2] + x / 1000) });
}
