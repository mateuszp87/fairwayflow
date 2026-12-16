// The walkthrough on the public site. It plays one practice morning on the real golfer and staff apps, a step at a time.
// Every step starts from a clean copy of the morning, so people can jump about in any order.
import { html, render } from './vendor/preact.js';
import { Golfer } from './golfer.mjs';
import { Manage } from './manage.mjs';
import { Morning } from './morning.mjs';
import { qr } from './qr.mjs';

const G820 = 5, G830 = 6, G810 = 4; // places on the tee sheet
const tag = time => box => [...box.querySelectorAll('.tag')].find(x => x.textContent === time);
const has = (pick, text) => box => [...box.querySelectorAll(pick)].find(x => x.textContent.includes(text));
const nudge = async m => { const t = m.view('staff').todo.find(x => x.kind === 'slow'), staff = m.api('staff'); await staff.post('staff/handle', { key: t.key, did: 'Sent a message' }); await staff.post('staff/message', { to: t.group, text: t.text }); };

// who: whose phone it is. screen: what staff have open. ring: what to look at, on the phone and on the course screen. then: what happens next.
export const STEPS = [
  { still: 'join', screen: 'sheet', ring: [null, '.poster'] },
  { who: G830, screen: 'now', ring: ['.round > .main', tag('8:30')], then: m => m.api('golfer').post('check', { hole: 7 }), ringAfter: ['.plate', tag('8:30')] },
  { who: G830, screen: 'now', start: 1, ring: ['.mood', '.todo li'] },
  { who: G820, screen: 'now', start: 1, ring: [null, has('.todo li button', 'Message them')], then: nudge, ringAfter: ['.note', null] },
  { who: G830, screen: 'now', start: 1, begin: nudge, ring: ['.finish', '.line ol'], play: 62, ringAfter: ['.finish', '.line ol'] },
  { who: G810, screen: 'food', ring: ['.ask', null], then: m => m.api('golfer').post('order', { items: [{ name: 'Hot dog', n: 2 }, { name: 'Breakfast burrito', n: 1 }], after: 9 }), ringAfter: ['.ask', has('.screen li', '8:10 group')] },
  { who: G830, screen: 'learned', start: 1, begin: nudge, later: 273, ring: ['.rate', '.bars'], then: m => m.api('golfer').post('feedback', { enjoy: 5, rushed: false, note: '' }), ringAfter: ['.done', '.log'] },
];

const wait = ms => new Promise(r => setTimeout(r, ms)), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function startTour(root, map) {
  const $ = q => root.querySelector(q), owner = root.querySelector('.tourphone figcaption'), buttons = [...root.querySelectorAll('[data-step]')], words = [...root.querySelectorAll('[data-words]')];
  const phone = $('.tourphone .app'), still = $('.tourphone img'), staff = $('.tourstaff .app'), stage = $('.tourstage'), play = $('[data-tour=play]'), next = $('[data-tour=next]'), back = $('[data-tour=back]');
  const rings = [0, 1].map(() => stage.appendChild(Object.assign(document.createElement('div'), { className: 'ring' })));
  let at = -1, run = 0, target = [null, null], auto = false, seen = false, timer;

  // Keep each ring on the thing it points at, even while that thing moves.
  const place = () => {
    const base = stage.getBoundingClientRect();
    [phone, staff].forEach((box, i) => {
      const t = target[i], el = t && (typeof t === 'string' ? box.querySelector(t) : t(box)), ring = rings[i];
      if (!el) { ring.classList.remove('on'); return; }
      const r = el.getBoundingClientRect(), edge = box.getBoundingClientRect(), top = Math.max(r.top - 5, edge.top + 3), bottom = Math.min(r.bottom + 5, edge.bottom - 3), left = Math.max(r.left - 5, edge.left + 3), right = Math.min(r.right + 5, edge.right - 3);
      if (bottom - top < 12 || right - left < 12) { ring.classList.remove('on'); return; }
      ring.style.cssText = `left:${left - base.left}px;top:${top - base.top}px;width:${right - left}px;height:${bottom - top}px`; ring.classList.add('on');
    });
  };
  setInterval(() => { if (seen && !document.hidden) place(); }, 120);

  // Bring the thing to look at into the window, without moving the page.
  const show = () => [phone, staff].forEach((box, i) => {
    const t = target[i], el = t && (typeof t === 'string' ? box.querySelector(t) : t(box)); if (!el) return;
    const r = el.getBoundingClientRect(), e = box.getBoundingClientRect(), zoom = e.height / box.clientHeight || 1;
    if (r.bottom > e.bottom - 8 || r.top < e.top + 8) box.scrollTo({ top: box.scrollTop + (r.top - e.top) / zoom - (r.height > e.height * 0.6 ? 12 : (e.height - r.height) / zoom / 2), behavior: calm ? 'auto' : 'smooth' });
  });

  async function go(n) {
    clearTimeout(timer); const mine = ++run, s = STEPS[n], alive = () => mine === run; at = n;
    buttons.forEach((b, i) => { b.setAttribute('aria-current', i === n ? 'step' : 'false'); b.classList.toggle('past', i < n); });
    if (buttons[n].parentElement.parentElement.scrollWidth > buttons[n].parentElement.parentElement.clientWidth) buttons[n].parentElement.parentElement.scrollTo({ left: buttons[n].parentElement.offsetLeft - 20, behavior: calm ? 'auto' : 'smooth' });
    words.forEach((w, i) => { w.hidden = i !== n; });
    root.dataset.at = n; back.disabled = n === 0; next.textContent = n === STEPS.length - 1 ? 'Start again' : 'Next';
    const m = new Morning(map); m.speed = 0; m.mine = s.who === undefined ? null : m.day.groups[s.who].id;
    if (s.start) m.skip(s.start);
    if (s.begin) await s.begin(m);
    if (s.later) m.skip(s.later);
    if (!alive()) return;
    owner.textContent = { [G820]: 'The 8:20 group’s phone', [G830]: 'The 8:30 group’s phone', [G810]: 'The 8:10 group’s phone' }[s.who] || 'A golfer’s phone';
    still.hidden = !s.still; phone.hidden = !!s.still; target = [null, null];
    if (!s.still) render(html`<${Golfer} key=${mine} api=${m.api('golfer')} map=${map} dayKey="DEMO" canLocate=${false}/>`, phone);
    render(html`<${Manage} key=${mine} api=${m.api('staff')} map=${map} name="You" canPrint=${false} only=${s.screen} qr=${qr} link=${() => new URL('play', new URL('.', import.meta.url)).href}/>`, staff);
    phone.scrollTop = staff.scrollTop = 0; m.push();
    await wait(350); if (!alive()) return;
    target = s.ring; show(); place();
    if (s.play) { await wait(calm ? 0 : 1300); for (let i = 0; i < s.play && alive(); i++) { m.skip(1); if (!calm) { m.push(); await wait(95); } } m.push(); }
    else if (s.then) { await wait(calm ? 600 : 2300); if (!alive()) return; await s.then(m); await wait(250); }
    if (!alive()) return;
    if (s.ringAfter) { target = s.ringAfter; show(); place(); }
    if (auto) timer = setTimeout(() => { if (!alive() || !auto) return; if (n < STEPS.length - 1) go(n + 1); else setAuto(false); }, 4600);
  }
  const setAuto = on => { auto = on; play.textContent = on ? 'Pause' : 'Play it all'; play.setAttribute('aria-pressed', String(on)); if (!on) clearTimeout(timer); };
  const pick = n => { setAuto(false); go(n); };
  buttons.forEach((b, i) => b.addEventListener('click', () => pick(i)));
  next.addEventListener('click', () => pick((at + 1) % STEPS.length)); back.addEventListener('click', () => pick(Math.max(0, at - 1)));
  play.addEventListener('click', () => { if (auto) return setAuto(false); setAuto(true); go(at === STEPS.length - 1 ? 0 : at); });
  // It starts by itself the first time it is properly on screen, and stops when it is not.
  new IntersectionObserver(([e]) => { const first = !seen && e.isIntersecting; seen = e.isIntersecting; if (first && at < 0) { if (!calm) setAuto(true); go(0); } else if (!seen && auto) setAuto(false); }, { threshold: 0.25 }).observe(stage);
}
