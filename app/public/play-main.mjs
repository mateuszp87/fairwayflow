import { html, render, useState, useEffect } from './vendor/preact.js';
import { httpApi } from './ui.mjs';
import { Golfer } from './golfer.mjs';

const query = new URLSearchParams(location.search), course = query.get('c');
let key = query.get('k');
// Keep today's code for this visit and take it out of the address bar, so shared links do not carry it.
try { if (key) sessionStorage.setItem(`ff-${course}`, key); else key = sessionStorage.getItem(`ff-${course}`); } catch { /* private mode */ }
if (query.get('k')) history.replaceState(null, '', `?c=${encodeURIComponent(course)}`);

function Start() {
  const [list, setList] = useState(null), [error, setError] = useState(false);
  useEffect(() => { fetch(`${globalThis.FF_SERVER || ''}/api/courses`).then(r => r.json()).then(r => setList(r.courses)).catch(() => setError(true)); }, []);
  return html`<main class="start"><img src="logo-white.png" alt="Fairway Flow" width="180" height="106"/>
    <div><h1>Know where everyone is, and when you will finish</h1><p>Pick your course to see how it is moving right now.</p></div>
    ${error ? html`<p role="alert">No connection. Reload to try again.</p>` : html`<ul>${list?.map(c => html`<li key=${c.id}><a href=${`?c=${c.id}`}>${c.name}<span>${c.region}</span></a></li>`)}</ul>`}
    ${!globalThis.FF_SERVER && html`<p><a class="staff" href="/">About Fairway Flow</a></p>`}</main>`;
}

const root = document.getElementById('app');
if (!course) render(html`<${Start}/>`, root);
else fetch(`maps/${encodeURIComponent(course)}.json`).then(r => { if (!r.ok) throw 0; return r.json(); }).then(map => {
  document.title = `${map.name}, Fairway Flow`;
  render(html`<${Golfer} api=${httpApi(course)} map=${map} dayKey=${key} startJoin=${!!query.get('k')}/>`, root);
}).catch(() => render(html`<${Start}/>`, root));

if (!globalThis.FF_SERVER && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
