// Menus, forms and the live screens on the public site.
import { html, render } from './vendor/preact.js';
import { Golfer } from './golfer.mjs';
import { Manage } from './manage.mjs';
import { Day } from './day.mjs';
import { startTour } from './tour.mjs';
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

// The same hole from a drone: the group on the photo walks in step with the group on the phone beside it.
function bend(box) {
  const way = [[662, 1010], [1180, 930], [1440, 760], [1600, 470], [1806, 118]], legs = way.slice(1).map((p, i) => Math.hypot(p[0] - way[i][0], p[1] - way[i][1])), all = legs.reduce((a, b) => a + b), four = box.querySelector('.four'), reach = box.querySelector('.reach'), tag = box.querySelector('.tag.group'); let was = -1;
  return t => {
    const k = Math.max(0, Math.min(1, (t - 8.4) / 5)), f = 0.7 + 0.2 * (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2); if (f === was) return; was = f;
    let d = f * all, i = 0; while (d > legs[i]) d -= legs[i++]; const [x, y] = [0, 1].map(n => way[i][n] + ((way[i + 1][n] - way[i][n]) * d) / legs[i]), [dx, dy] = [x - 662, y - 1010], far = Math.hypot(dx, dy);
    four.setAttribute('transform', `translate(${x} ${y})`); reach.setAttribute('d', `M662 1010L${x - (dx / far) * 46} ${y - (dy / far) * 46}`); tag.style.left = `${x / 19}%`; tag.style.top = `${y / 12.66}%`; tag.lastElementChild.textContent = `About ${Math.round((far * 0.1954 - 4) / 5) * 5} yards`;
  };
}

// ---------- The app on film: the real app, with a line under the phone saying what you are looking at ----------
for (const box of $$('[data-reel]')) {
  const phone = box.querySelector('.phone'), line = box.querySelector('p'), play = box.querySelector('[data-reel-play]'), parts = $$('[data-at]', box), from = parts.map(b => +b.dataset.at), v = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'none', src: at(`${box.dataset.reel || 'app'}.mp4`) }), scene = box.dataset.reel === 'corner' ? bend(box) : null; let now = -1, wants = !calm, near = false;
  v.setAttribute('aria-hidden', 'true'); v.addEventListener('playing', () => v.classList.add('on'), { once: true }); phone.append(v);
  const show = () => { const t = scene && !v.readyState ? 5 : v.currentTime, end = v.duration || 41, i = Math.max(0, from.findLastIndex(x => t >= x - 0.02)); scene?.(t); if (i !== now) { now = i; box.dataset.step = i; line.firstElementChild.textContent = parts[i].getAttribute('aria-label'); line.lastElementChild.textContent = parts[i].dataset.say; parts.forEach((b, k) => { b.setAttribute('aria-current', String(k === i)); b.style.setProperty('--w', k < i ? '1' : '0'); }); } parts[i].style.setProperty('--w', Math.min(1, (t - from[i]) / ((from[i + 1] ?? end) - from[i])).toFixed(4)); };
  const tick = () => { show(); if (!v.paused) requestAnimationFrame(tick); }, go = () => { if (wants && near) v.play().catch(() => {}); else v.pause(); play.setAttribute('aria-label', wants ? 'Pause the film' : 'Play the film'); play.classList.toggle('stopped', !wants); };
  v.addEventListener('play', tick); v.addEventListener('seeked', show); play.addEventListener('click', () => { wants = !wants; near = true; go(); });
  parts.forEach((b, i) => b.addEventListener('click', () => { const jump = () => { v.currentTime = from[i] + 0.03; }; wants = near = true; v.readyState ? jump() : v.addEventListener('loadedmetadata', jump, { once: true }); go(); }));
  new IntersectionObserver(([e]) => { near = e.isIntersecting; go(); }, { threshold: 0.25 }).observe(box); show();
}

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
      const kind = el.dataset.live, box = el.querySelector(':scope > .app') || el.appendChild(Object.assign(document.createElement('div'), { className: 'app', tabIndex: -1 })); if (!day) start();
      render(kind === 'golfer' ? html`<${Golfer} key=${round} api=${day.api('golfer')} map=${map} dayKey="DEMO" canLocate=${false} memory start=${el.dataset.tab || 'hole'}/>`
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

$$('[data-side]').forEach(b => b.addEventListener('click', () => { const both = document.querySelector('.both'); both.className = `both ${b.dataset.side}`; $$('[data-side]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); }));
if (spots.length) document.querySelector(`[data-side="${asked.get('side') === 'course' ? 'course' : 'golfer'}"]`)?.click();

// ---------- Filters on the tools page ----------
const filters = $$('.filters [data-who]');
filters.forEach(b => b.addEventListener('click', () => { filters.forEach(x => x.setAttribute('aria-pressed', String(x === b))); $$('#tools > section').forEach(li => { li.hidden = b.dataset.who !== 'all' && li.dataset.who !== b.dataset.who; }); }));

// ---------- Forms ----------
// One form for both kinds of people. Picking who you are changes what it asks.
$$('.whois button').forEach((b, _, all) => b.addEventListener('click', () => { const form = b.closest('form'); form.dataset.contact = b.dataset.kind; for (const x of all) x.setAttribute('aria-pressed', String(x === b)); for (const el of form.querySelectorAll('[data-for]')) { el.hidden = el.dataset.for !== b.dataset.kind; const input = el.querySelector('input'); if (input) input.disabled = input.required = false, input.required = !el.hidden, input.disabled = el.hidden; } }));
const SUBJECT = { course: 'A course is interested', golfer: 'A note from a golfer', app: 'Tell me when the app is out' }, LABEL = { name: 'Name', email: 'Email', course: 'Course', note: 'Message' };
$$('form[data-contact]').forEach(form => form.addEventListener('submit', async e => {
  e.preventDefault();
  // The public copy has no server. With an address set, the request opens as an email instead.
  const mail = globalThis.FF_STATIC?.contact;
  if (mail) { const { website, ...f } = Object.fromEntries(new FormData(form)); location.href = `mailto:${mail}?subject=${encodeURIComponent(SUBJECT[form.dataset.contact] || 'Fairway Flow')}&body=${encodeURIComponent(Object.entries(f).filter(x => x[1]).map(([k, v]) => `${LABEL[k] || k}: ${v}`).join('\n'))}`; const said = form.querySelector('[role=status]'); if (said) said.textContent = `Your email app should open with this ready to send. If it does not, write to ${mail}.`; return; }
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
