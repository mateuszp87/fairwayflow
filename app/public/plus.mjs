// Plus: the part of the app a golfer would pay for. Everything in it is built. Nobody is charged yet, because there is no way to pay yet, and the page says so.
import { html, useState } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { Sheet } from './ui.mjs';
import * as R from './round.mjs';
const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;

export function Plus({ onClose, onChange }) {
  const [on, set] = useState(R.hasPlus), flip = () => { R.setPlus(!on); set(!on); onChange?.(); };
  return html`<${Sheet} title="Fairway Flow Plus" onClose=${onClose}><p class="x-lead">Yardages, the card, greens, pace and the group ahead are free. Plus is for getting better.</p>
    <ul class="x-list"><li><${Icon} name="target"/><div><b>Smart caddie</b><p>It plays your shot 240 times with your own distances and misses, then picks the club and the line that should cost the least.</p><q>3 wood, at the left side. About 1 in 6 driver shots would find the water.</q></div></li>
      <li><${Icon} name="chart-column"/><div><b>Where your strokes go</b><p>Set the score you want. It splits your rounds into four parts and shows which one is holding you back.</p><q>Shooting 85 means finding 5 strokes. 3 of them are putts.</q></div></li></ul>
    <p class="x-price"><b>Free while we are testing.</b> Later we plan to charge $30 a year. There is no way to pay yet, so nothing can start by itself.</p>
    <button class=${on ? 'quiet a-big' : 'main a-big'} onClick=${flip}>${on ? 'Turn Plus off' : 'Turn on Plus'}</button></${Sheet}>`;
}

// A round in four piles, next to the round they want.
export function Strokes({ list, openPlus, redraw, always }) {
  const [goal, set] = useState(() => R.goalOf(list)), has = always || R.hasPlus(); if (!list.length) return '';
  if (!has) return html`<section class="x-strokes"><h3>Where your strokes go</h3><button class="y-plus" onClick=${openPlus}><span><b>What is between you and your goal score?</b>See which part of your game costs the most</span><em>Plus</em></button></section>`;
  const l = R.lost(list, goal), step = d => { const g = Math.max(65, Math.min(130, goal + d)); set(g); if (!always) R.write('ff-goal', g); redraw?.(); }, top = l ? Math.max(1, ...l.rows.map(r => Math.abs(r.gap))) : 1, worst = l?.rows[0], n = v => (Math.round(v * 10) / 10).toString();
  return html`<section class="x-strokes"><h3>Where your strokes go</h3><div class="x-goal"><p><b>The score you want</b><span>${l ? (l.gap > 0.5 ? `You average ${Math.round(l.score)}, so ${Math.round(l.gap)} to find.` : 'You are already there. Aim lower.') : 'For 18 holes'}</span></p><div><button aria-label="One lower" onClick=${() => step(-1)}><${Icon} name="minus"/></button><output>${goal}</output><button aria-label="One higher" onClick=${() => step(1)}><${Icon} name="plus"/></button></div></div>
    ${l ? html`<ul class="x-bars">${l.rows.map(r => html`<li key=${r.k} class=${r.gap > 0.25 ? 'lose' : 'gain'}><span>${r.name}<small>You ${n(r.you)}, goal ${n(r.want)}</small></span><i><u style=${`width:${Math.max(3, (Math.abs(r.gap) / top) * 100)}%`}></u></i><b>${r.gap > 0 ? '+' : '−'}${n(Math.abs(r.gap))}</b></li>`)}</ul>
      ${worst.gap > 0.25 && html`<p class="x-tip"><b>Start with ${worst.name.toLowerCase()}.</b> ${worst.tip}</p>`}<p class="hint">From ${l.rounds === 1 ? 'your last full card' : `your last ${l.rounds} full cards`}. Usual numbers come from averages published by Shot Scope. Penalties are our estimate.</p>` : html`<p class="why">Save putts, and whether you hit each green, for one whole round. Then this fills in.</p>`}</section>`;
}
