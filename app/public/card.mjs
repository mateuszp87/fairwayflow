// Scoring: the sheet that opens after a hole, the card, the numbers behind it, and the tees from the course's scorecard.
import { GolfMap } from './map.mjs';
import { html, useState, useRef, useEffect } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { Sheet, duration, saved } from './ui.mjs';
import { lengthOf } from './map.mjs';
import * as R from './round.mjs';

const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
const sum = a => a.reduce((x, y) => x + y, 0), tick = () => { try { navigator.vibrate?.(8); } catch { /* not on this phone */ } };
const PAINT = { black: '#191d1b', blue: '#2465c7', white: '#ffffff', gold: '#d9a520', yellow: '#f2c82e', red: '#cf3b2e', green: '#2f8a4e', silver: '#b9c0c2', grey: '#8d9698', gray: '#8d9698', orange: '#e57a22', purple: '#6d4bb0', burgundy: '#7c2238', maroon: '#7c2238', bronze: '#a8672f', copper: '#b4683a', brown: '#7a5234', teal: '#1f8c8c', cardinal: '#9b1b30', pink: '#e584a5', tan: '#c9ad82', navy: '#1c2f57' };
export const paintOf = t => { const words = `${t?.color || ''} ${t?.name || ''}`.toLowerCase().split(/[^a-z]+/), hit = words.filter(w => PAINT[w]).map(w => PAINT[w]); return hit.length ? [...new Set(hit)].slice(0, 2) : null; };
// A tee marker in its real colour. Two colours for a combined tee.
export const Marker = ({ tee }) => { const c = paintOf(tee); return html`<i class="tm" aria-hidden="true" style=${c ? `background:${c.length > 1 ? `linear-gradient(90deg,${c[0]} 50%,${c[1]} 50%)` : c[0]}` : ''}></i>`; };
export const shapeOf = (n, par) => { const d = n - par; return d <= -2 ? 'sc eagle' : d === -1 ? 'sc birdie' : d === 1 ? 'sc bogey' : d > 1 ? 'sc double' : 'sc'; };

// ---------- After a hole ----------
const SHORT = { '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double', 3: 'Triple' };
// The usual scores in a row you can slide, and a plus that keeps going for as long as the hole did.
function Strip({ label, first, last, value, onPick, face, under, cls = '' }) {
  const top = Math.max(last, value ?? 0), tiles = [...Array(top - first + 1)].map((_, i) => first + i), row = useRef();
  useEffect(() => { const el = row.current?.querySelector('[aria-pressed=true]'); if (!el) return; const box = row.current, x = el.offsetLeft - box.offsetLeft, w = el.offsetWidth; if (x < box.scrollLeft || x + w > box.scrollLeft + box.clientWidth) box.scrollTo({ left: x - box.clientWidth / 2 + w / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [value]);
  return html`<div class=${`s-tiles ${cls}`} role="group" aria-label=${label}><div class="s-row" ref=${row}>${tiles.map(n => html`<button key=${n} type="button" aria-pressed=${value === n} aria-label=${under ? `${n}, ${n === 1 ? 'Hole in one' : under(n)[0]}` : `${n}`} onClick=${() => { tick(); onPick(n); }}>${face ? face(n) : html`<b>${n}</b>`}${under && cls !== 'small' ? html`<span>${under(n)[1]}</span>` : ''}</button>`)}</div><button class="s-plus" type="button" aria-label=${`${label}, one more`} onClick=${() => { tick(); onPick(value === null || value === undefined ? last + 1 : value + 1); }}><${Icon} name="plus"/></button></div>`;
}
const Pick = ({ name, par, value, onPick, small }) => html`<${Strip} cls=${small ? 'small' : ''} label=${`Score for ${name}`} first=${Math.max(1, par - 2)} last=${Math.max(1, par - 2) + 5} value=${value ?? null} onPick=${onPick} face=${n => html`<b class=${shapeOf(n, par)}>${n}</b>`} under=${n => [R.nameOf(n, par), n === 1 ? 'Ace' : SHORT[n - par] || `+${n - par}`]}/>`;
// Where the ball went, on a little picture of the fairway or the green. The middle is a hit.
function Where({ map, hole, kind, title, value, set, note }) {
  const spots = kind === 'tee' ? [['left', 'Left'], ['hit', 'Hit'], ['right', 'Right'], ['short', 'Short']] : [['long', 'Long'], ['left', 'Left'], ['hit', 'Hit'], ['right', 'Right'], ['short', 'Short']];
  return html`<fieldset class="s-where w-${kind}"><legend>${title}</legend><div><${GolfMap} map=${map} hole=${hole} touch=${false} close=${kind === 'tee' ? 'fairway' : 'green'} pad=${{ top: 0, bottom: 0, left: 0, right: 0 }}/>${spots.map(([k, label]) => html`<button key=${k} type="button" class=${k} aria-pressed=${value === k} onClick=${() => { tick(); set(value === k ? null : k); }}>${k === 'hit' ? html`<${Icon} name=${kind === 'tee' ? 'check' : 'flag'}/>` : ''}<span>${label}</span></button>`)}</div><p>${note}</p></fieldset>`;
}
const Count = ({ label, pic, value, set }) => html`<div class="s-count ${value ? 'on' : ''}"><p><${Icon} name=${pic}/>${label}</p><output aria-live="polite">${value || 0}</output><div><button type="button" aria-label=${`One less: ${label}`} disabled=${!value} onClick=${() => { tick(); set(value - 1 || null); }}><${Icon} name="minus"/></button><button type="button" aria-label=${`One more: ${label}`} onClick=${() => { tick(); set((value || 0) + 1); }}><${Icon} name="plus"/></button></div></div>`;

export function Score({ map, hole, r, yards, pre = null, last, next, go, here, onJump, onClose, onSave, onSkip, onClear }) {
  const H = map.holes[hole - 1], par = H.par, was = r.scores[hole], [s, put] = useState(() => { const base = was || { strokes: r.players.map(() => null) }; if (!pre) return base; const { lies, strokes, ...rest } = pre; return { ...base, ...rest, strokes: r.players.map((_, i) => (i ? base.strokes[i] ?? null : strokes)) }; }), set = x => put(o => ({ ...o, ...x })), [more, setMore] = useState(saved.get('ff-more') !== 'no'), box = useRef();
  const n = s.strokes[0], one = n === 1, gir = R.girOf(s, par), used = (s.putts || 0) + (s.chips || 0) + (s.sand || 0) + (s.pen || 0), off = n && used > (one ? 0 : n - 1);
  const onIn = v => (v ? Math.max(0, v - (par - 2)) : null), green = v => set(v === 'hit' && n && (s.putts == null || s._auto) ? { green: v, putts: onIn(n), _auto: true } : v !== 'hit' && s._auto ? { green: v, putts: null, _auto: false } : { green: v });
  const extra = i => { const g = R.given(map, r, i, hole); return g ? html`<small>${g > 0 ? `gets ${g}` : `gives ${-g}`}</small>` : ''; };
  // Once everyone has a score, move down to the extras. Never before, or it would jump past your friends.
  const pick = (i, v) => { const now = r.players.map((_, j) => (j === i ? v : s.strokes[j] ?? null)), done = now.every(Boolean) && !s.strokes.every(Boolean); set({ strokes: now, ...(i === 0 && s._auto && s.green === 'hit' ? { putts: onIn(v) } : {}) }); if (done && more) setTimeout(() => { const el = box.current, page = el?.closest('.sheet-in'); if (page) page.scrollTo({ top: Math.max(0, el.offsetTop - page.clientHeight * 0.3), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, 60); };
  const full = () => { const { _auto, ...k } = s; return { ...k, ...(one ? { putts: 0, green: 'hit' } : {}) }; }, save = () => { tick(); onSave(full()); };
  return html`<${Sheet} title=${`Hole ${hole}`} onClose=${onClose}><div class="a-score">
    <p class="s-hole"><span>Par <b>${par}</b></span>${yards ? html`<span><b>${yards}</b> yards</span>` : ''}</p>${pre && html`<p class="s-hint">Added up from the shots you tracked. Change anything that is off.</p>`}
    ${(r.players.length > 1 || R.given(map, r, 0, hole) !== 0) && html`<p class="s-name">${r.players[0]}${extra(0)}</p>`}<${Pick} name=${r.players[0]} par=${par} value=${n} onPick=${v => pick(0, v)}/>
    ${r.players.slice(1).map((name, i) => html`<div class="s-mate" key=${i}><p class="s-name">${name}${extra(i + 1)}</p><${Pick} small name=${name} par=${par} value=${s.strokes[i + 1]} onPick=${v => pick(i + 1, v)}/></div>`)}
    ${n && !one ? html`<div class="s-more" ref=${box}><header><h3>How did you play it?</h3><button type="button" class="plain" aria-expanded=${more} onClick=${() => { setMore(!more); saved.set('ff-more', more ? 'no' : null); }}>${more ? 'Just the score' : 'Add details'}</button></header>
      ${more && html`<fieldset><legend>Putts</legend><${Strip} cls="putts" label="Putts" first=${0} last=${5} value=${s.putts ?? null} onPick=${v => set({ putts: s.putts === v ? null : v, _auto: false })}/>${s._auto && html`<p class="s-auto">Worked out from your score and the green in regulation. Tap to change.</p>`}</fieldset>
      <div class="s-pair ${par > 3 ? '' : 'one'}">${par > 3 && html`<${Where} map=${map} hole=${hole} kind="tee" title="Fairway" value=${s.fairway} set=${v => set({ fairway: v })} note=${s.fairway ? (s.fairway === 'hit' ? 'In the short grass' : `Missed ${s.fairway}`) : 'Where did the tee shot go?'}/>`}
        <${Where} map=${map} hole=${hole} kind="green" title="Green" value=${s.green || (gir ? 'hit' : null)} set=${green} note=${gir === true ? 'On in regulation' : s.green ? `Missed ${s.green}` : gir === false ? 'Missed. Which way?' : `On in ${par - 2} is a hit`}/></div>
      <fieldset><legend>Around the green</legend><div class="s-counts"><${Count} label="Chips" pic="chip" value=${s.chips} set=${v => set({ chips: v })}/><${Count} label="Sand shots" pic="sand" value=${s.sand} set=${v => set({ sand: v })}/><${Count} label="Penalties" pic="penalty" value=${s.pen} set=${v => set({ pen: v })}/></div></fieldset>
      ${off && html`<p class="s-off" role="status">That adds up to more than ${n}. Check the putts and chips.</p>`}`}</div>` : ''}
    <div class="s-save"><button class="main a-big" disabled=${!n} onClick=${save}>${!n ? 'Pick your score' : !go ? (onJump ? `Save, stay on hole ${here}` : 'Save') : last ? 'Save and finish the round' : `Save and go to hole ${next}`}</button>
      ${onJump && html`<button class="quiet a-big" disabled=${!n} onClick=${() => onJump(full())}>Save, I finished hole ${hole}</button>`}${onSkip && html`<button class="plain a-mid" onClick=${onSkip}>${last ? 'Finish without a score' : 'Skip the score, just move on'}</button>`}${onClear && html`<button class="plain a-mid" onClick=${onClear}>Clear this hole</button>`}</div></div></${Sheet}>`;
}

// ---------- The card ----------
const WAY = { left: ['←', 'left'], right: ['→', 'right'], short: ['↓', 'short'], long: ['↑', 'long'] };
export const Hit = ({ v }) => (v === 'hit' ? html`<i class="c-hit" role="img" aria-label="Hit"></i>` : WAY[v] ? html`<i class="c-miss" role="img" aria-label=${`Missed ${WAY[v][1]}`}>${WAY[v][0]}</i>` : v === 'miss' ? html`<i class="c-miss" role="img" aria-label="Missed">✕</i>` : '');

export function CardTable({ map, r, holes, tee, label, onHole, at = null }) {
  const any = k => holes.some(h => r.scores[h]?.[k] !== undefined && r.scores[h]?.[k] !== null), cell = (h, inside, cls = '') => html`<td key=${h} class=${`${cls} ${h === at ? 'at' : ''}`} onClick=${() => onHole?.(h)}>${inside}</td>`, you = h => r.scores[h], greens = holes.some(h => R.girOf(you(h), R.parOf(map, h)) !== null);
  return html`<div class="cardwrap"><table class="a-card"><thead><tr><th scope="row">Hole</th>${holes.map(h => html`<th key=${h} scope="col" class=${h === at ? 'at' : ''}><button aria-label=${`Score for hole ${h}`} onClick=${() => onHole?.(h)}>${h}</button></th>`)}<th>${label}</th></tr></thead><tbody>
    ${tee && html`<tr class="yds"><th scope="row"><${Marker} tee=${tee}/><span>${tee.name}</span></th>${holes.map(h => cell(h, R.show(tee.yards[h - 1] / 1.09361)))}<td>${R.show(sum(holes.map(h => tee.yards[h - 1])) / 1.09361).toLocaleString('en-US')}</td></tr>`}
    ${map.holes.every(h => h.hcp) && html`<tr class="soft"><th scope="row">Hcp</th>${holes.map(h => cell(h, map.holes[h - 1].hcp))}<td></td></tr>`}
    <tr class="par"><th scope="row">Par</th>${holes.map(h => cell(h, R.parOf(map, h)))}<td>${sum(holes.map(h => R.parOf(map, h)))}</td></tr>
    ${r.players.map((p, i) => html`<tr key=${i} class="pl"><th scope="row">${p}</th>${holes.map(h => { const n = you(h)?.strokes?.[i]; return cell(h, n ? html`<i class=${shapeOf(n, R.parOf(map, h))}>${n}</i>` : html`<u aria-label="No score"></u>`); })}<td><b>${R.totals(map, r, i, holes).strokes || ''}</b></td></tr>`)}
    ${any('putts') && html`<tr class="soft"><th scope="row">Putts</th>${holes.map(h => cell(h, you(h)?.putts ?? ''))}<td>${sum(holes.map(h => you(h)?.putts || 0))}</td></tr>`}
    ${any('fairway') && html`<tr class="soft"><th scope="row">Fairway</th>${holes.map(h => cell(h, html`<${Hit} v=${R.parOf(map, h) > 3 ? you(h)?.fairway : null}/>`))}<td>${holes.filter(h => you(h)?.fairway === 'hit' && R.parOf(map, h) > 3).length}</td></tr>`}
    ${greens && html`<tr class="soft"><th scope="row">Green</th>${holes.map(h => { const g = R.girOf(you(h), R.parOf(map, h)); return cell(h, html`<${Hit} v=${g === null ? null : g ? 'hit' : you(h).green || 'miss'}/>`); })}<td>${holes.filter(h => R.girOf(you(h), R.parOf(map, h))).length}</td></tr>`}</tbody></table></div>`;
}

const Split = ({ parts }) => { const all = sum(parts.map(p => p[1])) || 1; return html`<div class="split">${parts.filter(p => p[1]).map(([label, n, cls]) => html`<div key=${label} class=${cls || ''} style=${`flex:${n / all}`}><b>${n}</b><span>${label}</span></div>`)}</div>`; };
export function Stats({ map, r }) {
  const s = R.stats(map, r); if (!s.holes) return html`<p class="why">Save a score and your numbers build up here.</p>`;
  const of = ([a, b]) => html`<strong>${a}</strong> of ${b}`, pct = ([a, b]) => `${Math.round((a / b) * 100)}%`, g = s.greenMiss, quiet = !s.puttHoles && !s.fairways && !s.greens;
  return html`<div class="stats">
    <section><h3>Your scores</h3><${Split} parts=${[['Eagle', s.spread.eagle, 'under'], ['Birdie', s.spread.birdie, 'under'], ['Par', s.spread.par, 'level'], ['Bogey', s.spread.bogey], ['Double+', s.spread.double, 'far']]}/></section>
    ${s.fairways && html`<section><h3>Fairways<em>${pct(s.fairways)}</em></h3><div class="lane" role="img" aria-label=${`${s.fairMiss.left} missed left, ${s.fairways[0]} hit, ${s.fairMiss.right} missed right`}><p><b>${s.fairMiss.left}</b>Left</p><p class="mid"><b>${s.fairways[0]}</b>Hit</p><p><b>${s.fairMiss.right}</b>Right</p></div>${s.fairMiss.short > 0 && html`<p class="why">${s.fairMiss.short} came up short.</p>`}</section>`}
    ${s.greens && html`<section><h3>Greens<em>${pct(s.greens)}</em></h3><div class="dial" role="img" aria-label=${`${s.greens[0]} of ${s.greens[1]} hit. Missed ${g.long} long, ${g.short} short, ${g.left} left, ${g.right} right`}><p class="long">${g.long}<span>Long</span></p><p class="left">${g.left}<span>Left</span></p><p class="hit"><b>${s.greens[0]}</b><span>of ${s.greens[1]}</span></p><p class="right">${g.right}<span>Right</span></p><p class="short">${g.short}<span>Short</span></p></div></section>`}
    ${s.puttHoles > 0 && html`<section><h3>Putting<em>${(s.putts / s.puttHoles).toFixed(1)} a hole</em></h3><ul class="nums"><li><strong>${s.putts}</strong>Putts</li><li><strong>${s.onePutts}</strong>One-putts</li><li><strong>${s.threePutts}</strong>Three or more</li></ul></section>`}
    ${(s.saves || s.sandSaves || s.chips > 0 || s.pen > 0) && html`<section><h3>Around the green</h3><ul class="nums">${s.saves && html`<li><span>${of(s.saves)}</span>Saved par</li>`}${s.sandSaves && html`<li><span>${of(s.sandSaves)}</span>Sand saves</li>`}${s.chips > 0 && html`<li><strong>${s.chips}</strong>Chips</li>`}${s.pen > 0 && html`<li><strong>${s.pen}</strong>Penalties</li>`}</ul></section>`}
    <section><h3>Average by par</h3><ul class="nums">${[3, 4, 5].filter(p => s.byPar[p]).map(p => html`<li key=${p}><strong>${s.byPar[p].toFixed(1)}</strong>Par ${p}s</li>`)}</ul></section>
    ${quiet && html`<p class="why">Add putts, fairways and greens after a hole to see where the shots go.</p>`}</div>`;
}

// ---------- Tees ----------
export function Tees({ map, value, onPick, onEdit }) {
  const [, again] = useState(0), both = map.tees.some(t => t.men && t.women), women = saved.get('ff-rate') === 'women';
  const about = map.tees.some(t => t.about), fit = R.fitTee(map), most = Math.max(...map.tees.map(t => sum(t.yards)));
  return html`<fieldset class="t-list"><legend>Your tees</legend><div>${map.tees.map(x => { const rate = R.rateOf(x); return html`<button key=${x.name} type="button" aria-pressed=${value === x.name} onClick=${() => onPick(x.name)}><${Marker} tee=${x}/><span><b>${x.name}${x.name === fit ? html`<em>Suits your driver</em>` : ''}</b>${rate ? html`<small>Rating ${rate[0].toFixed(1)}, slope ${rate[1]}</small>` : ''}</span><strong>${sum(x.yards).toLocaleString('en-US')}<small>yards</small></strong><i class="t-len" style=${`width:${(sum(x.yards) / most) * 100}%`}></i></button>`; })}</div>
    ${both && html`<button type="button" class="plain t-rate" onClick=${() => { saved.set('ff-rate', women ? null : 'women'); again(n => n + 1); }}>${women ? 'Showing women’s ratings. Use men’s' : 'Showing men’s ratings. Use women’s'}</button>`}
    <p class="t-from">${map.card ? (map.card.by === 'you' ? 'From the scorecard you typed in.' : `From the course scorecard, checked against the holes on the map.${about ? ' Some hole yards are worked out from the total.' : ''}`) : 'We do not have this course’s card yet, so these are measured from the map.'}${onEdit && html`<button type="button" class="plain" onClick=${onEdit}>${map.card ? 'Something wrong? Fix it' : 'Have the scorecard? Type it in'}</button>`}</p></fieldset>`;
}
// For a course whose card nobody has shared yet, or one that has changed: copy it from the paper card in a couple of minutes.
export function TypeCard({ map, tee, onClose, onSave }) {
  const from = map.tees.find(t => t.name === tee) || map.tees[0], [name, setName] = useState(map.card ? from.name : ''), [rows, setRows] = useState(() => map.holes.map((h, i) => ({ par: h.par, yards: map.card ? String(from.yards[i]) : '', hcp: h.hcp ? String(h.hcp) : '' }))), [bad, setBad] = useState(''), form = useRef();
  const change = (i, k, v) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: v } : x))), move = (e, i) => { const v = e.target.value.replace(/\D/g, '').slice(0, 3); change(i, 'yards', v); if (v.length === 3) form.current.querySelector(`[data-y="${i + 1}"]`)?.focus(); }, guess = map.holes.map(h => Math.round(lengthOf(h.path) * 1.09361));
  const save = e => { e.preventDefault(); const yards = rows.map(x => +x.yards), miss = yards.findIndex(y => !(y >= 40 && y <= 800)); if (miss >= 0) { setBad(`Check the yards for hole ${miss + 1}.`); form.current.querySelector(`[data-y="${miss}"]`)?.focus(); return; } const label = name.trim().slice(0, 18) || 'My tees', hcp = rows.map(x => +x.hcp), fair = new Set(hcp).size === rows.length && hcp.every(x => x >= 1 && x <= 18), mine = { name: label, yards }, others = map.card ? map.tees.filter(t => t.name !== label && t.name !== (map.card ? from.name : '')) : [];
    onSave({ tees: [...others, mine].sort((a, b) => sum(b.yards) - sum(a.yards)), holes: rows.map((x, i) => ({ par: x.par, ...(fair ? { hcp: hcp[i] } : {}) })) }, label); };
  return html`<${Sheet} title="Type in the scorecard" onClose=${onClose}><form class="t-type" ref=${form} onSubmit=${save}><p>Copy the row for the tees you play. It jumps to the next hole by itself.</p><label for="tn">Tee name</label><div class="t-name"><${Marker} tee=${{ name }}/><input id="tn" maxlength="18" value=${name} placeholder="Blue, White, Senior" onInput=${e => setName(e.target.value)}/></div>
    <table><thead><tr><th>Hole</th><th>Par</th><th>Yards</th><th>Handicap</th></tr></thead><tbody>${rows.map((x, i) => html`<tr key=${i}><th scope="row">${i + 1}</th><td><button type="button" aria-label=${`Par for hole ${i + 1}, now ${x.par}`} onClick=${() => change(i, 'par', x.par === 5 ? 3 : x.par + 1)}>${x.par}</button></td><td><input data-y=${i} inputmode="numeric" aria-label=${`Yards for hole ${i + 1}`} value=${x.yards} placeholder=${guess[i]} onInput=${e => move(e, i)}/></td><td><input inputmode="numeric" aria-label=${`Handicap for hole ${i + 1}`} value=${x.hcp} onInput=${e => change(i, 'hcp', e.target.value.replace(/\D/g, '').slice(0, 2))}/></td></tr>`)}</tbody></table>
    ${bad && html`<p class="error" role="alert">${bad}</p>`}<button class="main a-big">Use these tees</button></form></${Sheet}>`;
}
