// The golfer app from the first screen: pick any course, carry on with a round, or look back at old ones.
import { html, render, useState, useEffect, useRef } from './vendor/preact.js';
import { httpApi, duration, saved } from './ui.mjs';
import { Golfer, Icon } from './golfer.mjs';
import { loadCourse } from '../shared/osm.mjs';
import { searchCourses, coursesNear, allCourses, listAt } from '../shared/courses.mjs';
import { quick, tileAt, inReach } from '../shared/aerial.mjs';
import { Draw } from './draw.mjs';
import * as R from './round.mjs';

const still = globalThis.FF_STATIC, server = still ? null : globalThis.FF_SERVER || ''; // the public copy of the site has no server, so rounds there are just for the golfer
const INSIDE = { w1568094616: 'pine-ridge' }; // courses that come with the app
const query = new URLSearchParams(location.search), KEPT = 'ff-courses', mapUrl = id => `${still ? '' : '/'}maps/${encodeURIComponent(id)}.json`;

// Courses people have opened stay on the phone, so they work without signal.
const kept = () => R.read(KEPT, []);
async function getCourse(c) {
  const id = INSIDE[c.id] || c.id, local = R.read(`ff-map-${id}`, null); if (local) { remember(local); return local; }
  if (!/^[wrn]\d+$/.test(id)) { const r = await fetch(mapUrl(id)); if (!r.ok) throw new Error('none'); const map = await r.json(); remember(map); return map; }
  if (!c.bounds) c = (await allCourses().catch(() => [])).find(x => x.id === id) || c; // a shared link only has the course's number
  const map = await loadCourse(c).catch(e => { e.course = c; throw e; }); remember(map); R.write(`ff-map-${id}`, map); return map;
}
function remember(map) { const list = [{ id: map.id, name: map.name, region: map.region, holes: map.holes.length, par: map.holes.reduce((n, h) => n + h.par, 0) }, ...kept().filter(x => x.id !== map.id)]; for (const x of list.splice(8)) saved.set(`ff-map-${x.id}`, null); R.write(KEPT, list); }
listAt(new URL('courses-us.json', import.meta.url));
// A small look at the course from above, for the list.
const look = c => { if (c.lat === undefined || c.lat < 17 || (c.lat > 49.4 && c.lon > -130) || c.lon > -66) return null; const z = 14, [x, y] = tileAt([c.lon, c.lat], z), size = 116, at = v => -Math.max(0, Math.min(size - 58, (v % 1) * size - 29)); return `background:url(${quick.url([z, Math.floor(x), Math.floor(y)])}) ${at(x)}px ${at(y)}px/${size}px #46553f`; };
const reason = e => ({ none: 'Nobody has drawn the holes for this course on the open map yet, so there is nothing to measure. Try another one for now.', big: 'That covers too much ground to open. Search for the course by its own name.', offline: 'No signal. Courses you have already opened still work.' }[e.message] || 'That course did not open. Try again in a moment.');

function Home({ open, busy, error }) {
  const [text, setText] = useState(''), [found, setFound] = useState(null), [note, setNote] = useState(''), [looking, setLooking] = useState(false), at = useRef(null), turn = useRef(0);
  const round = R.openRound(), past = R.pastRounds(), recent = kept();
  useEffect(() => { const q = text.trim(); if (q.length < 2) { setFound(null); return; } const mine = ++turn.current, timer = setTimeout(async () => { const slow = setTimeout(() => mine === turn.current && setLooking(true), 250); setNote(''); try { const r = await searchCourses(q, { at: at.current, early: r => { clearTimeout(slow); if (mine === turn.current) setFound(r); } }); if (mine === turn.current) setFound(r); } catch { if (mine === turn.current) setNote('Search needs a signal. Courses you have already opened are below.'); } clearTimeout(slow); if (mine === turn.current) setLooking(false); }, 160); return () => clearTimeout(timer); }, [text]);
  useEffect(() => { const t = setTimeout(() => allCourses().catch(() => {}), 600); return () => clearTimeout(t); }, []); // ready before anyone types
  const near = () => { if (!navigator.geolocation) return setNote('This browser will not share location. Search by name instead.'); setLooking(true); setNote(''); navigator.geolocation.getCurrentPosition(async p => { at.current = { lat: p.coords.latitude, lon: p.coords.longitude }; try { const r = await coursesNear(at.current.lat, at.current.lon); setText(''); setFound(r); if (!r.length) setNote('No courses within 40 miles. Try searching by name.'); } catch { setNote('That search did not go through. Try again in a moment.'); } setLooking(false); }, () => { setLooking(false); setNote('Location is off. Search by name instead.'); }, { timeout: 12_000, maximumAge: 300_000 }); };
  const item = c => html`<li key=${c.id}><button disabled=${!!busy} onClick=${() => open(c)}>${look(c) ? html`<span class="pinn look" style=${look(c)}></span>` : html`<span class="pinn"><${Icon} name="map-pin"/></span>`}<span><b>${c.name}</b><small>${c.miles !== undefined ? `${c.miles < 10 ? c.miles.toFixed(1) : Math.round(c.miles)} miles, ` : ''}${c.region}${c.holes ? `, ${c.holes} holes, par ${c.par}` : ''}</small>${c.drawn !== undefined && c.drawn < 9 ? html`<small class="soon">Holes not mapped yet</small>` : ''}</span>${busy === c.id ? html`<em>Opening…</em>` : html`<${Icon} name="chevron-right"/>`}</button></li>`;
  return html`<main class="a-home"><header><a href=${still?.base || '/'}><img src=${new URL('logo.png', import.meta.url).href} alt="Fairway Flow home" width="118" height="70"/></a></header>
    <h1>Where are you playing?</h1>
    <form class="a-find" role="search" onSubmit=${e => e.preventDefault()}><label class="sr" for="q">Course name</label><${Icon} name="search"/><input id="q" type="search" value=${text} autocomplete="off" placeholder="Course name or town" onInput=${e => setText(e.target.value)}/></form>
    <button class="quiet near" onClick=${near}><${Icon} name="locate-fixed"/>Courses near me</button>
    ${error && html`<p class="error" role="alert">${error}</p>`}${note && html`<p class="why" role="status">${note}</p>`}${looking && html`<p class="why" role="status">Looking…</p>`}
    ${found && !looking && html`<section><h2>${found.length ? (text ? 'Courses' : 'Near you') : 'No course by that name'}</h2>${found.length ? html`<ul class="a-courses">${found.map(item)}</ul>` : html`<p class="why">Try the town, or fewer words.</p>`}</section>`}
    ${!found && round && !round.done && html`<button class="resume" onClick=${() => open({ id: round.course, name: round.name })}><span><b>Carry on at ${round.name}</b><small>Hole ${round.hole}${Object.keys(round.scores).length ? `, ${Object.keys(round.scores).length} holes scored` : ''}</small></span><${Icon} name="chevron-right"/></button>`}
    ${!found && recent.length > 0 && html`<section><h2>Your courses</h2><ul class="a-courses">${recent.map(item)}</ul></section>`}
    ${!found && past.length > 0 && html`<section><h2>Last round</h2><p class="lastone"><b>${past[0].strokes}</b><span>${past[0].name}<small>${R.toPar(past[0].strokes - past[0].par)} for ${past[0].holes} holes${past[0].minutes ? `, ${duration(past[0].minutes)}` : ''}</small></span></p></section>`}
    ${!found && !recent.length && html`<ul class="what"><li><${Icon} name="crosshair"/><span><b>Yardages to every green</b>Front, middle and back, from where you stand</span></li><li><${Icon} name="clipboard-list"/><span><b>A card for your group</b>Scores, putts, fairways and skins</span></li><li><${Icon} name="clock"/><span><b>Waits and your finish time</b>At courses that use Fairway Flow</span></li></ul>`}
    <p class="foot">Free, with no account. Your scores stay on this phone. Course maps © OpenStreetMap.</p></main>`;
}

function App() {
  const [map, setMap] = useState(null), [live, setLive] = useState(false), [busy, setBusy] = useState(null), [error, setError] = useState(''), [draw, setDraw] = useState(null), key = useRef(query.get('k'));
  const open = async c => {
    setBusy(c.id); setError('');
    try {
      const m = await getCourse(c), on = server === null ? false : await fetch(`${server}/api/courses`).then(r => r.json()).then(r => r.courses.some(x => x.id === m.id)).catch(() => false);
      try { if (key.current) sessionStorage.setItem(`ff-${m.id}`, key.current); else key.current = sessionStorage.getItem(`ff-${m.id}`); } catch { /* private mode */ } // today's code stays out of the address bar, so shared links do not carry it
      setLive(on); setMap(m); document.title = `${m.name}, Fairway Flow`; history.replaceState(null, '', `${location.pathname}?c=${encodeURIComponent(m.id)}`);
    } catch (e) { if (e.elements && e.course?.bounds && inReach({ origin: e.course })) setDraw({ c: e.course, elements: e.elements }); else setError(reason(e)); } setBusy(null);
  };
  useEffect(() => { const c = query.get('c'); if (c) open({ id: c }); }, []);
  const api = useRef(null); if (map && live && api.current?.id !== map.id) api.current = { id: map.id, api: httpApi(map.id) };
  if (draw && !map) return html`<${Draw} ...${draw} onBack=${() => setDraw(null)} onDone=${m => { remember(m); R.write(`ff-map-${m.id}`, m); setDraw(null); open({ id: m.id }); }}/>`;
  if (!map) return query.get('c') && busy && !error ? html`<p class="loading">Opening the course…</p>` : html`<${Home} open=${open} busy=${busy} error=${error}/>`;
  const round = R.openRound();
  return html`<${Golfer} key=${map.id} api=${live ? api.current.api : null} map=${map} dayKey=${key.current} startJoin=${!!query.get('k')} first=${round?.course === map.id ? round : null} onHome=${() => { setMap(null); key.current = null; history.replaceState(null, '', location.pathname); document.title = 'Fairway Flow'; }}/>`;
}
render(html`<${App}/>`, document.getElementById('app'));
if (!globalThis.FF_SERVER && 'serviceWorker' in navigator) navigator.serviceWorker.register(still ? `${still.base}sw.js` : '/sw.js').catch(() => {});
