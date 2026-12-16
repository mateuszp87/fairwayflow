// The big pictures on the public site: real aerial photos with the live course drawn on them.
import { html, useState, useRef, useEffect, useLayoutEffect } from './vendor/preact.js';
import { useLive, pointAt, tone, STATUS, clockText, CourseMap } from './ui.mjs';

const photo = name => new URL(`photos/${name}.webp`, import.meta.url).href;
const still = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function useSize(ref) {
  const [size, set] = useState([0, 0]);
  useLayoutEffect(() => { const watch = new ResizeObserver(([e]) => set([e.contentRect.width, e.contentRect.height])); watch.observe(ref.current); return () => watch.disconnect(); }, []);
  return size;
}

const COAST = { x: -1500, y: -60, w: 2800, h: 1620 }; // what photos/coast.webp covers, in map metres. Same numbers as scripts/get-photos.mjs.

// The home page opening: every group on the course, live, and the one thing to fix.
export function Flyover({ api, map, bar }) {
  const [view] = useLive(api), box = useRef(), [w, h] = useSize(box), [sent, setSent] = useState(null);
  const narrow = w < 760, see = narrow ? { x: -90, y: -30, w: 1290, h: 1560 } : COAST, s = Math.max(w / see.w, h / see.h) || 1;
  const ox = (narrow ? (w - see.w * s) / 2 : w - see.w * s) - see.x * s, oy = narrow ? (h - see.h * s) / 2 - see.y * s : -see.y * s; // keep the top holes in view
  const out = view?.groups.filter(g => g.started && !g.finished) || [], top = view?.todo.find(t => t.kind === 'slow') || view?.todo[0], worst = view?.holes.reduce((a, o) => (o.wait > a.wait ? o : a), { wait: 0 });
  const act = () => { api.post('staff/message', { to: top.group, text: top.text }); api.post('staff/handle', { key: top.key, did: 'Sent a message' }); setSent(clockText(view.groups.find(g => g.id === top.group).tee, view.tz)); };
  useEffect(() => { if (!sent) return; const t = setTimeout(() => setSent(null), 9000); return () => clearTimeout(t); }, [sent]);
  return html`<div class="fly" ref=${box}>${w > 0 && html`<svg viewBox=${`0 0 ${w} ${h}`} role="img" aria-label=${`Bandon Dunes from above with ${out.length} groups on it`}><g transform=${`translate(${ox} ${oy}) scale(${s})`}>
      <image href=${photo('coast')} x=${COAST.x} y=${COAST.y} width=${COAST.w} height=${COAST.h} preserveAspectRatio="none"/>
      ${map.holes.map(o => { const jam = view?.holes[o.hole - 1]?.waiting; return html`<polyline key=${o.hole} class=${jam ? 'jam' : 'play'} points=${o.path.join(' ')} stroke-width=${(jam ? 4 : 1.5) / s}/>`; })}
      ${map.holes.map(o => html`<g key=${`f${o.hole}`} transform=${`translate(${o.path.at(-1)[0]} ${o.path.at(-1)[1]}) scale(${1 / s})`} class="num"><text y="4">${o.hole}</text></g>`)}
      ${[...out].sort((a, b) => (tone(a.status) === 'bad') - (tone(b.status) === 'bad')).map(g => { const [x, y] = pointAt(map.holes[g.hole - 1].path, Math.min(g.frac, 0.9)), k = tone(g.status), label = k === 'bad' || k === 'wait' ? clockText(g.tee, view.tz) : '';
        return html`<g key=${g.id} class="dotg ${k} ${still() ? '' : 'glide'}" style=${`transform:translate(${x}px,${y}px)`}><g transform=${`scale(${1 / s})`}><title>${clockText(g.tee, view.tz)} group, hole ${g.hole}. ${STATUS[g.status]}.</title>${k === 'bad' && html`<circle r="9" class="pulse"/>`}<circle r=${k === 'bad' ? 8 : 6}/>${label && html`<g transform=${`translate(${k === 'bad' ? 31 : -31} 0)`}><rect x="-19" y="-10.5" width="38" height="21" rx="10.5"/><text y="4">${label}</text></g>`}</g></g>`; })}
    </g></svg>`}<small class="credit">Photo: USGS</small></div>
    ${view && html`<div class="flybar"><time>${clockText(view.now, view.tz)}</time><ul><li class="ok">${out.filter(g => tone(g.status) === 'ok' || tone(g.status) === 'late').length} moving</li><li class="wait">${out.filter(g => tone(g.status) === 'wait').length} stuck waiting</li><li class="bad">${out.filter(g => tone(g.status) === 'bad').length} causing it</li></ul>
      <p aria-live="polite">${sent ? html`<b>Message sent to the ${sent} group.</b> Watch the red dot close the gap.` : top ? html`<b>${top.title}.</b> ${top.why}` : html`<b>Nothing to do right now.</b> ${worst.wait >= 1 ? `The longest wait is ${worst.wait} minutes on hole ${worst.hole}.` : 'Everyone is moving.'}`}</p>
      ${!sent && top?.kind === 'slow' && html`<button class="btn small" onClick=${act}>Message them</button>`}</div>`}`;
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
