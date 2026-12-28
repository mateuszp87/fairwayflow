// The golfer app from the first screen: pick any course, carry on with a round, or look back at old ones.
import './theme.mjs'; // light or dark, before anything draws
import { html, render, useState, useEffect, useRef } from './vendor/preact.js';
import { fillCourse } from '../shared/ratings.mjs';
import { httpApi, duration, saved, Sheet } from './ui.mjs';
import { Golfer, Icon, TABS } from './golfer.mjs';
import { You } from './you.mjs';
import { loadCourse } from '../shared/osm.mjs';
import { sunset } from '../shared/club.mjs';
import { searchCourses, coursesNear, allCourses, listAt } from '../shared/courses.mjs';
import { quick, tileAt, inReach } from '../shared/aerial.mjs';
import { findCard, withCard } from '../shared/scorecard.mjs';
import { Draw } from './draw.mjs';
import { GolfMap } from './map.mjs';
import { groundOf } from '../shared/ground.mjs';
import { Logo, Loading } from './walkers.mjs';
import * as R from './round.mjs';
import { Invites, useAccount, actApi } from './friends.mjs';
import { Activity, useWaiting, Av } from './act.mjs';
import { Safe, watch, flushReports } from './help.mjs';
import { Ready } from './checkin.mjs';
import { Welcome } from './welcome.mjs';
import { AllCourses, notCourse } from './nearmap.mjs';
import { weatherAt } from '../shared/ground.mjs';
import { teeSpots } from '../shared/teebox.mjs';
import { cupOf } from './map.mjs';
import { coursePack, watchRound } from './watch-pack.mjs';

watch(); flushReports();

const still = globalThis.FF_STATIC, server = still && !still.live ? null : globalThis.FF_SERVER || ''; // a copy of the site with no server still works, but rounds there are just for the golfer
const INSIDE = { w1568094616: 'pine-ridge' }; // courses that come with the app
const query = new URLSearchParams(location.search), KEPT = 'ff-courses', mapUrl = id => `${still ? '' : '/'}maps/${encodeURIComponent(id)}.json`;

// Courses people have opened stay on the phone, so they work without signal.
const kept = () => R.read(KEPT, []);
async function getCourse(c) {
  const id = INSIDE[c.id] || c.id, [base, which] = id.split('_'), local = R.read(`ff-map-${id}`, null); if (local) { remember(local); return local; }
  if (!/^[wrn]\d+(_\d)?$/.test(id) && !/^x[0-9a-f]{12}$/.test(id)) { const r = await fetch(mapUrl(id)).catch(() => { throw new Error('offline'); }); if (!r.ok) throw new Error('link'); const map = await r.json(); remember(map); return map; }
  if (/^x/.test(id)) { if (server === null) throw new Error('none'); const r = await fetch(`${server}/api/map?c=${id}`).catch(() => null); if (!r?.ok) throw new Error(r ? 'gone' : 'offline'); const map = await r.json(); remember(map); R.write(`ff-map-${id}`, map); return map; } // marked by hand on a friend's phone
  if (!c.bounds) c = (await allCourses().catch(() => [])).find(x => x.id === base) || c; // a shared link only has the course's number
  const map = await loadCourse(which ? { ...c, id, which: +which } : c).catch(e => { e.course = c; throw e; }); remember(map); R.write(`ff-map-${id}`, map); return map;
}
// The real scorecard arrives a moment after the course opens. Once a round has started its tees stay as they are.
// Ratings for tees the card has none for, from our server (which keeps GolfCourseAPI's privately). Kept on the phone a month.
// Never holds up the course for more than a moment, and a course the server doesn't know yet joins its nightly list.
const rated = async m => {
  const want = !m?.tees?.length || m.card?.by === 'OpenGolfAPI' || m.card?.by === 'the club' || m.tees.some(t => !t.men || !t.women || t.about || !t.nines) || m.holes?.every(h => !h.hcp);
  if (server === null || !m?.holes?.length || !want || !/^[\w-]{1,40}$/.test(String(m.id))) return m;
  const k = `ff-gca2-${m.id}`, kept = R.read(k, null); let tees = kept && Date.now() - kept.at < 30 * 864e5 ? kept.tees : null, place = kept?.place || null;
  if (!tees) try { const ctl = new AbortController(), stop = setTimeout(() => ctl.abort(), 2500), o = m.origin || {}, r = await fetch(`${server}/api/ratings?${new URLSearchParams({ c: m.id, name: m.name || '', region: m.region || '', lat: o.lat ?? '', lon: o.lon ?? '' })}`, { signal: ctl.signal }); clearTimeout(stop); const j = r.ok ? await r.json() : null; tees = j?.tees || []; place = j?.place || null; if (j && !j.queued) R.write(k, { at: Date.now(), tees, place }); } catch { tees = []; }
  fillCourse(m, tees); if (!m.region && place?.city) m.region = [place.city, place.state].filter(Boolean).join(', '); if (place?.address) m.place = place; return m;
};
const typed = map => { const c = R.read(`ff-mycard-${map.id}`, null); if (c?.holes?.length === map.holes.length) Object.assign(map, { tees: c.tees, holes: map.holes.map((h, i) => ({ ...h, ...c.holes[i] })), card: { by: 'you' } }); return R.withRates(map); };
async function dress(map, tell) {
  if (map.card || !/^[wrnx]/.test(map.id) || !map.origin) return; const key = `ff-nocard-${map.id}`; if (Date.now() - R.read(key, 0) < 7 * 864e5) return;
  let found; try { found = await findCard(map); } catch { return; } // no signal, or today's share of lookups is used up: ask again next time
  if (!found) return R.write(key, Date.now()); if (R.openRound()?.course === map.id && !R.openRound().done) return;
  Object.assign(map, withCard(map, found.card, { id: found.id })); if (!map.making) R.write(`ff-map-${map.id}`, map); remember(map); tell();
}
function remember(map) { const list = [{ id: map.id, name: map.name, region: map.region, holes: map.holes.length, par: map.holes.reduce((n, h) => n + h.par, 0), ...(map.origin ? { lat: map.origin.lat - map.h / map.origin.my / 2, lon: map.origin.lon + map.w / map.origin.mx / 2 } : {}), ...(map.mine ? { mine: true } : {}) }, ...kept().filter(x => x.id !== map.id)]; const open = R.openRound(), safe = x => x.mine || (open && !open.done && open.course === x.id); for (const x of list.slice(8).filter(x => !safe(x))) { saved.set(`ff-map-${x.id}`, null); list.splice(list.indexOf(x), 1); } R.write(KEPT, list); }
listAt(new URL('courses-us.json', import.meta.url));
// A small look at the course from above, for the list.
const look = c => { if (c.lat === undefined || c.lat < 17 || (c.lat > 49.4 && c.lon > -130) || c.lon > -66) return null; const z = 14, [x, y] = tileAt([c.lon, c.lat], z), size = 116, at = v => -Math.max(0, Math.min(size - 58, (v % 1) * size - 29)); return `background:url(${quick.url([z, Math.floor(x), Math.floor(y)])}) ${at(x)}px ${at(y)}px/${size}px #46553f`; };
const strokesOnly = o => { const l = Object.entries(o.scores).filter(([, s]) => s.strokes?.[0]), strokes = l.reduce((n, [, s]) => n + s.strokes[0], 0); return { holes: l.length, strokes, par: strokes, minutes: null, puttHoles: 0, gap: null, type: o.type, tee: o.tee }; };
// Going live: the server opens this course, then the group says it is here, or a friend's phone joins it with the code from the link.
const LIVE = id => `ff-live-${id}`, today = () => new Date().toDateString(), ask = async (action, body) => { const r = await fetch(`${server}/api/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null); if (!r) throw new Error('No signal. Try again in a moment.'); const out = await r.json().catch(() => ({})); if (!r.ok) throw new Error(out.error || 'That did not work. Try again.'); return out; };
// Where the phone is right now, if it will say within a few seconds. The server uses it to put the group on the course.
const whereNow = () => new Promise(done => { if (!navigator.geolocation) return done(null); const t = setTimeout(() => done(null), 9000); navigator.geolocation.getCurrentPosition(p => { clearTimeout(t); done({ lat: Math.round(p.coords.latitude * 1e4) / 1e4, lon: Math.round(p.coords.longitude * 1e4) / 1e4, acc: Math.round(p.coords.accuracy) }); }, () => { clearTimeout(t); done(null); }, { enableHighAccuracy: true, timeout: 8500, maximumAge: 30_000 }); });
async function openLive(map) { const bounds = { n: map.origin.lat, w: map.origin.lon, s: map.origin.lat - map.h / map.origin.my, e: map.origin.lon + map.w / map.origin.mx }; return (await ask('open', { c: map.id, name: map.name, region: map.region, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, bounds, map })).c; }
const reason = e => ({ link: 'That link does not work. Search for the course by name instead.', gone: 'That link has run out. Ask your friend for a new one.', none: 'Nobody has drawn the holes for this course on the open map yet, so there is nothing to measure. Try another one for now.', big: 'That covers too much ground to open. Search for the course by its own name.', offline: 'No signal. Courses you have already opened still work.' }[e.message] || 'That course did not open. Try again in a moment.');

// The first page shows a hole drawn the way the app draws every one of them, with its real contours.
function Page({ flat }) {
  if (flat) return html`<header class="h-top"><${Logo} w=${150} name=${!onSite} walk/><p>Know every yard.<br/>Know who is ahead.</p></header>`;
  return html`<${Wide}/>`;
}
function Wide() {
  const [m, set] = useState(null), [, redraw] = useState(0), g = useRef(null);
  useEffect(() => { let on = true; fetch(mapUrl('pine-ridge')).then(r => r.json()).then(map => { if (!on) return; g.current = groundOf(map, { base: import.meta.url }); g.current.watch.add(() => on && redraw(n => n + 1)); g.current.course(); set(map); }).catch(() => {}); return () => { on = false; }; }, []);
  const grid = g.current?.course().value || null; return html`<div class="h-page" aria-hidden="true">${m && html`<${GolfMap} map=${m} hole=${6} photo=${false} grid=${grid} you=${m.holes[5].path[0]} target=${R.aim(m.holes[5], m.holes[5].path[0])} show=${y => R.show(y / 1.09361)} lamp=${false} touch=${false} credit=${false} pad=${{ top: 60, bottom: 60, left: 90, right: 90 }}/>`}</div>`;
}
const wideNow = () => matchMedia('(min-width:900px)').matches;
const clock = t => t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
// A wide look at a course from above, for the card at the top of the home screen: six photo tiles around its middle.
function Above({ c }) {
  if (c.lat === undefined || c.lat < 17 || (c.lat > 49.4 && c.lon > -130) || c.lon > -66) return html`<div class="hm-photo hm-none"><${Icon} name="map-pin"/></div>`;
  // One level closer, drawn at half size: the same view with twice the detail on a phone screen.
  const z = 16, S = 128, [x, y] = tileAt([c.lon, c.lat], z), x0 = Math.floor(x) - 2, y0 = Math.floor(y) - 1, tiles = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) tiles.push(html`<img key=${i + '-' + j} alt="" src=${quick.url([z, x0 + i, y0 + j])} style=${`width:${S}px;height:${S}px;left:calc(50% + ${Math.round((x0 + i - x) * S)}px);top:calc(50% + ${Math.round((y0 + j - y) * S)}px)`}/>`);
  return html`<div class="hm-photo" aria-hidden="true">${tiles}</div>`;
}
const hello = () => { const h = new Date().getHours(); return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
// The golfer, first thing on Home: handicap and which way it went, the last round, and three numbers. Before any round, one line on what shows here.
function YouCard({ onYou }) {
  const list = R.pastRounds().filter(r => r.type !== 'practice');
  if (!list.length) return html`<button class="hm-you hm-you0" onClick=${onYou}><span class="hm-yi"><${Icon} name="flag"/></span><span><b>Your golf shows up here</b><small>Handicap, best score and trend, after your first round.</small></span><${Icon} name="chevron-right"/></button>`;
  const idx = R.myIndex(list), was = idx && !idx.own ? R.index(list.slice().sort((a, b) => b.when - a.when).slice(1)) : null, last = [...list].sort((a, b) => b.when - a.when)[0], year = new Date().getFullYear(), thisYear = list.filter(r => new Date(r.when).getFullYear() === year).length;
  const move = was && idx ? Math.round((Number(idx.value) - Number(was.value)) * 10) / 10 : 0, full = list.filter(r => r.holes >= 18 && r.strokes), best = full.length ? Math.min(...full.map(r => r.strokes)) : null;
  const fw = list.reduce((n, r) => (r.fairways ? [n[0] + r.fairways[0], n[1] + r.fairways[1]] : n), [0, 0]), days = Math.round((Date.now() - last.when) / 864e5), when = days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  const short = n => String(n || '').replace(/\s+(golf (club|course|links|resort)|country club|golf & country club)$/i, '');
  return html`<button class="hm-you" onClick=${onYou}>
    <span class="hm-yh"><small>Handicap</small>${idx ? html`<b>${idx.value}</b>` : html`<b class="none">Not yet</b>`}${move ? html`<em class=${move < 0 ? 'dn' : 'up'}>${move < 0 ? `Down ${-move}` : `Up ${move}`} since last round</em>` : idx ? html`<em>${idx.own ? 'Your own number' : `From ${idx.from} rounds`}</em>` : html`<em>Needs 3 rounds on rated tees</em>`}</span>
    <span class="hm-yl"><small>Last round</small><b>${last.strokes || '–'}<i>${last.holes < 18 ? ` (${last.holes})` : ''}</i></b><em>${short(last.name)}, ${when}</em></span>
    <span class="hm-ys"><span><b>${best ?? '–'}</b><small>Best</small></span><span><b>${thisYear}</b><small>Rounds in ${year}</small></span><span><b>${fw[1] ? `${Math.round((100 * fw[0]) / fw[1])}%` : '–'}</b><small>Fairways</small></span></span>
  </button>`;
}
// Friends on Home: who is out now, then the last two rounds. Signed out, one line on what friends add.
function FriendsStrip({ me, onAll, onYou }) {
  const [d, setD] = useState(null);
  useEffect(() => { if (!me) return; let on = true; actApi.feed().then(x => on && setD(x)).catch(() => {}); return () => { on = false; }; }, [me?.id]);
  const toPar = n => (n === 0 ? 'E' : n > 0 ? `+${n}` : `−${-n}`), first = w => w.name.split(' ')[0], short = n => String(n || '').replace(/\s+(golf (club|course|links|resort)|country club|golf & country club)$/i, '');
  const dayOf = ms => { const t = Math.floor((Date.now() - ms) / 864e5); return t < 1 ? 'Today' : t === 1 ? 'Yesterday' : new Date(ms).toLocaleDateString('en-US', { weekday: t < 6 ? 'long' : undefined, month: 'short', day: 'numeric' }); };
  if (!me) return html`<button class="hm-fr0" onClick=${onYou}><span class="hm-yi"><${Icon} name="users"/></span><span><b>Golf with friends</b><small>Sign in to see their rounds here and keep one card for the group.</small></span><${Icon} name="chevron-right"/></button>`;
  if (!d) return null;
  const rows = [...d.playing.map(l => ({ k: 'l' + l.who.id, who: l.who, live: true, text: html`<b>${first(l.who)}</b> is out now${l.hole ? `, hole ${l.hole}` : ''}`, sub: `${toPar(l.strokes - l.par)} thru ${l.line.length}` })), ...d.posts.filter(p => !p.mine).map(p => ({ k: p.who.id + p.id, who: p.who, text: html`<b>${first(p.who)}</b> shot ${p.strokes} at ${short(p.name)}`, sub: `${dayOf(p.when)}${typeof p.net === 'number' ? `, net ${Math.round(p.net)}` : ''}` }))].slice(0, 2);
  if (!rows.length) return html`<button class="hm-fr0" onClick=${onAll}><span class="hm-yi"><${Icon} name="users"/></span><span><b>No friend rounds yet</b><small>Add friends and their rounds show here.</small></span><${Icon} name="chevron-right"/></button>`;
  return html`<section class="hm-fr"><div class="hm-head"><h2>Friends</h2><button class="hm-link" onClick=${onAll}>See all</button></div><ul>${rows.map(r => html`<li key=${r.k}><button onClick=${onAll}><${Av} who=${r.who} size=${40}/><span><span class="hm-frt">${r.text}</span><small>${r.live && html`<i class="hm-live"></i>`}${r.sub}</small></span><${Icon} name="chevron-right"/></button></li>`)}</ul></section>`;
}
// A few courses close by, side by side. The map has the rest.
function NearRow({ list, far, miles, open, busy, onMap, title, all }) {
  return html`<section class="hm-near"><div class="hm-head"><h2>${title}</h2>${all && html`<button class="hm-link" onClick=${onMap}>${all}</button>`}</div><div class="hm-row">${list.map(c => html`<button key=${c.id} class="hm-nc" disabled=${!!busy} onClick=${() => open(c)}><${Above} c=${c}/><span class="hm-ncin"><b>${c.name}</b><small>${busy === c.id ? 'Opening…' : far(c) !== undefined ? miles(far(c)) : c.region}</small></span></button>`)}${onMap && html`<button class="hm-nc hm-ncmap" onClick=${onMap}><span class="hm-ncm"><${Icon} name="map"/></span><span class="hm-ncin"><b>Every course</b><small>On the map</small></span></button>`}</div></section>`;
}
function Home({ open, busy, error, ask = '', onYou }) {
  const [wide, setWide] = useState(wideNow); useEffect(() => { const q = matchMedia('(min-width:900px)'), f = () => setWide(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  const [text, setText] = useState(''), [found, setFound] = useState(null), [note, setNote] = useState(''), [looking, setLooking] = useState(false), at = useRef(null), turn = useRef(0), nearby = useRef(false);
  const [gone, setGone] = useState(false), [, again] = useState(0), box = useRef(), round = R.openRound(), recent = kept(), [around, setAround] = useState(null), [allowed, setAllowed] = useState(saved.get('ff-location')), [here, setHere] = useState(null), [sky, setSky] = useState(null), [big, setBig] = useState(false), [act, setAct] = useState(false), account = useAccount(), waiting = useWaiting(act ? null : account.me);
  useEffect(() => { const q = text.trim(); if (nearby.current) { nearby.current = false; return; } if (q.length < 2) { setFound(null); return; } const mine = ++turn.current, timer = setTimeout(async () => { const slow = setTimeout(() => mine === turn.current && setLooking(true), 250); setNote(''); try { const r = await searchCourses(q, { at: at.current, early: r => { clearTimeout(slow); if (mine === turn.current) setFound(r); } }); if (mine === turn.current) setFound(r); } catch { if (mine === turn.current) setNote('Search needs a signal. Courses you have already opened are below.'); } clearTimeout(slow); if (mine === turn.current) setLooking(false); }, 160); return () => clearTimeout(timer); }, [text]);
  useEffect(() => { const t = setTimeout(() => allCourses().catch(() => {}), 600); return () => clearTimeout(t); }, []); // ready before anyone types
  useEffect(() => { if (allowed === 'on') near(true); }, []); // location already allowed: the nearby list fills itself
  useEffect(() => { const f = () => { const a = saved.get('ff-location'); setAllowed(a); if (a === 'on') near(true); }; addEventListener('ff-welcomed', f); return () => removeEventListener('ff-welcomed', f); }, []); // just said yes on the first-open screens
  // The weather where the golfer is, kept for half an hour. Only in the US, where the National Weather Service covers it.
  useEffect(() => { if (!here) return; const k = R.read('ff-sky', null); if (k && Date.now() - k.at < 30 * 60e3 && Math.abs(k.lat - here.lat) < 0.2 && Math.abs(k.lon - here.lon) < 0.2) return setSky(k.w); weatherAt(here.lat, here.lon).then(w => { if (!w) return; const words = (w.words || '').toLowerCase(), keep = { f: w.f, mph: w.mph, words: words && words[0].toUpperCase() + words.slice(1) }; R.write('ff-sky', { at: Date.now(), lat: here.lat, lon: here.lon, w: keep }); setSky(keep); }).catch(() => {}); }, [here]);
  // Location is asked for once, here, with the reason. After a yes it stays on whenever the app is open, and the hole screens use it too.
  const near = (quiet = false) => { if (!navigator.geolocation) return setNote('This phone will not share location. Search by name instead.'); if (!quiet) setLooking(true); setNote(''); navigator.geolocation.getCurrentPosition(async p => { saved.set('ff-location', 'on'); setAllowed('on'); at.current = { lat: p.coords.latitude, lon: p.coords.longitude }; setHere(at.current); try { const r = await coursesNear(at.current.lat, at.current.lon); setAround(r.filter(c => !notCourse.test(c.name || '')).slice(0, 12)); if (!r.length) setNote('No courses within 40 miles. Try searching by name.'); } catch { if (!quiet) setNote('That search did not go through. Try again in a moment.'); } setLooking(false); }, e => { setLooking(false); if (e?.code === 1) { saved.set('ff-location', 'no'); setAllowed('no'); } if (!quiet) setNote('Location is off, so search by name. You can turn it on in Settings.'); }, { timeout: 12_000, maximumAge: 300_000 }); };
  // A round left open: finish it with the holes it has (it goes to your rounds), or delete it. Friends stop seeing it as live either way.
  const endRound = async how => { const o = R.openRound(); if (!o) return; globalThis.dispatchEvent?.(new CustomEvent('ff-left', { detail: { v: o } })); if (how === 'finish') { try { R.shelve(typed(await getCourse({ id: o.course })), o); } catch { /* no map to total it with; it stays open rather than being lost */ return; } } else R.forgetShots(o); R.write('ff-round', null); again(n => n + 1); };
  const far = c => (c.miles !== undefined ? c.miles : here && c.lat !== undefined ? Math.hypot((c.lat - here.lat) * 69, (c.lon - here.lon) * 69 * Math.cos((here.lat * Math.PI) / 180)) : undefined), miles = m => `${m < 10 ? m.toFixed(1) : Math.round(m)} miles`;
  const item = c => html`<li key=${c.id}><button disabled=${!!busy} onClick=${() => open(c)}>${look(c) ? html`<span class="pinn look" style=${look(c)}></span>` : html`<span class="pinn"><${Icon} name="map-pin"/></span>`}<span><b>${c.name}</b><small>${far(c) !== undefined ? `${miles(far(c))}, ` : ''}${c.region}${c.holes ? `, ${c.holes} holes, par ${c.par}` : ''}</small>${c.drawn !== undefined && c.drawn < 9 ? html`<small class="soon">Holes not mapped yet</small>` : ''}</span>${busy === c.id ? html`<em>Opening…</em>` : html`<${Icon} name="chevron-right"/>`}</button></li>`;
  // The card at the top: the course you last opened, or else the closest one.
  const mine = recent[0] || null, top = mine || around?.[0] || null, plays = top ? R.pastRounds().filter(r => r.course === top.id && r.type !== 'practice') : [], best = plays.filter(r => r.holes >= 18 && r.strokes).reduce((b, r) => Math.min(b, r.strokes), Infinity);
  const about = top && [plays.length ? `Played ${plays.length === 1 ? 'once' : `${plays.length} times`}${Number.isFinite(best) ? `, best ${best}` : ''}` : far(top) !== undefined ? miles(far(top)) : '', top.holes ? `${top.holes} holes, par ${top.par}` : top.region].filter(Boolean).join('. ');
  const name = (saved.get('ff-name') || '').split(' ')[0], set = here && sunset(here.lat, here.lon), weatherLine = [sky && `${sky.words ? `${sky.words}, ` : ''}${sky.f}°`, sky && sky.mph > 0 && `wind ${sky.mph} mph`, set && set > new Date() && `sunset ${clock(set)}`].filter(Boolean).join(', ');
  const others = around?.filter(c => c.id !== top?.id && !recent.some(x => x.id === c.id || x.name === c.name)).slice(0, 3) || [];
  return html`<main class="a-home hm">${wide && html`<${Page}/>`}<div class="h-in">
    <header class="hm-top"><${Logo} w=${96} name/><span class="hm-tr"><button class="hm-bell" onClick=${() => setAct(true)} aria-label=${waiting ? 'Activity, something new' : 'Activity'}><${Icon} name="bell"/>${waiting > 0 && html`<i></i>`}</button><button class="hm-me" onClick=${onYou} aria-label="You">${(name || account.me?.name || '').trim() ? (name || account.me.name).trim()[0].toUpperCase() : html`<${Icon} name="user"/>`}</button></span></header>
    ${weatherLine && html`<p class="hm-sky"><${Icon} name="sun"/>${weatherLine}</p>`}
    <h1>${hello()}${name ? `, ${name}` : ''}</h1><${Invites}/>${ask && html`<p class="h-ask" role="status">${ask}</p>`}
    <div class="hm-find"><form class="a-find" role="search" onSubmit=${e => e.preventDefault()}><label class="sr" for="q">Course name</label><${Icon} name="search"/><input id="q" ref=${box} type="search" value=${text} autocomplete="off" placeholder="Search courses" onInput=${e => setText(e.target.value)}/></form><button class="hm-map" onClick=${() => setBig(true)}><${Icon} name="map"/>Map</button></div>
    ${error && html`<p class="error" role="alert">${error}</p>`}${note && html`<p class="why" role="status">${note}</p>`}${looking && html`<p class="why" role="status">Looking…</p>`}
    ${found && !looking && html`<section><h2>${found.length ? (text ? 'Courses' : 'Near you') : 'No course by that name'}</h2>${found.length ? html`<ul class="a-courses">${found.map(item)}</ul>` : html`<p class="why">Try the town, or fewer words.</p>`}</section>`}
    ${!found && round && !round.done && (n => html`<section class="hm-resume"><p><b>You have a round going</b><small>${round.name}, ${n ? `${n} hole${n === 1 ? '' : 's'} scored` : `on hole ${round.hole}`}</small></p><button class="main" onClick=${() => open({ id: round.course, name: round.name })}>Continue round</button><div class="two">${n > 0 && html`<button class="quiet" onClick=${() => endRound('finish')}>Finish it here</button>`}<button class="quiet bad" onClick=${() => setGone(true)}>Delete round</button></div></section>`)(Object.values(round.scores || {}).filter(x => x?.strokes?.[0]).length)}
    ${gone && html`<${Sheet} title="Delete this round?" onClose=${() => setGone(false)}><p>The scores and shots from ${round?.name} are removed from this phone. This can’t be undone.</p><button class="main a-big bad" onClick=${() => { endRound('delete'); setGone(false); }}>Delete round</button><button class="quiet a-big" onClick=${() => setGone(false)}>Keep it</button></${Sheet}>`}
    ${!found && R.pastRounds().length > 0 && html`<${YouCard} onYou=${onYou}/>`}
    ${!found && top && html`<section class="hm-course"><${Above} c=${top}/><span class="hm-tag">${mine ? 'Your course' : 'Closest to you'}</span><div class="hm-cin"><h2>${top.name}</h2>${about && html`<p>${about}</p>`}<div class="hm-do"><button class="main" disabled=${!!busy} onClick=${() => open(top)}>${busy === top.id ? 'Opening…' : 'Play here'}</button>${mine && html`<button class="quiet" disabled=${!!busy} onClick=${() => { saved.set('ff-show', 'card'); open(top, 'course'); }}>Scorecard</button>`}</div></div></section>`}
    ${!found && !allowed && html`<section class="h-loc"><${Icon} name="map-pin"/><div><b>See courses near you</b><p>Find courses close by and get your yardages on the course. Only used while the app is open or during a round.</p><div class="h-loc-do"><button class="main" onClick=${() => near()}>Use my location</button><button class="word" onClick=${() => { saved.set('ff-location', 'later'); setAllowed('later'); }}>Not now</button></div></div></section>`}
    ${!found && others.length > 0 && html`<${NearRow} title="Near you" all="See on map" list=${others} far=${far} miles=${miles} open=${open} busy=${busy} onMap=${() => setBig(true)}/>`}
    ${!found && allowed && allowed !== 'on' && html`<button class="quiet near" onClick=${() => near()}><${Icon} name="locate-fixed"/>Courses near me</button>`}
    ${!found && !R.pastRounds().length && html`<${YouCard} onYou=${onYou}/>`}
    ${!found && html`<${FriendsStrip} me=${account.me} onAll=${() => setAct(true)} onYou=${onYou}/>`}
    ${!found && recent.length > 1 && html`<${NearRow} title="Your courses" list=${recent.slice(1, 6)} far=${far} miles=${miles} open=${open} busy=${busy}/>`}
    <p class="foot">Free, no account needed. Your scores stay on this phone${server === null ? '' : ' unless you sign in to back them up'}. Course maps © OpenStreetMap. Scorecards from OpenGolfAPI and GolfCourseAPI.</p></div>
    ${big && html`<${AllCourses} at=${here} busy=${busy} onClose=${() => setBig(false)} onOpen=${c => open(c)}/>`}</main>${act && html`<${Activity} onClose=${() => setAct(false)}/>`}`;
}

// On the website the app has a way back to the site, and to the list of courses. The installed app does not need one.
const onSite = !globalThis.FF_NATIVE && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone, SITE = still?.base || '/';
const Strip = ({ name, onHome }) => html`<nav class="strip" aria-label="Fairway Flow website"><a class="st-logo" href=${SITE}><img src=${new URL('logo.png', import.meta.url).href} alt="Fairway Flow home page" width="75" height="44"/></a><a class="st-home" href=${SITE}><${Icon} name="arrow-left"/><span>Back to the website</span><span class="tiny">Website</span></a>${name ? html`<p>${name}</p>` : ''}<div>${onHome && html`<button onClick=${onHome}>All courses</button>`}<a class="st-get" href=${`${SITE}get-app`}>Get the app</a></div></nav>`;
// Rounds live on this phone, so ask the browser not to clear them.
navigator.storage?.persist?.().catch(() => {});

// The same tabs before a course is open. Play carries on with a round, or asks for a course first.
function Shell({ open, busy, error }) {
  const [tab, setTab] = useState(location.hash === '#you' ? 'you' : 'course'), [, redraw] = useState(0), [ask, setAsk] = useState(''), go = k => { const round = R.openRound(); if (k !== 'course' && k !== 'you') { if (round && !round.done) return open({ id: round.course, name: round.name }, k); setTab('course'); setAsk({ hole: 'Pick a course and you are ready to play.', pace: 'Your pace shows once you start a round. Pick a course first.', card: 'Your card starts when you start a round. Pick a course first.' }[k]); return; } setAsk(''); setTab(k); };
  return html`<div class="golfer g-shell"><section class="g-page"><${Safe} name=${tab}>${tab === 'you' ? html`<${You} redraw=${redraw}/>` : html`<${Home} open=${open} busy=${busy} error=${error} ask=${ask} onYou=${() => go('you')}/>`}</${Safe}></section>${tab === 'course' && html`<${Welcome}/>`}<nav class="g-tabs" aria-label="App">${TABS.map(([k, label, pic]) => html`<button key=${k} data-k=${k} aria-current=${tab === k ? 'page' : null} onClick=${() => go(k)}><${Icon} name=${pic}/><span>${label}</span></button>`)}</nav></div>`;
}
function App() {
  const [map, setMap] = useState(null), [, redraw] = useState(0), [any, setAny] = useState(false), [live, setLive] = useState(false), [busy, setBusy] = useState(null), [error, setError] = useState(''), [draw, setDraw] = useState(null), key = useRef(query.get('k')), mate = useRef(query.get('g')), [note, setNote] = useState('');
  // A course's confirmation text links here with ?ready, to get set up before the round. Today's code only comes from the sign at the course.
  const [ready, setReady] = useState(query.has('ready') && !query.get('k'));
  const [byLink, setByLink] = useState(false); // joined a friend's group from their link: location comes on in the same step, like checking in
  const [first, setFirst] = useState(null), open = async (c, at = null) => {
    setBusy(c.id); setError(''); setNote('');
    try {
      const m = await rated(typed(await getCourse(c))), can = server === null ? null : await fetch(`${server}/api/courses`).then(r => r.json()).catch(() => null); let on = !!can?.courses.some(x => x.id === m.id) || (!!can && R.read(LIVE(m.id), null) === today()); setAny(!!can?.any);
      if (can && mate.current) { try { await httpApi(m.id).post('mate', { code: mate.current }); R.write(LIVE(m.id), today()); on = true; setByLink(true); setNote('You are in. Your scores and your friends’ scores show on everyone’s card.'); } catch (e) { setNote(e.message); } mate.current = null; }
      try { if (key.current) sessionStorage.setItem(`ff-${m.id}`, key.current); else key.current = sessionStorage.getItem(`ff-${m.id}`); } catch { /* private mode */ } // today's code stays out of the address bar, so shared links do not carry it
      setFirst(at); setLive(on); setMap(m); dress(m, () => redraw(n => n + 1)); document.title = `${m.name}, Fairway Flow`; { const url = `${location.pathname}?c=${encodeURIComponent(m.id)}`; if (history.state?.in || new URLSearchParams(location.search).get('c')) history.replaceState({ in: true }, '', url); else history.pushState({ in: true }, '', url); }
    } catch (e) { if (e.elements && e.course?.bounds && inReach({ origin: e.course })) setDraw({ c: e.course, elements: e.elements }); else { setError(reason(e)); if (map) setNote(reason(e)); } } setBusy(null);
  };
  useEffect(() => { const c = query.get('c'); if (c) open({ id: c }); }, []);
  useEffect(() => { const f = () => redraw(n => n + 1); addEventListener('ff-round', f); return () => removeEventListener('ff-round', f); }, []);
  // Apple Watch: the courses played lately go to the watch, so a round can start there without the phone.
  // A round started on the watch opens here as the open round, with the watch's own id, then its scores come in.
  useEffect(() => {
    const W = globalThis.FF_NATIVE?.companion; if (!W?.library) return;
    const packs = kept().slice(0, 4).map(c => R.read(`ff-map-${c.id}`, null)).filter(Boolean).map(m => { const last = R.pastRounds().find(x => x.course === m.id)?.tee, tee = m.tees?.find(t => t.name === last) || m.tees?.[Math.floor(((m.tees?.length || 1) - 1) / 2)]; try { return coursePack(m, { tee, units: R.units() === 'metres' ? 'metres' : 'yards', phone: m.info?.phone || null, teeSpots: h => teeSpots(m, h), cup: h => cupOf(m.holes[h - 1]), hazards: (h, from) => R.hazards(m, m.holes[h - 1], from), rate: R.rateOf }); } catch { return null; } }).filter(Boolean);
    if (packs.length) W.library(packs);
    let on = true;
    const take = async () => {
      const items = (await W.pending().catch(() => [])).filter(x => x.kind === 'start'), item = items.sort((a, b) => (b.at || 0) - (a.at || 0))[0]; if (!on || !item) return;
      const open1 = R.openRound(), m = R.read(`ff-map-${item.course}`, null);
      if (open1 && String(open1.id) === String(item.roundId)) { W.ack(items.map(x => x.id)).catch(() => {}); return; }
      if (!m) return; // the phone has not got that course any more; the watch keeps the round and its scores
      const round = watchRound(R.newRound, m, item); if (!round) return;
      if (open1 && !open1.done && Object.values(open1.scores || {}).some(x => x?.strokes?.[0])) { try { R.shelve(typed(await getCourse({ id: open1.course })), open1); } catch { /* kept as it is */ } }
      R.write('ff-round', round); W.ack(items.map(x => x.id)).catch(() => {});
      go.current({ id: m.id });
    };
    take(); const stop = W.queued?.(take);
    return () => { on = false; stop?.(); };
  }, []);
  // The browser's own back button goes from a course to the list, the way anyone would expect.
  useEffect(() => { const back = () => { const c = new URLSearchParams(location.search).get('c'); if (!c) { setMap(null); key.current = null; document.title = 'Fairway Flow'; } else if (!on.current) go.current({ id: c }); }; addEventListener('popstate', back); return () => removeEventListener('popstate', back); }, []);
  const on = useRef(null), go = useRef(open); on.current = map; go.current = open;
  // A round left open at another course is kept in Rounds before a new one starts.
  const shelve = async () => { const o = R.unfinished(map.id); if (!o) return; globalThis.dispatchEvent?.(new CustomEvent('ff-left', { detail: { v: o } })); /* friends stop seeing it as live */ try { R.shelve(typed(await getCourse({ id: o.course })), o); } catch { /* its map is gone and there is no signal: keep the strokes alone */ R.write('ff-rounds', [{ id: o.id, course: o.course, name: o.name, region: o.region, when: Date.now(), ...strokesOnly(o) }, ...R.pastRounds().filter(x => x.id !== o.id)].slice(0, 200)); } remember(map); };
  const api = useRef(null); if (map && live && api.current?.id !== map.id) api.current = { id: map.id, api: httpApi(map.id) };
  // Start sharing a round that is being set up. A course marked by hand gets a name of its own, so the round moves to that one.
  const goLive = async o => { const id = await openLive(map); if (id !== map.id) { const named = { ...map, id }; R.write(`ff-map-${id}`, named); remember(named); } const { badge, ...how } = o, where = o.where === undefined ? await whereNow() : o.where, res = await httpApi(id).post('start', { ...how, where }); if (res?.near) return { near: res.near, where }; if (badge) await httpApi(id).post('badge', badge).catch(() => {}); R.write(LIVE(id), today()); if (id === map.id) { setLive(true); return { map, seen: res?.seen }; } const named = { ...map, id }; return { moved: named }; };
  const move = (named, round) => { R.write('ff-round', round); setMap(named); setLive(true); history.replaceState(null, '', `${location.pathname}?c=${id(named)}`); }, id = m => encodeURIComponent(m.id);
  if (draw && !map) return html`<${Draw} ...${draw} onBack=${() => setDraw(null)} onDone=${m => { remember(m); R.write(`ff-map-${m.id}`, m); setDraw(null); open({ id: m.id }); }}/>`;
  if (!map) return query.get('c') && busy && !error ? html`<${Loading}>Opening the course…</${Loading}>` : html`${onSite && wideNow() && html`<${Strip}/>`}<${Shell} open=${open} busy=${busy} error=${error}/>`;
  const round = R.openRound(), leave = () => { setMap(null); key.current = null; history.replaceState(null, '', location.pathname); document.title = 'Fairway Flow'; }, out = round?.course === map.id && round.began && !round.done;
  return html`${onSite && html`<${Strip} name=${map.name} onHome=${out ? null : leave}/>`}<${Safe} name="round"><${Golfer} joinCode=${query.get('j')} locateNow=${byLink} key=${map.id} start=${first || ((round?.course === map.id && !round.done) || query.get('k') || query.get('g') ? 'hole' : 'course')} api=${live ? api.current.api : null} map=${map} dayKey=${key.current} startJoin=${!!query.get('k')} goLive=${any ? goLive : null} outNow=${any ? id => fetch(`${server}/api/now?c=${encodeURIComponent(id)}`).then(r => r.json()) : null} onMove=${move} hello=${note} onCard=${c => { R.write(`ff-mycard-${map.id}`, c); typed(map); redraw(n => n + 1); }} link=${g => `${location.origin}${location.pathname}?c=${encodeURIComponent(map.id)}&g=${g}`} shelve=${shelve} first=${round?.course === map.id ? round : null} onHome=${leave} onWhich=${k => open({ id: `${map.id.split('_')[0]}_${k}` })}/></${Safe}>${ready && html`<div class="golfer" style="display:contents"><${Ready} map=${map} onClose=${() => setReady(false)}/></div>`}`;
}
render(html`<${App}/>`, document.getElementById('app'));
if (!globalThis.FF_SERVER && 'serviceWorker' in navigator) navigator.serviceWorker.register(still ? `${still.base}sw.js` : '/sw.js').then(() => navigator.serviceWorker.ready).then(w => setTimeout(() => w.active?.postMessage({ keep: [...new Set([`${location.origin}${location.pathname}`, ...performance.getEntriesByType('resource').map(e => e.name)])] }), 3500)).catch(() => {});
