import { mountWatchVideo } from './watch-video.mjs';
import { startProductWalkthrough } from './product-walkthrough.mjs';
import { startCourseMotion } from './course-motion.mjs';
import { bindInquiryForm } from './contact.mjs';
// Menus, forms and the live screens on the public site.
import { html, render } from './vendor/preact.js';
import { Golfer } from './golfer.mjs';
import { Manage } from './manage.mjs';
import { Day } from './day.mjs';
import { startTour } from './tour.mjs';
import { startWorth } from './split.mjs';
import { qr as makeQr } from './qr.mjs';
import { mountPreview, previewFailed } from './preview-ready.mjs';
import { stockKitchenPreview } from './kitchen-preview.mjs';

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
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData, at = name => { const u = new URL(`film/${name}`, import.meta.url); u.search = new URL(import.meta.url).search; return u.href; };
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

const worthBox = document.querySelector('[data-worth]');
if (worthBox) startWorth(worthBox);

// ---------- Live screens, all sharing one pretend day ----------
const spots = $$('[data-live]'), tourBox = document.querySelector('[data-tour-root]'), asked = new URLSearchParams(location.search); // links can ask for one side or screen, like /demo?side=course&view=food
const WAS = { now: 'live', spot: 'ranger', learned: 'reports' }, screenOf = v => WAS[v] || v || 'live';
if (spots.length || tourBox) {
  fetch(new URL('maps/pine-ridge.json', import.meta.url)).then(r => r.json()).then(map => {
    map.name = 'Your course'; map.region = ''; // the demo map is only an example
    if (tourBox) startTour(tourBox, map);
    const lab = document.querySelector('[data-lab]'), home = { scene: asked.get('scene') || lab?.dataset.scene || 'normal', seed: lab ? undefined : 23, speed: lab ? 6 : document.querySelector('[data-product-walk]') ? 1 : 5 };
    let day = null, round = 0; const start = o => { day?.stop(); day = new Day(map, { ...home, ...o }); if (o?.tee) { const near = day.view('staff').groups.filter(g => g.started && !g.finished && g.lastHole && g.lastHole < o.tee && g.size > 2).sort((a, b) => b.lastHole - a.lastHole)[0]; if (near) day.follow(near.id); day.toTee([o.tee]); } else if (!lab) day.toTee([12]); day.done = act => lab?.dispatchEvent(new CustomEvent('did', { detail: act })); round++; };
    const draw = el => {
      const kind = el.dataset.live; if (!day) start();
      if (!lab && kind === 'role' && screenOf(el.dataset.only) === 'food') stockKitchenPreview(day);
      mountPreview(el,box=>render(kind === 'golfer' ? html`<${Golfer} key=${round} api=${day.api('golfer')} map=${map} dayKey="DEMO" canLocate=${false} memory quiet=${!!lab && lab.dataset.mode === 'play'} start=${el.dataset.tab || 'hole'}/>`
        : html`<${Manage} key=${kind === 'role' ? `${round}-${el.dataset.only}` : round} api=${day.api('staff')} map=${map} name="You" role="manager" canPrint=${false} qr=${makeQr} link=${() => new URL('play', new URL('.', import.meta.url)).href} only=${kind === 'role' ? screenOf(el.dataset.only) : undefined} start=${screenOf(kind === 'staff-full' ? asked.get('view') : 'live')}/>`, box));
    };
    // Start each screen when it is about to be seen.
    const seen = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); e.target.dataset.on = '1'; draw(e.target); } }), { rootMargin: '1000px' });
    const again = () => spots.filter(s => s.dataset.on).forEach(draw); spots.forEach(el => seen.observe(el));

    for (const group of $$('[data-tabs]')) {
      const panel = document.getElementById(group.dataset.tabs), tabs = $$('[role=tab]', group);
      const pick = tab => { tabs.forEach(t => { t.setAttribute('aria-selected', String(t === tab)); t.tabIndex = t === tab ? 0 : -1; }); panel.dataset.only = tab.dataset.tab; if (tab.dataset.film) swapFilm(panel.closest('.onfilm').querySelector('.film'), tab.dataset.film); panel.setAttribute('aria-label', tab.querySelector('b')?.textContent || tab.textContent); draw(panel); };
      tabs.forEach((t, i) => { t.addEventListener('click', () => pick(t)); t.tabIndex = i ? -1 : 0; t.setAttribute('aria-controls', panel.id); t.addEventListener('keydown', e => { const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!step) return; e.preventDefault(); const next = tabs[(i + step + tabs.length) % tabs.length]; next.focus(); pick(next); }); });
      panel.setAttribute('aria-label', tabs[0].querySelector('b')?.textContent || tabs[0].textContent);
    }
    if (lab) runLab(lab, { get day() { return day; }, start: o => { start(o); again(); } });
  }).catch(e => { console.error(e); spots.forEach(previewFailed); });
}

// ---------- The demo: pick a day, pick a side, and things to try ----------
// Three ways in: play a hole on the phone with a little help, run the course, or watch both at once.
function runLab(lab, live) {
  const $ = q => lab.querySelector(q), scenes = $$('[data-scene]', lab), speeds = $$('[data-speed]', lab), tries = $$('[data-try]', lab), about = $('[data-about]'), walk = $('[data-walk]'), clock = $('[data-clock]'), modes = $$('.modes button', lab), phone = $('[data-live=golfer]'), ring = phone.parentElement.appendChild(Object.assign(document.createElement('div'), { className: 'cue' }));
  // Keep the entire native-size device visible below the site header. Zoom scales
  // both the frame and app controls, rather than cutting height off the screen.
  const fitPhone = () => {
    const top = Math.ceil(head.getBoundingClientRect().height) + 16;
    const height = Math.min(innerHeight, globalThis.visualViewport?.height || innerHeight) - top - 16;
    const width = lab.querySelector('.wide').clientWidth;
    lab.style.setProperty('--demo-phone-top', `${top}px`);
    lab.style.setProperty('--demo-phone-scale', Math.max(.1, Math.min(1, height / 824, width / 392)).toFixed(4));
  };
  new ResizeObserver(fitPhone).observe(head);
  addEventListener('resize', fitPhone, { passive: true });
  globalThis.visualViewport?.addEventListener('resize', fitPhone, { passive: true });
  fitPhone();
  let mode = 'play'; const ticks = new Set(), shown = () => tries.filter(t => (mode === 'play' ? t.closest('.guide') : !t.closest('.guide') && (mode === 'both' || !('both' in t.dataset)))), count = () => { const l = shown(); $('[data-count]').textContent = `${l.filter(t => ticks.has(t.dataset.try)).length} of ${l.length}`; const next = l.find(t => !ticks.has(t.dataset.try)); tries.forEach(t => t.classList.toggle('next', mode === 'play' && t === next)); };
  const mark = k => { if (ticks.has(k) || !tries.some(t => t.dataset.try === k)) return; ticks.add(k); tries.filter(t => t.dataset.try === k).forEach(t => t.classList.add('did')); count(); };
  const setWalk = on => { walk.checked = on; live.day?.self(!on); };
  const pick = (name, o = {}) => { const b = scenes.find(x => x.dataset.scene === name) || scenes[0]; lab.dataset.scene = b.dataset.scene; scenes.forEach(x => x.setAttribute('aria-pressed', String(x === b))); about.textContent = b.dataset.say; live.start({ scene: b.dataset.scene, speed: +speeds.find(x => x.getAttribute('aria-pressed') === 'true').dataset.speed, ...o }); setWalk(true); };
  // On your own: a quiet day, standing on a tee, and nothing moves on until you say so.
  const alone = () => { live.start({ scene: 'normal', seed: 23, speed: 2, tee: 6 }); setWalk(false); };
  const go = m => { mode = m; lab.dataset.mode = m; modes.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m))); if (m === 'play') alone(); else pick(lab.dataset.scene); count(); };
  modes.forEach(b => b.addEventListener('click', () => go(b.dataset.mode))); $('[data-restart]').addEventListener('click', () => { ticks.clear(); tries.forEach(t => t.classList.remove('did')); go('play'); phone.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
  scenes.forEach(b => b.addEventListener('click', () => pick(b.dataset.scene))); $('[data-new]').addEventListener('click', () => pick(lab.dataset.scene));
  speeds.forEach(b => b.addEventListener('click', () => { speeds.forEach(x => x.setAttribute('aria-pressed', String(x === b))); live.day.speed = +b.dataset.speed; }));
  walk.addEventListener('change', () => setWalk(walk.checked));
  lab.addEventListener('did', e => { const { action, body } = e.detail; if (action === 'check') mark('score'); if (action === 'order') mark('food'); if (action === 'report') mark('hand'); if (action === 'staff/message' && body.to !== 'all') mark('message'); if (action === 'staff/course') mark('hold'); if (action === 'staff/pin') mark('pin'); if (action === 'staff/orderstate') mark('kitchen'); });
  // Some things only change the phone itself, so watch what gets touched there.
  const TOUCH = [['.g-pins button:first-child', 'aim'], ['.g-toolsb', 'tools'], ['.g-tabs [data-k=pace]', 'pace'], ['.g-tabs [data-k=you]', 'game']]; phone.addEventListener('click', e => { for (const [q, k] of TOUCH) if (e.target.closest(q)) mark(k); }, true); phone.addEventListener('pointerup', e => { if (e.target.closest('.hside')) mark('slide'); }, true);
  // The green ring sits on whatever comes next. If that is on another tab, it points at the way there.
  const follow = () => { requestAnimationFrame(follow); if (mode !== 'play') return ring.classList.remove('on'); const next = shown().find(t => !ticks.has(t.dataset.try)), q = next?.dataset.cue, busy = phone.querySelector('.sheet,.fx-over,.fx-walk,.v-green,.glance'), seen = x => { const e = phone.querySelector(x); return e?.getBoundingClientRect().width ? e : null; }, el = !busy && q && (seen(q) || seen({ slide: '.g-pins button:first-child', green: '.g-pins button:nth-child(2)' }[next.dataset.try] || '.none') || seen('.g-tabs [data-k=hole]')); if (phone.querySelector('.v-green')) mark('green'); if (phone.querySelector('.pk-aim,.pk-green')) mark('tag'); if (!el) return ring.classList.remove('on'); const r = el.getBoundingClientRect(), b = ring.parentElement.getBoundingClientRect(); Object.assign(ring.style, { left: `${r.left - b.left - 4}px`, top: `${r.top - b.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` }); ring.classList.add('on'); }; follow();
  setInterval(() => { if (live.day) clock.textContent = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' }).format(live.day.now); }, 500);
  const want = asked.get('scene'); if (want && scenes.some(s => s.dataset.scene === want)) lab.dataset.scene = want; about.textContent = scenes[0].dataset.say;
  go(asked.get('side') === 'course' || want ? (asked.get('side') === 'course' ? 'course' : 'both') : asked.get('side') === 'both' ? 'both' : 'play');
}

// ---------- Filters on the tools page ----------
const filters = $$('.filters [data-who]');
filters.forEach(b => b.addEventListener('click', () => { filters.forEach(x => x.setAttribute('aria-pressed', String(x === b))); $$('#tools > section').forEach(li => { li.hidden = b.dataset.who !== 'all' && li.dataset.who !== b.dataset.who; }); }));

// ---------- Forms ----------
// One form for both kinds of people. Picking who you are changes what it asks.
$$('.whois button').forEach((b, _, all) => b.addEventListener('click', () => { const form = b.closest('form'); form.dataset.contact = b.dataset.kind; for (const x of all) x.setAttribute('aria-pressed', String(x === b)); for (const el of form.querySelectorAll('[data-for]')) { el.hidden = el.dataset.for !== b.dataset.kind; const input = el.querySelector('input'); if (input) input.disabled = input.required = false, input.required = !el.hidden, input.disabled = el.hidden; } }));
const contactEndpoint = globalThis.FF_STATIC?.contactEndpoint || (globalThis.FF_STATIC?.live || !globalThis.FF_STATIC ? '/api/contact' : '');
$$('form[data-contact]').forEach(form => bindInquiryForm(form, { endpoint: contactEndpoint }));

// ---------- Get the app ----------
const qr = document.querySelector('[data-qr]');
if (qr) import('./vendor/qr.js').then(({ default: make }) => { const q = make(0, 'M'); q.addData(new URL(qr.dataset.qr, location.href).href); q.make(); qr.innerHTML = q.createSvgTag({ scalable: true, margin: 2 }); });
const install = document.querySelector('[data-install]');
if (install) { let ask; addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; install.hidden = false; }); install.addEventListener('click', () => ask?.prompt()); }
if ('serviceWorker' in navigator) navigator.serviceWorker.register(globalThis.FF_STATIC ? `${globalThis.FF_STATIC.base}sw.js` : '/sw.js').catch(() => {});

// Motion belongs to the course introduction only; embedded apps keep their geometry.
if(document.querySelector('[data-course-page]'))startCourseMotion();

const productWalk=document.querySelector('[data-product-walk]');if(productWalk)startProductWalkthrough(productWalk);

const watchPreview=document.querySelector('[data-watch-preview]');if(watchPreview)import('./watch-preview.mjs').then(m=>m.startWatchPreview(watchPreview)).catch(()=>{watchPreview.textContent='The watch preview could not load. Please reload to try again.';});

const watchVideo=document.querySelector('[data-watch-video]');if(watchVideo&&!new URLSearchParams(location.search).has('watch-film'))mountWatchVideo(watchVideo);
