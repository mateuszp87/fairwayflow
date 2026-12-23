import { html, render, useState, useEffect, useMemo } from './vendor/preact.js';
import { httpApi } from './ui.mjs';
import { qr } from './qr.mjs';
import { EmailLogin, StaffTeam } from './staff-access.mjs';
import { Manage, Login } from './manage.mjs';
import { searchCourses, listAt } from '../shared/courses.mjs';

const still = globalThis.FF_STATIC?.live ? null : globalThis.FF_STATIC; // a copy of the site with no server
listAt(new URL('courses-us.json', import.meta.url));

const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

// The owner's code opens any course in the country, which is how to try the course side anywhere.
function AnyCourse() {
  const [text, setText] = useState(''), [found, setFound] = useState([]), [note, setNote] = useState('');
  useEffect(() => { if (text.trim().length < 2) { setFound([]); return; } const timer = setTimeout(() => searchCourses(text.trim()).then(r => setFound(r.filter(c => c.drawn === undefined || c.drawn >= 9).slice(0, 6)), () => setNote('Search did not go through. Try again.')), 180); return () => clearTimeout(timer); }, [text]);
  const go = async c => { setNote(`Opening ${c.name}…`); const r = await fetch('/api/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ c: c.id, name: c.name, region: c.region, bounds: c.bounds, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }) }).catch(() => null), out = await r?.json().catch(() => null); if (!r?.ok) return setNote(out?.error || 'No connection. Try again.'); location.href = `${location.pathname}?c=${out.c}`; };
  return html`<div class="any"><label for="any">Find your course</label><input id="any" type="search" value=${text} placeholder="Course name or town" autocomplete="off" onInput=${e => setText(e.target.value)}/>${note && html`<p role="status">${note}</p>`}${found.map(c => html`<button key=${c.id} class="quiet" onClick=${() => go(c)}><b>${c.name}</b><span>${c.region}</span></button>`)}</div>`;
}
// What people sent through the website and the app. Only the owner's code opens it.
function Inbox() {
  const [list, set] = useState(null), KIND = { map: 'Map fix', app: 'App list', course: 'Course', golfer: 'Golfer' };
  useEffect(() => { fetch('/api/staff/inbox').then(r => (r.ok ? r.json() : { list: [] })).then(r => set(r.list), () => set([])); }, []);
  if (!list?.length) return list ? html`<p class="hint">Messages from the website and map fixes from golfers show up here.</p>` : '';
  return html`<details class="inbox"><summary>${list.length} message${list.length === 1 ? '' : 's'} from the site and the app</summary><ul>${list.map((m, i) => html`<li key=${i}><b>${KIND[m.kind] || 'Message'}${m.course ? `: ${m.course}` : ''}</b><p>${m.note || ''}</p><small>${[m.name, m.email, new Date(m.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(', ')}</small></li>`)}</ul></details>`;
}
function App() {
  const [who, setWho] = useState(null), [course, setCourse] = useState(new URLSearchParams(location.search).get('c')), [list, setList] = useState([]), [map, setMap] = useState(null), [name, setName] = useState(store.get('ff-name') || 'Staff');
  useEffect(() => { fetch('/api/staff/me').then(r => r.json()).then(w => { setWho(w); if (w.course) setCourse(w.course); }); fetch('/api/courses').then(r => r.json()).then(r => setList(r.courses)); }, []);
  useEffect(() => { if (!course) return; setMap(null); fetch(`/api/map?c=${encodeURIComponent(course)}`).then(r => (r.ok ? r.json() : Promise.reject())).then(setMap, () => setCourse(null)); }, [course]);
  const api = useMemo(() => httpApi(course, 'staff'), [course, who?.staff]);
  if (!who) return html`<p class="loading">Opening…</p>`;
  if (!who.staff) return html`<${who.demo ? Login : EmailLogin} demo=${who.demo} onIn=${(n, out) => { store.set('ff-name', n); setName(n); setWho({ ...who, staff: true, ...out }); if (out?.course) setCourse(out.course); }}/>`;
  if (!course) return html`<main class="start"><div><h1>Which course?</h1></div>${!who.demo && html`<${AnyCourse}/>`}<ul>${list.filter(c => who.demo || c.region !== 'Example course').map(c => html`<li key=${c.id}><a href=${`/manage?c=${c.id}`}><img src=${`/photos/small/${c.id}.webp`} alt="" width="112" height="88"/><b>${c.name}</b><span>${c.region}</span></a></li>`)}</ul>${!who.demo && !who.course && !who.role && html`<${Inbox}/>`}</main>`;
  if (!map) return html`<p class="loading">Opening the course…</p>`;
  return html`<${Manage} key=${course} api=${api} map=${map} name=${name} team=${who.email && who.role === 'manager' ? html`<${StaffTeam} email=${who.email}/>` : null} role=${who.role || undefined} locked=${!!who.role && who.role !== 'manager'} qr=${qr} link=${k => `${location.origin}/play?c=${course}&k=${k}`}
    onLogout=${() => fetch('/api/staff/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(() => setWho({ ...who, staff: false }))}/>`;
}
const root = document.getElementById('app'), pick = new URLSearchParams(location.search).get('c');
if (!still) render(html`<${App}/>`, root);
else if (pick) location.replace(`${still.base}demo/?side=course`); // no server here, so show the pretend day
else { const endpoint = still.contactEndpoint; const hosted = endpoint && new URL(endpoint).protocol === 'https:' ? new URL('/manage/', endpoint).href : null; render(html`<${EmailLogin} hosted=${hosted}/>`, root); }
