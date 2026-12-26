// Activity: the maths both the phone and the server need. Net scores, "played like", ratings worked out from the yards
// when a course has none, the week, and the word filter for comments. Nothing here touches storage.
import { courseHandicap, expected9 } from './handicap.mjs';

const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '');

// A rating from the yards alone, for tees that have none. This is the old USGA yardage formula (men: yards / 220 + 40.9,
// women: yards / 180 + 40.1), and a slope that rises with it. It is only ever shown as "estimated", never used for the handicap.
export function estRate(yards, par, holes = 18, women = false) {
  const y = num(yards, 900, 8500), p = num(par, 27, 80); if (!y || !p) return null;
  const k = holes === 9 ? 2 : 1, y18 = y * k, p18 = p * k, cr = women ? y18 / 180 + 40.1 : y18 / 220 + 40.9;
  const slope = Math.max(95, Math.min(145, Math.round(113 + (cr - p18 + 3) * 4.2)));
  return { cr: Math.round(cr * 10) / 10, slope, par: p18, est: true };
}

// What a round played like, on a par 72 of average difficulty. One number that is fair across courses, used to rank the week.
// Each hole counts for at most par plus five, as in a first handicap. Nine holes add the other nine the way the USGA does.
export function playedLike(post, hi = null) {
  const line = Array.isArray(post?.line) ? post.line.filter(x => x[2]) : [], holes = line.length; if (holes < 9) return null;
  const adj = line.reduce((n, [, par, s]) => n + Math.min(s, par + 5), 0), par = line.reduce((n, [, p]) => n + p, 0), rate = post.rate || post.est || null;
  // A rating of 40 or less is for nine holes (a nine-hole course); anything more is for eighteen.
  const cr18 = rate && (rate.par <= 40 ? rate.cr * 2 : rate.cr);
  if (holes >= 18 && rate) return { value: Math.round(72 + ((adj - cr18) * 113) / rate.slope), est: !!rate.est || !post.rate };
  if (holes < 18 && rate) { const d9 = ((adj - cr18 / 2) * 113) / rate.slope, other = Number.isFinite(hi) ? expected9(hi) : d9; return { value: Math.round(72 + d9 + other), est: true, nine: true }; }
  return { value: Math.round(72 + (adj - par) * (18 / holes)), est: true, unrated: true, ...(holes < 18 ? { nine: true } : {}) };
}

// Net: the score less the strokes this golfer gets on these tees. Needs a handicap; uses an estimated rating if that is all there is.
export function netScore({ strokes, holes, hi, rate }) {
  if (!Number.isFinite(hi) || !rate || !(strokes > 0)) return null;
  const ch = courseHandicap(hi, { cr: rate.cr, slope: rate.slope, par: rate.par }, holes === 9 ? 9 : 18); return { net: strokes - ch, strokes: ch, est: !!rate.est };
}

// Hard or easy for its par, from the rating. Shown as a small tag so a big number at a hard course makes sense.
export const toughness = rate => { if (!rate) return null; const over = rate.cr - rate.par; return rate.slope >= 135 || over >= 1.5 ? 'hard' : rate.slope <= 115 && over <= -1.5 ? 'easy' : null; };

// The week runs Monday to Sunday in the golfer's own time zone. tz is minutes west of UTC, as Date.getTimezoneOffset() gives it.
export function weekOf(now, tz = 0) {
  const local = new Date(now - tz * 60e3), day = (local.getUTCDay() + 6) % 7, start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - day) + tz * 60e3;
  return { start, end: start + 7 * 864e5 };
}

// Comments are short and kind. Anything that trips the filter is kept back: only its writer sees it until we look.
const BAD = ['fuck', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'asshole', 'bastard', 'whore', 'slut', 'nigger', 'nigga', 'faggot', 'fag', 'retard', 'spic', 'chink', 'kike', 'tranny', 'dyke', 'rape', 'kill yourself', 'kys'];
const plain = s => String(s || '').toLowerCase().replace(/[@4]/g, 'a').replace(/[3]/g, 'e').replace(/[1!|]/g, 'i').replace(/[0]/g, 'o').replace(/[$5]/g, 's').replace(/[7]/g, 't').replace(/[^a-z ]+/g, '').replace(/(.)\1{2,}/g, '$1$1');
export function rude(text) {
  const t = plain(text).replace(/\b([a-z]) (?=[a-z]\b)/g, '$1'), squashed = t.replace(/ /g, ''); // "f u c k" reads as one word
  return BAD.some(w => (w.includes(' ') ? t.includes(w) : new RegExp(`(^|[^a-z])${w}(s|es|ed|er|ers|ing|y|head|face)?($|[^a-z])`).test(t) || (w.length >= 5 && squashed.includes(w))));
}
export const cleanText = (v, n = 280) => str(v, n).replace(/\s+/g, ' ');

// A round as friends see it. Built from the round the phone backs up, with only what the post needs.
export function postOf(r, prior = []) {
  if (!r || typeof r !== 'object' || typeof r.id !== 'string' || r.type === 'practice') return null;
  const line = (Array.isArray(r.line) ? r.line : []).slice(0, 18).map(x => [num(x?.[0], 1, 18), num(x?.[1], 3, 6), num(x?.[2], 0, 15) || 0]).filter(x => x[0] && x[1]);
  const played = line.filter(x => x[2]), holes = played.length; if (holes < 9) return null;
  const strokes = played.reduce((n, x) => n + x[2], 0), par = played.reduce((n, x) => n + x[1], 0);
  const rateOf = x => (x && num(x.cr, 25, 85) && num(x.slope, 55, 155) ? { cr: x.cr, slope: x.slope, par: num(x.par, 27, 80) || par, ...(x.est ? { est: true } : {}) } : null);
  const pair = v => (Array.isArray(v) && num(v[0], 0, 18) !== null && num(v[1], 1, 18) ? [v[0], v[1]] : null), sp = r.spread || {};
  const group = (Array.isArray(r.group) ? r.group : []).slice(0, 8).map(g => ({ name: str(g?.name, 40) || 'Golfer', strokes: num(g?.strokes, 9, 200), par: num(g?.par, 27, 80), holes: num(g?.holes, 1, 18), net: num(g?.net, -20, 200), mine: !!g?.mine })).filter(g => g.strokes);
  const p = { id: r.id.slice(0, 80), when: num(r.when, 0, 9e15) || 0, course: str(String(r.course ?? ''), 40), name: str(r.name, 80) || 'A golf course', region: str(r.region, 80), tee: str(r.tee, 30), size: num(r.size, 9, 18) || 18, holes, strokes, par, line,
    putts: num(r.putts, 0, 99), puttHoles: num(r.puttHoles, 0, 18), fairways: pair(r.fairways), greens: pair(r.greens), minutes: num(r.minutes, 30, 600),
    spread: { birdie: (num(sp.birdie, 0, 18) || 0) + (num(sp.eagle, 0, 18) || 0), par: num(sp.par, 0, 18) || 0, bogey: num(sp.bogey, 0, 18) || 0, double: num(sp.double, 0, 18) || 0 },
    rate: rateOf(r.rate), est: rateOf(r.est), hi: num(r.hi, -10, 54), net: num(r.net, -20, 200), group: group.length > 1 ? group : [], signed: group.filter(g => !g.mine).map(g => g.name).slice(0, 7) };
  // Bests come from their own earlier rounds: a new low for 18 holes, or the first time under 100, 90, 80 or 70.
  const before = prior.filter(x => x && x.id !== r.id && x.type !== 'practice' && x.holes === 18 && (x.when || 0) < p.when && x.strokes > 0).map(x => x.strokes);
  if (holes === 18 && before.length >= 3) { const low = Math.min(...before), mark = [70, 80, 90, 100].find(m => strokes < m && low >= m); if (mark) p.best = { kind: 'broke', mark, old: low }; else if (strokes < low) p.best = { kind: 'low', old: low }; }
  return p;
}
