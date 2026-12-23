// The first tab while a round is on. The people who can help are on top, then the course and your card, then the ways out of the round.
import { html, useState } from './vendor/preact.js';
import { Sheet } from './ui.mjs';
import { GolfMap } from './map.mjs';
import { icon } from './icons.mjs';
import { minutes } from './ui.mjs';
import { dial } from '../shared/phone.mjs';
import { useCourse } from './course.mjs';
import { useSaved } from './offline.mjs';
const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
export const REPORTS = [['hand', 'We need a hand', 'hand-helping'], ['slow', 'Slow group ahead', 'hourglass'], ['gear', 'Cart or bag problem', 'triangle-alert'], ['course', 'Something on the course needs fixing', 'flag']];
// The installed app has no website around it to go back to.
const site = () => (globalThis.FF_NATIVE || navigator.standalone || globalThis.matchMedia?.('(display-mode: standalone)').matches ? null : globalThis.FF_STATIC?.base || '/');
const listed = items => items.map(i => `${i.n} ${i.name}`).join(', ');
const SIDE = { N: 'north', S: 'south', E: 'east', W: 'west' }, sideName = s => [...String(s || '').slice(-2)].map(x => SIDE[x] || '').join('').replace(/^(north|south)(east|west)$/, '$1$2') || 'calm', far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), YD = 1.09361;
const nth = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`;
// Where a spot is, the way golfers say it: "By the 9th green".
const near = (map, at) => { let best = null; for (const H of map.holes) for (const [k, p] of [['tee', H.path[0]], ['green', H.path.at(-1)]]) { const d = far(p, at); if (!best || d < best.d) best = { d, words: `${k === 'tee' ? 'By' : 'Next to'} the ${nth(H.hole)} ${k}` }; } return best && best.d < 90 ? best.words : 'Between holes'; };
// One small green with today's pin on it.
const MiniGreen = ({ H, pin }) => { const g = H.green || null, c = H.path.at(-1), pts = g || [[c[0] - 12, c[1] - 12], [c[0] + 12, c[1] + 12]], xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs) - 3, y0 = Math.min(...ys) - 3, w = Math.max(...xs) + 3 - x0, h = Math.max(...ys) + 3 - y0, k = 56 / Math.max(w, h), X = v => (v - x0) * k + (64 - w * k) / 2, Y = v => (v - y0) * k + (64 - h * k) / 2;
  return html`<svg viewBox="0 0 64 64" aria-hidden="true">${g ? html`<path d=${`M${g.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('L')}Z`}/>` : html`<circle cx="32" cy="32" r="24"/>`}${pin && html`<circle class="cup" cx=${X(pin.xy[0])} cy=${Y(pin.xy[1])} r="4.5"/>`}</svg>`; };
const pinWords = p => (!p ? 'Not set today' : p.src === 'yours' ? 'You moved it' : p.src === 'course' ? `Course${p.area ? `, spot ${p.area}` : ''}` : p.src === 'crowd' ? `${p.n} groups agree` : 'An older day');

export function Clubhouse(p) {
  const { map, r, view, me, t, act, setOpen, started, over, memory, say, phone, now = view?.now || Date.now() } = p, course = useCourse(p), food = me && !over ? view.food : null, sent = food?.order?.after === food?.after ? food?.order : null, waited = sent?.state === 'new' ? Math.round((now - sent.at) / 60_000) : 0, [all, setAll] = useState(false);
  const phones = view?.phones, kitchen = phones?.kitchen, shop = phones?.shop || (phones?.kitchen ? null : phone);
  const both = !!(kitchen && shop), call = (n, who, strong) => html`<a class=${strong ? 'main' : 'quiet'} aria-label=${`Call the ${who}, ${n}`} href=${dial(n)} onClick=${e => { if (memory) { e.preventDefault(); say('On a real phone this rings them.'); } }}><${Icon} name="phone"/><span><b>${both ? who[0].toUpperCase() + who.slice(1) : `Call the ${who}`}</b><small>${n}</small></span></a>`;
  const row = (pic, label, sub, go, extra) => html`<li><button onClick=${go}><i><${Icon} name=${pic}/></i><span><b>${label}</b>${sub}</span>${extra || html`<${Icon} name="chevron-right"/>`}</button></li>`;
  const where = food?.after === 9 ? 'at the turn' : 'when you finish', pings = me ? view.pings || [] : [];
  const sky = p.sky, storms = sky?.alerts || [], spots = [...(map.spots || []), ...(view?.spots || [])], rules = view?.rules || [], pins = p.pinOf ? map.holes.map(H => ({ H, pin: p.pinOf(H.hole) })) : [], setPins = pins.some(x => x.pin), [show, setShow] = useState(null), here = p.here;
  const ready = useSaved(map), offline = memory ? null : ready.ready ? ['circle-check', 'Ready for no signal', ready.missed ? `Most of it is saved. ${ready.missed} pieces will load when you have signal` : 'Photos, green slopes and yardages are saved on this phone'] : ready.started ? ['download', 'Saving for no signal', `${Math.round(ready.share * 100)}% done. It keeps going in the background`] : null;
  const info = (pic, label, sub, k, off) => html`<li><button disabled=${off} onClick=${() => setShow(k)}><i><${Icon} name=${pic}/></i><span><b>${label}</b>${sub}</span>${off ? '' : html`<${Icon} name="chevron-right"/>`}</button></li>`;
  return html`<div class="fx fx-club"><header class="fx-golden cl-top">${view?.photo ? html`<img src=${view.photo} alt=""/>` : html`<${GolfMap} credit=${false} routes=${false} photo=${p.photo !== false} map=${map} touch=${false} pad=${{ top: 30, bottom: 60, left: 10, right: 10 }}/>`}<div class="cl-fade"></div><h2>Clubhouse</h2><p>${map.name}</p></header>
    <div class="fx-sheet">
      ${storms.map(a => html`<div class="cl-storm" role="alert" key=${a.event}><${Icon} name="cloud-lightning"/><p><b>${a.event}${a.until ? ` until ${t(a.until)}` : ''}</b>If you hear thunder, head in. Lightning can strike miles from the storm. From the National Weather Service.</p></div>`)}
      ${view?.messages?.map(m => html`<div class="cl-note" key=${m.id} role="status"><p><b>From the course</b>${m.text}</p><button onClick=${() => act('seen', { id: m.id })}>Got it</button></div>`)}
      ${food && html`<section class="cl-food ${sent?.state || ''}">${sent ? html`<p><b>${{ new: 'Your order is in', seen: 'The kitchen has your order', ready: 'Your food is ready' }[sent.state] || 'All picked up'}</b>${listed(sent.items)}. ${sent.state === 'ready' ? 'Pay when you pick it up.' : sent.state === 'done' ? '' : waited >= 6 ? `Nobody has opened it in ${minutes(waited)}.${kitchen ? ' Give them a ring to be sure.' : ' Ask at the counter to be sure.'}` : sent.state === 'seen' ? `It will be ready ${where}.` : 'This changes when the kitchen opens it.'}</p>${sent.state === 'new' && html`<button class="quiet" onClick=${() => setOpen({ is: 'food' })}>Change the order</button>`}`
        : html`<p><b>Food ${where}</b>It goes straight to the kitchen, and they time it to your group.</p><button class="main" onClick=${() => setOpen({ is: 'food' })}><${Icon} name="utensils"/>Order food</button>`}</section>`}
      ${(kitchen || shop) && html`<div class=${`cl-call ${both ? 'two' : ''}`}>${kitchen && call(kitchen, 'kitchen', !food)}${shop && call(shop, 'pro shop', !food && !kitchen)}</div>${!kitchen && !food && html`<p class="cl-hint">Want food? We don’t have the kitchen’s number for this course. The pro shop can put you through.</p>`}`}
      ${!kitchen && !shop && !food && html`<p class="why">This course has no phone number listed that we could find, so there is nothing to call from here yet.</p>`}
      ${me && !over && html`<section><h3>Tell the course</h3><ul class="cl-list">${REPORTS.map(([k, label, pic]) => html`<li key=${k}><button onClick=${() => setOpen({ is: 'tell', kind: k })}><${Icon} name=${pic}/><span>${label}</span><${Icon} name="chevron-right"/></button></li>`)}</ul></section>`}
      <section><h3>At the course</h3><ul class="fx-open">
        ${sky && html`<li class="cl-sky"><div><i><${Icon} name=${storms.length ? 'cloud-lightning' : (sky.rain ?? 0) >= 40 ? 'cloud-rain' : 'wind'}/></i><span><b>${sky.f != null ? `${sky.f}°, ` : ''}${sky.mph ? `wind ${sky.mph} mph from the ${sideName(sky.side)}` : 'Calm'}</b>${[sky.rain != null ? `${sky.rain}% chance of rain` : '', sky.at ? `${sky.by === 'station' ? 'Measured nearby' : 'Forecast'} at ${t(sky.at)}` : ''].filter(Boolean).join('. ')}</span></div></li>`}
        ${pins.length > 0 && info('flag', 'Today’s pins', setPins ? `${pins.filter(x => x.pin).length} of ${pins.length} holes set` : 'Not set today', 'pins')}
        ${info('map-pin', 'Restrooms and water', spots.length ? `${spots.filter(x => x.k === 'restroom').length} restroom${spots.filter(x => x.k === 'restroom').length === 1 ? '' : 's'}, ${spots.filter(x => x.k === 'water').length} water` : 'Not marked for this course yet', 'spots', !spots.length)}
        ${rules.length > 0 && info('scroll-text', 'Course rules', rules[0], 'rules')}
        ${offline && html`<li class=${`cl-ready${ready.ready ? ' on' : ''}`}><div><i><${Icon} name=${offline[0]}/></i><span><b>${offline[1]}</b>${offline[2]}</span></div></li>`}</ul></section>
      ${course.rows}
      ${me && !over && (view.invite || (!started && map.holes.length > 9)) && html`<ul class="fx-open">${view.invite && row('user-plus', 'Bring your group in', 'Friends join from their own phones', () => setOpen({ is: 'invite' }))}${!started && map.holes.length > 9 && row('flag', `Playing ${me.plan} holes`, 'The course plans around this', () => act('plan', { holes: me.plan === 9 ? 18 : 9 }, me.plan === 9 ? 'Set to 18 holes.' : 'Set to 9 holes.'), html`<em>Make it ${me.plan === 9 ? 18 : 9}</em>`)}</ul>`}
      ${pings.length > 0 && html`<section><h3>Earlier today</h3><ul class="pings">${pings.slice(0, all ? 12 : 3).map(x => html`<li key=${x.id}><time>${t(x.at)}</time><p><b>${x.title}</b>${x.text}</p></li>`)}</ul>${pings.length > 3 && html`<button class="plain" onClick=${() => setAll(!all)}>${all ? 'Show fewer' : 'Show more'}</button>`}</section>`}
      <section><h3>Your round</h3><ul class="fx-open">
        ${started && !over && row('flag', 'Finish early', 'Keep the holes you played', () => setOpen({ is: 'stop' }))}
        ${(me || r) && row('log-out', me ? 'Leave this tee time' : 'Leave this course', me ? 'You can join again today' : '', () => setOpen({ is: 'leave' }))}</ul>
        ${started && !over && !memory && html`<button class="cl-again" onClick=${() => setOpen({ is: 'again' })}><${Icon} name="rotate-ccw"/>Start over and clear the card</button>`}</section>
      ${!memory && site() !== null && html`<a class="cl-site" href=${site()}>Back to the website</a>`}</div>${course.panels}
    ${show === 'pins' && html`<${Sheet} title="Today’s pins" onClose=${() => setShow(null)}><ol class="cl-pins">${pins.map(({ H, pin }) => html`<li key=${H.hole} class=${pin ? '' : 'none'}><${MiniGreen} H=${H} pin=${pin}/><b>${H.hole}</b><small>${pinWords(pin)}</small></li>`)}</ol><p class="hint">The dot is the cup. You can move a pin on the hole screen; it changes your yards and the green read.</p></${Sheet}>`}
    ${show === 'spots' && html`<${Sheet} title="Restrooms and water" onClose=${() => setShow(null)}><ul class="cl-spots">${spots.map(x => ({ ...x, d: here ? far(here, x.at) * YD : null })).sort((a, b) => (a.d ?? 0) - (b.d ?? 0)).map((x, i) => html`<li key=${i}><i class=${x.k}><${Icon} name=${x.k === 'water' ? 'droplet' : 'door-open'}/></i><span><b>${x.k === 'water' ? 'Drinking water' : 'Restroom'}</b>${near(map, x.at)}</span>${x.d !== null ? html`<em>${Math.round(x.d / 10) * 10} yds</em>` : ''}</li>`)}</ul><p class="hint">From the course${map.spots?.length ? ' and the open map. If one is wrong, tell the pro shop' : ''}.</p></${Sheet}>`}
    ${show === 'rules' && html`<${Sheet} title="Course rules" onClose=${() => setShow(null)}><ul class="cl-rules">${rules.map((x, i) => html`<li key=${i}>${x}</li>`)}</ul><p class="hint">Set by ${map.name}.</p></${Sheet}>`}</div>`;
}
