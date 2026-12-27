// A course before you play it. One quiet page, and three things that open: walk the holes, the scorecard, and how you have done here.
import { html, useState, useMemo, useEffect } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { saved, useBack, Sheet, duration } from './ui.mjs';
import { GolfMap, lengthOf, cupOf, pinAt } from './map.mjs';
import { Tees, shapeOf, Marker } from './card.mjs';
import { beside } from '../shared/walk.mjs';
import { teeSpots } from '../shared/teebox.mjs';
import { heightAt } from '../shared/ground.mjs';
import { People } from './badge.mjs';
import * as R from './round.mjs';
import * as H from '../shared/handicap.mjs';
const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`, sum = a => a.reduce((x, y) => x + y, 0), word = () => (R.units() === 'metres' ? 'metres' : 'yards'), far = y => R.show(y / 1.09361), one = v => (Math.round(v * 10) / 10).toFixed(1);
const day = (t, y) => new Date(t).toLocaleDateString('en-US', { month: y ? 'long' : 'short', day: 'numeric' });

// Read off the survey, so it is true of this hole and not a saying.
export function tipFor(map, h, tee, grid) {
  const H = map.holes[h - 1], yards = tee.yards[h - 1], start = H.path[0], climb = grid ? Math.round((heightAt(grid, cupOf(H)) - heightAt(grid, start)) * 3.28084) : 0, L = lengthOf(H.path), straight = Math.hypot(start[0] - H.path.at(-1)[0], start[1] - H.path.at(-1)[1]);
  if (climb >= 18) return `Climbs ${climb} feet, so take more club.`; if (climb <= -18) return `Drops ${-climb} feet, so it plays shorter.`;
  return L - straight > 12 ? 'It bends, so the fairway beats distance.' : H.par === 3 ? 'Take enough club to reach the middle.' : yards / H.par < 92 ? 'Short for its par. A good chance to score.' : 'Straight, with nothing to carry off the tee.';
}

// A page that slides up over the course.
const Over = ({ title, onClose, children, cls = '' }) => html`<section class="fx-over ${cls}" role="dialog" aria-modal="true" aria-label=${title}><div class="fx-paper"><header><h2>${title}</h2><button aria-label="Close" onClick=${onClose}><${Icon} name="x"/></button></header>${children}</div></section>`;

function Walk({ map, T, setT, at, setAt, onClose, photo, grid, past, fixed, onGreen, onWrong, like }) {
  const H = map.holes[at - 1], [target, setTarget] = useState(null), spots = useMemo(() => teeSpots(map, at, fixed || {}), [map, at, fixed]), from = (spots.find(x => x.name === T.name) || spots[0]).at, mine = past.map(x => x.line?.find(q => q[0] === at)?.[2]).filter(Boolean), goal = target || R.aim(H, from), go = d => setAt(((at - 1 + d + map.holes.length) % map.holes.length) + 1);
  useEffect(() => setTarget(null), [at, T.name]); useEffect(() => { document.querySelector('.fx-strip [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [at]);
  return html`<section class="fx-walk" role="dialog" aria-modal="true" aria-label=${`Hole ${at}`}><${GolfMap} map=${map} hole=${at} photo=${photo} grid=${grid} you=${from} target=${goal} onTarget=${setTarget} pin=${null} credit=${false} plays=${like ? (a, b) => like(a, b).metres : null} show=${y => far(y)} club=${R.clubFor} touch=${true} pad=${{ top: 66, bottom: 30, left: 24, right: 24 }}/>
    <div class="fx-top"><button aria-label="Back to the course" onClick=${onClose}><${Icon} name="x"/></button><button class="word" onClick=${onGreen}>See the green</button></div>
    <div class="fx-sheet"><nav class="fx-strip" aria-label="Holes">${map.holes.map(h => html`<button key=${h.hole} aria-pressed=${h.hole === at} onClick=${() => setAt(h.hole)}>${h.hole}</button>`)}</nav>
      <div class="fx-yards"><p><b>${far(T.yards[at - 1])}</b><span>${word()}</span></p><p><strong>Par ${H.par}</strong>${H.hcp ? html`<strong>Handicap ${H.hcp}</strong>` : ''}</p></div>
      ${map.tees.length > 1 && html`<h3>From each tee</h3><div class="fx-tees">${map.tees.map(x => html`<button key=${x.name} aria-pressed=${x.name === T.name} onClick=${() => setT(x.name)}><b>${far(x.yards[at - 1])}</b><span>${x.name}</span></button>`)}</div>`}
      <p class="fx-say">${mine.length ? html`You average <b>${one(sum(mine) / mine.length)}</b> here, best ${Math.min(...mine)}. ` : ''}${tipFor(map, at, T, grid)}</p>
      <div class="fx-step"><button class="quiet" onClick=${() => go(-1)}><${Icon} name="chevron-left"/>Hole ${at === 1 ? map.holes.length : at - 1}</button><button class="quiet" onClick=${() => go(1)}>Hole ${at === map.holes.length ? 1 : at + 1}<${Icon} name="chevron-right"/></button></div><button class="cl-wrong" onClick=${onWrong}>Something wrong on this hole?</button></div></section>`;
}

// The whole paper card, laid out like the one at the counter: every hole in one row, men's tees then women's, each with its own
// par and handicap rows. It scrolls both ways; the tee names stay pinned on the left, the totals on the right, the hole numbers on top.
function Scorecard({ map, T, setT, onClose, onHole }) {
  const [add, setAdd] = useState(null), hs = map.holes, tees = longest(map.tees), par = l => sum(l.map(h => h.par)), yd = (t, l) => sum(l.map(h => t.yards[h.hole - 1]));
  const two = hs.length > 9, front = hs.slice(0, 9), back = hs.slice(9), cols = two ? [...front, ['Out', front], ...back, ['In', back]] : hs;
  const men = tees.some(t => t.men), women = tees.some(t => t.women), both = men && women;
  const secs = both ? [['men', 'Men’s tees', tees.filter(t => t.men || !t.women)], ['women', 'Women’s tees', tees.filter(t => t.women)]] : [[women ? 'women' : 'men', 'Tees', tees]];
  const name = t => String(t.name).replace(/\//g, '/\u200b'), hcpOf = (who, h) => (who === 'women' && h.hcpW ? h.hcpW : h.hcp);
  const rate = (t, who) => (t[who] ? html`<span class=${`sc2-rt ${t.mine?.[who] ? 'mine' : ''}`}>${t[who][0].toFixed(1)}<i>/</i><b>${t[who][1]}</b></span>` : html`<button class="sc-add" onClick=${e => { e.stopPropagation(); setAdd(t); }}>Add rating</button>`);
  const cell = (c, k, f, g) => (c.hole ? html`<td key=${k}>${f(c)}</td>` : html`<td key=${k} class="sum">${g(c[1])}</td>`);
  const from = map.card ? (map.card.by === 'you' ? 'From the scorecard you typed in.' : map.card.by === 'OpenGolfAPI' ? 'From the course scorecard on OpenGolfAPI, checked against the holes on the map.' : 'From the club’s own scorecard.') : map.cardFrom === 'GolfCourseAPI' ? 'Yards, par and stroke index from GolfCourseAPI.' : 'We don’t have this course’s card yet, so yards are measured from the map.';
  return html`<${Over} title="Scorecard" cls="sc-over sc2-over" onClose=${onClose}>
    <p class="sc2-sub"><b>${map.name}</b>${hs.length} holes, par ${par(hs)}. Swipe across for every hole, and tap a hole number to walk it.</p>
    <div class="sc2-wrap" tabindex="0" aria-label="Scorecard, scrolls sideways"><table class="sc2">
      <thead><tr><th class="pin" scope="col">Hole</th>${cols.map((c, k) => (c.hole ? html`<th key=${k} scope="col"><button aria-label=${`Walk hole ${c.hole}`} onClick=${() => onHole(c.hole)}>${c.hole}</button></th>` : html`<th key=${k} class="sum" scope="col">${c[0]}</th>`))}<th class="all" scope="col">Total</th></tr></thead>
      ${secs.map(([who, label, list]) => html`<tbody key=${who}>
        <tr class="sec"><th class="pin" scope="rowgroup"><b>${label}</b><small>Rating / Slope</small></th><td colspan=${cols.length}></td><td class="all"></td></tr>
        <tr class="ph"><th class="pin" scope="row"><span>Par</span><span>Handicap</span></th>${cols.map((c, k) => cell(c, k, h => html`<span>${h.par}</span><span>${hcpOf(who, h) || ''}</span>`, l => html`<span>${par(l)}</span><span></span>`))}<td class="all"><span>${par(hs)}</span><span></span></td></tr>
        ${list.map(t => html`<tr key=${t.name} class=${`tee ${t.name === T.name ? 'on' : ''}`} onClick=${() => setT(t.name)}><th class="pin" scope="row"><span class="nm"><${Marker} tee=${t}/><span>${name(t)}</span></span>${rate(t, who)}</th>
          ${cols.map((c, k) => cell(c, k, h => far(t.yards[h.hole - 1]), l => far(yd(t, l)).toLocaleString('en-US')))}<td class="all">${far(yd(t, hs)).toLocaleString('en-US')}</td></tr>`)}</tbody>`)}
    </table></div>
    <p class="sc-from">${from}${tees.some(t => t.from?.card) && map.card ? ' Some hole yards from GolfCourseAPI.' : ''}${tees.some(t => t.from?.men || t.from?.women) && !(map.cardFrom && !map.card) ? ' Ratings from GolfCourseAPI where the card had none.' : ''}${tees.some(t => t.mine) ? ' Underlined ratings are ones you typed in.' : ''}</p>
    ${add && html`<${AddRate} map=${map} tee=${add} onClose=${() => setAdd(null)} onSaved=${() => setAdd(null)}/>`}</${Over}>`;
}
// Copy a tee's rating and slope off the paper card. Numbers outside what the USGA uses are caught before they are saved.
function AddRate({ map, tee, onClose, onSaved }) {
  const [who, setWho] = useState(saved.get('ff-rate') === 'women' ? 'women' : 'men'), [cr, setCr] = useState(''), [sl, setSl] = useState(''), [bad, setBad] = useState(''), par = sum(map.holes.map(h => h.par)), nine = map.holes.length <= 9;
  const save = e => { e.preventDefault(); const c = +String(cr).replace(',', '.'), s = Math.round(+sl), lo = nine ? 25 : 55, hi = nine ? 42 : 80; if (!(c >= lo && c <= hi)) return setBad(`Course rating is usually between ${lo} and ${hi}, like ${nine ? '34.6' : '70.2'}.`); if (!(s >= 55 && s <= 155)) return setBad('Slope is a whole number from 55 to 155, like 118.'); R.saveRate(map, tee, who, c, s); onSaved(); };
  return html`<${Sheet} title=${`Rating for ${tee.name}`} onClose=${onClose}><form class="sc-rate" onSubmit=${save}><p>Copy it from the paper scorecard. It’s usually printed next to the tee name, like “70.2/118”.</p>
    <div class="sc-who" role="group" aria-label="Whose rating">${[['men', 'Men'], ['women', 'Women']].map(([k, l]) => html`<button key=${k} type="button" aria-pressed=${who === k} onClick=${() => setWho(k)}>${l}</button>`)}</div>
    <label>Course rating<input inputmode="decimal" value=${cr} placeholder=${nine ? '34.6' : '70.2'} onInput=${e => setCr(e.target.value)}/></label><label>Slope<input inputmode="numeric" value=${sl} placeholder="118" onInput=${e => setSl(e.target.value.replace(/\D/g, '').slice(0, 3))}/></label>
    ${bad && html`<p class="bad" role="alert">${bad}</p>`}<button class="main" type="submit">Save rating</button><p class="hint">It stays on this phone and counts toward your handicap. Par here is ${par}.</p></form></${Sheet}>`;
}

function History({ map, past, full, memory, onClose, onHole }) {
  const [open, set] = useState(null), shown = full.length ? full : past, best = Math.min(...shown.map(x => x.strokes)), avg = sum(shown.map(x => x.strokes)) / shown.length, line = [...full].slice(0, 8).reverse(), lo = Math.min(...line.map(x => x.strokes)), hi = Math.max(...line.map(x => x.strokes)), pts = line.map((x, i) => [line.length > 1 ? 22 + (i * 302) / (line.length - 1) : 173, 92 - ((x.strokes - lo) / (hi - lo || 1)) * 60, x.strokes]);
  const rows = map.holes.map(h => { const l = past.map(x => x.line?.find(q => q[0] === h.hole)?.[2]).filter(Boolean); return { h: h.hole, over: l.length ? sum(l) / l.length - h.par : null }; }), known = rows.filter(x => x.over !== null), worst = [...known].sort((a, b) => b.over - a.over)[0], good = [...known].sort((a, b) => a.over - b.over)[0], w = 346 / rows.length, tall = Math.max(1.5, ...known.map(x => x.over));
  return html`<${Over} title=${memory ? 'Your history (sample)' : 'Your history here'} onClose=${onClose}><div class="fx-figs"><p><span>Best</span><b>${best}</b></p><p><span>Average</span><b>${one(avg)}</b></p><p><span>Rounds</span><b>${past.length}</b></p></div>
    ${pts.length > 1 && html`<svg class="fx-line" viewBox="0 0 346 124" role="img" aria-label=${`Your scores, oldest first: ${line.map(x => x.strokes).join(', ')}`}><polyline points=${pts.map(p => `${p[0]},${p[1]}`).join(' ')}/>${pts.map(([x, y, v], i) => html`<g key=${i}><circle cx=${x} cy=${y} r="7"/><text x=${x} y=${y - 15}>${v}</text></g>`)}<text class="d" x="0" y="121">${day(line[0].when)}</text><text class="d e" x="346" y="121">${day(line.at(-1).when)}</text></svg>`}
    ${known.length > 8 && html`<section><h3>Hole by hole</h3><p class="why">Shots over par, on average. Hole ${worst.h} costs you the most. Hole ${good.h} is your best.</p><svg class="fx-bars" viewBox="0 0 346 76" role="img" aria-label=${rows.map(x => `Hole ${x.h}, ${x.over === null ? 'not played' : `${one(x.over)} over`}`).join('. ')}>${rows.map((x, i) => { const v = x.over ?? 0, hh = v < 0 ? Math.min(9, 3 - v * 6) : Math.max(3, (Math.min(tall, v) / tall) * 48); return html`<g key=${x.h} onClick=${() => onHole(x.h)}><rect class="hit" x=${i * w} y="0" width=${w} height="76"/><rect x=${i * w + 2.5} width=${w - 5} y=${v < 0 ? 52 : 52 - hh} height=${hh} rx="3" class=${x.h === worst.h ? 'bad' : x.h === good.h ? 'good' : v <= 0.5 ? 'ok' : ''}/>${(rows.length < 10 || x.h === 1 || x.h === rows.length || x.h === worst.h || x.h === good.h) && html`<text x=${i * w + w / 2} y="72">${x.h}</text>`}</g>`; })}</svg></section>`}
    <section><h3>Rounds</h3><ul class="fx-rounds">${past.slice(0, 30).map(x => html`<li key=${x.id}><button aria-expanded=${open === x.id} onClick=${() => set(open === x.id ? null : x.id)}><span>${day(x.when, true)}${x.holes < map.holes.length ? html`<small>${x.holes} holes</small>` : ''}</span><b>${x.strokes}</b><em>${R.toPar(x.strokes - x.par)}</em></button>${open === x.id && html`<div>${x.line && html`<ol class="fx-mini">${x.line.filter(q => q[2]).map(([h, p, s]) => html`<li key=${h}><small>${h}</small><i class=${shapeOf(s, p)}>${s}</i></li>`)}</ol>`}<p>${[x.minutes && `${duration(x.minutes)}`, x.puttHoles > 0 && `${x.putts} putts`, x.fairways && `${x.fairways[0]} of ${x.fairways[1]} fairways`, x.greens && `${x.greens[0]} of ${x.greens[1]} greens`].filter(Boolean).join(', ')}</p></div>`}</li>`)}</ul></section></${Over}>`;
}

// Walk the holes, the scorecard and your history: three rows, and the pages they open. The course page and the Clubhouse share them.
export function useCourse({ map, tee, r, grid, photo = true, setLook, setOpen, memory, redraw, fixed, like }) {
  const [pick, set] = useState(tee.name), [at, setAt] = useState(1), [show, open] = useState(() => { const v = saved.get('ff-show'); if (v) saved.set('ff-show', null); return v === 'card' ? 'card' : null; }) /* Home's Scorecard button opens straight to the paper card */, T = map.tees.find(x => x.name === pick) || tee, past = useMemo(() => (memory ? R.sampleRounds(map).slice(0, 4) : R.pastRounds().filter(x => x.course === map.id)), [map.id, r?.done]), full = past.filter(x => x.holes === map.holes.length), best = full.length ? Math.min(...full.map(x => x.strokes)) : null;
  const choose = name => { set(name); if (!memory) saved.set('ff-tee', name); redraw?.(n => n + 1); }, close = () => open(null), walk = h => { setAt(h); open('walk'); }; useBack(!memory && !!show, close);
  const row = (k, pic, label, sub, off) => html`<li><button disabled=${off} onClick=${() => open(k)}><i><${Icon} name=${pic}/></i><span><b>${label}</b>${sub}</span>${off ? '' : html`<${Icon} name="chevron-right"/>`}</button></li>`;
  return { T, open, walk,
    rows: html`<ul class="fx-open">${row('walk', 'map', 'Walk the holes', '')}${row('card', 'clipboard-list', 'Scorecard', '')}${row('past', 'chart-column', 'Your history', past.length ? `${past.length} round${past.length === 1 ? '' : 's'} here${best ? `, best ${best}` : ''}` : '', !past.length)}</ul>`,
    panels: html`${show === 'walk' && html`<${Walk} map=${map} T=${T} setT=${choose} at=${at} setAt=${setAt} onClose=${close} photo=${photo} grid=${grid} past=${past} fixed=${fixed} like=${like} onGreen=${() => { setLook(at); setOpen({ is: 'green' }); }} onWrong=${() => setOpen({ is: 'wrong', hole: at })}/>`}
      ${show === 'card' && html`<${Scorecard} map=${map} T=${T} setT=${choose} onClose=${close} onHole=${walk}/>`}
      ${show === 'past' && past.length > 0 && html`<${History} map=${map} past=${past} full=${full} memory=${memory} onClose=${close} onHole=${walk}/>`}
      ${show === 'tees' && html`<${Sheet} title="Pick your tees" onClose=${close}><${Tees} map=${map} value=${T.name} onPick=${n => { choose(n); close(); }}/></${Sheet}>`}` };
}

// ---------- The course page ----------
// What every course page is built from: facts off the card, the ratings and the map, each one checkable, nothing guessed.
const near = (p, poly, r) => poly.some(([x, y]) => p.some((a, i) => { const b = p[i + 1] || a, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y) < r; }));
const longest = tees => [...tees].sort((a, b) => sum(b.yards) - sum(a.yards));
export function facts(map, { hi = null, who = 'men', mine = null, grid = null } = {}) {
  const tees = longest(map.tees), top = tees[0], par = sum(map.holes.map(h => h.par)), out = [], rateOf = t => t?.[who] || t?.men || t?.women || null;
  // 1. You, here: the USGA course handicap for the tees you play, or what a bogey golfer shoots.
  const rated = tees.filter(t => t[who]), yours = rated.find(t => t.name === mine) || rated[Math.floor(rated.length / 2)];
  if (hi !== null && yours) { const [cr, slope] = yours[who], ch = H.courseHandicap(hi, { cr, slope, par }, map.holes.length <= 9 ? 9 : 18); out.push({ k: 'you', icon: 'user', title: `You get ${ch < 0 ? `+${-ch}` : ch} ${Math.abs(ch) === 1 ? 'stroke' : 'strokes'} here`, text: `Your course handicap from the ${yours.name} tees (${cr.toFixed(1)} / ${slope}), worked out the USGA way from your index of ${hi < 0 ? `+${(-hi).toFixed(1)}` : hi.toFixed(1)}.` }); }
  else { const b = tees.find(t => t.bogey?.[who]); if (b) out.push({ k: 'you', icon: 'user', title: `A bogey golfer shoots about ${Math.round(b.bogey[who])}`, text: `That’s the USGA’s Bogey Rating for the ${b.name} tees: what a golfer of about a 20 handicap should shoot on a normal day.` }); }
  // 2. The hardest hole, by the club's own stroke index.
  const hard = map.holes.find(h => h.hcp === 1);
  if (hard) out.push({ k: 'hard', icon: 'flag', hole: hard.hole, title: `Hole ${hard.hole} is the hardest`, text: `Par ${hard.par}, ${far(top.yards[hard.hole - 1])} ${word()} from the ${top.name} tees, and handicap 1 on the card. ${tipFor(map, hard.hole, top, grid)}` });
  // 3. Which nine is harder, from each nine's own rating.
  const n = tees.find(t => t.nines?.[who]?.[0] && t.nines[who][1]);
  if (n) { const [f, b] = n.nines[who], d = b[0] - f[0]; out.push({ k: 'nines', icon: 'chart-column', title: Math.abs(d) < 0.3 ? 'Both nines play about the same' : `The ${d > 0 ? 'back' : 'front'} nine plays harder`, text: `From the ${n.name} tees: front ${f[0].toFixed(1)} / ${f[1]}, back ${b[0].toFixed(1)} / ${b[1]}.`, bars: [f, b] }); }
  // 4. Ups and downs, read off the ground model, tee to green.
  if (grid) { const climb = map.holes.map(h => ({ h: h.hole, ft: Math.round((heightAt(grid, cupOf(h)) - heightAt(grid, h.path[0])) * 3.28084) })), up = [...climb].sort((a, b) => b.ft - a.ft)[0], down = [...climb].sort((a, b) => a.ft - b.ft)[0];
    if (up.ft >= 15 || down.ft <= -15) out.push({ k: 'hills', icon: 'mountain', title: 'Where it climbs and drops', text: [up.ft >= 15 && `Hole ${up.h} climbs ${up.ft} feet tee to green, so take more club.`, down.ft <= -15 && `Hole ${down.h} drops ${-down.ft} feet and plays shorter.`].filter(Boolean).join(' ') }); }
  // 5. Its shape: the par mix, and the water and sand the map shows near the holes.
  const k = p => map.holes.filter(h => h.par === p).length, wet = map.holes.filter(h => (map.areas || []).some(a => a.k === 'water' && near(h.path, a.p, 30))).length, sand = (map.areas || []).filter(a => a.k === 'sand' && map.holes.some(h => near(h.path, a.p, 45))).length;
  const mix = [[3, k(3)], [4, k(4)], [5, k(5)]].filter(x => x[1]).map(([p, c]) => `${c} par ${p}${c === 1 ? '' : 's'}`).join(', ');
  out.push({ k: 'shape', icon: 'route', title: `${map.holes.length} holes, par ${par}`, text: `${mix}.${wet ? ` Water near ${wet} ${wet === 1 ? 'hole' : 'holes'}.` : ''}${sand ? ` ${sand} bunkers on the map.` : ''}` });
  return out;
}

// One hole as a little drawing: turned so the tee sits at the bottom and the green at the top, like a yardage book.
function HoleArt({ map, h }) {
  const H = map.holes[h - 1], a = H.path[0], z = H.path.at(-1), turn = -Math.PI / 2 - Math.atan2(z[1] - a[1], z[0] - a[0]), c = Math.cos(turn), s = Math.sin(turn);
  const rot = ([x, y]) => [(x - a[0]) * c - (y - a[1]) * s, (x - a[0]) * s + (y - a[1]) * c], path = H.path.map(rot);
  const xs = path.map(p => p[0]), ys = path.map(p => p[1]), pad = 24, L = Math.min(...xs) - pad, R2 = Math.max(...xs) + pad, T2 = Math.min(...ys) - pad, B = Math.max(...ys) + pad;
  const tall = B - T2, wide = Math.max(R2 - L, tall * 0.62), cx = (L + R2) / 2, box = [cx - wide / 2, T2, wide, tall];
  const parts = (map.areas || []).filter(x => /fairway|green|sand|water|tee/.test(x.k) && near(H.path, x.p, 40)).map(x => ({ k: x.k, d: 'M' + x.p.map(rot).map(p => p.map(v => v.toFixed(1)).join(',')).join('L') + 'Z' }));
  const order = { fairway: 0, water: 1, tee: 2, green: 3, sand: 4 };
  return html`<svg class="ha" viewBox=${box.map(v => v.toFixed(1)).join(' ')} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    ${parts.sort((x, y) => order[x.k] - order[y.k]).map((x, i) => html`<path key=${i} class=${`ha-${x.k}`} d=${x.d}/>`)}
    ${H.green && !parts.some(x => x.k === 'green') ? html`<path class="ha-green" d=${'M' + H.green.map(rot).map(p => p.join(',')).join('L') + 'Z'}/>` : ''}
    <polyline class="ha-line" points=${path.map(p => p.join(',')).join(' ')}/><circle class="ha-tee" cx="0" cy="0" r=${tall / 50 + 3}/></svg>`;
}

// The club's hours as written on the map ("Mo-Fr 07:00-19:00; Sa,Su 06:00-20:00"), said plainly.
const DAYS = { Mo: 'Mon', Tu: 'Tue', We: 'Wed', Th: 'Thu', Fr: 'Fri', Sa: 'Sat', Su: 'Sun', PH: 'Holidays' };
const clock = t => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 || h === 24 ? 'AM' : 'PM'}`; };
export const hoursSaid = s => String(s).split(';').map(x => x.trim()).filter(Boolean).map(x => x === '24/7' ? 'Open all day, every day' : x.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, d => DAYS[d]).replace(/\b(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\b/g, (_, a, b) => `${clock(a)} to ${clock(b)}`).replace(/(Mon|Tue|Wed|Thu|Fri|Sat|Sun)-(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/g, '$1 to $2').replace(/,/g, ', ').replace(/\boff\b/, 'closed').replace(/^Mon to Sun /, 'Every day, '));

export function Course(p) {
  const { outNow, map, photo = true, setOpen, onHome, memory, grid } = p, { T, open, walk, rows, panels } = useCourse(p), par = sum(map.holes.map(h => h.par));
  // Directions to the club: its street address when we have one (so you land at the entrance, not mid-fairway), else the middle of the course.
  const [dir, setDir] = useState(false), street = map.place?.address ? map.place.address.replace(/,\s*(USA|United States)$/i, '') : '', info = map.info || {};
  const mid = map.origin ? [map.origin.lat - (map.h / 2 - map.origin.pad) / map.origin.my, map.origin.lon + (map.w / 2 - map.origin.pad) / map.origin.mx].map(v => v.toFixed(6)).join(',') : null;
  const to = street ? `${map.name}, ${street}` : mid, ways = { apple: street ? `https://maps.apple.com/?daddr=${encodeURIComponent(to)}&dirflg=d` : `https://maps.apple.com/?daddr=${mid}&q=${encodeURIComponent(map.name)}&dirflg=d`, google: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to || map.name)}` };
  // Who is out, looked up again every half minute while this page is open.
  const [now, setNow] = useState(null); useEffect(() => { if (!outNow) return; let on = true; const ask = () => outNow(map.id).then(x => on && setNow(x)).catch(() => {}); ask(); const t = setInterval(ask, 30_000); return () => { on = false; clearInterval(t); }; }, [map.id, !!outNow]);
  const tees = longest(map.tees), top = tees[0], who = saved.get('ff-rate') === 'women' ? 'women' : 'men', topRate = top?.[who] || top?.men || top?.women, idx = memory ? null : R.myIndex(R.pastRounds())?.value;
  const hi = idx === null || idx === undefined || idx === '' ? null : R.hcpNum(idx), list = useMemo(() => facts(map, { hi, who, mine: saved.get('ff-tee'), grid }), [map, hi, who, !!grid, map.tees.map(t => (t.men || t.women ? 1 : 0)).join('')]);
  const share = async () => { const url = `${location.origin}/play?c=${encodeURIComponent(map.id)}`; try { if (navigator.share) await navigator.share({ title: map.name, text: `${map.name}, ${map.region}`, url }); else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } } catch { /* closed the share sheet */ } }, [copied, setCopied] = useState(false);
  const site = info.web ? info.web.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '') : '';
  const act = (pic, label, props) => html`<li><${props.href ? 'a' : 'button'} class="ca-b" ...${props}><i><${Icon} name=${pic}/></i><span>${label}</span></${props.href ? 'a' : 'button'}></li>`;
  return html`<div class="fx fx-course"><header class="fx-map"><${GolfMap} credit=${false} photo=${photo} map=${map} touch=${false} actors=${now?.groups ? () => now.others.map(g => ({ id: g.key, hole: g.hole, at: beside(map.holes[g.hole - 1].path, lengthOf(map.holes[g.hole - 1].path) * g.frac, g.side), kind: 'other', badge: g.badge || null, size: g.size, live: g.fresh })) : undefined} onHole=${walk} pad=${{ top: 30, bottom: 44, left: 18, right: 18 }}/>${onHome && !memory && html`<div class="fx-top"><button aria-label="Other courses" onClick=${onHome}><${Icon} name="chevron-left"/></button></div>`}</header>
    <div class="fx-sheet cp">
      <div class="cp-id"><h2>${map.name}</h2><p>${[info.who === 'private' ? 'Private club' : info.who === 'public' ? 'Public course' : '', street ? street.split(',').slice(-2).join(',').trim() : map.region].filter(Boolean).join(', ')}</p></div>
      <dl class="cp-figs">
        <div><dt>Holes</dt><dd>${map.holes.length}</dd></div><div><dt>Par</dt><dd>${par}</dd></div>
        <div><dt>${word() === 'metres' ? 'Metres' : 'Yards'}</dt><dd>${far(sum(top.yards)).toLocaleString('en-US')}</dd></div>
        <div><dt>Rating / Slope</dt><dd>${topRate ? html`${topRate[0].toFixed(1)}<i>/</i><em>${topRate[1]}</em>` : html`<span class="cp-none">Not yet</span>`}</dd></div></dl>
      <button class="cp-all" onClick=${() => open('card')}>${tees.length > 1 ? `${top.name} tees, the longest. See all ${tees.length} tees` : 'See the scorecard'}<${Icon} name="chevron-right"/></button>
      <button class="main cp-play" onClick=${() => setOpen({ is: 'setup' })}>Play here</button>
      <ul class="cp-acts">${act('route', 'Directions', { onClick: () => setDir(true) })}${info.phone && act('phone', 'Call', { href: `tel:${info.phone.replace(/[^\d+]/g, '')}` })}${info.web && act('globe', 'Website', { href: info.web, target: '_blank', rel: 'noopener' })}${act('share-2', copied ? 'Copied' : 'Share', { onClick: share })}</ul>
      <section class="cp-holes"><h3>The holes</h3><ol>${map.holes.map(h => html`<li key=${h.hole}><button onClick=${() => walk(h.hole)} aria-label=${`Hole ${h.hole}, par ${h.par}, ${far(top.yards[h.hole - 1])} ${word()}. Walk it.`}><${HoleArt} map=${map} h=${h.hole}/><span><b>${h.hole}</b><small>Par ${h.par}</small><em>${far(top.yards[h.hole - 1])}</em></span></button></li>`)}</ol></section>
      <section class="cp-know"><h3>Know before you play</h3><ul>${list.map(f => html`<li key=${f.k} class=${`cp-k-${f.k}`}>${f.hole ? html`<button class="cp-k" onClick=${() => walk(f.hole)}><i><${Icon} name=${f.icon}/></i><span><b>${f.title}</b>${f.text}</span><${Icon} name="chevron-right"/></button>` : html`<div class="cp-k"><i><${Icon} name=${f.icon}/></i><span><b>${f.title}</b>${f.text}</span></div>`}</li>`)}</ul>
        <p class="cp-grow"><b>From golfers who play here</b>As rounds are played here with Fairway Flow, this fills in on its own: how each hole really plays, how long a round takes, and the quietest times to tee off.</p></section>
      ${rows}
      ${now?.groups > 0 && html`<section class="p-out"><h3>Out there right now<small>${now.players} golfers in ${now.groups} ${now.groups === 1 ? 'group' : 'groups'}</small></h3><${People} list=${now.others.map(g => ({ ...g, id: g.key })).sort((a, b) => a.hole - b.hole).slice(0, 5)} pick=${() => {}}/></section>`}
      <section class="cp-info"><h3>Info</h3><ul>
        <li><button onClick=${() => setDir(true)}><small>Address</small><span>${street || map.region}</span></button></li>
        ${info.phone && html`<li><a href=${`tel:${info.phone.replace(/[^\d+]/g, '')}`}><small>Phone</small><span>${info.phone.replace(/^\+1[\s-]?/, '')}</span></a></li>`}
        ${info.web && html`<li><a href=${info.web} target="_blank" rel="noopener"><small>Website</small><span>${site}</span></a></li>`}
        ${info.hours && html`<li><div><small>Hours</small><span>${hoursSaid(info.hours).map((l, i) => html`<span key=${i} class="cp-hr">${l}</span>`)}</span></div></li>`}
      </ul><p class="cp-src">${!info.phone || !info.web ? 'Phone and website show when the course lists them. ' : ''}Something missing or wrong? <a href=${`mailto:hello@playfairwayflow.com?subject=${encodeURIComponent(`Course info: ${map.name}`)}`}>Tell us</a> and we’ll fix it for everyone.</p></section></div>
    ${panels}
    ${dir && html`<${Sheet} title="Directions" onClose=${() => setDir(false)}><div class="dir">
      <p class="dir-to"><b>${map.name}</b>${street || map.region || ''}</p>
      <a class="dir-app" href=${ways.apple} target="_blank" rel="noopener" onClick=${() => setDir(false)}><${Icon} name="map-pin"/><span><b>Apple Maps</b>Opens the Maps app on iPhone</span><${Icon} name="arrow-up-right"/></a>
      <a class="dir-app" href=${ways.google} target="_blank" rel="noopener" onClick=${() => setDir(false)}><${Icon} name="route"/><span><b>Google Maps</b>Opens Google Maps, or the website</span><${Icon} name="arrow-up-right"/></a>
      ${!street && html`<p class="hint">We don’t have this course’s street address yet, so this points at the course itself.</p>`}</div></${Sheet}>`}</div>`;
}
