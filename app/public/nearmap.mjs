// The map of courses: every course in the US on a plain street map, grouped when you zoom out.
// The map itself is OpenFreeMap (free, no key, no limits) drawn by MapLibre, which ships with the app.
import { html, useState, useEffect, useRef } from './vendor/preact.js';
import { Icon } from './golfer.mjs';
import { allCourses, searchCourses } from '../shared/courses.mjs';

const BASE = new URL('vendor/maplibre/', import.meta.url).href, STYLE = 'https://tiles.openfreemap.org/styles/liberty';
// Things a street map shows that only get in the way here: shops, house numbers, bus stops, highway shields.
const HIDE = /poi|housenumber|aeroway|building|transit|ferry|oneway|shield/;
// The open map lists some practice greens, tee markers and mini golf as courses. They are not places to play a round.
export const notCourse = /^#|\b(\d+(st|nd|rd|th)? tee|tee (red|white|blue|black|gold)|putting|practice|hole \d|mini(ature)? golf|disc golf|frisbee|footgolf|putt[- ]putt)\b|^driving range|driving range$|green$/i;

let lib = null; const styles = {};
const loadLib = () => lib ||= new Promise((ok, no) => {
  if (globalThis.maplibregl) return ok(globalThis.maplibregl);
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = `${BASE}maplibre-gl.css`; document.head.append(css);
  const s = document.createElement('script'); s.src = `${BASE}maplibre-gl-csp.js`; s.onload = () => { const m = globalThis.maplibregl; m.setWorkerUrl(`${BASE}maplibre-gl-csp-worker.js`); ok(m); }; s.onerror = () => { lib = null; no(new Error('offline')); }; document.head.append(s);
});
const dark = () => document.documentElement.dataset.theme === 'dark';
// The street map, quieted down and in the app's colours, light or dark to match the app. Asked for once each.
const loadStyle = (night = dark()) => styles[night] ||= fetch(STYLE).then(r => { if (!r.ok) throw new Error('offline'); return r.json(); }).then(s => {
  s.layers = s.layers.filter(l => !HIDE.test(l.id)).map(l => {
    const p = { ...l.paint }, id = l.id;
    if (!night) {
      if (id === 'background') p['background-color'] = '#f3f1ea';
      else if (l.type === 'fill' && /water/.test(id)) p['fill-color'] = '#a9cfe8';
      else if (l.type === 'fill' && /park|wood|grass|landcover/.test(id)) p['fill-color'] = '#d9ead3';
    } else {
      if (id === 'background') p['background-color'] = '#121715';
      else if (l.type === 'fill') p['fill-color'] = /water/.test(id) ? '#1b2a33' : /park|wood|grass|landcover/.test(id) ? '#16211b' : '#141a17';
      else if (l.type === 'line') p['line-color'] = /water|river|stream/.test(id) ? '#1b2a33' : /boundary/.test(id) ? '#3a423e' : /motorway|trunk|primary/.test(id) ? '#3d4642' : '#2a312e';
      else if (l.type === 'symbol') { p['text-color'] = '#a7afaa'; p['text-halo-color'] = '#0c100e'; }
      else if (l.type === 'fill-extrusion') p['fill-extrusion-color'] = '#1a201d';
    }
    return { ...l, paint: p };
  });
  return s;
}).catch(e => { delete styles[night]; throw e; });

const points = list => ({ type: 'FeatureCollection', features: list.map(c => ({ type: 'Feature', properties: { id: c.id, name: c.name }, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } })) });
const FONT = ['Noto Sans Bold'];
// Groups as green circles with how many courses are inside, single courses as green dots with their names once you are close.
function addCourses(map, list) {
  map.addSource('c', { type: 'geojson', data: points(list), cluster: true, clusterRadius: 46, clusterMaxZoom: 9 });
  const ring = dark() ? '#0c100e' : '#fff', dot = dark() ? '#3e9a6a' : '#1b4d3e', word = dark() ? '#8fd3ab' : '#1b4d3e';
  map.addLayer({ id: 'groups', type: 'circle', source: 'c', filter: ['has', 'point_count'], paint: { 'circle-color': dot, 'circle-stroke-color': ring, 'circle-stroke-width': 2.5, 'circle-radius': ['step', ['get', 'point_count'], 14, 10, 17, 50, 21, 200, 26, 1000, 31] } });
  map.addLayer({ id: 'counts', type: 'symbol', source: 'c', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONT, 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
  map.addLayer({ id: 'one', type: 'circle', source: 'c', filter: ['!', ['has', 'point_count']], paint: { 'circle-color': dot, 'circle-radius': 8, 'circle-stroke-color': ring, 'circle-stroke-width': 2.5 } });
  map.addLayer({ id: 'names', type: 'symbol', source: 'c', filter: ['!', ['has', 'point_count']], minzoom: 9.4, layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12.5, 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-max-width': 9, 'text-optional': true }, paint: { 'text-color': word, 'text-halo-color': ring, 'text-halo-width': 1.6 } });
  map.addSource('pick', { type: 'geojson', data: points([]) });
  map.addLayer({ id: 'picked', type: 'circle', source: 'pick', paint: { 'circle-color': dot, 'circle-radius': 13, 'circle-stroke-color': ring, 'circle-stroke-width': 4 } });
}
const milesTo = (a, c) => { if (!a) return null; const r = Math.PI / 180, x = (c.lon - a.lon) * r * Math.cos(((a.lat + c.lat) / 2) * r), y = (c.lat - a.lat) * r; return Math.sqrt(x * x + y * y) * 3958.8; };
const say = n => (n < 10 ? n.toFixed(1) : Math.round(n)) + (n >= 0.95 && n < 1.05 ? ' mile' : ' miles');
// The course list, without the entries that aren't courses, and with every course that has a spot on the map.
let usable = null;
const courses = () => usable ||= allCourses().then(l => l.filter(c => typeof c.lat === 'number' && !notCourse.test(c.name || ''))).catch(e => { usable = null; throw e; });

function useMap(box, { at, view, interactive, onReady }) {
  const ref = useRef(null), [state, setState] = useState('loading');
  useEffect(() => {
    let gone = false, map = null;
    Promise.all([loadLib(), loadStyle(), courses()]).then(([m, s, list]) => {
      if (gone || !box.current) return;
      map = new m.Map({ container: box.current, style: s, center: view.center, zoom: view.zoom, interactive, attributionControl: false, fadeDuration: 0, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxZoom: 17 });
      if (interactive) map.touchZoomRotate.disableRotation();
      ref.current = map;
      map.on('load', () => { if (gone) return; addCourses(map, list); if (at) { const d = document.createElement('div'); d.className = 'nm-you'; new m.Marker({ element: d }).setLngLat([at.lon, at.lat]).addTo(map); } setState('ready'); onReady?.(map, m, list); });
      map.on('error', () => {}); // a tile that didn't load is retried by the map; nothing to tell the golfer
    }).catch(() => !gone && setState('offline'));
    return () => { gone = true; map?.remove(); ref.current = null; };
  }, []);
  return [ref, state];
}

// The full map. Search, move around, tap a course, and play it or get directions.
export function AllCourses({ at, onOpen, onClose, busy, live = [] }) {
  const box = useRef(null), [pick, setPick] = useState(null), [count, setCount] = useState(null), [text, setText] = useState(''), [found, setFound] = useState(null), turn = useRef(0);
  const choose = (map, c, fly = false) => { setPick(c); setFound(null); map.getSource('pick')?.setData(points([c])); if (fly) map.flyTo({ center: [c.lon, c.lat], zoom: Math.max(map.getZoom(), 12), duration: 900 }); };
  const [ref, state] = useMap(box, {
    at, interactive: true, view: { center: at ? [at.lon, at.lat] : [-98, 38], zoom: at ? 9 : 2.6 },
    onReady: (map, m, list) => {
      const byId = new Map(list.map(c => [c.id, c])), tally = () => { const b = map.getBounds(); setCount(list.filter(c => b.contains([c.lon, c.lat])).length); };
      map.on('click', 'groups', e => { const f = e.features[0]; map.getSource('c').getClusterExpansionZoom(f.properties.cluster_id).then(z => map.easeTo({ center: f.geometry.coordinates, zoom: z + 0.3 })); });
      map.on('click', 'one', e => { const c = byId.get(e.features[0].properties.id); if (c) choose(map, c); });
      map.on('click', e => { if (!map.queryRenderedFeatures(e.point, { layers: ['groups', 'one'] }).length) { setPick(null); map.getSource('pick').setData(points([])); } });
      for (const l of ['groups', 'one']) { map.on('mouseenter', l, () => (map.getCanvas().style.cursor = 'pointer')); map.on('mouseleave', l, () => (map.getCanvas().style.cursor = '')); }
      map.on('moveend', tally); tally();
    },
  });
  // Search goes through the same course search as the home screen, closest first.
  useEffect(() => { const q = text.trim(); if (q.length < 2) { setFound(null); return; } const mine = ++turn.current, t = setTimeout(async () => { try { const r = await searchCourses(q, { at }); if (mine === turn.current) setFound(r.filter(c => typeof c.lat === 'number').slice(0, 6)); } catch { if (mine === turn.current) setFound([]); } }, 180); return () => clearTimeout(t); }, [text]);
  const here = () => { const map = ref.current; if (!map) return; if (at) return map.flyTo({ center: [at.lon, at.lat], zoom: 10.5, duration: 800 }); navigator.geolocation?.getCurrentPosition(p => map.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 10.5, duration: 800 }), () => {}, { timeout: 10_000, maximumAge: 300_000 }); };
  const far = pick && milesTo(at, pick), isLive = pick && live.includes(pick.id), apple = /iPhone|iPad|Mac/.test(navigator.userAgent);
  const directions = pick && (apple ? `https://maps.apple.com/?daddr=${pick.lat},${pick.lon}&q=${encodeURIComponent(pick.name)}` : `https://www.google.com/maps/dir/?api=1&destination=${pick.lat},${pick.lon}`);
  return html`<div class="nm-full" role="dialog" aria-label="Map of courses">
    <div class="nm-box" ref=${box}></div>
    <div class="nm-bar"><form class="nm-find" role="search" onSubmit=${e => { e.preventDefault(); if (found?.[0] && ref.current) choose(ref.current, found[0], true); }}><${Icon} name="search"/><label class="sr" for="nmq">Search courses</label><input id="nmq" type="search" autocomplete="off" placeholder="Search courses or towns" value=${text} onInput=${e => setText(e.target.value)}/></form><button class="nm-list" onClick=${onClose}>List</button></div>
    ${found && html`<ul class="nm-found">${found.length ? found.map(c => html`<li key=${c.id}><button onClick=${() => { setText(''); ref.current && choose(ref.current, c, true); }}><b>${c.name}</b><small>${c.miles !== undefined ? `${say(c.miles)}, ` : ''}${c.region || ''}</small></button></li>`) : html`<li class="nm-none">No course by that name. Try the town.</li>`}</ul>`}
    <button class="nm-here" onClick=${here} aria-label="Back to where you are"><${Icon} name="locate-fixed"/></button>
    ${state === 'loading' && html`<p class="nm-note" role="status">Loading the map…</p>`}
    ${state === 'offline' && html`<p class="nm-note" role="alert">The map needs a signal. Courses you have opened are still in the list.</p>`}
    ${pick ? html`<div class="nm-card"><div class="nm-ct"><span><b>${pick.name}</b><small>${far !== null ? `${say(far)}, ` : ''}${pick.region || ''}</small><span class="nm-tags">${pick.holes ? html`<span>${pick.holes} holes</span>` : ''}${isLive ? html`<span class="lv">Live pace today</span>` : ''}${pick.drawn !== undefined && pick.drawn < 9 ? html`<span>Holes not mapped yet</span>` : ''}</span></span><button class="nm-x" onClick=${() => { setPick(null); ref.current?.getSource('pick')?.setData(points([])); }} aria-label="Close"><${Icon} name="x"/></button></div>
      <div class="nm-do"><button class="main" disabled=${!!busy} onClick=${() => onOpen(pick)}>${busy === pick.id ? 'Opening…' : 'Play here'}</button><a class="quiet" href=${directions} target="_blank" rel="noopener">Directions</a></div></div>`
    : state === 'ready' && count !== null && html`<div class="nm-card nm-sum"><b>${count.toLocaleString()} ${count === 1 ? 'course' : 'courses'} here</b><small>Tap a number to zoom in, or a dot to see that course.</small></div>`}
    <p class="nm-credit">© OpenFreeMap © OpenStreetMap</p>
  </div>`;
}
