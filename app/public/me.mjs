// The top of You: who you are, your handicap and its story, the courses you have played and your best days.
import { html, useState, useMemo } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { Sheet, saved, duration } from './ui.mjs';
import * as R from './round.mjs';
import { show } from '../shared/handicap.mjs';
const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null), one = v => (Math.round(v * 10) / 10).toFixed(1);
// Bag tag colours: the ones real clubs use for their tags. A course keeps its colour because it comes from its name.
const TAGS = ['#0f3d2e', '#1d4f8f', '#8c2f39', '#b4600e', '#5b3c88', '#1b7f4b', '#2c3e50', '#7a5c1e'];
const hue = s => TAGS[[...String(s)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % TAGS.length];
const short = name => (String(name).trim().split(/\s+/).length <= 2 ? String(name) : String(name).replace(/\s+(golf|country)?\s*(course|club|links|cc|gc)(\s.*)?$/i, '').replace(/\s+golf$/i, '') || name);

// ---------- Your photo ----------
// It stays on this phone, shrunk to a small square. Nothing is uploaded.
export const photoOf = () => saved.get('ff-photo');
export function pickPhoto(file, done) {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => { const s = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 192; c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 192, 192); URL.revokeObjectURL(url); try { saved.set('ff-photo', c.toDataURL('image/jpeg', 0.82)); done(true); } catch { done(false); } };
  img.onerror = () => { URL.revokeObjectURL(url); done(false); }; img.src = url;
}
export const Face = ({ name, photo, big }) => { const initials = String(name || '').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase(); return html`<i class=${`me-face${big ? ' big' : ''}`}>${photo ? html`<img src=${photo} alt=""/>` : initials || html`<${Icon} name="user"/>`}</i>`; };

// ---------- The top of the page ----------
// A line of your handicap over time, small enough to sit under the number.
const Spark = ({ pts }) => { if (pts.length < 2) return null; const W = 92, H = 26, lo = Math.min(...pts), hi = Math.max(...pts), y = v => 3 + (hi === lo ? 0.5 : (v - lo) / (hi - lo)) * (H - 6), d = pts.map((v, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * W).toFixed(1)} ${y(v).toFixed(1)}`).join(''); return html`<svg class="me-spark" viewBox=${`0 0 ${W} ${H}`} aria-hidden="true"><path d=${d}/><circle cx=${W} cy=${y(pts.at(-1))} r="3"/></svg>`; };
export function Hero({ name, user, photo, memory, list, hc, own, onProfile, onHandicap, onSettings, inSettings, art }) {
  const full = list.filter(r => r.holes === 18), courses = new Set(list.map(r => r.course || r.name)).size, home = useMemo(() => { const n = {}; for (const r of list) n[r.name] = (n[r.name] || 0) + 1; return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || null; }, [list]);
  const mv = hc.moved, hist = hc.history.slice(-14).map(h => h.hi).filter(v => v !== null), has = own || hc.hi !== null;
  const note = own ? 'You entered this' : hc.hi === null ? (hc.unrated && !hc.holes ? 'Shows up after rounds on rated tees' : hc.need ? (list.length ? `${hc.need} more round${hc.need === 1 ? '' : 's'} to go` : 'Play 3 rounds and it shows up here') : 'Almost there') : mv && Math.abs(mv.by) >= 0.1 ? `${mv.by < 0 ? 'Down' : 'Up'} ${one(Math.abs(mv.by))} since your last round` : 'Same as last round';
  return html`<header class=${`yh${art ? ' pic' : ''}`}>${art && html`<div class="yh-art" aria-hidden="true">${art}</div>`}<div class="yh-shade" aria-hidden="true"></div>
    <div class="yh-top"><button class="yh-who" onClick=${onProfile} aria-label="Edit your profile"><${Face} name=${name} photo=${photo}/><span><b>${name || 'Your name'}</b><small>${user ? `@${user}` : memory ? 'Sample golfer' : name ? (photo ? 'Edit your profile' : 'Add a photo') : 'Add a photo and a name'}</small></span></button>${onSettings && html`<button class="yh-gear" onClick=${onSettings} aria-label="Settings" aria-pressed=${inSettings ? 'true' : 'false'}><${Icon} name="settings"/></button>`}</div>
    <button class="yh-hc" onClick=${onHandicap}><span>Fairway Flow handicap</span><b class=${has ? '' : 'none'}>${has ? own || show(hc.hi) : 'Not yet'}</b><small class=${mv && mv.by < 0 ? 'down' : ''}>${note}</small>${!own && hc.hi !== null && html`<${Spark} pts=${hist}/>`}</button>
    ${list.length > 0 && html`<dl class="yh-strip">${[['rounds', list.length], [courses === 1 ? 'course' : 'courses', courses], ['best 18', full.length ? Math.min(...full.map(r => r.strokes)) : '–']].map(([k, v]) => html`<div key=${k}><dd>${v}</dd><dt>${k}</dt></div>`)}${home && html`<div class="yh-home"><dd><${Icon} name="flag"/>${short(home)}</dd><dt>home course</dt></div>`}</dl>`}${!list.length && html`<div class="yh-end"></div>`}</header>`;
}

// ---------- The handicap and what is behind it ----------
export function HandicapSheet({ list, hc, own, onClose }) {
  const named = id => list.find(r => r.id === id), last = list.find(r => r.rate), ds = hc.last, top = Math.max(...ds.map(x => x.d + x.adj), 1), bottom = Math.min(...ds.map(x => x.d + x.adj), 0), mv = hc.moved;
  const why = !mv ? null : mv.why === 'exceptional' ? 'An exceptional round. Under the rules every recent round came down with it.' : /cap/.test(mv.why) ? 'Some bad rounds, but the cap held it back. It can only climb slowly past your best this year.' : mv.why === 'better' ? 'A better round counted, or a worse one fell off the end.' : mv.why === 'worse' ? 'A good round fell off the end of your last 20, or this one counted for more.' : 'Your last round did not change it.';
  const rd = r => (r ? `your ${r.strokes} at ${short(r.name)} on ${day(r.when)}` : 'an older round');
  return html`<${Sheet} title="Your handicap" onClose=${onClose}><div class="hc">
    <div class="hc-big"><b>${own || show(hc.hi)}</b><span>${own ? 'The handicap you entered. Your estimate from our rounds is below.' : hc.hi === null ? 'Not enough rounds yet' : 'Fairway Flow estimate'}</span></div>
    ${hc.hi === null && html`<div class="hc-need"><p>A handicap needs 54 holes: three rounds of 18, or nines that add up to it.${hc.unrated ? ` ${hc.unrated === 1 ? 'One of your rounds was' : `${hc.unrated} of your rounds were`} on tees with no course rating, so ${hc.unrated === 1 ? 'it cannot' : 'they cannot'} count. Most courses print the rating and slope on the scorecard.` : ''}</p><div class="hc-dots" role="img" aria-label=${`${Math.min(54, hc.holes)} of 54 holes`}>${[0, 1, 2, 3, 4, 5].map(i => html`<i key=${i} class=${hc.holes >= (i + 1) * 9 ? 'on' : ''}></i>`)}</div></div>`}
    ${own && hc.hi !== null && html`<p class="why">Our estimate is ${show(hc.hi)}.</p>`}
    ${hc.hi !== null && html`<ul class="hc-facts">
      ${mv && html`<li><${Icon} name=${mv.by < 0 ? 'trending-down' : mv.by > 0 ? 'trending-up' : 'minus'}/><p><b>${Math.abs(mv.by) < 0.1 ? 'No change after your last round' : `${mv.by < 0 ? 'Down' : 'Up'} ${one(Math.abs(mv.by))} after your last round`}</b>${why}</p></li>`}
      ${hc.beat?.score && last && html`<li class="go"><${Icon} name="flag"/><p><b>Shoot ${hc.beat.score} or better to bring it down</b>At ${short(last.name)} from the ${last.tee} tees, your last course.</p></li>`}
      ${hc.form !== null && html`<li><${Icon} name="activity"/><p><b>Playing to ${show(hc.form)} lately</b>The average of your last five rounds. Quicker to move than your handicap, so it shows how your game is right now.</p></li>`}
      ${hc.drops && html`<li><${Icon} name="calendar"/><p><b>Next to fall off: ${rd(named(hc.drops.id))}</b>${hc.drops.counts ? 'It counts right now, so your number may climb a little when it goes.' : 'It does not count, so losing it changes nothing.'}</p></li>`}
    </ul>`}
    ${ds.length > 0 && html`<section><h3>Your last ${ds.length === 1 ? 'round' : `${ds.length} rounds`}</h3><div class="hc-bars" role="img" aria-label=${`${hc.use.size} of ${ds.length} rounds count`}>${ds.map(x => { const v = x.d + x.adj; return html`<i key=${x.id} class=${hc.use.has(x.id) ? 'use' : ''} style=${`height:${12 + ((v - bottom) / (top - bottom || 1)) * 60}px`} title=${one(v)}></i>`; })}</div><p class="hint">${hc.use.size ? `The green ${hc.use.size === 1 ? 'one counts' : `${hc.use.size} count`}: your best ${hc.use.size === 1 ? 'round' : 'rounds'} out of the last ${ds.length}. Shorter bars are better rounds.` : 'Bars are your rounds against the course rating. Shorter is better.'}</p></section>`}
    <details class="hc-how"><summary>How we work it out</summary><ul>
      <li>Each round is compared with the rating and slope of the tees you played, the way the USGA does it.</li>
      <li>One awful hole can only hurt so much: at most double bogey plus your strokes on that hole (par plus five before you have a handicap).</li>
      <li>Your best 8 of your last 20 rounds count. With fewer, the USGA's table decides how many.</li>
      <li>Nines count straight away, joined with what a golfer of your handicap usually shoots on the other nine.</li>
      <li>A round 7 or more better than your handicap pulls it down a full stroke, or two for 10 or more.</li>
      <li>Bad runs are softened: it climbs at half speed once it is 3 above your best this year, and never more than 5 above.</li>
      <li>Rounds marked practice never count. Rounds on tees with no rating cannot count.</li>
      <li>This is our estimate, not an official Handicap Index. Those come from a golf club. If you have one, add it in your profile and games will use it.</li>
    </ul></details></div></${Sheet}>`;
}

// ---------- Bag tags: every course you have played ----------
export function Tags({ list, onOpen }) {
  const by = useMemo(() => { const m = new Map(); for (const r of list) { const k = r.course || r.name; if (!m.has(k)) m.set(k, { key: k, name: r.name, region: r.region, rounds: [] }); m.get(k).rounds.push(r); } return [...m.values()].sort((a, b) => b.rounds.length - a.rounds.length || b.rounds[0].when - a.rounds[0].when); }, [list]);
  if (!by.length) return null;
  return html`<section><h3>Courses you have played</h3><ul class="me-tags">${by.map(c => { const full = c.rounds.filter(r => r.holes === 18), best = full.length ? Math.min(...full.map(r => r.strokes)) : null; return html`<li key=${c.key}><button style=${`--tag:${hue(c.name)}`} onClick=${() => onOpen(c)}><i aria-hidden="true"></i><b>${short(c.name)}</b><small>${c.region || ''}</small><strong>${best ?? Math.min(...c.rounds.map(r => r.strokes))}</strong><span>${best ? 'best 18' : 'best'}, ${c.rounds.length} round${c.rounds.length === 1 ? '' : 's'}</span></button></li>`; })}</ul></section>`;
}
export function CourseSheet({ c, onClose, onRound }) {
  const full = c.rounds.filter(r => r.holes === 18), holes = {}; for (const r of c.rounds) for (const [h, par, s] of r.line || []) if (s) (holes[h] ||= { par, s: [] }).s.push(s);
  const rows = Object.entries(holes).map(([h, x]) => ({ h: +h, par: x.par, avg: mean(x.s) })).sort((a, b) => a.h - b.h), worst = [...rows].sort((a, b) => b.avg - b.par - (a.avg - a.par))[0], bestH = [...rows].sort((a, b) => a.avg - a.par - (b.avg - b.par))[0];
  return html`<${Sheet} title=${c.name} onClose=${onClose}><div class="me-course" style=${`--tag:${hue(c.name)}`}>
    <dl class="u-facts">${[['Rounds', c.rounds.length], ['Average', full.length ? Math.round(mean(full.map(r => r.strokes))) : null], ['Best 18', full.length ? Math.min(...full.map(r => r.strokes)) : null], ['Last played', day(c.rounds[0].when)], ['Usual time', full.some(r => r.minutes) ? duration(Math.round(mean(full.filter(r => r.minutes).map(r => r.minutes)))) : null]].filter(x => x[1]).map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
    ${rows.length > 2 && html`<section><h3>Your average on each hole</h3><ol class="me-holes">${rows.map(x => { const o = x.avg - x.par; return html`<li key=${x.h} class=${o < 0 ? 'under' : o < 0.5 ? 'par' : o < 1.25 ? 'bogey' : 'worse'}><span>${x.h}</span><i style=${`height:${Math.max(4, Math.min(44, 8 + o * 18))}px`}></i><b>${(x.avg).toFixed(1)}</b></li>`; })}</ol>${worst && bestH && worst !== bestH && html`<p class="why">Your best hole here is the ${bestH.h}${['th', 'st', 'nd', 'rd'][bestH.h % 10 < 4 && Math.floor(bestH.h / 10) !== 1 ? bestH.h % 10 : 0]}. The ${worst.h}${['th', 'st', 'nd', 'rd'][worst.h % 10 < 4 && Math.floor(worst.h / 10) !== 1 ? worst.h % 10 : 0]} costs you the most, ${(worst.avg - worst.par).toFixed(1)} over par on average.</p>`}</section>`}
    <section><h3>Rounds here</h3><ul class="me-rounds">${c.rounds.slice(0, 12).map(r => html`<li key=${r.id}><button onClick=${() => onRound(r)}><span>${day(r.when)}<small>${r.holes} holes${r.tee ? `, ${r.tee}` : ''}</small></span><b>${r.strokes}<em>${R.toPar(r.strokes - r.par)}</em></b></button></li>`)}</ul></section></div></${Sheet}>`;
}

// ---------- Personal bests ----------
export function Records({ list, shots }) {
  const full = list.filter(r => r.holes === 18), nines = list.filter(r => r.holes === 9), when = r => `${short(r.name)}, ${day(r.when)}`, minBy = (l, f) => l.reduce((a, b) => (f(b) < f(a) ? b : a), l[0]);
  const birds = list.map(r => ({ r, n: (r.line || []).filter(h => h[2] && h[2] < h[1]).length })).sort((a, b) => b.n - a.n)[0];
  // The longest run of par or better, across one round.
  const run = list.map(r => { let best = 0, cur = 0; for (const [, p, s] of r.line || []) { if (s && s <= p) best = Math.max(best, ++cur); else cur = 0; } return { r, n: best }; }).sort((a, b) => b.n - a.n)[0];
  const drive = shots.filter(s => s.club === 'Driver').sort((a, b) => b.yards - a.yards)[0];
  const tiles = [
    full.length && ['trophy', 'Best 18', minBy(full, r => r.strokes).strokes, when(minBy(full, r => r.strokes))],
    nines.length && ['trophy', 'Best 9', minBy(nines, r => r.strokes).strokes, when(minBy(nines, r => r.strokes))],
    birds?.n && ['bird', 'Most birdies', birds.n, when(birds.r)],
    run?.n >= 3 && ['flame', 'Pars in a row', run.n, when(run.r)],
    drive && ['ruler', 'Longest drive', `${Math.round(R.units() === 'metres' ? drive.yards / 1.09361 : drive.yards)}`, drive.course ? `${short(drive.course)}, ${day(drive.at)}` : day(drive.at)],
    full.some(r => r.putts) && ['circle-dot', 'Fewest putts', Math.min(...full.filter(r => r.puttHoles >= 18).map(r => r.putts)), ''],
  ].filter(t => t && Number.isFinite(+t[2]));
  if (!tiles.length) return null;
  return html`<section><h3>Personal bests</h3><ul class="me-best">${tiles.map(([pic, k, v, w]) => html`<li key=${k}><${Icon} name=${pic}/><b>${v}</b><span>${k}</span>${w && html`<small>${w}</small>`}</li>`)}</ul></section>`;
}
