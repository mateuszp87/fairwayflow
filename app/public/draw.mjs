// For a course nobody has mapped yet: mark each tee and green on the photo, and the app can measure from them.
import { html, useState, useRef } from './vendor/preact.js';
import { GolfMap } from './map.mjs';
import { Icon } from './golfer.mjs';
import { blank, finish } from './draw-maths.mjs';
import { lengthOf, YARDS } from '../shared/osm.mjs';
import * as R from './round.mjs';

const parFor = yards => (yards < 245 ? 3 : yards < 475 ? 4 : 5);
export function Draw({ c, elements, onDone, onBack }) {
  const key = `ff-draft-${c.id}`, map = useRef(null), [started, setStarted] = useState(false), [tee, setTee] = useState(null), [bend, setBend] = useState(false), [, redraw] = useState(0);
  if (!map.current) { map.current = blank(c); map.current.holes = R.read(key, []); }
  const holes = map.current.holes, last = holes.at(-1), n = holes.length + 1, full = holes.length >= 18, keep = () => { R.write(key, holes); redraw(x => x + 1); };
  const tap = p => {
    const at = p.map(v => Math.round(v * 10) / 10); if (!started) return;
    if (bend && last) { last.path = [last.path[0], at, last.path.at(-1)]; if (!last.set) last.par = parFor(lengthOf(last.path) * YARDS); setBend(false); return keep(); }
    if (full) return; if (!tee) return setTee(at); if (Math.hypot(at[0] - tee[0], at[1] - tee[1]) < 35) return setTee(at); // too close to be a green, so they are moving the tee
    holes.push({ hole: n, path: [tee, at], par: parFor(lengthOf([tee, at]) * YARDS) }); setTee(null); keep();
  };
  const undo = () => { if (bend) return setBend(false); if (tee) return setTee(null); const h = holes.pop(); setTee(h ? h.path[0] : null); keep(); };
  const done = () => { const m = finish(c, map.current, holes.slice(0, full ? 18 : 9), elements); if (m) { if (full || holes.length === 9) try { localStorage.removeItem(key); } catch { /* fine */ } onDone(m); } }; // with 10 to 17 marked, the rest stays in the draft
  return html`<main class="draw"><${GolfMap} map=${map.current} you=${tee} onTarget=${tap} touch="wheel" label="Photo of the course. Tap to mark tees and greens." pad=${{ top: 130, bottom: 190, left: 20, right: 20 }}/>
    <header><button class="round-b" aria-label="Back to the list" onClick=${onBack}><${Icon} name="chevron-left"/></button>
      <p role="status">${!started ? html`<b>${c.name}</b><span>Not mapped yet</span>` : bend ? html`<b>Tap where hole ${last.hole} bends</b><span>The corner of the fairway</span>` : full ? html`<b>All 18 are marked</b><span>Ready to play</span>` : html`<b>${tee ? `Tap the green of hole ${n}` : `Tap the tee of hole ${n}`}</b><span>${holes.length ? 'Drag to move, pinch to zoom' : 'Zoom in first for a better mark'}</span>`}</p></header>
    <section>${!started ? html`<h1>Mark the holes once</h1><p>Nobody has drawn the holes here yet. Tap each tee, then each green, and you get yardages and a card. It takes a few minutes and stays on this phone.</p><button class="main a-big" onClick=${() => setStarted(true)}>${holes.length ? `Carry on from hole ${n}` : 'Start with hole 1'}</button>`
      : html`${last && !tee ? html`<div class="d-last"><p><b>Hole ${last.hole}</b>${Math.round(lengthOf(last.path) * YARDS)} yards</p><div role="group" aria-label=${`Par for hole ${last.hole}`}>${[3, 4, 5].map(p => html`<button aria-pressed=${last.par === p} onClick=${() => { last.par = p; last.set = true; keep(); }}>Par ${p}</button>`)}</div></div>` : ''}
        <div class="d-do"><button class="quiet" disabled=${!tee && !holes.length} onClick=${undo}><${Icon} name="rotate-ccw"/>Undo</button>${last && !tee && !bend ? html`<button class="quiet" onClick=${() => setBend(true)}>It bends</button>` : ''}</div>
        ${holes.length >= 9 && !tee && html`<button class="main a-big" onClick=${done}>${full ? 'Play this course' : 'Finish with 9 holes'}</button>`}`}</section></main>`;
}
