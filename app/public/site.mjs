// Menus, forms and the live screens on the public site.
import { html, render } from './vendor/preact.js';
import { Golfer } from './golfer.mjs';
import { Manage } from './manage.mjs';
import { Morning } from './morning.mjs';

const $$ = (q, from = document) => [...from.querySelectorAll(q)];
globalThis.FF_PREVIEW = true; // these screens are a demo, so never ask for location

// ---------- Menu ----------
const menu = document.getElementById('menu'), burger = document.querySelector('.burger'), drops = $$('.drop > button');
const shut = except => drops.forEach(b => b !== except && b.setAttribute('aria-expanded', 'false'));
drops.forEach(b => b.addEventListener('click', () => { shut(b); b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true')); }));
burger.addEventListener('click', () => { const open = menu.classList.toggle('open'); burger.setAttribute('aria-expanded', String(open)); burger.textContent = open ? 'Close' : 'Menu'; });
document.addEventListener('click', e => { if (!e.target.closest('.drop')) shut(); if (e.target.closest('#menu a')) { shut(); menu.classList.remove('open'); burger.textContent = 'Menu'; burger.setAttribute('aria-expanded', 'false'); } });
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const open = drops.find(b => b.getAttribute('aria-expanded') === 'true'); shut(); open?.focus(); });

// ---------- Live screens, all sharing one pretend morning ----------
const spots = $$('[data-live]');
if (spots.length) {
  fetch(new URL('maps/bandon.json', import.meta.url)).then(r => r.json()).then(map => {
    const morning = new Morning(map), golfer = morning.api('golfer'), staff = morning.api('staff');
    let round = 0;
    const draw = el => {
      const box = el.firstElementChild?.classList.contains('app') ? el.firstElementChild : el.appendChild(Object.assign(document.createElement('div'), { className: 'app' })), kind = el.dataset.live;
      render(kind === 'golfer' ? html`<${Golfer} key=${round} api=${golfer} map=${map} dayKey="DEMO" canLocate=${false}/>` : html`<${Manage} key=${round} api=${staff} map=${map} name="You" canPrint=${false} only=${kind === 'role' ? el.dataset.only || 'now' : undefined}/>`, box);
    };
    // Start each screen when it is about to be seen.
    const seen = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); e.target.dataset.on = '1'; draw(e.target); } }), { rootMargin: '400px' });
    spots.forEach(el => seen.observe(el));

    for (const group of $$('[data-tabs]')) {
      const panel = document.getElementById(group.dataset.tabs), tabs = $$('[role=tab]', group);
      const pick = tab => { tabs.forEach(t => { t.setAttribute('aria-selected', String(t === tab)); t.tabIndex = t === tab ? 0 : -1; }); panel.dataset.only = tab.dataset.tab; panel.setAttribute('aria-label', tab.querySelector('b').textContent); draw(panel); };
      tabs.forEach((t, i) => { t.addEventListener('click', () => pick(t)); t.tabIndex = i ? -1 : 0; t.setAttribute('aria-controls', panel.id); t.addEventListener('keydown', e => { const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!step) return; e.preventDefault(); const next = tabs[(i + step + tabs.length) % tabs.length]; next.focus(); pick(next); }); });
      panel.setAttribute('aria-label', 'Pro shop');
    }
    const pause = document.querySelector('[data-demo=pause]');
    pause?.addEventListener('click', () => { morning.speed = morning.speed ? 0 : 20; pause.textContent = morning.speed ? 'Pause' : 'Play'; });
    document.querySelector('[data-demo=reset]')?.addEventListener('click', () => { morning.reset(); round++; morning.push(); spots.filter(s => s.dataset.on).forEach(draw); });
  }).catch(() => spots.forEach(el => { el.textContent = 'The live screen could not load. Reload to try again.'; }));
}
$$('[data-side]').forEach(b => b.addEventListener('click', () => { const both = document.querySelector('.both'); both.className = `both ${b.dataset.side}`; $$('[data-side]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); }));

// ---------- Forms ----------
$$('form[data-contact]').forEach(form => form.addEventListener('submit', async e => {
  e.preventDefault();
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
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
