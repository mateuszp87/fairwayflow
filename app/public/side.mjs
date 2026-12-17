// The hole from the side: the real rise and fall of the ground between you and the flag, with what is in the way. Slide the target along it.
import { html, useRef, useMemo } from './vendor/preact.js';
import { beside, locate } from '../shared/walk.mjs';
import { heightAt } from '../shared/ground.mjs';
import { inside, lengthOf } from './map.mjs';
import * as R from './round.mjs';
import { grip } from './ui.mjs';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), N = 96, PAINT = { rough: '#5f8a4b', fairway: '#8fc06c', green: '#b9e58f', sand: '#ecd9a6', water: '#5fb0dc', tee: '#a9d686' };
export function Side({ map, hole, grid, you, target, flag, onTarget, plays }) {
  const H = map.holes[hole - 1], svg = useRef(), W = 366, Hh = 128, base = 110, stops = target ? [you, target, flag] : [you, flag], legs = stops.slice(1).map((p, i) => dist(stops[i], p)), total = legs.reduce((a, b) => a + b, 0) || 1;
  const pts = useMemo(() => { const areas = map.areas.filter(a => PAINT[a.k]), out = []; for (let i = 0; i <= N; i++) { let d = (total * i) / N, k = 0; while (k < legs.length - 1 && d > legs[k]) d -= legs[k++]; const t = Math.min(1, d / (legs[k] || 1)), p = [stops[k][0] + (stops[k + 1][0] - stops[k][0]) * t, stops[k][1] + (stops[k + 1][1] - stops[k][1]) * t], on = ['sand', 'water', 'green', 'tee', 'fairway'].find(n => areas.some(a => a.k === n && inside(a.p, p))) || 'rough'; out.push({ p, d: (total * i) / N, z: grid ? heightAt(grid, p) : 0, on }); } return out; }, [map, hole, grid, ...stops.flat().map(v => Math.round(v))]);
  const low = Math.min(...pts.map(q => q.z)), high = Math.max(...pts.map(q => q.z)), tall = Math.max(high - low, 7), x = d => 16 + (d / total) * (W - 40), y = z => base - ((z - low) / tall) * 44, top = pts.map(q => `${x(q.d).toFixed(1)},${y(q.z).toFixed(1)}`), runs = []; pts.forEach((q, i) => { const l = runs.at(-1); if (l && l.on === q.on) l.list.push(top[i]); else { if (l) l.list.push(top[i]); runs.push({ on: q.on, list: [top[i]] }); } });
  const at = i => [x(i ? (i === 1 && target ? legs[0] : total) : 0), y(i ? (i === 1 && target ? pts[Math.round((legs[0] / total) * N)] : pts[N]).z : pts[0].z)], ends = stops.map((_, i) => at(i));
  const arc = (a, b) => { const up = Math.min(58, 14 + Math.abs(b[0] - a[0]) * 0.2), mx = a[0] + (b[0] - a[0]) * 0.56, my = Math.max(4, Math.min(a[1], b[1]) - up); return { d: `M${a[0]},${a[1] - 3}Q${mx},${my - (Math.min(a[1], b[1]) - my) * 0.5} ${b[0]},${b[1] - 3}`, mid: [mx, Math.max(13, my + 4)] }; };
  const slide = e => { if (!target || !onTarget || (e.type === 'pointermove' && !e.buttons)) return; const b = svg.current.getBoundingClientRect(), d = Math.max(30, Math.min(total - 15, (((e.clientX - b.left) / b.width) * W - 16) / (W - 40) * total)), L = lengthOf(H.path), s = locate(H.path, you).frac * L; onTarget(beside(H.path, Math.min(L - 8, s + d))); };
  return html`<svg class="hside" ref=${svg} viewBox=${`0 0 ${W} ${Hh}`} role="img" aria-label=${`The hole from the side. The flag is ${Math.abs(Math.round((pts[N].z - pts[0].z) * 3.28084))} feet ${pts[N].z >= pts[0].z ? 'above' : 'below'} you.`} onPointerDown=${e => { grip(e.currentTarget, e.pointerId); slide(e); }} onPointerMove=${slide}>
    <defs><linearGradient id="soil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4d7440"/><stop offset=".55" stop-color="#2c4a30"/><stop offset="1" stop-color="#14281d"/></linearGradient></defs>
    <polygon points=${`${x(0)},${Hh} ${top.join(' ')} ${x(total)},${Hh}`} fill="url(#soil)"/>${runs.map((r, i) => r.list.length > 1 && html`<polyline key=${i} points=${r.list.join(' ')} stroke=${PAINT[r.on]} class=${r.on === 'sand' || r.on === 'water' ? 'trap' : ''}/>`)}
    ${legs.map((d, i) => { const a = arc(ends[i], ends[i + 1]), like = plays?.(stops[i], stops[i + 1]); return html`<g key=${i} class="leg"><path d=${a.d}/><text x=${a.mid[0]} y=${a.mid[1]}>${R.show(like ? like.metres : d)}</text></g>`; })}
    <circle cx=${ends[0][0]} cy=${ends[0][1] - 4} r="5.5" class="me"/>${target && html`<g class="aim" transform=${`translate(${ends[1][0]} ${ends[1][1] - 1})`}><circle r="15" class="grab"/><circle r="8"/><circle r="1.8" class="dot"/></g>`}
    <g transform=${`translate(${ends.at(-1)[0]} ${ends.at(-1)[1]})`} class="flag"><line y2="-27"/><path d="M0.8-27l15 5-15 5.500z"/></g></svg>`;
}
