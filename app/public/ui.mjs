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

const photoOf = (id, sharp) => new URL(`photos/${sharp ? '' : 'wide/'}${id}.webp`, import.meta.url).href;

// The wide photo shows this many more metres on each side, so the ground does not run out on a wide screen. Same numbers as scripts/get-photos.mjs.
const WIDER = [900, 450];

// Points along a hole that are 100, 150 and 200 yards short of the green, like the markers on a real course.
function markers(path) {
  const length = path.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);
  return [100, 150, 200].filter(y => y / 1.09361 < length - 60).map(y => ({ y, at: pointAt(path, 1 - y / 1.09361 / length) }));
}

// The course from above: a real photo, with the live part drawn on top. Looking at one hole turns it so the tee is at the bottom and the green is at the top, or left to right when the space is wide.
export function CourseMap({ map, holes, groups, focus = null, onHole, onGroup, here, label, room = {}, marks = false }) {
  const box = useRef(), [w, h] = useSize(box), [view, setView] = useState(null), raf = useRef(), [photo, setPhoto] = useState(null);
  const goal = useMemo(() => {
    if (!w || !h) return null;
    const { top = 16, right = 16, bottom = 16, left = 16 } = room, fw = Math.max(60, w - left - right), fh = Math.max(60, h - top - bottom);
    let path = null, a = 0, edge = 45;
    if (focus) { path = map.holes[focus - 1].path; const [p, q] = [path[0], path.at(-1)], along = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI; a = (fw > fh * 2.2 ? 0 : -90) - along; } else path = map.holes.flatMap(o => o.path);
    const r = (a * Math.PI) / 180, turned = path.map(([x, y]) => [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]);
    const x0 = Math.min(...turned.map(q => q[0])) - edge, x1 = Math.max(...turned.map(q => q[0])) + edge, y0 = Math.min(...turned.map(q => q[1])) - edge, y1 = Math.max(...turned.map(q => q[1])) + edge;
    const s = Math.max((x1 - x0) / fw, (y1 - y0) / fh, 0.3), mx = (x0 + x1) / 2, my = (y0 + y1) / 2; // metres per pixel
    return { x: mx * Math.cos(-r) - my * Math.sin(-r), y: mx * Math.sin(-r) + my * Math.cos(-r), s, a, ox: left + fw / 2, oy: top + fh / 2 };
  }, [map, w, h, focus, room.top, room.bottom, room.left, room.right]);
  useEffect(() => {
    if (!goal) return;
    cancelAnimationFrame(raf.current);
    if (!view || still()) { setView(goal); return; }
    const from = view, t0 = performance.now(), spin = ((((goal.a - from.a) % 360) + 540) % 360) - 180; // turn the short way round
    const go = t => { const k = Math.min(1, (t - t0) / 650), e = 1 - (1 - k) ** 3, mix = n => from[n] + (goal[n] - from[n]) * e; setView({ x: mix('x'), y: mix('y'), s: mix('s'), ox: mix('ox'), oy: mix('oy'), a: from.a + spin * e }); if (k < 1) raf.current = requestAnimationFrame(go); };
    raf.current = requestAnimationFrame(go);
    return () => cancelAnimationFrame(raf.current);
  }, [goal]);
  useEffect(() => setPhoto(null), [map.id]);
  useEffect(() => { let gone; for (const kind of focus ? ['wide', 'sharp'] : ['wide']) { const src = photoOf(map.id, kind === 'sharp'), img = new Image(); img.onload = () => !gone && setPhoto(p => ({ ...p, [kind]: src })); img.src = src; } return () => { gone = true; }; }, [map.id, !!focus]);
  // The drawn course shows until the photo is ready, or instead of it when there is no signal.
  const ground = useMemo(() => (photo ? html`<g>${photo.wide && html`<image href=${photo.wide} x=${-WIDER[0]} y=${-WIDER[1]} width=${map.w + 2 * WIDER[0]} height=${map.h + 2 * WIDER[1]} preserveAspectRatio="none"/>`}${photo.sharp && html`<image href=${photo.sharp} width=${map.w} height=${map.h} preserveAspectRatio="none"/>`}<rect class="shade" x="-4000" y="-4000" width="9000" height="9000"/></g>` : html`<g>
      ${map.areas.filter(a => a.k === 'wood' || a.k === 'water').map((a, i) => html`<polygon key=${i} class=${`a-${a.k}`} points=${a.p.join(' ')}/>`)}
      ${map.holes.map(o => html`<polyline key=${o.hole} class="a-strip" points=${o.path.join(' ')}/>`)}
      ${map.areas.filter(a => a.k !== 'wood' && a.k !== 'water').map((a, i) => html`<polygon key=${i} class=${`a-${a.k}`} points=${a.p.join(' ')}/>`)}</g>`), [map, photo]);
  const s = view?.s || 1, upright = view ? `rotate(${-view.a}) scale(${s})` : '', zoomed = !!focus;
  return html`<div class="map ${photo ? 'has-photo' : ''}" ref=${box}>
    ${view && html`<svg viewBox=${`0 0 ${w} ${h}`} role="group" aria-label=${label || `Map of ${map.name}`}><g transform=${`translate(${view.ox} ${view.oy}) scale(${1 / s}) rotate(${view.a}) translate(${-view.x} ${-view.y})`}>
      ${ground}
      ${map.holes.map(o => { const load = holes?.[o.hole - 1], jam = load?.busy === 2 || load?.waiting, on = focus === o.hole; return zoomed && !on && !jam ? null : html`<polyline key=${`l${o.hole}`} class=${jam ? 'jam' : on ? 'play on' : 'play'} points=${o.path.join(' ')} stroke-width=${(jam ? 5 : 2) * s} stroke-dasharray=${on && !jam ? `${7 * s} ${7 * s}` : null}/>`; })}
      ${marks && zoomed && markers(map.holes[focus - 1].path).filter(m => !groups?.some(g => { const [x, y] = pointAt(map.holes[g.hole - 1].path, Math.min(g.frac, 0.93)); return Math.hypot(x - m.at[0], y - m.at[1]) / s < 30; })).map(m => html`<g key=${m.y} class="yard" transform=${`translate(${m.at[0]} ${m.at[1]}) ${upright}`}><circle r="3"/><text x="-9" y="4">${m.y}</text></g>`)}
      ${map.holes.map(o => { const [x, y] = o.path.at(-1), load = holes?.[o.hole - 1], jam = load?.busy === 2 || load?.waiting;
        return html`<g key=${o.hole} class="flag ${jam ? 'jammed' : ''} ${focus === o.hole ? 'on' : ''}" transform=${`translate(${x} ${y}) ${upright}`} role=${onHole ? 'button' : null} tabindex=${onHole ? 0 : null} aria-label=${`Hole ${o.hole}${jam ? ', backed up' : ''}`}
          onClick=${() => onHole?.(o.hole)} onKeyDown=${e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onHole?.(o.hole))}><circle r="22" class="hit"/><circle r="10.5"/><text y="4.2">${o.hole}</text></g>`; })}
      ${groups?.map(g => { const [x, y] = pointAt(map.holes[g.hole - 1].path, Math.min(g.frac, 0.93)); const tag = g.label && (g.kind === 'me' || zoomed || g.strong);
        return html`<g key=${g.id} class="pin ${g.kind} ${still() ? '' : 'glide'}" style=${`transform: translate(${x}px, ${y}px)`} role=${onGroup ? 'button' : 'img'} tabindex=${onGroup ? 0 : null} aria-label=${g.name || g.label || 'Another group'}
          onClick=${() => onGroup?.(g.id)} onKeyDown=${e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onGroup?.(g.id))}><g transform=${upright}>
            ${onGroup && html`<circle r="18" class="hit"/>`}${g.kind === 'me' && html`<circle r="18" class="ring"/>`}<circle r=${g.kind === 'me' ? 9 : 7.5}/>${tag && html`<g transform=${`translate(${g.kind === 'me' || g.kind === 'ahead' ? 20 + g.label.length * 3.9 : 0} ${g.kind === 'me' || g.kind === 'ahead' ? 0 : -24})`}><rect x=${-g.label.length * 3.9 - 8} y="-11" width=${g.label.length * 7.8 + 16} height="22" rx="11"/><text y="4.5">${g.label}</text></g>`}</g></g>`; })}
      ${here && html`<g class="here" transform=${`translate(${here[0]} ${here[1]}) ${upright}`}><circle r="16" class="halo"/><circle r="7"/></g>`}
    </g></svg>`}<small class="credit">${photo ? 'Photo: USGS. ' : ''}Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></small></div>`;
}

// ---------- The course as one line: every hole in order, every group where it stands. Gaps and bunches show up at once. ----------
export const STATUS = { slow: 'Opening a gap', waiting: 'Waiting', heldup: 'Held up', again: 'Moving again', behind: 'Running late', unseen: 'No check-in', late: 'Not started', scheduled: 'Not started', moving: 'Moving well', finished: 'Finished' };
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
