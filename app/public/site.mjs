// Menus, forms and the live screens on the public site.
import { html, render } from './vendor/preact.js';
import { Golfer } from './golfer.mjs';
import { Manage } from './manage.mjs';
import { Day } from './day.mjs';
import { startTour } from './tour.mjs';
import { GolfMap, lengthOf } from './map.mjs';
import { beside } from '../shared/walk.mjs';
import { qr as makeQr } from './qr.mjs';

const $$ = (q, from = document) => [...from.querySelectorAll(q)];
globalThis.FF_PREVIEW = true; // these screens are a demo, so never ask for location

// ---------- Menu ----------
const menu = document.getElementById('menu'), burger = document.querySelector('.burger'), label = burger.querySelector('span'), drops = $$('.drop > button');
const shut = except => drops.forEach(b => b !== except && b.setAttribute('aria-expanded', 'false'));
// With a mouse, menus open on hover. A short wait before closing forgives a pointer that cuts a corner. Touch and keyboard still use a press.
const wide = () => getComputedStyle(burger).display === 'none';
let closing;
drops.forEach(b => {
  const drop = b.parentElement;
  drop.addEventListener('pointerenter', e => { if (e.pointerType !== 'mouse' || !wide()) return; clearTimeout(closing); shut(b); b.setAttribute('aria-expanded', 'true'); drop.dataset.hover = '1'; });
  drop.addEventListener('pointerleave', e => { if (e.pointerType !== 'mouse' || !wide()) return; delete drop.dataset.hover; clearTimeout(closing); closing = setTimeout(() => shut(), 220); });
  drop.addEventListener('focusout', e => { if (wide() && !drop.dataset.hover && !drop.contains(e.relatedTarget)) b.setAttribute('aria-expanded', 'false'); });
});
drops.forEach(b => b.addEventListener('click', e => { if (b.parentElement.dataset.hover && e.detail) return; shut(b); b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true')); }));
burger.addEventListener('click', () => { const open = menu.classList.toggle('open'); burger.setAttribute('aria-expanded', String(open)); label.textContent = open ? 'Close' : 'Menu'; });
document.addEventListener('click', e => { if (!e.target.closest('.drop')) shut(); if (e.target.closest('#menu a')) { shut(); menu.classList.remove('open'); label.textContent = 'Menu'; burger.setAttribute('aria-expanded', 'false'); } });
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const open = drops.find(b => b.getAttribute('aria-expanded') === 'true'); shut(); open?.focus(); });

// ---------- The header is clear over an opening photo, and solid once you scroll ----------
const head = document.querySelector('.head'), mark = () => head.classList.toggle('solid', scrollY > 30);
mark(); addEventListener('scroll', mark, { passive: true });

// ---------- Film ----------
// A still is always there first. The film is only fetched when it is about to be seen, and never on a data saver or when motion is turned off.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData, at = name => new URL(`film/${name}`, import.meta.url).href;
function roll(box) {
  if (calm) return;
  const name = box.dataset.tall && innerWidth < 700 ? box.dataset.tall : box.dataset.film, v = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, src: at(`${name}.mp4`) });
  v.addEventListener('playing', () => v.classList.add('on'), { once: true }); box.append(v); v.play().catch(() => {});
}
function swapFilm(box, name) { if (box.dataset.film === name) return; box.dataset.film = name; box.querySelector('video')?.remove(); box.querySelector('img').src = at(`${name}.webp`); roll(box); }
const near = new IntersectionObserver(list => list.forEach(({ isIntersecting, target }) => { const v = target.querySelector('video'); if (isIntersecting) v ? v.play().catch(() => {}) : roll(target); else v?.pause(); }), { rootMargin: '200px' });
$$('.film').forEach(box => near.observe(box));

// ---------- Live screens, all sharing one pretend day ----------
const spots = $$('[data-live]'), tourBox = document.querySelector('[data-tour-root]'), asked = new URLSearchParams(location.search); // links can ask for one side or screen, like /demo?side=course&view=food
const WAS = { now: 'live', spot: 'ranger', learned: 'reports' }, screenOf = v => WAS[v] || v || 'live';
if (spots.length || tourBox) {
  fetch(new URL('maps/pine-ridge.json', import.meta.url)).then(r => r.json()).then(map => {
    map.name = 'Your course'; map.region = ''; // the demo map is only an example
    if (tourBox) startTour(tourBox, map);
    const lab = document.querySelector('[data-lab]'), home = { scene: asked.get('scene') || lab?.dataset.scene || 'normal', seed: lab ? undefined : 23, speed: lab ? 6 : 5 };
    let day = null, round = 0; const start = o => { day?.stop(); day = new Day(map, { ...home, ...o }); if (!lab) day.toTee([12]); day.done = act => lab?.dispatchEvent(new CustomEvent('did', { detail: act })); round++; };
    const draw = el => {
      const kind = el.dataset.live, box = el.querySelector(':scope > .app') || el.appendChild(Object.assign(document.createElement('div'), { className: 'app', tabIndex: -1 })); if (!day && kind !== 'hole') start();
      render(kind === 'hole' ? html`<${BlindHole} map=${map} hole=${+el.dataset.hole}/>`
        : kind === 'golfer' ? html`<${Golfer} key=${round} api=${day.api('golfer')} map=${map} dayKey="DEMO" canLocate=${false} memory start=${el.dataset.tab || 'hole'}/>`
        : html`<${Manage} key=${kind === 'role' ? `${round}-${el.dataset.only}` : round} api=${day.api('staff')} map=${map} name="You" role="manager" canPrint=${false} qr=${makeQr} link=${() => new URL('play', new URL('.', import.meta.url)).href} only=${kind === 'role' ? screenOf(el.dataset.only) : undefined} start=${screenOf(kind === 'staff-full' ? asked.get('view') : 'live')}/>`, box);
      el.classList.add('ready');
    };
    // Start each screen when it is about to be seen.
    const seen = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); e.target.dataset.on = '1'; draw(e.target); } }), { rootMargin: '300px' });
    const again = () => spots.filter(s => s.dataset.on).forEach(draw); (globalThis.requestIdleCallback || setTimeout)(() => spots.forEach(el => seen.observe(el)));

    for (const group of $$('[data-tabs]')) {
      const panel = document.getElementById(group.dataset.tabs), tabs = $$('[role=tab]', group);
      const pick = tab => { tabs.forEach(t => { t.setAttribute('aria-selected', String(t === tab)); t.tabIndex = t === tab ? 0 : -1; }); panel.dataset.only = tab.dataset.tab; if (tab.dataset.film) swapFilm(panel.closest('.onfilm').querySelector('.film'), tab.dataset.film); panel.setAttribute('aria-label', tab.querySelector('b')?.textContent || tab.textContent); draw(panel); };
      tabs.forEach((t, i) => { t.addEventListener('click', () => pick(t)); t.tabIndex = i ? -1 : 0; t.setAttribute('aria-controls', panel.id); t.addEventListener('keydown', e => { const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!step) return; e.preventDefault(); const next = tabs[(i + step + tabs.length) % tabs.length]; next.focus(); pick(next); }); });
      panel.setAttribute('aria-label', tabs[0].querySelector('b')?.textContent || tabs[0].textContent);
    }
    if (lab) runLab(lab, { get day() { return day; }, start: o => { start(o); again(); } });
  }).catch(e => { console.error(e); spots.forEach(el => { el.textContent = 'The live screen could not load. Reload to try again.'; }); });
}

// ---------- The demo: pick a day, pick a side, and things to try ----------
function runLab(lab, live) {
  const $ = q => lab.querySelector(q), scenes = $$('[data-scene]', lab), speeds = $$('[data-speed]', lab), tries = $$('[data-try]', lab), about = $('[data-about]'), walk = $('[data-walk]'), clock = $('[data-clock]');
  const ticks = new Set(), mark = k => { const li = tries.find(t => t.dataset.try === k); if (!li || ticks.has(k)) return; ticks.add(k); li.classList.add('did'); $('[data-count]').textContent = `${ticks.size} of ${tries.length}`; };
  const pick = (name, o = {}) => { const b = scenes.find(x => x.dataset.scene === name) || scenes[0]; lab.dataset.scene = b.dataset.scene; scenes.forEach(x => x.setAttribute('aria-pressed', String(x === b))); about.textContent = b.dataset.say; live.start({ scene: b.dataset.scene, speed: +speeds.find(x => x.getAttribute('aria-pressed') === 'true').dataset.speed, ...o }); setWalk(true); };
  const setWalk = on => { walk.checked = on; live.day?.self(!on); };
  scenes.forEach(b => b.addEventListener('click', () => pick(b.dataset.scene))); $('[data-new]').addEventListener('click', () => pick(lab.dataset.scene));
  speeds.forEach(b => b.addEventListener('click', () => { speeds.forEach(x => x.setAttribute('aria-pressed', String(x === b))); live.day.speed = +b.dataset.speed; }));
  walk.addEventListener('change', () => { setWalk(walk.checked); if (!walk.checked) mark('walk'); });
  lab.addEventListener('did', e => { const { action, body } = e.detail; if (action === 'check') mark('score'); if (action === 'order') mark('food'); if (action === 'report') mark('hand'); if (action === 'staff/message' && body.to !== 'all') mark('message'); if (action === 'staff/course') mark('hold'); if (action === 'staff/pin') mark('pin'); if (action === 'staff/orderstate') mark('kitchen'); });
  setInterval(() => { if (live.day) clock.textContent = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' }).format(live.day.now); }, 500);
  const want = asked.get('scene'); if (want && scenes.some(s => s.dataset.scene === want)) pick(want); else about.textContent = scenes[0].dataset.say;
}

// One blind hole, with a group in the landing area.
function BlindHole({ map, hole }) {
  const o = map.holes[hole - 1], len = lengthOf(o.path), at = (f, s) => beside(o.path, len * f, s);
  return html`<${GolfMap} map=${map} hole=${hole} tall=${false} touch=${false} you=${at(0.01, 0)} marks=${false} pad=${{ top: 60, bottom: 46, left: 60, right: 60 }} actors=${() => [{ id: 'a', hole, at: at(0.58, 8), people: [at(0.55, 14), at(0.6, -4), at(0.585, 9)], kind: 'wait', label: 'Group in the landing area, seen 1 min ago', strong: true }]} label="A hole from above. You are on the tee, and a group is in the landing area."/>`;
}
$$('[data-side]').forEach(b => b.addEventListener('click', () => { const both = document.querySelector('.both'); both.className = `both ${b.dataset.side}`; $$('[data-side]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); }));
if (spots.length) document.querySelector(`[data-side="${asked.get('side') === 'course' ? 'course' : 'golfer'}"]`)?.click();

// ---------- Filters on the tools page ----------
const filters = $$('.filters [data-who]');
filters.forEach(b => b.addEventListener('click', () => { filters.forEach(x => x.setAttribute('aria-pressed', String(x === b))); $$('#tools > section').forEach(li => { li.hidden = b.dataset.who !== 'all' && li.dataset.who !== b.dataset.who; }); }));

// ---------- Forms ----------
$$('form[data-contact]').forEach(form => form.addEventListener('submit', async e => {
  e.preventDefault();
  // The public copy has no server. With an address set, the request opens as an email instead.
  const mail = globalThis.FF_STATIC?.contact;
  if (mail) { const { website, ...f } = Object.fromEntries(new FormData(form)); location.href = `mailto:${mail}?subject=${encodeURIComponent('Fairway Flow')}&body=${encodeURIComponent(Object.entries(f).filter(x => x[1]).map(([k, v]) => `${k}: ${v}`).join('\n'))}`; return; }
  const note = form.querySelector('[role=status]'), button = form.querySelector('button'), say = (text, bad) => { note.textContent = text; note.className = bad ? 'bad' : ''; };
  button.disabled = true;
  try {
    const res = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: form.dataset.contact, ...Object.fromEntries(new FormData(form)) }) }), out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'That did not send. Try again in a minute.');
    form.reset(); say(form.dataset.contact === 'app' ? 'Got it. We will email you when it is out.' : 'Got it. We will be in touch.');
  } catch (err) { say(err instanceof TypeError ? 'No connection. Try again in a moment.' : err.message, true); } finally { button.disabled = false; }
}));

// ---------- Get the app ----------
const qr = document.querySelector('[data-qr]');
if (qr) import('./vendor/qr.js').then(({ default: make }) => { const q = make(0, 'M'); q.addData(new URL(qr.dataset.qr, location.href).href); q.make(); qr.innerHTML = q.createSvgTag({ scalable: true, margin: 2 }); });
const install = document.querySelector('[data-install]');
if (install) { let ask; addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; install.hidden = false; }); install.addEventListener('click', () => ask?.prompt()); }
if ('serviceWorker' in navigator) navigator.serviceWorker.register(globalThis.FF_STATIC ? `${globalThis.FF_STATIC.base}sw.js` : '/sw.js').catch(() => {});
