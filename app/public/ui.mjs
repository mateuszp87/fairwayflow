// Pieces both apps share: live connection, time text, the course map.
import { html, useState, useEffect, useLayoutEffect, useRef, useMemo } from './vendor/preact.js';

// A page can only have one main area, so screens shown inside the public site use a plain box.
export const Root = () => (globalThis.FF_PREVIEW ? 'div' : 'main');

export const clockText = (ms, tz) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(ms).replace(/\s?[AP]M/i, '');
export const ordinal = n => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
export const duration = m => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`);
export const minutes = n => `${n} minute${n === 1 ? '' : 's'}`;

// The live server. `base` and `app` are set by the iPhone and Android apps, which use a saved token instead of a cookie.
export const saved = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } },
};
export function httpApi(course, as, { base = globalThis.FF_SERVER || '', app = !!globalThis.FF_SERVER } = {}) {
  const key = `ff-token-${course}`;
  const headers = () => ({ ...(app ? { 'X-Fairway-App': '1' } : {}), ...(app && saved.get(key) ? { Authorization: `Bearer ${saved.get(key)}` } : {}) });
  return {
    subscribe(onView, onLink) {
      let stop = new AbortController(), closed = false, retry, quiet;
      const heard = () => { clearTimeout(quiet); quiet = setTimeout(() => { onLink(false); stop.abort(); }, 35_000); };
      const open = async () => {
        stop = new AbortController(); heard();
        try {
          const res = await fetch(`${base}/api/live?c=${course}${as ? `&as=${as}` : ''}`, { headers: headers(), signal: stop.signal });
          if (!res.ok) throw new Error('refused');
          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          for (let text = ''; ;) {
            const { done, value } = await reader.read();
            if (done) break;
            text += value; heard();
            for (let cut; (cut = text.indexOf('\n\n')) >= 0; text = text.slice(cut + 2)) if (text.startsWith('data: ')) { onLink(true); onView(JSON.parse(text.slice(6, cut))); }
          }
        } catch { /* dropped: try again below */ }
        clearTimeout(quiet);
        if (!closed) { onLink(false); retry = setTimeout(open, 3000); }
      };
      open();
      // Phones pause pages in the background. Catch up as soon as the person looks again.
      const wake = () => { if (document.visibilityState === 'visible') stop.abort(); };
      document.addEventListener('visibilitychange', wake);
      return () => { closed = true; clearTimeout(retry); clearTimeout(quiet); document.removeEventListener('visibilitychange', wake); stop.abort(); };
    },
    async post(action, body = {}) {
      const url = `${base}/api/${action}`, head = { 'Content-Type': 'application/json', ...headers() }, data = { c: course, ...body };
      let ok, out;
      try {
        // Android slows down web requests from an app in the background, so the apps send through the phone itself.
        if (globalThis.FF_NATIVE?.send) ({ ok, out } = await globalThis.FF_NATIVE.send(url, head, data));
        else { const res = await fetch(url, { method: 'POST', headers: head, body: JSON.stringify(data) }); ok = res.ok; out = await res.json().catch(() => ({})); }
      } catch { throw Object.assign(new Error('No signal. Try again in a moment.'), { offline: true }); }
      if (!ok) throw new Error(out.error || 'That did not work. Try again.');
      if (app && action === 'join') saved.set(key, out.token);
      if (app && action === 'leave') saved.set(key, null);
      return out;
    },
  };
}

export function useLive(api, again = 0) {
  const [view, setView] = useState(null), [linked, setLinked] = useState(true);
  useEffect(() => api.subscribe(setView, setLinked), [api, again]);
  return [view, linked];
}

// A short message at the bottom of the screen after an action.
export function useToast() {
  const [toast, set] = useState(null), timer = useRef();
  const say = (text, bad) => { clearTimeout(timer.current); set({ text, bad }); timer.current = setTimeout(() => set(null), 4000); };
  return [say, html`<div class="toast-spot" role="status" aria-live="polite">${toast && html`<p class="toast ${toast.bad ? 'bad' : ''}">${toast.text}</p>`}</div>`];
}

export function Sheet({ title, onClose, children }) {
  const ref = useRef();
  useEffect(() => { const d = ref.current, back = document.activeElement; if (d.showModal) d.showModal(); else d.open = true; return () => back?.focus?.(); }, []);
  return html`<dialog class="sheet" ref=${ref} onCancel=${e => { e.preventDefault(); onClose(); }} onClick=${e => e.target === ref.current && onClose()} aria-label=${title}>
    <div class="sheet-in" tabindex="-1" autofocus><header><h2>${title}</h2><button class="plain" onClick=${onClose}>Close</button></header>${children}</div></dialog>`;
}

export function HolePicker({ from = 1, onPick, done = true, current }) {
  return html`<div class="picker">${Array.from({ length: 18 }, (_, i) => i + 1).map(h => html`<button key=${h} disabled=${h < from} aria-current=${h === current ? 'true' : null} onClick=${() => onPick(h)}>${h}</button>`)}
    ${done && html`<button class="wide" onClick=${() => onPick(19)}>Finished the round</button>`}</div>`;
}

// ---------- Map ----------
export function pointAt(path, frac) {
  const parts = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1]));
  let left = parts.reduce((a, b) => a + b, 0) * Math.max(0, Math.min(1, frac));
  for (let i = 0; i < parts.length; i++) {
    if (left <= parts[i] || i === parts.length - 1) { const t = parts[i] ? left / parts[i] : 0; return [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t]; }
    left -= parts[i];
  }
  return path[0];
}
export const toMap = (map, lat, lon) => [(lon - map.origin.lon) * map.origin.mx + map.origin.pad, (map.origin.lat - lat) * map.origin.my + map.origin.pad];

// Yards to the front, middle and back of a green, from a point on the map.
export function greenYards(hole, point) {
  const poly = hole.green || null, mid = poly ? [poly.reduce((n, p) => n + p[0], 0) / poly.length, poly.reduce((n, p) => n + p[1], 0) / poly.length] : hole.path.at(-1);
  const dx = mid[0] - point[0], dy = mid[1] - point[1], d = Math.hypot(dx, dy), yards = m => Math.round(m * 1.09361);
  if (!poly || d < 1) return { front: null, middle: yards(d), back: null };
  const hits = [];
  for (let i = 0; i < poly.length; i++) { // where the line from you through the middle crosses the edge of the green
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length], ex = bx - ax, ey = by - ay, det = dx * ey - dy * ex;
    if (!det) continue;
    const t = ((ax - point[0]) * ey - (ay - point[1]) * ex) / det, u = ((ax - point[0]) * dy - (ay - point[1]) * dx) / det;
    if (u >= 0 && u <= 1) hits.push(t * d);
  }
  const ahead = hits.filter(t => t > 0);
  return { front: ahead.length ? yards(Math.min(...ahead)) : null, middle: yards(d), back: ahead.length ? yards(Math.max(...ahead)) : null, on: hits.some(t => t < 0) && ahead.length > 0 };
}
// How far along a hole a point is, from 0 to 1, or null if it is nowhere near.
export function alongHole(path, point) {
  let best = null, run = 0;
  const parts = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1])), total = parts.reduce((a, b) => a + b, 0);
  parts.forEach((len, i) => { const [ax, ay] = path[i], [bx, by] = path[i + 1], t = Math.max(0, Math.min(1, ((point[0] - ax) * (bx - ax) + (point[1] - ay) * (by - ay)) / (len * len || 1))), d = Math.hypot(ax + (bx - ax) * t - point[0], ay + (by - ay) * t - point[1]); if (!best || d < best.d) best = { d, at: (run + len * t) / total }; run += len; });
  return best && best.d < 80 ? best.at : null;
}

const still = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function useSize(ref) {
  const [size, set] = useState([0, 0]);
  useLayoutEffect(() => { const watch = new ResizeObserver(([e]) => set([e.contentRect.width, e.contentRect.height])); watch.observe(ref.current); return () => watch.disconnect(); }, []);
  return size;
}

export function CourseMap({ map, holes, groups, focus = null, onHole, onGroup, here, label, room = {} }) {
  const box = useRef(), [w, h] = useSize(box), [view, setView] = useState(null), raf = useRef();
  const goal = useMemo(() => {
    if (!w || !h) return null;
    const { top = 16, right = 16, bottom = 16, left = 16 } = room;
    let x0 = 60, y0 = 60, x1 = map.w - 60, y1 = map.h - 60;
    if (focus) { const p = map.holes[focus - 1].path; x0 = Math.min(...p.map(q => q[0])) - 45; x1 = Math.max(...p.map(q => q[0])) + 45; y0 = Math.min(...p.map(q => q[1])) - 45; y1 = Math.max(...p.map(q => q[1])) + 45; }
    const scale = Math.max((x1 - x0) / Math.max(60, w - left - right), (y1 - y0) / Math.max(60, h - top - bottom), 0.45); // metres per pixel
    return { x: (x0 + x1) / 2 - (left + (w - left - right) / 2) * scale, y: (y0 + y1) / 2 - (top + (h - top - bottom) / 2) * scale, s: scale };
  }, [map, w, h, focus, room.top, room.bottom, room.left, room.right]);
  useEffect(() => {
    if (!goal) return;
    cancelAnimationFrame(raf.current);
    if (!view || still()) { setView(goal); return; }
    const from = view, t0 = performance.now();
    const go = t => { const k = Math.min(1, (t - t0) / 450), e = 1 - (1 - k) ** 3; setView({ x: from.x + (goal.x - from.x) * e, y: from.y + (goal.y - from.y) * e, s: from.s + (goal.s - from.s) * e }); if (k < 1) raf.current = requestAnimationFrame(go); };
    raf.current = requestAnimationFrame(go);
    return () => cancelAnimationFrame(raf.current);
  }, [goal]);
  const ground = useMemo(() => html`<g>
      ${map.areas.filter(a => a.k === 'wood' || a.k === 'water').map((a, i) => html`<polygon key=${i} class=${`a-${a.k}`} points=${a.p.join(' ')}/>`)}
      ${map.holes.map(o => html`<polyline key=${o.hole} class="a-strip" points=${o.path.join(' ')}/>`)}
      ${map.areas.filter(a => a.k !== 'wood' && a.k !== 'water').map((a, i) => html`<polygon key=${i} class=${`a-${a.k}`} points=${a.p.join(' ')}/>`)}</g>`, [map]);
  const s = view?.s || 1, zoomed = !!focus;
  return html`<div class="map" ref=${box}>
    ${view && html`<svg viewBox=${`${view.x} ${view.y} ${w * s} ${h * s}`} role="group" aria-label=${label || `Map of ${map.name}`}>
      ${ground}
      ${map.holes.map(o => { const load = holes?.[o.hole - 1]; return load?.busy === 2 || load?.waiting ? html`<polyline key=${`j${o.hole}`} class="jam" points=${o.path.join(' ')} stroke-width=${7 * s}/>` : null; })}
      ${map.holes.map(o => { const [x, y] = o.path.at(-1), load = holes?.[o.hole - 1], jam = load?.busy === 2 || load?.waiting;
        return html`<g key=${o.hole} class="flag ${jam ? 'jammed' : ''} ${focus === o.hole ? 'on' : ''}" transform=${`translate(${x} ${y}) scale(${s})`} role=${onHole ? 'button' : null} tabindex=${onHole ? 0 : null} aria-label=${`Hole ${o.hole}${jam ? ', backed up' : ''}`}
          onClick=${() => onHole?.(o.hole)} onKeyDown=${e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onHole?.(o.hole))}><circle r="22" class="hit"/><circle r="10.5"/><text y="4.2">${o.hole}</text></g>`; })}
      ${groups?.map(g => { const [x, y] = pointAt(map.holes[g.hole - 1].path, Math.min(g.frac, 0.93)); const tag = g.label && (g.kind === 'me' || zoomed || g.strong);
        return html`<g key=${g.id} class="pin ${g.kind} ${still() ? '' : 'glide'}" style=${`transform: translate(${x}px, ${y}px)`} role=${onGroup ? 'button' : 'img'} tabindex=${onGroup ? 0 : null} aria-label=${g.name || g.label || 'Another group'}
          onClick=${() => onGroup?.(g.id)} onKeyDown=${e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onGroup?.(g.id))}><g transform=${`scale(${s})`}>
            ${onGroup && html`<circle r="18" class="hit"/>`}<circle r=${g.kind === 'me' ? 11 : 7.5}/>${tag && html`<g transform=${`translate(0 ${g.kind === 'ahead' ? 22 : -24})`}><rect x=${-g.label.length * 3.9 - 8} y="-11" width=${g.label.length * 7.8 + 16} height="22" rx="11"/><text y="4.5">${g.label}</text></g>`}</g></g>`; })}
      ${here && html`<g class="here" transform=${`translate(${here[0]} ${here[1]}) scale(${s})`}><circle r="16" class="halo"/><circle r="7"/></g>`}
    </svg>`}<small class="credit">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></small></div>`;
}

// ---------- The course as one line: every hole in order, every group where it stands. Gaps and bunches show up at once. ----------
export const STATUS = { slow: 'Opening a gap', waiting: 'Waiting', heldup: 'Held up', behind: 'Running late', unseen: 'No check-in', late: 'Not started', scheduled: 'Not started', moving: 'Moving well', finished: 'Finished' };
export const tone = s => (s === 'slow' ? 'bad' : ['waiting', 'heldup'].includes(s) ? 'wait' : ['unseen', 'late'].includes(s) ? 'unsure' : s === 'behind' ? 'late' : 'ok');

export function HoleLine({ course, holes, groups, tz, selected, onGroup }) {
  const box = useRef(), [w] = useSize(box);
  const on = groups.filter(g => g.started && !g.finished).map(g => ({ ...g, x: (g.hole - 1 + g.frac) / 18 })).sort((a, b) => a.x - b.x);
  const rows = []; // stack labels that would overlap
  for (const g of on) { const px = g.x * w; let r = 0; while (rows[r] !== undefined && px - rows[r] < 56) r++; rows[r] = px; g.row = r; }
  const deep = Math.max(1, ...on.map(g => g.row + 1));
  return html`<div class="line" ref=${box} style=${`--rows:${deep}`}>
    ${w > 0 && on.map(g => html`<button key=${g.id} class="tag ${tone(g.status)} ${selected === g.id ? 'on' : ''}" style=${`left:${g.x * 100}%; bottom:${40 + g.row * 34}px; --stem:${8 + g.row * 34}px; z-index:${9 - g.row}`} onClick=${() => onGroup(g.id)} aria-label=${`${clockText(g.tee, tz)} group, hole ${g.hole}, ${STATUS[g.status]}`}>${clockText(g.tee, tz)}</button>`)}
    <ol>${holes.map(h => html`<li key=${h.hole} class=${h.waiting ? 'jam' : ''}><b>${h.hole}</b></li>`)}</ol></div>`;
}
