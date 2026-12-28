// The first tab while a round is on. The people who can help are on top, then the course and your card, then the ways out of the round.
import { html, useState } from './vendor/preact.js';
import { Sheet } from './ui.mjs';
import { GolfMap } from './map.mjs';
import { icon } from './icons.mjs';
import { minutes } from './ui.mjs';
import { dial } from '../shared/phone.mjs';
import { useCourse } from './course.mjs';
import { useSaved } from './offline.mjs';
import { hoursAt, turnFor, sunset, middleOf, clockOf } from '../shared/club.mjs';
const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
export const REPORTS = [['waiting', 'Our group is waiting', 'hourglass'], ['hand', 'We need a hand', 'hand-helping'], ['slow', 'Slow group ahead', 'hourglass'], ['gear', 'Cart or bag problem', 'triangle-alert'], ['course', 'Something on the course needs fixing', 'flag']];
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
  const ready = useSaved(map), offline = memory ? null : ready.ready ? ['circle-check', 'Ready for no signal', ready.missed ? `Almost all saved. The rest loads with signal` : 'Saved on this phone'] : ready.started ? ['download', 'Saving for no signal', `${Math.round(ready.share * 100)}% done`] : null;
  const info = (pic, label, sub, k, off) => html`<li><button disabled=${off} onClick=${() => setShow(k)}><i><${Icon} name=${pic}/></i><span><b>${label}</b>${sub}</span>${off ? '' : html`<${Icon} name="chevron-right"/>`}</button></li>`;
  const mid = middleOf(map), dusk = mid ? sunset(mid.lat, mid.lon, new Date(now)) : null, hrs = hoursAt(map.info?.oh, now, map.tz) /* oh: the full listing; older saved maps kept only its first rule, so they say nothing */, clock = p.clock, turn = started && !over && clock ? turnFor({ order: clock.order, hole: clock.hole, rest: clock.rest, now }) : null;
  // The club's listed hours are its own, so they go with the pro shop line, never with a separate kitchen number.
  const number = kitchen || shop, order = food && !sent, sayHrs = shop ? hrs : null, late = !!(dusk && clock?.finish && clock.finish > dusk.getTime() - 10 * 60_000);
  const ring = (n, who) => html`<a class=${`cl3-call${sayHrs && !sayHrs.open ? ' q' : ''}`} aria-label=${`Call the ${who}, ${n}`} href=${dial(n)} onClick=${e => { if (memory) { e.preventDefault(); say('On a real phone this rings them.'); } }}><${Icon} name="phone"/>Call</a>`;
  const line = (who, n, said) => html`<div class="cl3-r"><i><${Icon} name="phone"/></i><span><b>${who}</b><small class=${said ? (said.open && !said.soon ? 'ok' : 'warn') : ''}>${said ? said.said : n}</small></span>${ring(n, who.toLowerCase())}</div>`;
  // Notes at the top come and go. Everything under them stays in the same place the whole round.
  const notes = [
    ...storms.map(a => html`<div class="cl-storm" role="alert" key=${a.event}><${Icon} name="cloud-lightning"/><p><b>${a.event}${a.until ? ` until ${t(a.until)}` : ''}</b>If you hear thunder, head in. From the National Weather Service.</p></div>`),
    ...(view?.messages || []).map(m => html`<div class="cl-note" key=${m.id} role="status"><p><b>From the course</b>${m.text}</p><button onClick=${() => act('seen', { id: m.id })}>Got it</button></div>`),
    sent && html`<section class=${`cl-food ${sent.state || ''}`} key="order"><p><b>${{ new: 'Your order is in', seen: 'The kitchen has your order', ready: 'Your food is ready' }[sent.state] || 'All picked up'}</b>${listed(sent.items)}. ${sent.state === 'ready' ? 'Pay when you pick it up.' : sent.state === 'done' ? '' : waited >= 6 ? `Nobody has opened it in ${minutes(waited)}.${kitchen ? ' Give them a ring to be sure.' : ' Ask at the counter to be sure.'}` : sent.state === 'seen' ? `It will be ready ${where}.` : 'This changes when the kitchen opens it.'}</p>${sent.state === 'new' && html`<button class="quiet" onClick=${() => setOpen({ is: 'food' })}>Change the order</button>`}</section>`,
    turn && (order || number) && html`<div class="cl3-turn" key="turn"><${Icon} name="utensils"/><p><b>At the turn about ${t(turn.at)}</b>${order ? 'Order now and it can be ready when you walk up.' : 'Call now and food can be ready when you walk up.'}</p>${order ? html`<button onClick=${() => setOpen({ is: 'food' })}>Order</button>` : ring(number, kitchen ? 'kitchen' : 'pro shop')}</div>`,
    sayHrs && (sayHrs.soon || sayHrs.ended != null) && html`<div class="cl3-shut" key="hours" role="status"><${Icon} name="clock"/><p><b>${sayHrs.soon ? `The pro shop closes at ${clockOf(sayHrs.until)}` : `The pro shop’s listed hours ended at ${clockOf(sayHrs.ended)}`}</b>${sayHrs.soon ? `In ${minutes(sayHrs.left)}, by its listed hours.` : 'Hours change, so a call is the quickest way to check.'}</p></div>`,
  ].filter(Boolean);
  return html`<div class="fx fx-club"><header class="fx-golden cl-top cl3-top">${view?.photo ? html`<img src=${view.photo} alt=""/>` : html`<${GolfMap} credit=${false} routes=${false} photo=${p.photo !== false} map=${map} touch=${false} pad=${{ top: 30, bottom: 60, left: 10, right: 10 }}/>`}<div class="cl-fade"></div><h2>Clubhouse</h2><p>${map.name}</p></header>
    <div class="fx-sheet">
      ${notes.length > 0 && html`<div class="cl3-notes">${notes}</div>`}
      <section><h3>Call the course</h3><div class="cl3-card">
        ${kitchen && line('Kitchen', kitchen, null)}${shop && line('Pro shop', shop, sayHrs)}
        ${number && html`<p class="cl3-why">Food, carts, a lost club or a rain check.${sayHrs ? ' Hours are from its public listing.' : ''}</p>`}
        ${order && html`<div class="cl3-r"><i><${Icon} name="utensils"/></i><span><b>Order food</b><small>Ready when your group gets there</small></span><button class="cl3-call q" onClick=${() => setOpen({ is: 'food' })}>Order</button></div>`}
        ${!number && html`<div class="cl3-r"><i><${Icon} name="phone"/></i><span><b>No number for this course yet</b><small>Know it? Send it and we’ll add it.</small></span><a class="cl3-call q" href=${`mailto:hello@playfairwayflow.com?subject=${encodeURIComponent(`Phone number: ${map.name}`)}`}>Send</a></div>`}</div></section>
      ${(sky || dusk) && html`<section><h3>Right now</h3><ul class="fx-open">
        ${sky && html`<li class="cl-sky"><div><i><${Icon} name=${storms.length ? 'cloud-lightning' : (sky.rain ?? 0) >= 40 ? 'cloud-rain' : 'wind'}/></i><span><b>${sky.f != null ? `${sky.f}°, ` : ''}${sky.mph ? `wind ${sky.mph} mph` : 'calm'}</b>${sky.rain != null && sky.rain >= 10 ? `${sky.rain}% chance of rain` : 'No rain expected'}</span></div></li>`}
        ${dusk && html`<li class="cl-sky cl3-sun"><div><i><${Icon} name="sunset"/></i><span><b>Sunset ${t(dusk.getTime())}</b>${clock?.finish ? html`<small class=${late ? 'warn' : ''}>${late ? `You finish about ${t(clock.finish)}, close to dark` : `You finish about ${t(clock.finish)}`}</small>` : ''}</span></div></li>`}</ul></section>`}
      ${me && !over && html`<section><h3>Tell the course</h3><ul class="cl-list">${REPORTS.map(([k, label, pic]) => html`<li key=${k}><button onClick=${() => setOpen({ is: 'tell', kind: k })}><${Icon} name=${pic}/><span>${label}</span><${Icon} name="chevron-right"/></button></li>`)}</ul></section>`}
      <section><h3>This course</h3>${((me && pins.length > 0) || setPins || rules.length > 0 || spots.length > 0) && html`<ul class="fx-open cl3-a">
        ${(me || setPins) && pins.length > 0 && info('flag', 'Today’s pins', setPins ? `${pins.filter(x => x.pin).length} of ${pins.length} holes set` : 'Not set today', 'pins')}
        ${rules.length > 0 && info('scroll-text', 'Course rules', rules[0], 'rules')}
        ${spots.length > 0 && info('map-pin', 'Restrooms and water', `${spots.filter(x => x.k === 'restroom').length} restroom${spots.filter(x => x.k === 'restroom').length === 1 ? '' : 's'}, ${spots.filter(x => x.k === 'water').length} water`, 'spots')}</ul>`}
      ${course.rows}</section>
      ${me && !over && (view.invite || (!started && map.holes.length > 9)) && html`<ul class="fx-open">${view.invite && row('user-plus', 'Bring your group in', 'Friends join from their own phones', () => setOpen({ is: 'invite' }))}${!started && map.holes.length > 9 && row('flag', `Playing ${me.plan} holes`, 'The course plans around this', () => act('plan', { holes: me.plan === 9 ? 18 : 9 }, me.plan === 9 ? 'Set to 18 holes.' : 'Set to 9 holes.'), html`<em>Make it ${me.plan === 9 ? 18 : 9}</em>`)}</ul>`}
      ${pings.length > 0 && html`<section><h3>Earlier today</h3><ul class="pings">${pings.slice(0, all ? 12 : 3).map(x => html`<li key=${x.id}><time>${t(x.at)}</time><p><b>${x.title}</b>${x.text}</p></li>`)}</ul>${pings.length > 3 && html`<button class="plain" onClick=${() => setAll(!all)}>${all ? 'Show fewer' : 'Show more'}</button>`}</section>`}
      <section><h3>Your round</h3><ul class="fx-open">
        ${started && !over && row('flag', 'Finish early', 'Keep the holes you played', () => setOpen({ is: 'stop' }))}
        ${(me || r) && row('log-out', me ? 'Leave this tee time' : 'Leave this course', me ? 'You can join again today' : '', () => setOpen({ is: 'leave' }))}</ul>
        ${offline && html`<p class=${`cl3-ready${ready.ready ? ' on' : ''}`}><${Icon} name=${offline[0]}/>${offline[1]}. ${offline[2]}</p>`}
        ${started && !over && !memory && html`<button class="cl-again" onClick=${() => setOpen({ is: 'again' })}><${Icon} name="rotate-ccw"/>Start over and clear the card</button>`}</section>
      ${!memory && site() !== null && html`<a class="cl-site" href=${site()}>Back to the website</a>`}</div>${course.panels}
    ${show === 'pins' && html`<${Sheet} title="Today’s pins" onClose=${() => setShow(null)}><ol class="cl-pins">${pins.map(({ H, pin }) => html`<li key=${H.hole} class=${pin ? '' : 'none'}><${MiniGreen} H=${H} pin=${pin}/><b>${H.hole}</b><small>${pinWords(pin)}</small></li>`)}</ol><p class="hint">The dot is the cup. You can move a pin on the hole screen; it changes your yards and the green read.</p></${Sheet}>`}
    ${show === 'spots' && html`<${Sheet} title="Restrooms and water" onClose=${() => setShow(null)}><ul class="cl-spots">${spots.map(x => ({ ...x, d: here ? far(here, x.at) * YD : null })).sort((a, b) => (a.d ?? 0) - (b.d ?? 0)).map((x, i) => html`<li key=${i}><i class=${x.k}><${Icon} name=${x.k === 'water' ? 'droplet' : 'door-open'}/></i><span><b>${x.k === 'water' ? 'Drinking water' : 'Restroom'}</b>${near(map, x.at)}</span>${x.d !== null ? html`<em>${Math.round(x.d / 10) * 10} yds</em>` : ''}</li>`)}</ul><p class="hint">From the course${map.spots?.length ? ' and the open map. If one is wrong, tell the pro shop' : ''}.</p></${Sheet}>`}
    ${show === 'rules' && html`<${Sheet} title="Course rules" onClose=${() => setShow(null)}><ul class="cl-rules">${rules.map((x, i) => html`<li key=${i}>${x}</li>`)}</ul><p class="hint">Set by ${map.name}.</p></${Sheet}>`}</div>`;
}
