// A course before you play it. One quiet page, and three things that open: walk the holes, the scorecard, and how you have done here.
import { html, useState, useMemo, useEffect } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { saved, useBack, Sheet, duration } from './ui.mjs';
import { GolfMap, lengthOf, cupOf, pinAt } from './map.mjs';
import { Tees, shapeOf } from './card.mjs';
import { beside } from '../shared/walk.mjs';
import { teeSpots } from '../shared/teebox.mjs';
import { heightAt } from '../shared/ground.mjs';
import { People } from './badge.mjs';
import * as R from './round.mjs';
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

function Scorecard({ map, T, setT, onClose, onHole }) {
  useEffect(() => { document.querySelector('.fx-chips [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, []);
  const hs = map.holes, halves = hs.length > 9 ? [hs.slice(0, 9), hs.slice(9)] : [hs], box = (name, list) => html`<p><span>${name}</span><b>${far(sum(list.map(h => T.yards[h.hole - 1]))).toLocaleString('en-US')}</b><span>Par ${sum(list.map(h => h.par))}</span></p>`;
  return html`<${Over} title="Scorecard" onClose=${onClose}><div class="fx-chips" role="group" aria-label="Tees">${map.tees.map(x => html`<button key=${x.name} aria-pressed=${x.name === T.name} onClick=${e => { setT(x.name); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }}>${x.name}</button>`)}</div>
    <div class=${`fx-two ${halves.length < 2 ? 'one' : ''}`}>${halves.map((l, i) => html`<ol key=${i}>${l.map(h => html`<li key=${h.hole}><button onClick=${() => onHole(h.hole)} aria-label=${`Hole ${h.hole}, ${far(T.yards[h.hole - 1])} ${word()}, par ${h.par}`}><i>${h.hole}</i><span><b>${far(T.yards[h.hole - 1])}</b>${h.hcp ? html`<small>Hcp ${h.hcp}</small>` : ''}</span><strong>Par ${h.par}</strong></button></li>`)}</ol>`)}</div>
    <div class="fx-total">${halves.length > 1 && html`${box('Front 9', halves[0])}${box('Back 9', halves[1])}`}${box(`All ${hs.length}`, hs)}</div></${Over}>`;
}

function History({ map, past, full, memory, onClose, onHole }) {
  const [open, set] = useState(null), shown = full.length ? full : past, best = Math.min(...shown.map(x => x.strokes)), avg = sum(shown.map(x => x.strokes)) / shown.length, line = [...full].slice(0, 8).reverse(), lo = Math.min(...line.map(x => x.strokes)), hi = Math.max(...line.map(x => x.strokes)), pts = line.map((x, i) => [line.length > 1 ? 22 + (i * 302) / (line.length - 1) : 173, 92 - ((x.strokes - lo) / (hi - lo || 1)) * 60, x.strokes]);
  const rows = map.holes.map(h => { const l = past.map(x => x.line?.find(q => q[0] === h.hole)?.[2]).filter(Boolean); return { h: h.hole, over: l.length ? sum(l) / l.length - h.par : null }; }), known = rows.filter(x => x.over !== null), worst = [...known].sort((a, b) => b.over - a.over)[0], good = [...known].sort((a, b) => a.over - b.over)[0], w = 346 / rows.length, tall = Math.max(1.5, ...known.map(x => x.over));
  return html`<${Over} title=${memory ? 'Your history (sample)' : 'Your history here'} onClose=${onClose}><div class="fx-figs"><p><span>Best</span><b>${best}</b></p><p><span>Average</span><b>${one(avg)}</b></p><p><span>Rounds</span><b>${past.length}</b></p></div>
    ${pts.length > 1 && html`<svg class="fx-line" viewBox="0 0 346 124" role="img" aria-label=${`Your scores, oldest first: ${line.map(x => x.strokes).join(', ')}`}><polyline points=${pts.map(p => `${p[0]},${p[1]}`).join(' ')}/>${pts.map(([x, y, v], i) => html`<g key=${i}><circle cx=${x} cy=${y} r="7"/><text x=${x} y=${y - 15}>${v}</text></g>`)}<text class="d" x="0" y="121">${day(line[0].when)}</text><text class="d e" x="346" y="121">${day(line.at(-1).when)}</text></svg>`}
    ${known.length > 8 && html`<section><h3>Hole by hole</h3><p class="why">Shots over par, on average. Hole ${worst.h} costs you the most. Hole ${good.h} is your best.</p><svg class="fx-bars" viewBox="0 0 346 76" role="img" aria-label=${rows.map(x => `Hole ${x.h}, ${x.over === null ? 'not played' : `${one(x.over)} over`}`).join('. ')}>${rows.map((x, i) => { const v = x.over ?? 0, hh = v < 0 ? Math.min(9, 3 - v * 6) : Math.max(3, (Math.min(tall, v) / tall) * 48); return html`<g key=${x.h} onClick=${() => onHole(x.h)}><rect class="hit" x=${i * w} y="0" width=${w} height="76"/><rect x=${i * w + 2.5} width=${w - 5} y=${v < 0 ? 52 : 52 - hh} height=${hh} rx="3" class=${v >= 1.3 ? 'bad' : v <= 0.5 ? 'good' : ''}/>${(rows.length < 10 || x.h === 1 || x.h === rows.length || x.h === worst.h || x.h === good.h) && html`<text x=${i * w + w / 2} y="72">${x.h}</text>`}</g>`; })}</svg></section>`}
    <section><h3>Rounds</h3><ul class="fx-rounds">${past.slice(0, 30).map(x => html`<li key=${x.id}><button aria-expanded=${open === x.id} onClick=${() => set(open === x.id ? null : x.id)}><span>${day(x.when, true)}${x.holes < map.holes.length ? html`<small>${x.holes} holes</small>` : ''}</span><b>${x.strokes}</b><em>${R.toPar(x.strokes - x.par)}</em></button>${open === x.id && html`<div>${x.line && html`<ol class="fx-mini">${x.line.filter(q => q[2]).map(([h, p, s]) => html`<li key=${h}><small>${h}</small><i class=${shapeOf(s, p)}>${s}</i></li>`)}</ol>`}<p>${[x.minutes && `${duration(x.minutes)}`, x.puttHoles > 0 && `${x.putts} putts`, x.fairways && `${x.fairways[0]} of ${x.fairways[1]} fairways`, x.greens && `${x.greens[0]} of ${x.greens[1]} greens`].filter(Boolean).join(', ')}</p></div>`}</li>`)}</ul></section></${Over}>`;
}

// Walk the holes, the scorecard and your history: three rows, and the pages they open. The course page and the Clubhouse share them.
export function useCourse({ map, tee, r, grid, photo = true, setLook, setOpen, memory, redraw, fixed, like }) {
  const [pick, set] = useState(tee.name), [at, setAt] = useState(1), [show, open] = useState(null), T = map.tees.find(x => x.name === pick) || tee, past = useMemo(() => (memory ? R.sampleRounds(map).slice(0, 4) : R.pastRounds().filter(x => x.course === map.id)), [map.id, r?.done]), full = past.filter(x => x.holes === map.holes.length), best = full.length ? Math.min(...full.map(x => x.strokes)) : null;
  const choose = name => { set(name); if (!memory) saved.set('ff-tee', name); redraw?.(n => n + 1); }, close = () => open(null), walk = h => { setAt(h); open('walk'); }; useBack(!memory && !!show, close);
  const row = (k, pic, label, sub, off) => html`<li><button disabled=${off} onClick=${() => open(k)}><i><${Icon} name=${pic}/></i><span><b>${label}</b>${sub}</span>${off ? '' : html`<${Icon} name="chevron-right"/>`}</button></li>`;
  return { T, open, walk,
    rows: html`<ul class="fx-open">${row('walk', 'map', 'Walk the holes', 'See each one from any tee')}${row('card', 'clipboard-list', 'Scorecard', `All ${map.holes.length}, from every tee`)}${row('past', 'chart-column', 'Your history', past.length ? `${past.length} round${past.length === 1 ? '' : 's'} here${best ? `, best ${best}` : ''}` : 'Fills in after your first round here', !past.length)}</ul>`,
    panels: html`${show === 'walk' && html`<${Walk} map=${map} T=${T} setT=${choose} at=${at} setAt=${setAt} onClose=${close} photo=${photo} grid=${grid} past=${past} fixed=${fixed} like=${like} onGreen=${() => { setLook(at); setOpen({ is: 'green' }); }} onWrong=${() => setOpen({ is: 'wrong', hole: at })}/>`}
      ${show === 'card' && html`<${Scorecard} map=${map} T=${T} setT=${choose} onClose=${close} onHole=${walk}/>`}
      ${show === 'past' && past.length > 0 && html`<${History} map=${map} past=${past} full=${full} memory=${memory} onClose=${close} onHole=${walk}/>`}
      ${show === 'tees' && html`<${Sheet} title="Pick your tees" onClose=${close}><${Tees} map=${map} value=${T.name} onPick=${n => { choose(n); close(); }}/></${Sheet}>`}` };
}

export function Course(p) {
  const { outNow, map, photo = true, setOpen, onHome, memory } = p, { T, open, walk, rows, panels } = useCourse(p), par = sum(map.holes.map(h => h.par));
  // Who is out, looked up again every half minute while this page is open.
  const [now, setNow] = useState(null); useEffect(() => { if (!outNow) return; let on = true; const ask = () => outNow(map.id).then(x => on && setNow(x)).catch(() => {}); ask(); const t = setInterval(ask, 30_000); return () => { on = false; clearInterval(t); }; }, [map.id, !!outNow]);
  return html`<div class="fx fx-course"><header class="fx-map"><${GolfMap} credit=${false} photo=${photo} map=${map} touch=${false} actors=${now?.groups ? () => now.others.map(g => ({ id: g.key, hole: g.hole, at: beside(map.holes[g.hole - 1].path, lengthOf(map.holes[g.hole - 1].path) * g.frac, g.side), kind: 'other', badge: g.badge || null, size: g.size, live: g.fresh })) : undefined} onHole=${walk} pad=${{ top: 30, bottom: 44, left: 18, right: 18 }}/>${onHome && !memory && html`<div class="fx-top"><button aria-label="Other courses" onClick=${onHome}><${Icon} name="chevron-left"/></button></div>`}</header>
    <div class="fx-sheet"><div><h2>${map.name}</h2><p class="why">${map.region}</p></div>
      <button class="fx-tee" onClick=${() => open('tees')}><span><b>${far(sum(T.yards)).toLocaleString('en-US')} ${word()}, par ${par}</b>From the ${T.name} tees</span><em>Change<${Icon} name="chevron-down"/></em></button>
      <button class="main" onClick=${() => setOpen({ is: 'setup' })}>Play here</button>
      ${rows}
      ${now?.groups > 0 && html`<section class="p-out"><h3>Out there right now<small>${now.players} golfers in ${now.groups} ${now.groups === 1 ? 'group' : 'groups'}</small></h3><${People} list=${now.others.map(g => ({ ...g, id: g.key })).sort((a, b) => a.hole - b.hole).slice(0, 5)} pick=${() => {}}/></section>`}</div>
    ${panels}</div>`;
}
