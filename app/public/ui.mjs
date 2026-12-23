// Pieces both apps share: live connection, time text, the course map.
import { icon } from './icons.mjs';
import { html, useState, useEffect, useLayoutEffect, useRef, useMemo } from './vendor/preact.js';

// A page can only have one main area, so screens shown inside the public site use a plain box.
export const Root = () => (globalThis.FF_PREVIEW ? 'div' : 'main');

// With AM or PM, for the few places a time stands on its own (a finish time).
export const clockAm = (ms, tz) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(ms);
export const clockText = (ms, tz) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(ms).replace(/\s?[AP]M/i, '');
// Minutes since midnight at the course, the way the server wants a time of day.
export const minuteOfDay = (ms, tz) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(ms).map(x => [x.type, +x.value])); return (p.hour % 24) * 60 + p.minute; };
export const ordinal = n => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
export const duration = m => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`);
export const minutes = n => `${n} minute${n === 1 ? '' : 's'}`;

// The live server. `base` and `app` are set by the iPhone and Android apps, which use a saved token instead of a cookie.
export const saved = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch { return false; /* private mode, or the phone is full */ } },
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

// Slides up inside whatever is showing the app: the whole phone, or a phone drawn on a web page.
export function Sheet({ title, onClose, children, modal = true }) {
  const ref = useRef();
  useEffect(() => { const back = document.activeElement; ref.current.querySelector('.sheet-in').focus({ preventScroll: true }); return () => back?.focus?.({ preventScroll: true }); }, []);
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; } if (!modal || e.key !== 'Tab') return; const all = [...ref.current.querySelectorAll('button:not(:disabled),input,select,textarea,a[href]')]; if (!all.length) return; const first = all[0], last = all.at(-1); if (e.shiftKey && (document.activeElement === first || !all.includes(document.activeElement))) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } };
  return html`<div class="sheet" ref=${ref} role="dialog" aria-modal=${modal ? 'true' : null} aria-label=${title} onKeyDown=${key} onClick=${e => e.target === ref.current && onClose()}>
    <div class="sheet-in" tabindex="-1"><header><h2>${title}</h2><button class="round-b" aria-label="Close" onClick=${onClose}><span class="ic" dangerouslySetInnerHTML=${{ __html: icon('x') }}/></button></header>${children}</div></div>`;
}

export function HolePicker({ from = 1, onPick, done = true, current, size = 18 }) {
  return html`<div class="picker">${Array.from({ length: size }, (_, i) => i + 1).map(h => html`<button key=${h} disabled=${h < from} aria-current=${h === current ? 'true' : null} onClick=${() => onPick(h)}>${h}</button>`)}
    ${done && html`<button class="a-wide" onClick=${() => onPick(19)}>Finished the round</button>`}</div>`;
}

// The phone's back button closes what is open on top before it leaves the page. Things can be open over other things, so only the top one closes.
const layers = []; let ours = 0, listening = false;
const popped = () => { if (ours) { ours--; return; } layers.pop()?.(); };
export function useBack(on, close) {
  const shut = useRef(close); shut.current = close;
  useEffect(() => {
    if (!on || globalThis.FF_PREVIEW) return; if (!listening) { addEventListener('popstate', popped); listening = true; }
    const me = () => shut.current(); layers.push(me); history.pushState({ ...history.state, over: true }, '');
    return () => { const i = layers.indexOf(me); if (i < 0) return; layers.splice(i, 1); if (history.state?.over) { ours++; history.back(); } };
  }, [on]);
}

export const toMap = (map, lat, lon) => [(lon - map.origin.lon) * map.origin.mx + map.origin.pad, (map.origin.lat - lat) * map.origin.my + map.origin.pad];

// ---------- What staff see about a group ----------
export const STATUS = { slow: 'Falling behind', waiting: 'Waiting', heldup: 'Held up', again: 'Moving again', behind: 'Running late', unseen: 'No check-in', late: 'Not started', scheduled: 'Not started', moving: 'Moving well', finished: 'Finished' };
export const tone = s => (s === 'slow' ? 'bad' : ['waiting', 'heldup'].includes(s) ? 'wait' : ['unseen', 'late'].includes(s) ? 'unsure' : s === 'behind' ? 'late' : 'ok');
// Keep following a finger that slides off what it is moving. Not every browser allows it, and nothing breaks without it.
export const grip = (el, id) => { try { el.setPointerCapture(id); } catch { /* fine */ } };
