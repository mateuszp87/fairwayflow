// Two explainers on the public site, drawn on the aerial photo the app uses.
import { html, useState, useRef, useEffect, useLayoutEffect } from './vendor/preact.js';
import { pointAt, CourseMap } from './ui.mjs';

const photo = name => new URL(`photos/${name}.webp`, import.meta.url).href;
function useSize(ref) {
  const [size, set] = useState([0, 0]);
  useLayoutEffect(() => { const watch = new ResizeObserver(([e]) => set([e.contentRect.width, e.contentRect.height])); watch.observe(ref.current); return () => watch.disconnect(); }, []);
  return size;
}

// Four late groups. A clock blames all of them. Only one is the cause.
const LATE = [{ tee: '8:20', hole: 7, frac: 0.52, late: 18, note: 'Open hole ahead' }, { tee: '8:30', hole: 6, frac: 0.86, late: 17, note: 'Stuck' }, { tee: '8:40', hole: 6, frac: 0.06, late: 14, note: 'Stuck' }, { tee: '8:50', hole: 5, frac: 0.62, late: 11, note: 'Stuck' }];
export function Blame({ map }) {
  const box = useRef(), [w, h] = useSize(box), [smart, setSmart] = useState(false), seen = useRef(false);
  const pts = [5, 6, 7, 8].flatMap(n => map.holes[n - 1].path), x0 = Math.min(...pts.map(p => p[0])) - 70, x1 = Math.max(...pts.map(p => p[0])) + 110, y0 = Math.min(...pts.map(p => p[1])) - 40, y1 = Math.max(...pts.map(p => p[1])) + 20;
  const s = Math.max(w / (x1 - x0), h / (y1 - y0)) || 1, ox = (w - (x1 - x0) * s) / 2 - x0 * s, oy = -y0 * s;
  useEffect(() => { const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting && !seen.current) { seen.current = true; setTimeout(() => setSmart(true), 1600); } }, { threshold: 0.6 }); watch.observe(box.current); return () => watch.disconnect(); }, []);
  return html`<div class="blame"><div class="fly" ref=${box}>${w > 0 && html`<svg viewBox=${`0 0 ${w} ${h}`} role="img" aria-label=${smart ? 'The 8:20 group is the cause. The three behind it are stuck.' : 'Four groups, all marked late.'}><g transform=${`translate(${ox} ${oy}) scale(${s})`}>
      <image href=${photo('bandon')} width=${map.w} height=${map.h} preserveAspectRatio="none"/>${[5, 6, 7, 8].map(n => html`<polyline class="play" points=${map.holes[n - 1].path.join(' ')} stroke-width=${2 / s}/><g class="num" transform=${`translate(${map.holes[n - 1].path.at(-1)[0]} ${map.holes[n - 1].path.at(-1)[1]}) scale(${1 / s})`}><text y="4">${n}</text></g>`)}
      ${LATE.map((g, i) => { const [x, y] = pointAt(map.holes[g.hole - 1].path, g.frac), k = !smart || !i ? 'bad' : 'wait', text = w < 480 ? `${g.tee}  ${smart ? (i ? 'Stuck' : 'The reason') : `${g.late} late`}` : `${g.tee}  ${smart ? g.note : `${g.late} min late`}`, wide = text.length * 6.9 + 20;
        return html`<g key=${g.tee} class="dotg ${k}" transform=${`translate(${x} ${y}) scale(${1 / s})`}>${k === 'bad' && smart && html`<circle r="10" class="pulse"/>`}<circle r="8"/><g transform=${`translate(${18 + wide / 2} 0)`}><rect x=${-wide / 2} y="-13" width=${wide} height="26" rx="13"/><text y="4.5">${text}</text></g></g>`; })}
    </g></svg>`}<small class="credit">Photo: USGS</small></div>
    <div class="tabs" role="group" aria-label="Compare"><button aria-pressed=${!smart} onClick=${() => { seen.current = true; setSmart(false); }}>What the clock says</button><button aria-pressed=${smart} onClick=${() => { seen.current = true; setSmart(true); }}>What Fairway Flow sees</button></div></div>`;
}

// One hole, tee on the left and green on the right, with a group in the way.
export function BlindHole({ map, hole = 16 }) {
  return html`<${CourseMap} map=${map} focus=${hole} marks room=${{ top: 30, bottom: 30, left: 70, right: 70 }} groups=${[{ id: 'a', hole, frac: 0.56, kind: 'wait', label: 'A group, seen 1 min ago', strong: true }, { id: 'me', hole, frac: 0.01, kind: 'me', label: 'You' }]} label=${`Hole ${hole} from above, with a group in the landing area`}/>`;
}
