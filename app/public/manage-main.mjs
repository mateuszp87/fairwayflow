import { html, render, useState, useEffect, useMemo } from './vendor/preact.js';
import qrcode from './vendor/qr.js';
import { httpApi } from './ui.mjs';
import { Manage, Login } from './manage.mjs';

const still = globalThis.FF_STATIC; // the public copy of the site, which has no server

const qr = url => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ scalable: true, margin: 2 }); };
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

function App() {
  const [who, setWho] = useState(null), [course, setCourse] = useState(new URLSearchParams(location.search).get('c')), [list, setList] = useState([]), [map, setMap] = useState(null), [name, setName] = useState(store.get('ff-name') || 'Staff');
  useEffect(() => { fetch('/api/staff/me').then(r => r.json()).then(setWho); fetch('/api/courses').then(r => r.json()).then(r => setList(r.courses)); }, []);
  useEffect(() => { if (!course) return; setMap(null); fetch(`/maps/${encodeURIComponent(course)}.json`).then(r => (r.ok ? r.json() : Promise.reject())).then(setMap, () => setCourse(null)); }, [course]);
  const api = useMemo(() => httpApi(course, 'staff'), [course, who?.staff]);
  if (!who) return html`<p class="loading">Opening…</p>`;
  if (!who.staff) return html`<${Login} demo=${who.demo} onIn=${n => { store.set('ff-name', n); setName(n); setWho({ ...who, staff: true }); }}/>`;
  if (!course) return html`<main class="start"><div><h1>Which course?</h1></div><ul>${list.map(c => html`<li key=${c.id}><a href=${`/manage?c=${c.id}`}><img src=${`/photos/small/${c.id}.webp`} alt="" width="112" height="88"/><b>${c.name}</b><span>${c.region}</span></a></li>`)}</ul></main>`;
  if (!map) return html`<p class="loading">Opening the course…</p>`;
  return html`<${Manage} key=${course} api=${api} map=${map} name=${name} qr=${qr} link=${k => `${location.origin}/play?c=${course}&k=${k}`}
    onLogout=${() => fetch('/api/staff/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(() => setWho({ ...who, staff: false }))}/>`;
}
const root = document.getElementById('app'), pick = new URLSearchParams(location.search).get('c');
if (!still) render(html`<${App}/>`, root);
else if (!pick) render(html`<${Login} offline/>`, root);
else {
  globalThis.FF_PREVIEW = true;
  const [map, { Morning }] = await Promise.all([fetch('maps/bandon.json').then(r => r.json()), import('./morning.mjs')]);
  render(html`<p class="demo-note">A made-up morning. <a href=${still.base}>Back to the site</a></p><${Manage} api=${new Morning(map).api('staff')} map=${map} name="You" canPrint=${false}/>`, root);
}
