// The walkthrough on the public site. It plays one pretend day on the real golfer app and course screen, a step at a time, and presses the real buttons.
// Every step starts from the same moment of the same day, so people can jump about in any order.
import { html, render } from './vendor/preact.js';
import { Golfer } from './golfer.mjs';
import { Manage } from './manage.mjs';
import { Day } from './day.mjs';
import { qr } from './qr.mjs';

const SEED = 41, wait = ms => new Promise(r => setTimeout(r, ms)), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const slowOne = d => d.view('staff').todo.find(x => x.kind === 'slow');
// The group stuck right behind the slow one, and the slow one itself.
const behind = d => { const s = slowOne(d), all = d.view('staff').groups, i = all.findIndex(g => g.id === s?.group); return all.slice(i + 1).find(g => g.started && !g.finished && g.lastHole)?.id; };
const nudge = async d => { const t = slowOne(d); if (!t) return; const staff = d.api('staff'); await staff.post('staff/message', { to: t.group, text: t.text }); await staff.post('staff/handle', { key: t.key, did: 'Sent a message' }); };

// who: whose phone. tab: what is open on it. screen: what staff have open. ring: what to look at on each side. then: what happens next. after: what to look at once it has. read: seconds to look at it before moving on.
export const STEPS = [
  { join: true, screen: 'sheet', ring: [() => null, '.poster'], after: ['.times', '.poster'], read: 12 },
  { who: behind, tab: 'hole', screen: 'live', ring: ['.g-low .main', null], read: 6, then: async (d, press) => { await press(0, '.g-low .main'); await wait(1300); await press(0, '.s-tiles button:nth-child(3)'); await wait(2200); await press(0, '.s-save .main'); }, after: ['.g-title', null] },
  { who: behind, tab: 'pace', screen: 'live', ring: ['.p-top', '.todo li'], read: 13 },
  { who: d => slowOne(d)?.group, tab: 'hole', screen: 'live', ring: [null, '.todo li .main'], read: 9, then: async (d, press) => { await press(1, '.todo li .main'); await wait(2200); await press(1, '.sheet-in .main'); }, after: ['.g-ping', null] },
  { who: behind, tab: 'pace', screen: 'live', begin: nudge, ring: ['.p-top', '.l-top'], forward: 35, read: 10, after: ['.p-top', '.calm'] },
];

export function startTour(root, map) {
  const $ = q => root.querySelector(q), buttons = [...root.querySelectorAll('[data-step]')], words = [...root.querySelectorAll('[data-words]')], phone = $('.tourphone .app'), staff = $('.tourstaff .app'), owner = $('.tourphone figcaption'), stage = $('.tourstage'), play = $('[data-tour=play]'), next = $('[data-tour=next]'), back = $('[data-tour=back]');
  const rings = [0, 1].map(() => stage.appendChild(Object.assign(document.createElement('div'), { className: 'ring' }))), sides = [phone, staff]; let at = -1, run = 0, target = [null, null], auto = false, seen = false, timer, day = null;
  const find = (i, t) => t && (typeof t === 'string' ? sides[i].querySelector(t) : t(sides[i]));
  // Keep each ring on the thing it points at, even while that thing moves.
  const place = () => { const base = stage.getBoundingClientRect(); sides.forEach((box, i) => { const el = find(i, target[i]), ring = rings[i]; if (!el) return ring.classList.remove('on'); const r = el.getBoundingClientRect(), edge = box.getBoundingClientRect(), top = Math.max(r.top - 5, edge.top + 3), bottom = Math.min(r.bottom + 5, edge.bottom - 3), left = Math.max(r.left - 5, edge.left + 3), right = Math.min(r.right + 5, edge.right - 3); if (bottom - top < 12 || right - left < 12) return ring.classList.remove('on'); Object.assign(ring.style, { left: `${left - base.left}px`, top: `${top - base.top}px`, width: `${right - left}px`, height: `${bottom - top}px` }); ring.classList.add('on'); }); };
  const follow = () => { if (seen) place(); requestAnimationFrame(follow); };
  const press = async (i, t) => { const el = find(i, t); if (!el) return; target = [null, null]; target[i] = t; place(); rings[i].classList.add('tap'); await wait(calm ? 120 : 800); el.click(); target = [null, null]; rings[i].classList.remove('tap', 'on'); };

  async function go(n) {
    const mine = ++run, s = STEPS[n], alive = () => mine === run; clearTimeout(timer); at = n; root.dataset.at = n;
    buttons.forEach((b, i) => { b.setAttribute('aria-current', i === n ? 'step' : 'false'); b.classList.toggle('past', i < n); b.classList.remove('reading'); }); words.forEach((w, i) => { w.hidden = i !== n; }); back.disabled = n === 0; next.textContent = n === STEPS.length - 1 ? 'Start again' : 'Next'; rings.forEach(r => r.classList.remove('on'));
    if (innerWidth <= 900) buttons[n].parentElement.parentElement.scrollTo({ left: buttons[n].parentElement.offsetLeft - 20, behavior: calm ? 'auto' : 'smooth' });
    // Both screens fade out together, change behind the curtain, and fade back in.
    stage.classList.add('turn'); await wait(calm ? 0 : 520); if (!alive()) return;
    day?.stop(); const d = day = new Day(map, { scene: 'slow', seed: SEED, speed: 4 }); const who = s.who?.(d); if (s.begin) await s.begin(d);
    if (s.join) d.mine = null; else if (who) d.follow(who); d.push();
    const g = d.view('staff').groups.find(g => g.id === d.mine), name = g ? new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' }).format(g.tee).replace(/\s?[AP]M/, '') : ''; owner.textContent = name ? `A phone in the ${name} group` : 'A golfer’s phone';
    target = [null, null]; render(null, phone); render(null, staff);
    render(html`<${Golfer} key=${mine} api=${d.api('golfer')} map=${map} dayKey=${s.join ? 'DEMO' : undefined} startJoin=${!!s.join} start=${s.tab || 'hole'} canLocate=${false} memory quiet/>`, phone);
    render(html`<${Manage} key=${mine} api=${d.api('staff')} map=${map} name="You" canPrint=${false} only=${s.screen} qr=${qr} link=${() => new URL('play', new URL('.', import.meta.url)).href}/>`, staff);
    await wait(420); if (!alive()) return; stage.classList.remove('turn'); await wait(360); if (!alive()) return; target = s.ring;
    // Half an hour, sped up enough to watch: people keep walking, and the clock on the course's screen runs.
    if (s.forward) { const until = d.now + s.forward * 60000; await wait(calm ? 0 : 3200); if (calm) { d.go(until); d.push(); } else { d.speed = 170; while (alive() && d.now < until) await wait(200); } d.speed = 4; d.push(); await wait(400); }
    else if (s.then) { await wait(calm ? 500 : 3600); if (!alive()) return; await s.then(d, press); await wait(600); }
    else if (s.after) await wait(300);
    if (!alive()) return; if (s.after) target = s.after;
    if (auto) { const bar = buttons[n]; bar.style.setProperty('--read', `${s.read}s`); bar.classList.add('reading'); timer = setTimeout(() => { if (!alive() || !auto) return; if (n < STEPS.length - 1) go(n + 1); else setAuto(false); }, s.read * 1000); }
  }
  const setAuto = on => { auto = on; play.textContent = on ? 'Pause' : 'Play it all'; play.setAttribute('aria-pressed', String(on)); if (!on) { clearTimeout(timer); buttons.forEach(b => b.classList.remove('reading')); } };
  const pick = n => { setAuto(false); go(n); };
  buttons.forEach((b, i) => b.addEventListener('click', () => pick(i))); next.addEventListener('click', () => pick((at + 1) % STEPS.length)); back.addEventListener('click', () => pick(Math.max(0, at - 1))); play.addEventListener('click', () => { if (auto) return setAuto(false); setAuto(true); go(at === STEPS.length - 1 ? 0 : at); });
  // It starts by itself the first time it is properly on screen, and stops when it is not.
  new IntersectionObserver(([e]) => { const first = !seen && e.isIntersecting; seen = e.isIntersecting; if (first && at < 0) { if (!calm) setAuto(true); go(0); requestAnimationFrame(follow); } else if (!seen && auto) setAuto(false); }, { threshold: 0.5 }).observe(stage);
}
