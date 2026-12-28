// A golfer's own round: scores, clubs, distances and history. It all stays on the phone and works without signal.
import * as H from '../shared/handicap.mjs';
import { estRate, netScore } from '../shared/act.mjs';
import { useState, useRef, useEffect } from './vendor/preact.js';
import { saved } from './ui.mjs';
import { beside, locate } from '../shared/walk.mjs';
import { centre, cupOf, lengthOf } from './map.mjs';
import { lieAt, around } from '../shared/caddie.mjs';

const YD = 1.09361, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const read = (k, or) => { try { return JSON.parse(saved.get(k)) ?? or; } catch { return or; } };
// Saving the round list also tells the backup (if the golfer signed in) that there is something new.
export const write = (k, v, { quiet = false } = {}) => { const ok = saved.set(k, v === null ? null : JSON.stringify(v)); if (k === 'ff-rounds' && !quiet) globalThis.dispatchEvent?.(new Event('ff-rounds')); return ok; };

// ---------- Clubs ----------
export const CLUBS = [['Driver', 230], ['3 wood', 210], ['5 wood', 195], ['4 hybrid', 182], ['5 iron', 170], ['6 iron', 160], ['7 iron', 150], ['8 iron', 139], ['9 iron', 127], ['Pitching wedge', 114], ['Gap wedge', 100], ['Sand wedge', 84], ['Lob wedge', 65]];
export const bag = () => read('ff-bag', null) || CLUBS.map(([name, yards]) => ({ name, yards, on: true }));
// One number is enough to start: how far they hit a 7 iron. The rest follows, and any of them can be changed.
export const bagFrom = seven => CLUBS.map(([name, y]) => ({ name, yards: Math.round((y * seven) / 150), on: true }));
// Which tees suit how far they drive it, from the length the USGA and PGA suggest. Only said once we know their driver.
const FIT = [[125, 2900], [150, 3600], [175, 4500], [200, 5300], [225, 5900], [250, 6300], [275, 6800], [300, 7200]];
export function fitTee(map) { const drive = learned().find(c => c.name === 'Driver')?.yards || read('ff-bag', null)?.find(c => c.name === 'Driver' && c.on)?.yards; if (!drive || map.tees.length < 2) return null; const i = Math.max(0, Math.min(FIT.length - 2, FIT.findIndex(f => f[0] > drive) - 1)), [a, b] = [FIT[i], FIT[i + 1]], want = (a[1] + ((drive - a[0]) / (b[0] - a[0])) * (b[1] - a[1])) * (map.holes.length / 18), all = t => t.yards.reduce((n, y) => n + y, 0); return [...map.tees].sort((x, y) => Math.abs(all(x) - want) - Math.abs(all(y) - want))[0].name; }
export function clubFor(yards, clubs = bag()) { const on = clubs.filter(c => c.on && c.yards > 0); if (!on.length || yards < 25) return null; const best = [...on].sort((a, b) => Math.abs(a.yards - yards) - Math.abs(b.yards - yards))[0]; return yards > Math.max(...on.map(c => c.yards)) + 15 || yards < Math.min(...on.map(c => c.yards)) * 0.75 ? null : best.name; }

// Shots they measured on the course. The middle of the last few is how far a club really goes.
const SHOTS = 'ff-shots', mid = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
// ---------- Shots on a hole ----------
// Each shot starts where the one before it stopped. Move a ball and both shots around it change.
export const shotsOf = (r, h) => (r?.shots?.[h] || []).filter(q => q.to);
export function addBall(list, from, to, aim = null) { const l = list.filter(q => q.to), start = l.length ? l.at(-1).to : from; const far = dist(start, to) * YD, long = bag().filter(c => c.on && c.yards > 0).sort((a, b) => b.yards - a.yards)[0]; /* a drive longer than usual is still a drive */ return [...l, { at: start, to, club: clubFor(far) || (!l.length && long && far > long.yards && far < long.yards * 1.35 ? long.name : null), aim }]; }
export const moveBall = (list, i, p) => list.map((q, j) => (j === i ? { ...q, to: p } : j === i + 1 ? { ...q, at: p } : q));
export const dropBall = (list, i) => { const l = list.filter((_, j) => j !== i); return l.map((q, j) => (j && q.at !== l[j - 1].to ? { ...q, at: l[j - 1].to } : q)); };
// What the shots and putts add up to, and what they say about the fairway and the green.
export function tally(map, h, list, putts, pen = 0) {
  const H = map.holes[h - 1], lies = list.map(q => lieAt(around(map, H), q.to, H)), on = lies.indexOf('green'), side = (p, at) => locate(H.path, p).side > 0 ? 'right' : 'left', first = list[0], near = list[H.par - 3]; let green = null;
  if (list.length >= Math.max(1, H.par - 2)) { green = on >= 0 && on <= H.par - 3 ? 'hit' : null; if (!green && near) { const c = cupOf(H), b = beside(H.path, Math.max(0, lengthOf(H.path) - 40)), n = dist(c, b) || 1, u = [(c[0] - b[0]) / n, (c[1] - b[1]) / n], d = [near.to[0] - c[0], near.to[1] - c[1]], f = d[0] * u[0] + d[1] * u[1], s = d[1] * u[0] - d[0] * u[1]; green = Math.abs(f) >= Math.abs(s) ? (f < 0 ? 'short' : 'long') : s > 0 ? 'right' : 'left'; } }
  return { lies, strokes: list.length + (putts || 0) + pen, putts: putts ?? null, pen, fairway: H.par > 3 && first ? (['fairway', 'green', 'tee'].includes(lies[0]) ? 'hit' : side(first.to)) : null, green, sand: lies.slice(0, -1).filter((l, i) => l === 'sand' && dist(list[i].to, cupOf(H)) < 40).length, chips: lies.slice(0, -1).filter((l, i) => l !== 'sand' && l !== 'green' && dist(list[i].to, cupOf(H)) * YD < 50).length };
}
// Once a hole is scored its shots go into the golfer's history. Saving it again replaces them.
export function keepShots(map, r, h) {
  const H = map.holes[h - 1], near = around(map, H), list = shotsOf(r, h), mine = list.filter(q => q.club).map((q, i) => { const a = q.aim, side = a ? ((q.to[0] - q.at[0]) * -(a[1] - q.at[1]) + (q.to[1] - q.at[1]) * (a[0] - q.at[0])) / (dist(q.at, a) || 1) : null; return { club: q.club, yards: Math.round(dist(q.at, q.to) * YD), ...(side === null ? {} : { side: Math.round(side * YD) }), at: Date.now(), k: `${r.id}-${h}-${i}`, course: r.name, hole: h, from: i ? lieAt(near, q.at, H) : 'tee', lie: lieAt(near, q.to, H) }; }).filter(q => q.yards >= 10 && q.yards <= 450);
  const old = read(SHOTS, []).filter(s => !String(s.k || '').startsWith(`${r.id}-${h}-`)); write(SHOTS, [...mine, ...old].slice(0, 1500)); return mine.length;
}
export const forgetShots = r => write(SHOTS, read(SHOTS, []).filter(s => !String(s.k || '').startsWith(`${r.id}-`)));
export const shotsHit = () => read(SHOTS, []);
export const addShot = (club, yards, side = null) => { if (!club || !(yards >= 10 && yards <= 450)) return null; const all = [{ club, yards: Math.round(yards), ...(side === null ? {} : { side: Math.round(side) }), at: Date.now() }, ...read(SHOTS, [])].slice(0, 600); write(SHOTS, all); const mine = all.filter(s => s.club === club).slice(0, 10).map(s => s.yards); return { n: mine.length, middle: mid(mine) }; };
export const learned = () => { const by = new Map(); for (const s of read(SHOTS, [])) { const l = by.get(s.club) || []; if (l.length < 10) l.push(s.yards); by.set(s.club, l); } return [...by].filter(([, l]) => l.length >= 3).map(([name, l]) => ({ name, n: l.length, yards: mid(l) })).sort((a, b) => b.yards - a.yards); };

// ---------- Distances ----------
export const units = () => saved.get('ff-units') || 'yards';
export const show = metres => Math.round(units() === 'metres' ? metres : metres * YD);
export function toGreen(hole, p) {
  const c = cupOf(hole), d = dist(p, c), poly = hole.green; if (!poly || d < 1) return { middle: show(d), front: null, back: null, on: d < 8 };
  const ux = (c[0] - p[0]) / d, uy = (c[1] - p[1]) / d, along = []; let inside = false;
  poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1], det = ex * uy - ey * ux; if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside; if (!det) return; const s = (ux * (a[1] - p[1]) - uy * (a[0] - p[0])) / det, t = (ex * (a[1] - p[1]) - ey * (a[0] - p[0])) / det; if (s >= 0 && s <= 1 && t > 0) along.push(t); });
  return { middle: show(d), front: along.length > 1 ? show(Math.min(...along)) : null, back: along.length ? show(Math.max(...along)) : null, on: inside };
}
// Bunkers and water between here and the green: how far to reach each one, and how far to clear it.
export function hazards(map, hole, from) {
  const total = lengthOf(hole.path), me = locate(hole.path, from), start = me.frac * total, cup = cupOf(hole), out = [];
  for (const a of map.areas) {
    if (a.k !== 'sand' && a.k !== 'water') continue;
    const at = a.p.map(p => ({ p, ...locate(hole.path, p) })), near = at.filter(x => Math.abs(x.side) < (a.k === 'water' ? 45 : 38) && x.frac * total > start + 12 && (x.frac < 0.999 || dist(x.p, cup) < 38)); if (!near.length) continue;
    const d = near.map(x => dist(x.p, from)), side = near.reduce((n, x) => n + x.side, 0) / near.length, crosses = near.some(x => x.side > 4) && near.some(x => x.side < -4);
    out.push({ k: a.k, reach: Math.min(...d), clear: Math.max(...d), side: crosses ? 'across' : side > 0 ? 'right' : 'left', green: dist(centre(near.map(x => x.p)), cup) < 36, shapes: [a.p] });
  }
  out.sort((a, b) => a.reach - b.reach); const merged = [];
  for (const h of out) { const m = merged.find(m => m.k === h.k && m.side === h.side && m.green === h.green && h.reach < m.clear + 10); if (m) { m.clear = Math.max(m.clear, h.clear); m.n++; m.shapes.push(...h.shapes); } else merged.push({ ...h, n: 1 }); }
  return merged.filter(h => h.reach > 15).slice(0, 8).map(h => ({ ...h, what: h.k === 'water' ? 'Water' : h.n > 1 ? 'Bunkers' : 'Bunker', where: h.green ? (h.side === 'across' ? 'by the green' : `${h.side} of the green`) : h.side }));
}
// A sensible first place to aim: the middle of the hole, as far as their longest club goes, unless the green is in reach.
export function aim(hole, from, clubs = bag(), like = null) {
  const total = lengthOf(hole.path), long = Math.max(150, ...clubs.filter(c => c.on).map(c => c.yards)) / YD, left = dist(from, cupOf(hole)), at = locate(hole.path, from).frac * total; if (left < long * 1.05 || hole.par === 3) return null;
  let out = long; if (like) for (let i = 0; i < 6; i++) { const p = beside(hole.path, Math.min(at + out, total - 75)); out = Math.max(long * 0.7, Math.min(long * 1.35, out + (long - like(from, p).metres) * 0.8)); } // downhill it goes further, so aim further
  return beside(hole.path, Math.min(at + out, total - 75));
}

// ---------- The card ----------
export const seqOf = r => Array.from({ length: r.plan }, (_, k) => ((r.start - 1 + k) % r.size) + 1);
export const newRound = (map, { plan, start = 1, tee, players = ['You'], type = 'casual', game = 'strokes', net = false, hcps = [], links = [], ride = 'cart' } = {}) => ({ type, game, net, hcps, ...(links.some(Boolean) ? { links } : {}), ride, id: Date.now(), course: map.id, name: map.name, region: map.region, size: map.holes.length, plan: Math.min(map.holes.length, plan || map.holes.length), start, tee: tee || map.tees[Math.floor((map.tees.length - 1) / 2)].name, players, scores: {}, at: null, hole: start, began: null, marks: {}, done: null });
export const parOf = (map, hole) => map.holes[hole - 1].par;
// A tee's own par, for men or women, where it differs from the course's. Null when it is the course's par.
export const teePar = (map, tee, who = saved.get('ff-rate') === 'women' ? 'women' : 'men') => { const t = typeof tee === 'string' ? map.tees?.find(x => x.name === tee) : tee; if (!t) return null; const p = who === 'women' && !t.men ? t.parW || t.par : who === 'women' && t.women ? t.parW || t.par : t.par; return p?.length === map.holes.length && p.every(x => x >= 3 && x <= 6) ? p : null; };
// The course as one golfer plays it: each hole's par from their tees. The same object when nothing differs.
export function playMap(map, tee) { const p = map && tee ? teePar(map, tee) : null; if (!p || p.every((x, i) => x === map.holes[i].par)) return map; return { ...map, holes: map.holes.map((h, i) => ({ ...h, par: p[i] })) }; }
export function totals(map, r, who = 0, holes = seqOf(r)) {
  const in_ = holes.filter(h => r.scores[h]?.strokes?.[who]), strokes = in_.reduce((n, h) => n + r.scores[h].strokes[who], 0), par = in_.reduce((n, h) => n + parOf(map, h), 0);
  return { holes: in_.length, strokes, par, to: strokes - par };
}
export const toPar = n => (n === 0 ? 'Even' : n > 0 ? `+${n}` : `−${-n}`);
export const nameOf = (strokes, par) => (strokes === 1 ? 'Hole in one' : { '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' }[strokes - par] || (strokes > par ? `${strokes - par} over` : `${par - strokes} under`));
// Did they reach the green in regulation? What they said comes first, then the sums: on in par less two.
export const girOf = (s, par) => (!s?.strokes?.[0] ? null : s.green ? s.green === 'hit' : s.putts === undefined || s.putts === null ? null : s.strokes[0] - s.putts - (s.strokes[0] === 1 ? 1 : 0) <= par - 2);
export function stats(map, r) {
  const all = seqOf(r).map(h => ({ h, par: parOf(map, h), s: r.scores[h] })).filter(x => x.s?.strokes?.[0]), putts = all.filter(x => x.s.putts !== undefined && x.s.putts !== null), fair = all.filter(x => x.par > 3 && x.s.fairway), count = (list, test) => list.filter(test).length, add = k => all.reduce((n, x) => n + (x.s[k] || 0), 0);
  const greens = all.filter(x => girOf(x.s, x.par) !== null), off = greens.filter(x => !girOf(x.s, x.par)), sand = all.filter(x => x.s.sand > 0), to = x => x.s.strokes[0] - x.par, ways = (list, k, names) => Object.fromEntries(names.map(w => [w, count(list, x => x.s[k] === w)]));
  return { holes: all.length, putts: putts.length ? putts.reduce((n, x) => n + x.s.putts, 0) : null, puttHoles: putts.length, onePutts: count(putts, x => x.s.putts === 1), threePutts: count(putts, x => x.s.putts >= 3),
    fairways: fair.length ? [count(fair, x => x.s.fairway === 'hit'), fair.length] : null, fairMiss: ways(fair, 'fairway', ['left', 'right', 'short', 'long']), greens: greens.length ? [greens.length - off.length, greens.length] : null, greenMiss: ways(off, 'green', ['left', 'right', 'short', 'long']),
    saves: off.length ? [count(off, x => to(x) <= 0), off.length] : null, sandSaves: sand.length ? [count(sand, x => to(x) <= 0), sand.length] : null, chips: add('chips'), sand: add('sand'), pen: add('pen'),
    spread: { eagle: count(all, x => to(x) <= -2), birdie: count(all, x => to(x) === -1), par: count(all, x => to(x) === 0), bogey: count(all, x => to(x) === 1), double: count(all, x => to(x) > 1) }, byPar: Object.fromEntries([3, 4, 5].map(p => { const l = all.filter(x => x.par === p); return [p, l.length ? l.reduce((n, x) => n + x.s.strokes[0], 0) / l.length : null]; })) };
}
// ---------- Games, with or without handicaps ----------
// Strokes given on a hole: one for each time the handicap goes past that hole's number on the card. A plus golfer gives some back.
// Strokes given on a hole. A handicap is first turned into strokes for these tees (slope and rating), then 95% of it is used
// for stroke play, Stableford and skins, and all of it for matches, as the USGA suggests. A plus golfer gives some back.
export function playing(map, r, who) {
  const hi = Number(r.hcps?.[who]) || 0, rate = rateOf(map.tees?.find(t => t.name === r.tee)), nine = seqOf(r).length <= 9 && map.holes.length > 9, par = map.holes.reduce((n, h) => n + h.par, 0) * (map.holes.length === 9 ? 2 : 1);
  const ch = rate ? H.courseHandicap(hi, { cr: rate[0] < 50 ? rate[0] * 2 : rate[0], slope: rate[1], par }, nine ? 9 : 18) : Math.round(nine ? hi / 2 : hi);
  return Math.round(ch * (/match|nassau/.test(r.game) ? 1 : 0.95));
}
export function given(map, r, who, h) {
  if (!r.net) return 0; const hc = playing(map, r, who), holes = seqOf(r), nine = holes.length <= 9 && map.holes.length > 9, si = x => map.holes[x - 1].hcp || ((x * 7) % map.holes.length) + 1;
  return nine ? H.strokesOn(hc, holes.map(si).filter(v => v < si(h)).length + 1, holes.length) : H.strokesOn(hc, si(h), map.holes.length);
}
export const netOf = (map, r, who, h) => { const s = r.scores[h]?.strokes?.[who]; return s ? s - given(map, r, who, h) : null; };
// Skins: the lowest score on a hole wins it. Ties carry over to the next one.
export function skins(map, r) { const won = r.players.map(() => 0); let pot = 1; for (const h of seqOf(r)) { const s = r.players.map((_, i) => netOf(map, r, i, h)); if (s.some(x => x === null)) break; const low = Math.min(...s), who = s.map((x, i) => (x === low ? i : -1)).filter(i => i >= 0); if (who.length === 1) { won[who[0]] += pot; pot = 1; } else pot++; } return { won, carry: pot - 1 }; }
// Stableford: two points for a par, one more or less for each shot. Nobody's bad hole ruins the day.
export const points = (map, r, who = 0) => seqOf(r).reduce((n, h) => { const s = netOf(map, r, who, h); return s === null ? n : n + Math.max(0, 2 + parOf(map, h) - s); }, 0);
// Match play between the first two: who is up, and with how many holes left.
export function match(map, r, holes = seqOf(r)) { let up = 0, played = 0; const won = {}; for (const h of holes) { const a = netOf(map, r, 0, h), b = netOf(map, r, 1, h); if (a === null || b === null) continue; played++; const d = Math.sign(b - a); up += d; won[h] = d; } return { up, left: holes.length - played, won, played }; }
// Nassau is three matches in one: the first half, the second half, and the whole round.
export const nassau = (map, r) => { const all = seqOf(r), half = Math.ceil(all.length / 2); return [['First half', match(map, r, all.slice(0, half))], ['Second half', match(map, r, all.slice(half))], ['Whole round', match(map, r, all)]]; };
export const GAMES = [['strokes', 'Stroke play', 'Lowest score wins.', 1], ['points', 'Stableford', 'Two points for a par, three for a birdie, one for a bogey. One bad hole does not ruin your day.', 1], ['skins', 'Skins', 'Win a hole outright to take the skin. Ties carry over.', 2], ['match', 'Match play', 'Hole by hole between the first two players.', 2], ['nassau', 'Nassau', 'Three matches in one: the first half, the second half and the whole round.', 2]];
// Where each shot was hit from and where it finished, in order.
export const trailOf = (r, h) => { const l = r?.shots?.[h]; if (!l?.length) return r?.scores?.[h]?.shots || null; return l.map((q, i) => ({ from: q.at, to: q.to || l[i + 1]?.at || null, club: q.club || null })); };

// ---------- Where the shots go, against the score they want ----------
// A round is four piles that always add up to the score: getting to the green, chips and sand, putts, and penalties.
// What is usual at each level comes from averages Shot Scope has published: putts a round and greens hit for handicaps of 0 to 25.
const USUAL = [[0, 29.9, 0.59], [5, 30.3, 0.41], [10, 31.2, 0.32], [15, 32.1, 0.21], [20, 33.4, 0.14], [25, 34.6, 0.09]];
export function usual(goal, par = 72) {
  const over = Math.max(0, goal - par), h = Math.max(0, Math.min(25, over - 3)), i = Math.min(USUAL.length - 2, Math.floor(h / 5)), [a, b] = [USUAL[i], USUAL[i + 1]], k = (h - a[0]) / 5, mix = n => a[n] + (b[n] - a[n]) * k;
  const putts = mix(1) + Math.max(0, over - 28) * 0.15, chips = 18 * (1 - mix(2)) * 1.1, pen = Math.min(6, over * 0.125); return { putts, chips, pen, long: goal - putts - chips - pen, greens: mix(2) };
}
const piles = r => { if (!(r.puttHoles >= r.holes * 0.9) || !r.greens || r.greens[1] < r.holes * 0.9) return null; const k = 18 / r.holes, missed = r.greens[1] - r.greens[0], chips = Math.max(missed, (r.chips || 0) + (r.sand || 0)), pen = r.pen || 0; return { putts: r.putts * k, chips: chips * k, pen: pen * k, long: (r.strokes - r.putts - chips - pen) * k, score: r.strokes * k, par: r.par * k }; };
export function lost(list, goal) {
  const all = list.filter(r => r.holes >= 9).map(piles).filter(Boolean).slice(0, 10); if (!all.length) return null; const av = k => all.reduce((n, x) => n + x[k], 0) / all.length, par = av('par'), want = usual(goal, par), row = (k, name, tip) => ({ k, name, tip, you: av(k), want: want[k], gap: av(k) - want[k] });
  const rows = [row('long', 'Getting to the green', 'Work on tee shots and irons. Take one more club than you think.'), row('chips', 'Chips and sand', 'Practice one simple chip until it always gets on the green.'), row('putts', 'Putting', 'Spend ten minutes on 30 footers, so you stop three putting.'), row('pen', 'Penalties', 'Take a club that cannot reach the trouble.')].sort((a, b) => b.gap - a.gap);
  return { rows, rounds: all.length, score: av('score'), goal, gap: av('score') - goal };
}
export const goalOf = list => read('ff-goal', null) || (() => { const s = season(list).average; return s ? Math.max(72, s - 5) : 90; })();

export const RIDE = { cart: ['Riding', 1], walk: ['Walking', 1.06], push: ['Push cart', 1.03] }; // our own rough guess at how it changes a round

// ---------- Your book: what you wrote about a hole, and how you usually play it ----------
export const noteOf = (course, h) => read(`ff-note-${course}`, {})[h] || '';
export const setNote = (course, h, text) => { const all = read(`ff-note-${course}`, {}); if (text.trim()) all[h] = text.trim().slice(0, 140); else delete all[h]; write(`ff-note-${course}`, Object.keys(all).length ? all : null); };
export function history(course, h) { const l = pastRounds().filter(r => r.course === course).map(r => r.line?.find(x => x[0] === h)?.[2]).filter(Boolean); return l.length ? { times: l.length, best: Math.min(...l), average: l.reduce((a, b) => a + b, 0) / l.length, last: l.slice(0, 5) } : null; }

// ---------- Plus ----------
// Everything is built. Plus is the part a golfer would pay for later. Until there is a way to pay, anyone can switch it on.
export const PLUS = { caddie: 'Smart caddie', strokes: 'Where your strokes go' };
export const hasPlus = () => saved.get('ff-plus') === 'yes';
export const setPlus = on => saved.set('ff-plus', on ? 'yes' : null);

// A made-up season, so a pretend day has something to show on the You page. It is labelled there, and never saved.
export const sampleRounds = map => [[86, 8, 7, 33, 13.1], [91, 6, 5, 36, 17.4], [88, 7, 6, 34, 15.2], [94, 5, 4, 37, 20.3], [90, 7, 5, 35, 16.8], [96, 4, 3, 38, 22.1]].map(([strokes, f, g, putts, gap], i) => { const par = map.holes.map(h => h.par), sc = par.slice(); const over = strokes - par.reduce((a, b) => a + b), spot = n => (i * 5 + n * 7) % 18, birds = i % 2 ? 0 : 1, good = birds + Math.max(2, 7 - Math.floor(over / 5)); for (let n = 0; n < birds; n++) sc[spot(n)]--; for (let left = over + birds, n = good; left > 0; n = n === 17 ? good : n + 1, left--) sc[spot(n)]++; return { id: i + 1, course: map.id, course: ['sample', 'sample-lake', 'sample-hill'][i % 3], name: [map.name, 'Lakeside', 'Hilltop'][i % 3], region: '', when: Date.now() - (i + 1) * 9 * 864e5, holes: 18, strokes, par: par.reduce((a, b) => a + b), minutes: 255 + i * 4, putts, puttHoles: 18, fairways: [f, 14], greens: [g, 18], fairMiss: { left: 3, right: 11 - f, short: 0 }, greenMiss: { left: 2, right: 3, short: 12 - g, long: 1 }, chips: 18 - g + (i % 2), sand: 1, pen: 1 + (i % 3), gap, line: par.map((p, j) => [j + 1, p, sc[j]]) }; });

const OPEN = 'ff-round', PAST = 'ff-rounds';
export const openRound = () => read(OPEN, null);
export const pastRounds = () => read(PAST, []);
export const forget = id => { write('ff-gone', [id, ...read('ff-gone', [])].slice(0, 500)); return write(PAST, pastRounds().filter(r => r.id !== id)); }; // remembered, so a backup doesn't bring it back
// Rating and slope a golfer copied off the paper card, for tees our sources have no rating for. Kept on this phone, per course.
export const myRates = id => read(`ff-rates-${id}`, {});
export function saveRate(map, tee, who, cr, slope) { const all = myRates(map.id), k = tee.name; all[k] = { ...(all[k] || {}), [who]: [cr, slope] }; write(`ff-rates-${map.id}`, all); tee[who] = [cr, slope]; tee.mine = { ...(tee.mine || {}), [who]: true }; }
export const withRates = map => { const all = myRates(map.id); for (const t of map.tees || []) for (const who of ['men', 'women']) if (!t[who] && all[t.name]?.[who]) { t[who] = all[t.name][who]; t.mine = { ...(t.mine || {}), [who]: true }; } return map; };
// The rating they chose to see, or whichever the tees have.
export const rateOf = tee => (saved.get('ff-rate') === 'women' ? tee?.women || tee?.men : tee?.men || tee?.women) || null;
// How a full round compares with the rating of its tees. Any one hole counts for at most five over, the rule for a first handicap.
export function gap(map, r) { const rate = rateOf(map.tees.find(t => t.name === r.tee)), hs = seqOf(r); if (!rate || hs.length !== 18 || map.holes.length !== 18 || hs.some(h => !r.scores[h]?.strokes?.[0])) return null; return Math.round(((hs.reduce((n, h) => n + Math.min(r.scores[h].strokes[0], parOf(map, h) + 5), 0) - rate[0]) * 1130) / rate[1]) / 10; }
// The handicap, worked out from every round kept on the phone. shared/handicap.mjs has the rules.
export const hcRounds = list => list.map((r, i) => ({ ...r, when: r.when ?? -i })).map(r => (r.rate && r.line ? { id: r.id, when: r.when, type: r.type, rate: r.rate, size: r.size || 18, holes: r.line } : typeof r.gap === 'number' ? { id: r.id, when: r.when, type: r.type, d: r.gap } : null)).filter(Boolean);
// Rounds on tees with no rating cannot count. Saying so beats a handicap that never appears.
export const handicap = (list, opts) => ({ ...H.story(hcRounds(list), opts), unrated: list.filter(r => r.type !== 'practice' && !r.rate && typeof r.gap !== 'number').length });
export function index(list) { const b = H.build(hcRounds(list)); return b.hi === null ? null : { value: H.show(b.hi), from: b.last.length }; }
// "+2" on a handicap means better than par: that golfer gives strokes, so it counts as minus two.
export const hcpNum = v => { const s = String(v ?? '').trim().replace('−', '-'), n = parseFloat(s.replace(/^\+/, '')); return Number.isFinite(n) ? (s.startsWith('+') ? -n : n) : 0; };
export const hcpText = n => (n < 0 ? `+${-n}` : String(n ?? 0));
// A golfer with an official handicap can type it in. Otherwise it is the estimate.
export const myIndex = list => { const own = saved.get('ff-hcp'); if (own !== null && own !== undefined && own !== '') return { value: own, own: true }; return index(list); };
// Which rounds count toward the estimate right now.
export const counting = list => H.build(hcRounds(list)).use;
export function season(list) {
  const full = list.filter(r => r.holes === 18), rate = k => { const x = list.filter(r => r[k]?.[1]); return x.length ? Math.round((x.reduce((n, r) => n + r[k][0], 0) / x.reduce((n, r) => n + r[k][1], 0)) * 100) : null; }, putt = list.filter(r => r.puttHoles > 0), ways = { left: 0, right: 0, short: 0, long: 0 }, off = { left: 0, right: 0, short: 0 };
  for (const r of list) { for (const k in ways) ways[k] += r.greenMiss?.[k] || 0; for (const k in off) off[k] += r.fairMiss?.[k] || 0; }
  const worst = (o, what) => { const of = Object.values(o).reduce((a, b) => a + b, 0), [side, n] = Object.entries(o).sort((a, b) => b[1] - a[1])[0]; return of >= 5 && n / of >= 0.4 ? { what, side, n, of } : null; };
  return { average: full.length ? Math.round(full.reduce((n, r) => n + r.strokes, 0) / full.length) : null, best: full.length ? Math.min(...full.map(r => r.strokes)) : null, putts: putt.length ? Math.round((putt.reduce((n, r) => n + r.putts, 0) / putt.reduce((n, r) => n + r.puttHoles, 0)) * 18) : null, fairways: rate('fairways'), greens: rate('greens'), miss: worst(ways, 'greens') || worst(off, 'fairways') };
}
// A round as it is kept in Rounds: the totals and every hole, without the shots.
export const entry = (map, v) => { const t = totals(map, v); return { id: v.id, ...(v.group?.length > 1 ? { group: v.group } : {}), ...(v.by ? { by: v.by } : {}), course: v.course, name: v.name, region: v.region, when: v.done, strokes: t.strokes, par: t.par, minutes: v.began ? Math.round((v.done - v.began) / 60000) : null, ...stats(map, v), holes: t.holes, gap: v.type === 'practice' ? null : gap(map, v), type: v.type || 'casual', tee: v.tee, ride: v.ride || null, size: map.holes.length, rate: rateFor(map, v.tee), ...(() => { const n = netFor(map, v); return n ? { hi: n.hi, net: n.net, ...(n.est ? { est: n.rate } : {}) } : {}; })(), line: seqOf(v).map(h => [h, parOf(map, h), v.scores[h]?.strokes?.[0] || 0, map.holes[h - 1]?.hcp || 0]), took: seqOf(v).map((h, i, a) => { const s = v.marks?.[h], e = v.marks?.[a[i + 1]] || (i === a.length - 1 ? v.done : null); return s && e && e > s ? Math.round((e - s) / 60000) : null; }) }; };
// Gross and net for a finished round (or nine). Net needs a handicap from before this round; if the tees have no rating,
// one is worked out from their yards and the net is marked as estimated. The handicap itself never uses an estimate.
export function netFor(map, v) {
  const t = totals(map, v), size = seqOf(v).length; if (!t.holes || t.holes !== size || (size !== 18 && size !== 9)) return null;
  const was = myIndex(pastRounds().filter(r => r.id !== v.id))?.value, hi = was === null || was === undefined || was === '' ? null : hcpNum(was); if (hi === null) return { gross: t.strokes, net: null, hi: null };
  const real = rateFor(map, v.tee), est = real ? null : estFor(map, v.tee), n = netScore({ strokes: t.strokes, holes: size, hi, rate: real || est });
  return { gross: t.strokes, net: n ? n.net : null, hi, est: !!n?.est, rate: real || est };
}
const estFor = (map, tee) => { const t = map.tees?.find(x => x.name === tee), n = map.holes.length, yards = t?.yards ? t.yards.slice(0, n).reduce((a, b) => a + (b || 0), 0) : null; return estRate(yards, map.holes.reduce((k, h) => k + h.par, 0), n === 9 ? 9 : 18, saved.get('ff-rate') === 'women'); };
// The rating and slope of the tees, kept with the round so the handicap can be worked out again later without the map.
const rateFor = (map, tee) => { const t = map.tees.find(x => x.name === tee), r = rateOf(t); if (!r) return null; const nn = t.nines?.[r === t.women ? 'women' : 'men']; return { cr: r[0], slope: r[1], par: map.holes.reduce((n, h) => n + h.par, 0), ...(map.holes.length === 18 && nn?.[0] && nn?.[1] ? { nines: nn } : {}) }; };
// The whole group at the end: everyone on this phone and everyone who shared a card from theirs. Net uses each golfer's
// own Fairway Flow handicap, turned into strokes for these tees the same way the games do.
export function groupOf(map, r, cards = []) {
  const holes = seqOf(r), row = (name, scores, hi, mine) => { const hs = holes.filter(h => scores[h]), strokes = hs.reduce((n, h) => n + scores[h], 0), par = hs.reduce((n, h) => n + parOf(map, h), 0); const net = Number.isFinite(hi) && hs.length ? Math.round(strokes - playing(map, { ...r, hcps: [hi], net: true, game: 'strokes' }, 0) * (hs.length / holes.length)) : null; return { name, strokes, par, holes: hs.length, hi: Number.isFinite(hi) ? hi : null, net, mine }; };
  const hiOf = i => { if (r.net) { const v = r.hcps?.[i]; return v === '' || v == null ? NaN : Number(v); } if (i) return NaN; const own = myIndex(pastRounds().filter(x => x.id !== r.id))?.value; return own == null || own === '' ? NaN : Number(own); }; // typed handicaps count only with 'Use handicaps' on
  const own = r.players.map((name, i) => row(name, Object.fromEntries(holes.map(h => [h, r.scores[h]?.strokes?.[i] || 0])), hiOf(i), true));
  const theirs = cards.filter(c => !c.mine).map(c => row(c.name, c.scores || {}, c.hi == null ? NaN : Number(c.hi), false));
  return [...own, ...theirs].filter(x => x.holes);
}
// One golfer's share of a round this phone scored, to send to that friend's own history.
export const entryFor = (map, v, i) => entry(map, { ...v, id: `${v.id}-p${i}`, players: [v.players[i]], hcps: [v.hcps?.[i]], links: undefined, scores: Object.fromEntries(Object.entries(v.scores).map(([h, x]) => [h, { strokes: [x?.strokes?.[i] ?? null] }])) });
const archive = (map, v) => { const rest = pastRounds().filter(x => x.id !== v.id); return write(PAST, totals(map, v).holes ? [entry(map, v), ...rest].sort((a, b) => b.when - a.when).slice(0, 200) : rest); };
// Starting somewhere new must never wipe a round that is still open. It goes to Rounds with the holes it has.
export const shelve = (map, v) => archive(map, { ...v, done: v.done || Date.now() });
export const unfinished = course => { const o = openRound(); return o && !o.done && o.course !== course && Object.values(o.scores || {}).some(x => x?.strokes?.[0]) ? o : null; };
// When the phone is full, old course maps go first. They can be fetched again. Scores cannot.
const keepOpen = v => { if (write(OPEN, v)) return true; for (const k of Object.keys(globalThis.localStorage || {})) if (/^ff-map-[wr]/.test(k) && k !== `ff-map-${v?.course}`) saved.set(k, null); return write(OPEN, v); };
// `memory` keeps a pretend round out of the golfer's real history.
export function useRound(first, memory, map) {
  const [r, set] = useState(() => first ?? null), now = useRef(r), at = useRef(map); now.current = r; at.current = map;
  // The same round open in two windows: each one picks up what the other saved.
  useEffect(() => { if (memory || !globalThis.addEventListener) return; const f = e => { if (e.key !== OPEN || !now.current) return; const v = openRound(); if (v && v.course === at.current.id) { now.current = v; set(v); } }; addEventListener('storage', f); return () => removeEventListener('storage', f); }, [memory]);
  const put = next => { const v = typeof next === 'function' ? next(now.current) : next; now.current = v; set(v); if (!memory) { if (!keepOpen(v)) globalThis.dispatchEvent?.(new Event('ff-full')); if (v?.done && v.course === at.current.id && pastRounds().some(x => x.id === v.id)) archive(at.current, v); /* a score put right after the round */ globalThis.dispatchEvent?.(new Event('ff-round')); } return v; };
  const finish = map => { const v = { ...now.current, done: Date.now() }; if (!memory) { archive(map, v); globalThis.dispatchEvent?.(new CustomEvent('ff-finished', { detail: { map, v } })); } put(v); };
  return [r, put, finish];
}

// The course name the way golfers say it: "Pine Ridge", not "Pine Ridge Golf Club".
export const shortName = name => String(name || '').replace(/\s+(golf (club|course|links|resort)|country club|golf & country club|g\.?c\.?|c\.?c\.?)$/i, '').trim() || name;
// One honest line about a round, from the player's own saved rounds only. Rounds after it never count.
export function roundLine(x, { memory = false } = {}) {
  if (!x?.holes || !x.strokes) return '';
  const here = shortName(x.name), all = memory ? [] : pastRounds().filter(o => o.id !== x.id && o.holes === x.holes && (!x.when || o.when < x.when)), same = all.filter(o => o.course === x.course).sort((a, b) => b.when - a.when);
  const shots = n => `${n} shot${n === 1 ? '' : 's'}`, avg = all.length >= 3 ? all.reduce((t, o) => t + o.strokes, 0) / all.length : null, vsAvg = avg === null ? 0 : Math.round(avg - x.strokes);
  if (!same.length && !memory && pastRounds().some(o => o.id !== x.id && (o.course === x.course || shortName(o.name) === here) && (!x.when || o.when < x.when))) return ''; // been here before, just not over this many holes
  if (!same.length) return vsAvg >= 1 ? `Your first round at ${here}, and ${shots(vsAvg)} better than your average.` : `Your first round at ${here}.`;
  const best = Math.min(...same.map(o => o.strokes)), last = same[0].strokes;
  if (x.strokes < best) return `Your best round at ${here}, by ${shots(best - x.strokes)}.`;
  if (x.strokes === best) return `You matched your best round at ${here}.`;
  if (vsAvg >= 1) return `${shots(vsAvg)[0].toUpperCase()}${shots(vsAvg).slice(1)} better than your average.`;
  if (x.strokes < last) return `${shots(last - x.strokes)[0].toUpperCase()}${shots(last - x.strokes).slice(1)} better than last time at ${here}.`;
  return ''; /* a worse day gets no line: nothing here should sting */
}

// A picture of the finished card to share or keep.
export async function cardPicture(map, r, minutesText, { from = null, line = '' } = {}) {
  await Promise.all([document.fonts?.load('800 200px "Inter"'), document.fonts?.load('600 40px "Inter"'), document.fonts?.load('500 40px "Inter"'), document.fonts?.ready]).catch(() => {});
  try { return await drawCard(map, r, minutesText, from, line); } catch { return drawCard(map, r, minutesText, null, line); } /* a map that can't be copied falls back to the drawn course */
}
// 1080 x 1350, the recap card as a picture: the course behind the score, the round as a scorecard, four numbers, the name.
function drawCard(map, r, minutesText, from, line) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), t = totals(map, r), s = stats(map, r), num = '"Inter",system-ui,sans-serif', body = '"Inter",system-ui,sans-serif';
  const ink = '#181c19', soft = '#5c665e', rule = '#e2e0d8', red = '#b0442f', box = '#7d8a81', P = { x: 40, y: 40, w: 1000, h: 640 }, L = 90, R2 = 990;
  x.fillStyle = '#f6f5f0'; x.fillRect(0, 0, W, H);
  // the picture: whatever is behind the score on screen (photo or course map), else the course drawn in lines
  x.save(); x.beginPath(); x.roundRect(P.x, P.y, P.w, P.h, 56); x.clip(); const g0 = x.createLinearGradient(0, P.y, 0, P.y + P.h); g0.addColorStop(0, '#23452f'); g0.addColorStop(1, '#12301f'); x.fillStyle = g0; x.fillRect(P.x, P.y, P.w, P.h);
  const fr = from?.getBoundingClientRect?.(); let drew = false, aerial = false;
  if (fr && fr.width && fr.height) { const k = Math.max(P.w / fr.width, P.h / fr.height), ox = P.x + (P.w - fr.width * k) / 2, oy = P.y + (P.h - fr.height * k) / 2; for (const el of from.querySelectorAll('canvas, img')) { const b = el.getBoundingClientRect(); if (!b.width || !b.height || (el.tagName === 'IMG' && !el.complete)) continue; x.drawImage(el, ox + (b.left - fr.left) * k, oy + (b.top - fr.top) * k, b.width * k, b.height * k); drew = true; if (el.tagName === 'CANVAS') aerial = true; } }
  if (!drew) { x.globalAlpha = 0.18; x.strokeStyle = '#fff'; x.lineJoin = x.lineCap = 'round'; const k = Math.min((P.w - 120) / map.w, (P.h - 120) / map.h); x.translate(P.x + (P.w - map.w * k) / 2, P.y + (P.h - map.h * k) / 2); x.scale(k, k); x.lineWidth = 6 / k; for (const h of map.holes) { x.beginPath(); h.path.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.stroke(); } x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; }
  const fade = x.createLinearGradient(0, P.y, 0, P.y + P.h); fade.addColorStop(0, '#0b1a1426'); fade.addColorStop(0.3, '#0b1a1400'); fade.addColorStop(0.62, '#0b1a1480'); fade.addColorStop(1, '#0b1a14ee'); x.fillStyle = fade; x.fillRect(P.x, P.y, P.w, P.h); if (aerial) { x.fillStyle = '#ffffffa6'; x.font = `500 18px ${body}`; x.textAlign = 'right'; x.fillText('Photo: USDA, USGS', P.x + P.w - 28, P.y + P.h - 24); x.textAlign = 'left'; } x.restore();
  x.textBaseline = 'alphabetic'; x.textAlign = 'left'; x.shadowColor = '#0b1a1499'; x.shadowBlur = 24;
  x.fillStyle = '#fff'; x.font = `700 40px ${body}`; x.fillText(r.name || map.name, L, 352, 880); x.font = `500 30px ${body}`; x.fillStyle = '#ffffffe6'; x.fillText(`${new Date(r.done || Date.now()).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}${minutesText ? `, ${minutesText} on the course` : ''}`, L, 396, 880);
  x.fillStyle = '#fff'; x.font = `800 236px ${num}`; x.fillText(String(t.strokes), L - 8, 596); x.font = `700 44px ${body}`; x.fillStyle = t.to < 0 ? '#b7e3c4' : '#f0a487'; x.fillText(t.to === 0 ? 'Even par' : `${Math.abs(t.to)} ${t.to > 0 ? 'over' : 'under'} par`, L, 652); x.shadowBlur = 0;
  if (line) { x.fillStyle = '#3b423d'; x.font = `500 32px ${body}`; x.fillText(line, L, 746, R2 - L); }
  // the scorecard: front nine over back nine, scores in their scorecard shapes
  const seq = seqOf(r), rows = seq.length > 9 ? [seq.slice(0, 9), seq.slice(9)] : [seq], cw = (R2 - L - 110) / 9;
  rows.forEach((hs, k) => { const top = 800 + k * 160, cy = top + 62;
    if (k) { x.fillStyle = rule; x.fillRect(L, top - 26, R2 - L, 2); }
    hs.forEach((h, i) => { const cx = L + cw * (i + 0.5), n = r.scores[h]?.strokes?.[0], d = n ? n - parOf(map, h) : null; x.textAlign = 'center'; x.fillStyle = soft; x.font = `600 24px ${body}`; x.fillText(String(h), cx, top);
      if (!n) { x.fillStyle = '#c4c7be'; x.beginPath(); x.arc(cx, cy, 5, 0, 7); x.fill(); return; }
      x.lineWidth = 3.5; if (d < 0) { x.strokeStyle = red; x.beginPath(); x.arc(cx, cy, 30, 0, 7); x.stroke(); if (d <= -2) { x.beginPath(); x.arc(cx, cy, 38, 0, 7); x.stroke(); } } else if (d > 0) { x.strokeStyle = box; x.lineWidth = 3; x.beginPath(); x.roundRect(cx - 30, cy - 30, 60, 60, 8); x.stroke(); if (d > 1) { x.beginPath(); x.roundRect(cx - 38, cy - 38, 76, 76, 11); x.stroke(); } }
      x.fillStyle = d < 0 ? red : ink; x.font = `800 36px ${num}`; x.fillText(String(n), cx, cy + 13); });
    x.textAlign = 'right'; x.fillStyle = soft; x.font = `600 24px ${body}`; x.fillText(rows.length > 1 ? (k ? 'In' : 'Out') : 'Total', R2, top); x.fillStyle = ink; x.font = `800 50px ${num}`; const tot = hs.reduce((a, h) => a + (r.scores[h]?.strokes?.[0] || 0), 0); x.fillText(tot ? String(tot) : '', R2, cy + 18); });
  // four numbers between hairlines
  const played = seq.filter(h => r.scores[h]?.strokes?.[0]), birds = played.filter(h => r.scores[h].strokes[0] < parOf(map, h)).length, pars = played.filter(h => r.scores[h].strokes[0] === parOf(map, h)).length, pct = v => (v && v[1] ? `${Math.round((v[0] / v[1]) * 100)}%` : '–');
  const cells = [[s.putts ?? '–', 'Putts', s.puttHoles && s.puttHoles < played.length ? `on ${s.puttHoles} of ${played.length} holes` : s.putts ? `${(s.putts / (s.puttHoles || played.length)).toFixed(1)} a hole` : 'None saved'], [pct(s.fairways), 'Fairways', s.fairways ? `${s.fairways[0]} of ${s.fairways[1]}` : 'None saved'], [pct(s.greens), 'Greens', s.greens ? `${s.greens[0]} of ${s.greens[1]}` : 'None saved'], [birds, birds === 1 ? 'Birdie' : 'Birdies', `${pars} par${pars === 1 ? '' : 's'}`]];
  const y0 = 1096, cwS = (R2 - L) / 4; x.fillStyle = rule; x.fillRect(L, y0, R2 - L, 2); x.fillRect(L, y0 + 150, R2 - L, 2);
  cells.forEach(([v, a, b], i) => { const X = L + i * cwS + (i ? 26 : 0); if (i) { x.fillStyle = rule; x.fillRect(L + i * cwS, y0 + 24, 2, 102); } x.textAlign = 'left'; x.fillStyle = ink; x.font = `800 56px ${num}`; x.fillText(String(v), X, y0 + 70); x.font = `600 25px ${body}`; x.fillText(a, X, y0 + 106, cwS - 34); x.fillStyle = soft; x.font = `500 22px ${body}`; x.fillText(b, X, y0 + 134, cwS - 34); });
  x.fillStyle = '#1b4d3e'; x.font = `800 36px ${num}`; x.textAlign = 'left'; x.fillText('Fairway Flow', L, 1300); x.fillStyle = soft; x.font = `500 26px ${body}`; x.textAlign = 'right'; x.fillText('playfairwayflow.com', R2, 1300);
  return new Promise((ok, no) => { try { c.toBlob(b => (b ? ok(b) : no(new Error('empty'))), 'image/png'); } catch (e) { no(e); } });
}
// Where a tee shot started: the spot closest to the markers they play from, if they were ever within about 16 yards of them.
export const teedFrom = (was, at, markers) => { const far = p => Math.hypot(p[0] - markers[0], p[1] - markers[1]); return far(at) < 15 && (!was || far(at) < far(was)) ? at : was; };
