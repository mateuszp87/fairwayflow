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

// The whole paper card: every tee a row with its rating and slope, holes across, then handicap and par. Turned sideways it shows at a glance.
// The whole paper card. Upright, the front nine sits over the back nine so every number fits; turned sideways it is one card.
// One line of ratings per tee, for men or women as the golfer chooses, so every row is the same height.
function Scorecard({ map, T, setT, onClose, onHole }) {
  const [add, setAdd] = useState(null), [who, setWho] = useState(saved.get('ff-rate') === 'women' ? 'women' : 'men'), hs = map.holes, tees = map.tees, par = l => sum(l.map(h => h.par)), yd = (t, l) => sum(l.map(h => t.yards[h.hole - 1]));
  const two = hs.length > 9, front = hs.slice(0, 9), back = hs.slice(9), both = tees.some(t => t.women) && tees.some(t => t.men), other = who === 'men' ? 'women' : 'men';
  const pick = w => { setWho(w); saved.set('ff-rate', w === 'women' ? 'women' : null); };
  const rateOf = t => (t[who] ? html`<span class=${`sc-rt ${t.mine?.[who] ? "mine" : ""}`}>${t[who][0].toFixed(1)}<i>/</i>${t[who][1]}</span>` : t[other] ? html`<span class="sc-rt none">${who === 'men' ? 'Women’s only' : 'Men’s only'}</span>` : html`<button class="sc-add" aria-label=${`Not rated. Add the rating for ${t.name}`} onClick=${e => { e.stopPropagation(); setAdd(t); }}>Add rating</button>`);
  const name = t => String(t.name).replace(/\//g, '/\u200b');
  // One table. cols: a hole, or a total over some holes ([label, holes]), in the order they're printed.
  const Card = ({ cols, label, cls }) => html`<table class=${`sc-card ${cls}`}>${label && html`<caption>${label}</caption>`}<colgroup><col class="c-tee"/>${cols.map((c, k) => html`<col key=${k} class=${c.hole ? '' : 'c-tot'}/>`)}</colgroup>
    <thead><tr><th scope="col">Hole</th>${cols.map((c, k) => (c.hole ? html`<th key=${k} scope="col"><button aria-label=${`Walk hole ${c.hole}`} onClick=${() => onHole(c.hole)}>${c.hole}</button></th>` : html`<th key=${k} class="tot" scope="col">${c[0]}</th>`))}</tr></thead><tbody>
    ${tees.map(t => html`<tr key=${t.name} class=${`tee ${t.name === T.name ? 'on' : ''}`} onClick=${() => setT(t.name)}><th scope="row"><button aria-pressed=${t.name === T.name} onClick=${e => { e.stopPropagation(); setT(t.name); }}><span class="nm"><${Marker} tee=${t}/><span>${name(t)}</span></span></button>${rateOf(t)}</th>${cols.map((c, k) => (c.hole ? html`<td key=${k}>${far(t.yards[c.hole - 1])}</td>` : html`<td key=${k} class="tot">${far(yd(t, c[1]))}</td>`))}</tr>`)}
    ${hs.every(h => h.hcp) && html`<tr class="hcp"><th scope="row">Handicap</th>${cols.map((c, k) => html`<td key=${k} class=${c.hole ? '' : 'tot'}>${c.hole ? c.hcp : ''}</td>`)}</tr>`}
    <tr class="par"><th scope="row">Par</th>${cols.map((c, k) => html`<td key=${k} class=${c.hole ? '' : 'tot'}>${c.hole ? c.par : par(c[1])}</td>`)}</tr></tbody></table>`;
  const from = map.card ? (map.card.by === 'you' ? 'From the scorecard you typed in.' : map.card.by === 'OpenGolfAPI' ? 'From the course scorecard on OpenGolfAPI, checked against the holes on the map.' : 'From the club’s own scorecard.') : map.cardFrom === 'GolfCourseAPI' ? 'Yards, par and stroke index from GolfCourseAPI.' : 'We don’t have this course’s card yet, so yards are measured from the map.';
  return html`<${Over} title="Scorecard" cls="sc-over" onClose=${onClose}>
    <header class="sc-head"><div><b>${map.name}</b><span>Par ${par(hs)}, ${tees.length} tee${tees.length === 1 ? '' : 's'}, ${far(Math.max(...tees.map(t => yd(t, hs)))).toLocaleString('en-US')} ${word()} from the back</span></div>
      ${both && html`<div class="sc-who" role="group" aria-label="Ratings to show">${[['men', 'Men'], ['women', 'Women']].map(([k, l]) => html`<button key=${k} aria-pressed=${who === k} onClick=${() => pick(k)}>${l}</button>`)}</div>`}</header>
    <p class="sc-key">Under each tee: Course Rating <i>/</i> Slope Rating${both ? `, ${who === 'men' ? 'men’s' : 'women’s'}` : ''}. Tap a tee to play it, or a hole to walk it.</p>
    <div class="sc-up">${two ? html`<${Card} cols=${[...front, ['Out', front]]} label="Front nine" cls="half"/><${Card} cols=${[...back, ['In', back], ['Total', hs]]} label="Back nine" cls="half"/>` : html`<${Card} cols=${[...hs, ['Total', hs]]} cls="half"/>`}</div>
    <div class="sc-side"><${Card} cols=${two ? [...front, ['Out', front], ...back, ['In', back], ['Total', hs]] : [...hs, ['Total', hs]]} cls="whole"/></div>
    <p class="sc-from">${from}${tees.some(t => t.from?.card) && map.card ? ' Some hole yards from GolfCourseAPI.' : ''}${tees.some(t => t.from?.men || t.from?.women) && !(map.cardFrom && !map.card) ? ' Ratings from GolfCourseAPI where the card had none.' : tees.some(t => (t.men || t.women) && !t.mine) ? ' Ratings come with the card.' : ''}${tees.some(t => t.mine) ? ' Underlined ratings are ones you typed in.' : ''}</p>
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
