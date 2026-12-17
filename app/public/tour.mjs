// The walkthrough on the public site. It plays one pretend day on the real golfer app and course screen, a step at a time, and presses the real buttons.
// Every step starts from the same moment of the same day, so people can jump about in any order.
import { html, render } from './vendor/preact.js';
import { Golfer } from './golfer.mjs';
import { Manage } from './manage.mjs';
import { Day } from './day.mjs';
import { qr } from './qr.mjs';

const SEED = 41, wait = ms => new Promise(r => setTimeout(r, ms)), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Scrolls inside the pretend screens only, so the page itself never moves.
const scroller = el => { let p = el?.parentElement; while (p && p.scrollHeight - p.clientHeight < 8 || p && !/auto|scroll/.test(getComputedStyle(p).overflowY)) p = p.parentElement; return p && p !== document.documentElement && p !== document.body ? p : null; };
const show = (side, q) => { const el = side.querySelector(q), p = scroller(el); if (p) p.scrollTo({ top: p.scrollTop + el.getBoundingClientRect().top - p.getBoundingClientRect().top - 60, behavior: calm ? 'auto' : 'smooth' }); };
const slowOne = d => d.view('staff').todo.find(x => x.kind === 'slow');
// The group stuck right behind the slow one, and the slow one itself.
const behind = d => { const s = slowOne(d), all = d.view('staff').groups, i = all.findIndex(g => g.id === s?.group); return all.slice(i + 1).find(g => g.started && !g.finished && g.lastHole)?.id; };
const nudge = async d => { const t = slowOne(d); if (!t) return; const staff = d.api('staff'); await staff.post('staff/message', { to: t.group, text: t.text }); await staff.post('staff/handle', { key: t.key, did: 'Sent a message' }); };

const until = (d, done, step = 1) => { for (let i = 0; i < 900 && !done(); i++) { d.go(d.now + step * 60000, Math.min(0.5, step)); d.cache = {}; } d.stamp = performance.now(); };
const at = (d, hole) => until(d, () => d.view('golfer').me?.lastHole >= hole);
// The group on the first tee a few minutes from now, standing at the start of hole 1 or on its green.
const fresh = d => d.day.groups.find(g => g.tee > d.now - 60000 && g.size > 2)?.id;
const stand = (d, end) => { const path = d.map.holes[0].path, p = end ? path.at(-1) : path[0]; until(d, () => { const w = d.where(); return w?.hole === 1 && d.view('golfer').me?.lastHole === 1 && Math.hypot(w.at[0] - p[0], w.at[1] - p[1]) < (end ? 9 : 16); }, 0.25); };
const home = d => until(d, () => d.view('golfer').me?.finished);
// The groups either side of ours have ordered too, so the kitchen has something to put in order.
const others = d => { const me = d.mine, all = d.day.groups, i = all.findIndex(g => g.id === me), [a, b, , , e] = d.settings.food.menu; [[all[i - 1], [{ name: b, n: 2 }, { name: e, n: 2 }]], [all[i + 1], [{ name: a, n: 1 }, { name: b, n: 2 }]]].forEach(([g, items]) => { try { d.mine = g.id; d.run('order', { items, after: 9 }); } catch { /* that group is already past the turn */ } }); d.mine = me; };
const button = text => side => [...side.querySelectorAll('button')].find(b => b.textContent.trim() === text);
const ticket = side => [...side.querySelectorAll('.tickets li')].find(li => li.textContent.includes(`${side.dataset.group} group`));
const said = side => [...side.querySelectorAll('.box')].find(b => b.textContent.startsWith('What golfers said'));

// who: whose phone. tab: what is open on it. screen: what staff have open. ring: what to look at on each side. say: what is happening on each side, before and after. then: what happens next. after: what to look at once it has. hold and read: seconds to look, before and after.
export const STEPS = [
  { join: true, screen: 'sheet', ring: ['.times', null], hold: 6, read: 8, say: [['Scan the sign with your camera, then tap your tee time. No account needed.', 'Upload today’s tee times from your booking system, or paste them in.'], [null, 'Then print this sign for the first tee. That is the whole setup.']], after: [null, '.poster'] },
  { who: fresh, tab: 'hole', screen: 'live', begin: async d => stand(d), ring: ['.g-yards', null], hold: 7, read: 10, say: [['The yards to the front, the pin and the back, from where you are standing.', 'Staff see every group as a dot on the map, marked with its tee time.'], ['Tap once to see the water and bunkers, with the yards to reach and clear them.', 'Up top: the time, how long rounds are taking, and who is waiting on a tee.']], then: async (d, press) => { await press(0, '.g-rail button'); }, after: [null, '.l-top'] },
  { who: fresh, tab: 'hole', screen: 'live', begin: async d => stand(d, true), ring: ['.g-low .main', null], hold: 5, read: 8, say: [['When everyone has holed out, tap Finish hole and pick your score.', 'Staff do nothing here. The score tells the course this group is moving on.'], ['Saved. The app opens the next hole by itself.', 'Their dot moves to the next hole, and every finish time updates.']], then: async (d, press) => { await press(0, '.g-low .main'); await wait(2600); await press(0, '.s-tiles button:nth-child(3)'); await wait(3400); await press(0, '.s-save .main'); await wait(700); d.speed = 45; await wait(2600); d.speed = 4; }, after: ['.g-title', null] },
  { who: behind, tab: 'pace', screen: 'live', ring: ['.p-top', null], hold: 7, read: 8, say: [['Meanwhile on hole 4, this group has to wait. Their phone says how long.', 'The hole turns yellow on the map, because groups are stacking up on it.'], ['It also tells them the wait is not their fault.', 'The course is told which group is causing it, not just that there is a wait.']], after: ['.p-hero + .pagein p', '.todo li'] },
  { who: d => slowOne(d)?.group, tab: 'hole', screen: 'live', ring: [null, '.todo li .main'], hold: 5, read: 9, say: [['Now this is a phone in the slow group. They may not know they fell behind.', 'Staff press Message. The note is already written, and they can change it.'], ['A polite note pops up. Only this group gets it.', 'Sent. They can also drive out and talk to the group, then mark that instead.']], then: async (d, press) => { await press(1, '.todo li .main'); await wait(4200); await press(1, '.sheet-in .main'); }, after: ['.g-ping', null] },
  { who: behind, tab: 'pace', screen: 'live', begin: nudge, side: 1, ring: ['.p-top', '.l-top'], hold: 4, forward: 35, read: 9, say: [['Back with the group that was stuck. Watch their wait.', 'This is the next half hour, sped up.'], ['The 11 minute wait is gone, and their finish time moved up.', 'The slow group caught up, so nothing needs staff right now.']], after: ['.p-top', '.calm'] },
  { who: behind, tab: 'club', screen: 'food', label: 'The kitchen’s screen', begin: async d => { await nudge(d); at(d, 8); others(d); }, ring: [button('Order'), null], hold: 5, read: 9, say: [['Almost at the turn and hungry. They order from the course.', 'The kitchen has its own screen, with the soonest order first.'], ['Order sent. They pay when they pick it up.', 'It shows when they will walk in, and that time moves if their round slows down.']], then: async (d, press) => { await press(0, button('Order')); await wait(2000); await press(0, '.menu li:nth-child(1) button:last-child'); await wait(900); await press(0, '.menu li:nth-child(5) button:last-child'); await wait(1400); await press(0, '.sheet-in .main'); }, after: [null, ticket] },
  { who: behind, tab: 'card', screen: 'reports', label: 'The manager’s screen', begin: async d => { await nudge(d); home(d); }, ring: [null, '.bars'], hold: 7, read: 11, say: [['The round is over. The card is saved, and the app asks how it went.', 'Managers see which holes cost people the most time today.'], ['One tap is enough. It is sent without their tee time.', 'The rating lands here, next to the pace, so a fast day nobody enjoyed stands out.']], then: async (d, press, sides) => { show(sides[0], '.rate'); await wait(1300); await press(0, '.rate .five button:nth-child(5)'); await wait(1400); await press(0, '.rate .main'); await wait(700); const box = said(sides[1]), pane = scroller(box); pane?.scrollTo({ top: pane.scrollHeight, behavior: calm ? 'auto' : 'smooth' }); await wait(900); }, after: [null, said] },
];

export function startTour(root, map) {
  const $ = q => root.querySelector(q), buttons = [...root.querySelectorAll('[data-step]')], words = [...root.querySelectorAll('[data-words]')], phone = $('.tourphone .app'), staff = $('.tourstaff .app'), owner = $('.tourphone figcaption b'), title = $('.tourstaff figcaption b'), notes = [...root.querySelectorAll('[data-note]')], stage = $('.tourstage'), play = $('[data-tour=play]'), next = $('[data-tour=next]'), back = $('[data-tour=back]');
  const rings = [0, 1].map(() => stage.appendChild(Object.assign(document.createElement('div'), { className: 'ring' }))), sides = [phone, staff]; let at = -1, run = 0, target = [null, null], auto = false, seen = false, timer, day = null;
  const find = (i, t) => t && (typeof t === 'string' ? sides[i].querySelector(t) : t(sides[i]));
  // Keep each ring on the thing it points at, even while that thing moves.
  const place = () => { const base = stage.getBoundingClientRect(); sides.forEach((box, i) => { const el = find(i, target[i]), ring = rings[i]; if (!el) return ring.classList.remove('on'); const r = el.getBoundingClientRect(), edge = box.getBoundingClientRect(), top = Math.max(r.top - 5, edge.top + 3), bottom = Math.min(r.bottom + 5, edge.bottom - 3), left = Math.max(r.left - 5, edge.left + 3), right = Math.min(r.right + 5, edge.right - 3); if (bottom - top < 12 || right - left < 12) return ring.classList.remove('on'); Object.assign(ring.style, { left: `${left - base.left}px`, top: `${top - base.top}px`, width: `${right - left}px`, height: `${bottom - top}px` }); ring.classList.add('on'); }); };
  const follow = () => { if (seen) place(); requestAnimationFrame(follow); };
  const press = async (i, t) => { const el = find(i, t); if (!el) return; if (+root.dataset.on !== i) { turn(i); if (small.matches) await wait(calm ? 0 : 700); } target = [null, null]; target[i] = t; place(); rings[i].classList.add('tap'); await wait(calm ? 120 : 800); el.click(); target = [null, null]; rings[i].classList.remove('tap', 'on'); };

  // A phone is too narrow for both screens, so it shows one at a time and turns to whichever one something is happening on.
  const small = matchMedia('(max-width:900px)'), views = [...root.querySelectorAll('[data-side-of]')], turn = i => { root.dataset.on = i; views.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j))); };
  // What to look for, right above each screen. A new line fades in, and a side with nothing new keeps its words.
  const tell = pair => pair?.forEach((text, i) => { const p = notes[i]; if (!text || p.textContent === text) return; p.textContent = text; if (!calm) p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: 'ease-out' }); });

  async function go(n) {
    const mine = ++run, s = STEPS[n], alive = () => mine === run; clearTimeout(timer); at = n; root.dataset.at = n;
    buttons.forEach((b, i) => { b.setAttribute('aria-current', i === n ? 'step' : 'false'); b.classList.toggle('past', i < n); b.classList.remove('reading'); }); words.forEach((w, i) => { w.hidden = i !== n; }); back.disabled = n === 0; next.textContent = n === STEPS.length - 1 ? 'Start again' : 'Next'; rings.forEach(r => r.classList.remove('on'));
    if (innerWidth <= 900) buttons[n].parentElement.parentElement.scrollTo({ left: buttons[n].parentElement.offsetLeft - 20, behavior: calm ? 'auto' : 'smooth' });
    // Both screens fade out together, change behind the curtain, and fade back in.
    stage.classList.add('turn'); await wait(calm ? 0 : 520); if (!alive()) return;
    day?.stop(); const d = day = new Day(map, { scene: 'slow', seed: SEED, speed: 4 }); const who = s.who?.(d); if (s.join) d.mine = null; else if (who) d.follow(who); if (s.begin) await s.begin(d); d.push();
    const g = d.view('staff').groups.find(g => g.id === d.mine), name = g ? new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' }).format(g.tee).replace(/\s?[AP]M/, '') : ''; title.textContent = s.label || 'The course’s screen'; owner.textContent = name ? `A phone in the ${name} group` : 'A golfer’s phone';
    phone.dataset.group = staff.dataset.group = name; tell(s.say[0]); turn(s.side ?? (s.ring[0] ? 0 : 1));
    target = [null, null]; render(null, phone); render(null, staff);
    render(html`<${Golfer} key=${mine} api=${d.api('golfer')} map=${map} dayKey=${s.join ? 'DEMO' : undefined} startJoin=${!!s.join} start=${s.tab || 'hole'} canLocate=${false} memory quiet/>`, phone);
    render(html`<${Manage} key=${mine} api=${d.api('staff')} map=${map} name="You" canPrint=${false} only=${s.screen} qr=${qr} link=${() => new URL('play', new URL('.', import.meta.url)).href}/>`, staff);
    await wait(420); if (!alive()) return; stage.classList.remove('turn'); await wait(360); if (!alive()) return; target = s.ring;
    // Half an hour, sped up enough to watch: people keep walking, and the clock on the course's screen runs.
    if (s.forward) { const until = d.now + s.forward * 60000; await wait(calm ? 0 : s.hold * 1000); if (!alive()) return; if (calm) { d.go(until); d.push(); } else { d.speed = 170; while (alive() && d.now < until) await wait(200); } d.speed = 4; d.push(); await wait(400); }
    else if (s.then) { await wait(calm ? 500 : s.hold * 1000); if (!alive()) return; await s.then(d, (i, t) => alive() && press(i, t), sides); await wait(600); }
    else await wait(calm ? 0 : s.hold * 1000);
    if (!alive()) return; tell(s.say[1]); if (s.after) target = s.after;
    if (small.matches) sides.forEach((box, i) => { const el = find(i, target[i]), pane = scroller(el), far = el && pane && pane !== box.parentElement ? el.getBoundingClientRect().bottom - pane.getBoundingClientRect().bottom : 0; if (far > 0) pane.scrollBy({ top: far + 16, behavior: calm ? 'auto' : 'smooth' }); });
    const news = [0, 1].filter(i => s.say[1][i]), both = small.matches && news.length > 1, read = both ? s.read + 4 : s.read; turn(news[0]); if (both) setTimeout(() => alive() && turn(news[1]), calm ? 0 : read * 500);
    if (auto) { const bar = buttons[n]; bar.style.setProperty('--read', `${read}s`); bar.classList.add('reading'); timer = setTimeout(() => { if (!alive() || !auto) return; if (n < STEPS.length - 1) go(n + 1); else setAuto(false); }, read * 1000); }
  }
  const setAuto = on => { auto = on; play.textContent = on ? 'Pause' : 'Play it all'; play.setAttribute('aria-pressed', String(on)); if (!on) { clearTimeout(timer); buttons.forEach(b => b.classList.remove('reading')); } };
  views.forEach((b, i) => b.addEventListener('click', () => { setAuto(false); turn(i); })); const pick = n => { setAuto(false); go(n); };
  buttons.forEach((b, i) => b.addEventListener('click', () => pick(i))); next.addEventListener('click', () => pick((at + 1) % STEPS.length)); back.addEventListener('click', () => pick(Math.max(0, at - 1))); play.addEventListener('click', () => { if (auto) return setAuto(false); setAuto(true); go(at === STEPS.length - 1 ? 0 : at); });
  // It starts by itself the first time it is properly on screen, and stops when it is not.
  new IntersectionObserver(([e]) => { const first = !seen && e.isIntersecting; seen = e.isIntersecting; if (first && at < 0) { if (!calm) setAuto(true); go(0); requestAnimationFrame(follow); } else if (!seen && auto) setAuto(false); }, { threshold: 0.5 }).observe(stage);
}
