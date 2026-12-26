// Our handicap. It follows the USGA's World Handicap System as closely as a phone app can, then says in plain words
// why it moved and what it would take to bring it down, so a bad day never feels like a mystery.
//
// What follows the USGA rules:
//   - Score Differential = 113 / Slope x (adjusted score - Course Rating), to one decimal.
//   - Before a golfer has a handicap, no hole counts for more than par + 5. After, no more than net double bogey.
//   - 18 holes need at least 14 played. The rest are filled with the golfer's expected score.
//   - 9-hole rounds count at once, joined to the expected score for the other nine (from 2024).
//     Before a first handicap there is nothing to expect yet, so two nines are joined to each other.
//   - Best 8 of the last 20, with the USGA's table and adjustments when there are fewer than 20.
//   - Exceptional scores: 7.0 to 9.9 better than the handicap takes 1.0 off, 10.0 or more takes 2.0 off.
//   - Soft cap (half of any rise past 3.0 over the year's low) and hard cap (5.0 over it), once there are 20 rounds.
//   - Highest is 54.0. Plus handicaps are kept as negative numbers.
// What we cannot do: the daily weather and course-condition adjustment (it needs everyone's posted scores that day),
// and real 9-hole ratings for each nine. We use half the 18-hole rating, which is close on most courses.
// It is an estimate, never an official Handicap Index. Those come from a golf club.

const BEST = { 3: [1, 2], 4: [1, 1], 5: [1, 0], 6: [2, 1], 7: [2, 0], 8: [2, 0], 9: [3, 0], 10: [3, 0], 11: [3, 0], 12: [4, 0], 13: [4, 0], 14: [4, 0], 15: [5, 0], 16: [5, 0], 17: [6, 0], 18: [6, 0], 19: [7, 0], 20: [8, 0] };
const one = v => Math.round(v * 10) / 10, YEAR = 365 * 864e5;
// What a golfer of this handicap usually shoots against the rating, as a differential. The USGA's own example: 14.0 expects 8.5 over nine.
export const expected9 = hi => 0.52 * hi + 1.2;
// Course Handicap: the strokes a handicap is worth on these tees.
export const courseHandicap = (hi, rate, holes = 18) => (holes === 9 ? Math.round((hi / 2) * (rate.slope / 113) + (rate.cr / 2 - rate.par / 2)) : Math.round(hi * (rate.slope / 113) + (rate.cr - rate.par)));
// Strokes on one hole: one for each time the course handicap reaches past its stroke index. A plus golfer gives them back from the easiest.
export function strokesOn(ch, si, n) { if (ch >= 0) return Math.floor(ch / n) + (ch % n >= si ? 1 : 0); const g = -ch; return -(Math.floor(g / n) + (g % n > n - si ? 1 : 0)) || 0; }

// A round as the app keeps it: rate { cr, slope, par } for the whole course, holes [[hole, par, strokes, si]] in the order played.
// Returns { d, kind } where kind is '18', '9' (already turned into 18), or 'half' (a nine waiting for a partner), or null.
export function differential(r, hi) {
  const rate = r.rate, all = r.holes || [], size = r.size || 18; if (!rate?.slope || !rate.cr) return null;
  const nineRated = size === 9 || rate.cr < 50, cr18 = nineRated ? rate.cr * 2 : rate.cr, par18 = nineRated ? rate.par * 2 : rate.par, full = { cr: cr18, slope: rate.slope, par: par18 };
  const played = all.filter(h => h[2] > 0), ranks = h => (h[3] >= 1 ? h[3] : null);
  const adjusted = (list, ch, n) => list.reduce((s, [hole, par, strokes, si], i) => { const cap = hi === null ? par + 5 : par + 2 + strokesOn(ch, rankIn(list, i, ranks) ?? si ?? i + 1, n); return s + Math.min(strokes, cap); }, 0);
  if (size === 18 && played.length >= 14) {
    const ch = hi === null ? 0 : courseHandicap(hi, full), ags = adjusted(played, ch, 18), share = played.length / 18;
    if (played.length < 18 && hi === null) return null; // nothing to fill missing holes with until there is a handicap
    const d = (113 / rate.slope) * (ags - cr18 * share) + (hi === null ? 0 : expected9(hi) * 2 * (1 - share));
    return { d: one(d), kind: '18', holes: played.length };
  }
  // Nine holes: the front or the back, played in full.
  const nine = size === 9 ? (played.length >= 9 ? played.slice(0, 9) : null) : [[1, 9], [10, 18]].map(([a, b]) => played.filter(h => h[0] >= a && h[0] <= b)).find(l => l.length === 9) || null;
  if (!nine) return null;
  // The nine's own rating and slope when the card has them (front or back); otherwise half the 18.
  const n9 = size === 18 && rate.nines ? rate.nines[nine[0][0] <= 9 ? 0 : 1] : null, cr9 = n9?.[0] > 0 ? n9[0] : cr18 / 2, sl9 = n9?.[1] > 0 ? n9[1] : rate.slope;
  const ch9 = hi === null ? 0 : courseHandicap(hi, full, 9), d9 = (113 / sl9) * (adjusted(nine, ch9, 9) - cr9);
  return hi === null ? { d: one(d9), kind: 'half', holes: 9 } : { d: one(d9 + expected9(hi)), kind: '9', holes: 9, nine: one(d9) };
}
// On a nine, stroke indexes 1 to 18 become 1 to 9 by order of difficulty.
function rankIn(list, i, ranks) { if (list.length > 9 || list.some(h => !ranks(h))) return null; return list.map(ranks).filter(x => x < ranks(list[i])).length + 1; }

const avgBest = ds => { const n = ds.length, [k, off] = BEST[Math.min(20, n)]; return one([...ds].sort((a, b) => a - b).slice(0, k).reduce((a, b) => a + b, 0) / k) - off; };
const fit = v => Math.max(-10, Math.min(54, one(v)));

// Every round, oldest first, turned into a handicap and its story. Rounds can also carry a ready-made `d` (older rounds on the phone).
export function build(rounds) {
  const diffs = [], history = [], events = []; let hi = null, held = null, holes = 0;
  for (const r of [...rounds].sort((a, b) => a.when - b.when)) {
    if (r.type === 'practice') continue;
    const got = typeof r.d === 'number' ? { d: r.d, kind: '18', holes: 18 } : differential(r, hi); if (!got) continue;
    let entry;
    if (got.kind === 'half') { if (!held) { held = { r, d: got.d }; holes += 9; continue; } entry = { id: r.id, ids: [held.r.id, r.id], when: r.when, d: one(held.d + got.d), kind: 'two nines' }; held = null; holes += 9; }
    else { entry = { id: r.id, when: r.when, d: got.d, kind: got.kind, holes: got.holes }; holes += got.kind === '9' ? 9 : 18; }
    entry.adj = 0; diffs.push(entry);
    const before = hi; if (diffs.length < 3 || holes < 54) { history.push({ when: r.when, hi: null, id: entry.id }); continue; }
    // A round far better than the handicap at the time pulls every recent round down with it.
    if (before !== null && before - entry.d >= 7) { const off = before - entry.d >= 10 ? 2 : 1; for (const x of diffs.slice(-20)) x.adj -= off; events.push({ id: entry.id, when: r.when, kind: 'exceptional', by: off }); }
    let v = avgBest(diffs.slice(-20).map(x => x.d + x.adj)), capped = null;
    if (diffs.length >= 20) {
      const low = Math.min(...history.filter(h => h.hi !== null && h.when >= r.when - YEAR).map(h => h.hi), Infinity);
      if (Number.isFinite(low) && v - low > 3) { const soft = low + 3 + (v - low - 3) / 2, hard = low + 5, keep = Math.min(soft, hard); capped = { from: one(v), low, by: one(v - keep) }; v = keep; events.push({ id: entry.id, when: r.when, kind: v === hard ? 'hard cap' : 'soft cap', by: capped.by }); }
    }
    hi = fit(v); history.push({ when: r.when, hi, id: entry.id });
  }
  const last = diffs.slice(-20), use = last.length >= 3 && holes >= 54 ? new Set([...last].sort((a, b) => a.d + a.adj - (b.d + b.adj)).slice(0, BEST[Math.min(20, last.length)][0]).map(x => x.id)) : new Set();
  return { hi, diffs, last, use, history: history.filter(h => h.hi !== null), events, holes, waiting: held ? held.r.id : null, need: hi === null ? Math.max(0, Math.ceil((54 - holes) / 18)) : 0 };
}

// The part that keeps people from getting frustrated: what moved it, what falls off next, and the score that brings it down.
export function story(rounds, { rate = null, holes = 18 } = {}) {
  const b = build(rounds), out = { ...b, form: null, moved: null, drops: null, beat: null };
  // Form: the average of the last five rounds, gentler and quicker than the handicap. It shows how you are playing right now.
  if (b.diffs.length >= 5) out.form = one(b.diffs.slice(-5).reduce((n, x) => n + x.d, 0) / 5);
  const h = b.history; if (h.length >= 2) { const was = h.at(-2).hi, now = h.at(-1).hi, ev = b.events.find(e => e.id === h.at(-1).id); out.moved = { by: one(now - was), why: ev?.kind || (Math.abs(now - was) < 0.05 ? 'same' : now < was ? 'better' : 'worse') }; }
  if (b.last.length >= 20) { const old = b.last[0]; out.drops = { id: old.id, when: old.when, d: old.d, counts: b.use.has(old.id) }; }
  // The score to beat next time on these tees: the highest gross that would still lower the handicap.
  if (b.hi !== null && rate?.slope) {
    const base = rounds.filter(r => r.type !== 'practice'), when = Math.max(...base.map(r => r.when), 0) + 1, at = d => build([...base, { id: 'next', when, d, type: 'casual' }]).hi;
    let lo = -10, hi = 60; if (at(lo) >= b.hi) return out;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (at(mid) < b.hi) lo = mid; else hi = mid; }
    const cr = rate.cr < 50 ? rate.cr * 2 : rate.cr, gross = Math.floor((lo * rate.slope) / 113 + cr - 1e-9); out.beat = { d: one(lo), score: holes === 9 ? null : gross };
  }
  return out;
}
export const show = v => (v === null || v === undefined ? '–' : v < 0 ? `+${(-v).toFixed(1)}` : v.toFixed(1));
