// Help: reporting a problem, the screen shown when something breaks, and quiet crash reports to our own server.
// Nothing here sends a location, scores, names or anything typed into the app, only what the golfer writes in a report.
import { html, useState, useEffect, useErrorBoundary } from './vendor/preact.js';
import { Sheet } from './ui.mjs';
import { icon } from './icons.mjs';

const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;

export const VERSION = '1.0';
const still = globalThis.FF_STATIC, server = still && !still.live ? null : globalThis.FF_SERVER || '';
// Inside the store apps the page is not on the web, so links to the site go to the real address.
export const site = /^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname) ? '' : 'https://playfairwayflow.com';
const MAIL = 'hello@playfairwayflow.com';

// The last few things that went wrong, kept in memory only, so a report can say what happened just before it.
const recent = [];
const phone = () => { const u = navigator.userAgent; const ios = u.match(/(iPhone|iPad).*?OS (\d+)[._](\d+)/), and = u.match(/Android (\d+)/); return ios ? `${ios[1]}, iOS ${ios[2]}.${ios[3]}` : and ? `Android ${and[1]}` : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'Other'; };
const where = () => { const q = new URLSearchParams(location.search), r = (() => { try { return JSON.parse(localStorage.getItem('ff-round')); } catch { return null; } })(); return { course: q.get('c') || null, hole: r && !r.done && r.course === q.get('c') ? r.hole ?? null : null }; };
export const details = () => ({ app: `Fairway Flow ${VERSION}`, phone: phone(), screen: `${screen.width}×${screen.height}`, ...where(), online: navigator.onLine !== false, store: !/^https?:$/.test(location.protocol), errors: recent.map(e => e.message) });

const sent = new Set();
let count = 0;
// Each kind of crash is sent once per visit, and never more than five in a visit.
export function crash(err, from = 'app') {
  const message = String(err?.message || err || 'Unknown').slice(0, 300), stack = String(err?.stack || '').split('\n').slice(0, 6).join('\n').slice(0, 1200);
  recent.push({ message, at: Date.now() }); if (recent.length > 5) recent.shift();
  const key = message + stack.split('\n')[1];
  if (server === null || sent.has(key) || count >= 5) return; sent.add(key); count++;
  fetch(`${server}/api/problem`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify({ kind: 'crash', from, message, stack, info: details() }) }).catch(() => {});
}
let watching = false;
export function watch() {
  if (watching) return; watching = true;
  addEventListener('error', e => { if (e.error || e.message) crash(e.error || e.message, 'window'); });
  addEventListener('unhandledrejection', e => { const r = e.reason; if (r?.name === 'AbortError' || /Failed to fetch|NetworkError|Load failed/.test(String(r?.message))) return; crash(r, 'promise'); });
}

// A report waiting for signal goes out the next time the app is online.
const QUEUE = 'ff-reports';
const queued = () => { try { return JSON.parse(localStorage.getItem(QUEUE)) || []; } catch { return []; } };
const post = b => fetch(`${server}/api/problem`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'That did not send. Try again in a minute.'), { hard: r.status < 500 }); return j; });
export async function flushReports() { if (server === null || navigator.onLine === false) return; const q = queued(); if (!q.length) return; const left = []; for (const b of q) await post(b).catch(e => { if (!e.hard) left.push(b); }); localStorage.setItem(QUEUE, JSON.stringify(left)); }
addEventListener('online', flushReports);

const TOPICS = ['Yardages', 'Scores', 'Group round', 'Map or photos', 'Something else'];
export function ReportSheet({ onClose, error = null }) {
  const [topic, setTopic] = useState(error ? 'Something else' : ''), [note, setNote] = useState(''), [email, setEmail] = useState(''), [add, setAdd] = useState(true), [show, setShow] = useState(false), [state, setState] = useState(''), [ref, setRef] = useState(''), [busy, setBusy] = useState(false);
  const info = details();
  const send = async () => {
    if (!note.trim()) return setState('Say what happened, even in a few words.');
    const b = { kind: 'report', topic: topic || 'Something else', note: note.trim(), email: email.trim(), info: add ? info : null, error: error ? String(error.message || error) : null };
    if (server === null) { location.href = `mailto:${MAIL}?subject=${encodeURIComponent(`Problem: ${b.topic}`)}&body=${encodeURIComponent(b.note + (add ? `\n\n${Object.entries(info).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join('; ') || 'none' : v}`).join('\n')}` : ''))}`; return; }
    if (navigator.onLine === false) { localStorage.setItem(QUEUE, JSON.stringify([...queued(), b].slice(-5))); setState('queued'); return; }
    setBusy(true); setState('');
    try { const j = await post(b); setRef(j.receipt || ''); setState('sent'); } catch (e) { setState(e.message); }
    setBusy(false);
  };
  if (state === 'sent' || state === 'queued') return html`<${Sheet} title="Report a problem" onClose=${onClose}><div class="rp rp-done"><span class="rp-tick"><${Icon} name="circle-check"/></span><h3>${state === 'sent' ? 'Sent. Thanks for telling us.' : 'Saved. It sends when you have signal.'}</h3><p class="why">${email.trim() ? 'We will reply to your email.' : 'You did not leave an email, so we won’t write back.'}${ref ? html` Reference <b>${ref.slice(0, 8)}</b>.` : ''}</p><button class="main" onClick=${onClose}>Done</button></div></${Sheet}>`;
  return html`<${Sheet} title="Report a problem" onClose=${onClose}><div class="rp">
    ${error && html`<p class="rp-err">This is about the screen that just broke. We added what went wrong.</p>`}
    <fieldset class="rp-topic"><legend>What was it about?</legend><div>${TOPICS.map(t => html`<button key=${t} aria-pressed=${topic === t} onClick=${() => setTopic(t)}>${t}</button>`)}</div></fieldset>
    <label class="rp-f"><span>What happened?</span><textarea rows="4" maxlength="1000" value=${note} onInput=${e => setNote(e.target.value)} placeholder="On hole 7 the yards jumped around while I stood still."/></label>
    <label class="rp-f"><span>Email, if you want a reply</span><input type="email" autocomplete="email" value=${email} onInput=${e => setEmail(e.target.value)} placeholder="you@example.com"/></label>
    <div class="rp-add"><label><input type="checkbox" checked=${add} onChange=${e => setAdd(e.target.checked)}/><span><b>Add details that help us fix it</b><small>App version, phone type, course and hole. Never your location or scores.</small></span></label><button class="plain" aria-expanded=${show} onClick=${() => setShow(!show)}>${show ? 'Hide' : 'See'} what is sent</button></div>
    ${show && html`<dl class="rp-info">${[['App', info.app], ['Phone', info.phone], ['Course', info.course || 'None open'], ['Hole', info.hole ?? 'Not in a round'], ['Signal', info.online ? 'Yes' : 'No'], ['Recent errors', info.errors.length ? info.errors.join('; ') : 'None']].map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`}
    ${state && html`<p class="rp-say" role="status">${state}</p>`}
    <button class="main rp-send" disabled=${busy} onClick=${send}>${busy ? 'Sending…' : 'Send report'}</button>
    <p class="hint rp-alt">Or email <a href=${`mailto:${MAIL}`}>${MAIL}</a></p>
  </div></${Sheet}>`;
}

export function CreditsSheet({ onClose }) {
  const rows = [['Photos from above', 'USDA and USGS'], ['Course maps', html`© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors`], ['Scorecards', 'OpenGolfAPI'], ['Course rating and slope', 'GolfCourseAPI'], ['Hills and green slopes', 'US Geological Survey'], ['Wind and weather', 'National Weather Service'], ['Usual putts and greens', 'Shot Scope']];
  return html`<${Sheet} title="Map and data credits" onClose=${onClose}><dl class="u-credit">${rows.map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl></${Sheet}>`;
}

// When a screen breaks, the golfer gets a calm way out instead of a blank page. Their round is in storage, so a reload brings it back.
export function Safe({ children, name = 'app' }) {
  const [err, reset] = useErrorBoundary(e => { console.error("SAFE", e?.stack); crash(e, name); }), [box, setBox] = useState(false);
  if (!err) return children;
  return html`<div class="oops" role="alert"><div class="oops-in"><span class="oops-ic"><${Icon} name="flag"/></span><h2>Something went wrong on this screen</h2><p>Your round and scores are saved. Reloading usually fixes it.</p><button class="main" onClick=${() => location.reload()}>Reload</button><button class="quiet" onClick=${() => setBox(true)}>Tell us what happened</button><button class="plain" onClick=${reset}>Try without reloading</button><p class="oops-what">${String(err.message || err).slice(0, 140)}</p></div>${box && html`<${ReportSheet} error=${err} onClose=${() => setBox(false)}/>`}</div>`;
}

// For checking the screen above on a test server: ?boom=1 breaks the You page on purpose.
export function Boom() { if (/^(localhost|127\.)/.test(location.hostname) && new URLSearchParams(location.search).get('boom')) throw new Error('Test break: the You page could not draw.'); return null; }
export const useFlush = () => useEffect(() => { flushReports(); }, []);
