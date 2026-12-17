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

// Shown under the clubs: what the tracked shots say.
export const Learned = ({ clubs, use }) => { const real = R.learned().filter(l => { const c = clubs.find(x => x.name === l.name); return c && Math.abs(c.yards - l.yards) >= 5; }); return real.length ? html`<div class="note"><p><b>Your shots say something else</b>${real.slice(0, 3).map(l => `${l.name} ${l.yards}`).join(', ')}</p><button onClick=${() => use(real)}>Use these</button></div>` : ''; };
