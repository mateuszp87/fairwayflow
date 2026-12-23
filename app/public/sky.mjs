// Draws the photo from above under the map. Pine Ridge's photos come with the app. Any other course loads square tiles for the part you can see,
// soft ones first, then sharp ones, and keeps them on the phone for when the signal drops.
import { PAID, quick, survey, tilesOver, tileBox, metresPerPixel, holeBox, courseBox, inReach, around } from '../shared/aerial.mjs';
export { inReach };

const BUSY = 8, KEEP = 220, skies = new WeakMap(); let going = 0; const line = [];
// Nearest and newest requests go first. Only a few at a time, so a weak signal is not swamped.
const next = () => { while (going < BUSY && line.length) { const job = line.pop(); if (job.stop()) { job.drop(); continue; } going++; job.run(() => { going--; next(); }); } };

class Sky {
  constructor(map) { this.map = map; this.seen = new Map(); this.watch = new Set(); this.turn = 0; this.born = performance.now(); this.failed = 0; this.any = false; this.by = map.air?.by || (PAID ? PAID.by : 'USDA, USGS');
    if (!map.air) this.ask(); }
  // Last time's answer works at once, and with no signal. If it has gone stale, ask again.
  ask(tries = 0, fresh = false) { const key = `ff-air-${this.map.id}`; let known = null; try { known = fresh ? null : localStorage.getItem(key); } catch { /* private browsing */ }
    survey(this.map, undefined, known).then(s => { this.sharp = s; this.known = !!known; if (s.id) try { localStorage.setItem(key, s.id); } catch { /* full */ } this.tell(); if (this.whole) this.keep(); }).catch(() => { if (tries < 4) setTimeout(() => this.ask(tries + 1, fresh), 2500 * (tries + 1)); }); }
  tell() { for (const f of this.watch) f(); }
  load(key, url, { later = false, cors = true, wanted } = {}) {
    let t = this.seen.get(key); if (t) { if (t.bad && performance.now() - t.bad > 9000 && t.tries < 4) { this.seen.delete(key); const tries = t.tries; t = this.load(key, url, { later, cors, wanted }); t.tries = tries; } t.turn = this.turn; return t; }
    t = { turn: this.turn, ok: false, tries: 0 }; this.seen.set(key, t); const img = new Image(); if (cors) img.crossOrigin = 'anonymous'; t.img = img;
    const job = { stop: () => !later && wanted && !wanted(t), drop: () => this.seen.delete(key), run: done => { img.onload = () => { const set = () => { t.ok = true; this.any = true; t.at = performance.now(); done(); this.tell(); }; img.decode ? img.decode().then(set, set) : set(); }; img.onerror = () => { t.bad = performance.now(); t.tries++; this.failed++; if (this.known && this.failed > 3 && navigator.onLine !== false) { this.known = false; this.ask(0, true); } done(); this.tell(); setTimeout(() => this.tell(), 9100); }; img.src = url; } };
    later ? line.unshift(job) : line.push(job); next(); return t;
  }
  tile(source, name, t, o) { return this.load(`${name}/${t.join('/')}`, source.url(t), { wanted: x => this.turn - x.turn < 6, ...o }); }
  // Is there something to look at yet? Until then the map waits, and after a few seconds without signal it draws the course instead.
  get state() { return this.any ? 'on' : performance.now() - this.born > 4000 ? 'off' : 'wait'; }

  paint(c, s, dpr, [ex, ey, er], hole) {
    this.turn++; const see = [ex - er, ey - er, ex + er, ey + er], meets = b => b[0] < see[2] && b[2] > see[0] && b[1] < see[3] && b[3] > see[1], want = s / Math.min(dpr, 2.2), map = this.map;
    if (map.air) {
      const { files } = map.air, show = n => { const t = this.load(n, new URL(`photos/air/${map.id}/${n}.webp`, import.meta.url).href, { cors: false }), b = files[n]; if (t.ok) c.drawImage(t.img, b[0], b[1], b[2] - b[0], b[3] - b[1]); };
      show('wide'); show('course'); if (hole) show(`h${hole}`); if (hole ? s < 0.3 : s < 0.75) for (const h of map.holes) if (h.hole !== hole && meets(files[`h${h.hole}`])) show(`h${h.hole}`); return;
    }
    const level = (src, slack) => { for (let z = 13; z < src.max; z++) if (metresPerPixel(map, z, src.size) <= want * slack) return z; return src.max; };
    const draw = (src, name, z, slack) => { // a tile that is not here yet borrows the matching piece of a wider one
      const list = tilesOver(map, see, z); if (list.length > 70) return; list.sort((a, b) => { const d = ([, x, y]) => { const q = tileBox(map, z, x, y); return Math.hypot((q[0] + q[2]) / 2 - ex, (q[1] + q[3]) / 2 - ey); }; return d(b) - d(a); });
      for (const [, x, y] of list) { const b = tileBox(map, z, x, y); if (!meets(b)) continue; const t = this.tile(src, name, [z, x, y]), o = s * 0.35; if (t.ok) { c.drawImage(t.img, b[0] - o, b[1] - o, b[2] - b[0] + 2 * o, b[3] - b[1] + 2 * o); continue; }
        let lent = false; for (let up = 1; up < 5; up++) { const p = this.seen.get(`${name}/${z - up}/${x >> up}/${y >> up}`); if (!p?.ok) continue; const n = 2 ** up, k = src.size / n; c.drawImage(p.img, (x % n) * k, (y % n) * k, k, k, b[0] - o, b[1] - o, b[2] - b[0] + 2 * o, b[3] - b[1] + 2 * o); lent = true; break; }
        // With no signal the sharpest piece may not be saved, but the one a level wider is: ask for that instead of leaving it blurry.
        if (!lent && t.bad) for (let up = 1; up <= 3 && z - up >= 14; up++) { if (!this.tile(src, name, [z - up, x >> up, y >> up], { later: true }).bad) break; } } };
    if (!PAID) draw(quick, 'q', Math.min(16, level(quick, 1.6))); if (this.sharp) draw(this.sharp, 's', level(this.sharp, 1.45));
    if (this.seen.size > KEEP) for (const [k, t] of [...this.seen].sort((a, b) => a[1].turn - b[1].turn).slice(0, this.seen.size - KEEP)) if ((t.ok || t.bad) && this.turn - t.turn > 4) this.seen.delete(k);
  }
  // The hole after this one, ready before you walk to it.
  ahead(n) { const h = this.map.holes[n]; if (!h) return; if (this.map.air) this.load(`h${h.hole}`, new URL(`photos/air/${this.map.id}/h${h.hole}.webp`, import.meta.url).href, { cors: false, later: true }); else if (this.sharp) for (const t of tilesOver(this.map, holeBox(this.map, h.hole, 70), 17)) this.tile(this.sharp, 's', t, { later: true }); }
  // The whole course, saved for a round with no signal: every hole a level below the sharpest, the sharpest around each green,
  // and the course from further out. Usually 5 to 10 MB, fetched a few at a time in the background. `saved` says how far it got.
  keep() {
    this.whole = true; if (this.map.air) { for (const h of this.map.holes) this.ahead(h.hole - 1); this.saved = { done: 1, total: 1, missed: 0 }; this.tell(); return; }
    if (!this.sharp || this.kept) return; this.kept = true;
    const all = new Map(), add = (box, z) => { for (const t of tilesOver(this.map, box, Math.min(z, this.sharp.max))) all.set(t.join('/'), t); };
    for (const h of this.map.holes) { add(holeBox(this.map, h.hole, 90), 17); if (h.green?.length) add(around(h.green, 30), 18); }
    add(courseBox(this.map, 250), 15);
    const todo = [...all.values()].reverse().slice(-900), saved = (this.saved = { done: 0, total: todo.length, missed: 0 });
    const step = async () => { const t = todo.pop(); if (!t) return; if (!this.seen.get(`s/${t.join('/')}`)?.ok) { let ok = false; for (let n = 0; n < 2 && !ok; n++) ok = await fetch(this.sharp.url(t), { mode: 'cors' }).then(r => r.ok && r.blob().then(() => true)).catch(() => false); if (!ok) saved.missed++; } saved.done++; if (saved.done % 8 === 0 || saved.done === saved.total) this.tell(); return step(); };
    setTimeout(() => { for (let i = 0; i < 4; i++) step(); }, 2500);
  }
}
export const skyOver = map => { let s = skies.get(map); if (!s) skies.set(map, (s = new Sky(map))); return s; };
