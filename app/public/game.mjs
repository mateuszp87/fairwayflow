// What a golfer gets between rounds and between shots: their game over time, how far they really hit each club, and yardages big enough for bright sun.
import { html, useState, useEffect } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { Sheet, duration, saved } from './ui.mjs';
import * as R from './round.mjs';

const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), word = () => (R.units() === 'metres' ? 'metres' : 'yards');

// ---------- Big numbers ----------
// Black on white, nothing else. It keeps the screen awake while it is open.
export function Glance({ hole, par, middle, front, back, ahead, rough, onClose, onHole }) {
  useEffect(() => { let lock = null, on = true; const ask = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then(l => { if (on) lock = l; else l.release(); }).catch(() => {}); }; ask(); document.addEventListener('visibilitychange', ask); return () => { on = false; document.removeEventListener('visibilitychange', ask); lock?.release().catch(() => {}); }; }, []);
  return html`<div class="glance" role="dialog" aria-modal="true" aria-label=${`Hole ${hole} in big numbers`}><header><button class="round-b" aria-label="Hole before" onClick=${() => onHole(-1)}><${Icon} name="chevron-left"/></button><p><b>Hole ${hole}</b>Par ${par}</p><button class="round-b" aria-label="Next hole" onClick=${() => onHole(1)}><${Icon} name="chevron-right"/></button></header>
    <button class="g-all" onClick=${onClose} aria-label="Back to the map">${back !== null && back !== undefined ? html`<span><i>Back</i>${back}</span>` : ''}<strong>${middle}</strong>${front !== null && front !== undefined ? html`<span><i>Front</i>${front}</span>` : ''}</button>
    <footer>${ahead && html`<p class="g-warn"><${Icon} name="eye"/>Group ahead, about ${ahead} ${word()}. Always look first.</p>`}${rough && html`<p>Your phone is only sure to within ${rough} ${word()}.</p>`}<button class="main a-big" onClick=${onClose}>Back to the map</button></footer></div>`;
}

// ---------- One shot at a time ----------
// Stand where you hit from, walk to the ball, say which club. After three shots with a club the app knows how far it really goes.
export function ShotBar({ shot, far, rough, onStart, onStop, onSave, onClose }) {
  if (!shot) return html`<div class="shotbar"><p><b>Measure this shot</b><span>Press start where you hit from, then walk to your ball.</span></p><div><button class="quiet" onClick=${onClose}>Not now</button><button class="main" onClick=${onStart}>Start here</button></div></div>`;
  if (!shot.done) return html`<div class="shotbar going"><p><strong>${far}</strong><span>${word()} so far${rough ? `, give or take ${rough}` : ''}</span></p><div><button class="quiet" onClick=${onClose}>Cancel</button><button class="main" disabled=${far < 10} onClick=${onStop}>I am at my ball</button></div></div>`;
  const clubs = R.bag().filter(c => c.on).sort((a, b) => Math.abs(a.yards - shot.yards) - Math.abs(b.yards - shot.yards)).slice(0, 6).sort((a, b) => b.yards - a.yards);
  return html`<div class="shotbar done"><p><strong>${far}</strong><span>${word()}. Which club was it?</span></p><ul>${clubs.map(c => html`<li key=${c.name}><button onClick=${() => onSave(c.name)}>${c.name}</button></li>`)}<li><button class="plain" onClick=${() => onSave(null)}>Skip</button></li></ul></div>`;
}

// ---------- My game ----------
function Trend({ list }) {
  const pts = list.slice(0, 10).reverse().map(r => ({ v: (r.strokes - r.par) * (18 / r.holes), r })), top = Math.max(4, ...pts.map(p => p.v)), low = Math.min(0, ...pts.map(p => p.v)), W = 320, H = 120, x = i => (pts.length < 2 ? W / 2 : 16 + (i * (W - 32)) / (pts.length - 1)), y = v => 22 + ((v - low) / (top - low || 1)) * (H - 44), best = pts.reduce((b, p, i) => (p.v < pts[b].v ? i : b), 0);
  return html`<svg class="trend" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${`Your last ${pts.length} rounds against par: ${pts.map(p => R.toPar(Math.round(p.v))).join(', ')}`}><line x1="0" x2=${W} y1=${y(0)} y2=${y(0)}/><polyline points=${pts.map((p, i) => `${x(i)},${y(p.v)}`).join(' ')}/>${pts.map((p, i) => html`<circle key=${i} cx=${x(i)} cy=${y(p.v)} r=${i === pts.length - 1 ? 6 : 4} class=${i === best ? 'best' : ''}/>`)}${[...new Set([0, best, pts.length - 1])].map(i => html`<text key=${i} x=${Math.max(14, Math.min(W - 14, x(i)))} y=${y(pts[i].v) + (y(pts[i].v) > H - 34 ? -11 : 21)}>${R.toPar(Math.round(pts[i].v))}</text>`)}</svg>`;
}
export function Game({ list, short = false, onAll }) {
  const g = R.season(list), idx = R.index(list); if (!list.length) return html`<p class="why">Finish a round and your game starts to show here: your average, where you miss, and how far you hit each club.</p>`;
  const tile = (n, label) => n !== null && html`<li><strong>${n}</strong>${label}</li>`;
  return html`<div class="game"><${Trend} list=${list}/><p class="why">${list.length === 1 ? 'Your first round against par.' : `Your last ${Math.min(10, list.length)} rounds against par. Up is better.`}</p>
    <ul class="nums">${tile(g.average, 'Average for 18')}${tile(g.best, 'Best 18')}${tile(g.putts, 'Putts a round')}${tile(g.fairways === null ? null : `${g.fairways}%`, 'Fairways')}${tile(g.greens === null ? null : `${g.greens}%`, 'Greens')}${tile(idx?.value ?? null, 'Handicap estimate')}</ul>
    ${!short && html`${idx ? html`<p class="hint">The estimate uses your best rounds and the rating of the tees you played. It is not an official handicap.</p>` : html`<p class="hint">Play three rounds of 18 from rated tees to see a handicap estimate.</p>`}${g.miss && html`<p class="tipline"><${Icon} name="crosshair"/><span><b>You miss most ${g.miss.what} ${g.miss.side}.</b>${g.miss.n} of ${g.miss.of} misses.</span></p>`}`}
    ${onAll && html`<button class="quiet" onClick=${onAll}>See my game</button>`}</div>`;
}
export function MyGame({ onClose, onBag }) {
  const [list, set] = useState(R.pastRounds), clubs = R.learned();
  return html`<${Sheet} title="My game" onClose=${onClose}><${Game} list=${list}/>
    ${clubs.length > 0 && html`<section><h3>How far you really hit it</h3><ul class="real">${clubs.map(c => html`<li key=${c.name}><span>${c.name}</span><i style=${`width:${Math.max(8, (c.yards / clubs[0].yards) * 100)}%`}></i><b>${R.units() === 'metres' ? Math.round(c.yards / 1.09361) : c.yards}</b></li>`)}</ul><p class="hint">The middle of your last shots with each club.</p>${onBag && html`<button class="quiet" onClick=${onBag}>Change my clubs</button>`}</section>`}
    ${list.length > 0 && html`<section><h3>Rounds</h3><ul class="a-past">${list.map(r => html`<li key=${r.id}><div><b>${r.name}</b><span>${day(r.when)}, ${r.holes} holes${r.minutes ? `, ${duration(r.minutes)}` : ''}</span></div><p><b>${r.strokes}</b><span>${R.toPar(r.strokes - r.par)}</span></p><button aria-label=${`Delete the round at ${r.name}`} onClick=${() => { R.forget(r.id); set(R.pastRounds()); }}><${Icon} name="trash-2"/></button></li>`)}</ul></section>`}
    ${!globalThis.FF_NATIVE && list.length > 0 && html`<p class="hint">Rounds are kept on this phone only. Add Fairway Flow to your Home Screen so your phone does not clear them.</p>`}</${Sheet}>`;
}
// Shown under the clubs: what the tracked shots say.
export const Learned = ({ clubs, use }) => { const real = R.learned().filter(l => { const c = clubs.find(x => x.name === l.name); return c && Math.abs(c.yards - l.yards) >= 5; }); return real.length ? html`<div class="note"><p><b>Your shots say something else</b>${real.slice(0, 3).map(l => `${l.name} ${l.yards}`).join(', ')}</p><button onClick=${() => use(real)}>Use these</button></div>` : ''; };
