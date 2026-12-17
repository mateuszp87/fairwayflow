// The first tab while a round is on. The people who can help are on top, then the course and your card, then the ways out of the round.
import { html, useState } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { minutes } from './ui.mjs';
import { dial } from '../shared/phone.mjs';
import { useCourse } from './course.mjs';
const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
export const REPORTS = [['hand', 'We need a hand', 'hand-helping'], ['slow', 'Slow group ahead', 'hourglass'], ['gear', 'Cart or bag problem', 'triangle-alert'], ['course', 'Something on the course needs fixing', 'flag']];
// The installed app has no website around it to go back to.
const site = () => (globalThis.FF_NATIVE || navigator.standalone || globalThis.matchMedia?.('(display-mode: standalone)').matches ? null : globalThis.FF_STATIC?.base || '/');
const listed = items => items.map(i => `${i.n} ${i.name}`).join(', ');

export function Clubhouse(p) {
  const { map, r, view, me, t, act, setOpen, started, over, memory, say, phone, now = view?.now || Date.now() } = p, course = useCourse(p), food = me && !over ? view.food : null, sent = food?.order?.after === food?.after ? food?.order : null, waited = sent?.state === 'new' ? Math.round((now - sent.at) / 60_000) : 0, [all, setAll] = useState(false);
  const phones = view?.phones, kitchen = phones?.kitchen, shop = phones?.shop || (phones?.kitchen ? null : phone);
  const both = !!(kitchen && shop), call = (n, who, strong) => html`<a class=${strong ? 'main' : 'quiet'} aria-label=${`Call the ${who}, ${n}`} href=${dial(n)} onClick=${e => { if (memory) { e.preventDefault(); say('On a real phone this rings them.'); } }}><${Icon} name="phone"/><span><b>${both ? who[0].toUpperCase() + who.slice(1) : `Call the ${who}`}</b><small>${n}</small></span></a>`;
  const row = (pic, label, sub, go, extra) => html`<li><button onClick=${go}><i><${Icon} name=${pic}/></i><span><b>${label}</b>${sub}</span>${extra || html`<${Icon} name="chevron-right"/>`}</button></li>`;
  const where = food?.after === 9 ? 'at the turn' : 'when you finish', pings = me ? view.pings || [] : [];
  return html`<div class="fx fx-club"><header class="fx-golden" style=${`background-image:linear-gradient(180deg,#07140e59,#07140e1f 40%,#07140ecc),url(${new URL('photos/real/golden.webp', import.meta.url).href})`}><h2>Clubhouse</h2><p>${map.name}</p></header>
    <div class="fx-sheet">
      ${view?.messages?.map(m => html`<div class="cl-note" key=${m.id} role="status"><p><b>From the course</b>${m.text}</p><button onClick=${() => act('seen', { id: m.id })}>Got it</button></div>`)}
      ${food && html`<section class="cl-food ${sent?.state || ''}">${sent ? html`<p><b>${{ new: 'Your order is in', seen: 'The kitchen has your order', ready: 'Your food is ready' }[sent.state] || 'All picked up'}</b>${listed(sent.items)}. ${sent.state === 'ready' ? 'Pay when you pick it up.' : sent.state === 'done' ? '' : waited >= 6 ? `Nobody has opened it in ${minutes(waited)}.${kitchen ? ' Give them a ring to be sure.' : ' Ask at the counter to be sure.'}` : sent.state === 'seen' ? `It will be ready ${where}.` : 'This changes when the kitchen opens it.'}</p>${sent.state === 'new' && html`<button class="quiet" onClick=${() => setOpen({ is: 'food' })}>Change the order</button>`}`
        : html`<p><b>Food ${where}</b>It goes straight to the kitchen, and they time it to your group.</p><button class="main" onClick=${() => setOpen({ is: 'food' })}><${Icon} name="utensils"/>Order food</button>`}</section>`}
      ${(kitchen || shop) && html`<div class="cl-call">${kitchen && call(kitchen, 'kitchen', !food)}${shop && call(shop, 'pro shop', !food && !kitchen)}</div>`}
      ${!kitchen && !shop && !food && html`<p class="why">This course has no phone number listed that we could find, so there is nothing to call from here yet.</p>`}
      ${me && !over && html`<section><h3>Tell the course</h3><div class="cl-tell">${REPORTS.map(([k, label, pic]) => html`<button key=${k} onClick=${() => setOpen({ is: 'tell', kind: k })}><${Icon} name=${pic}/>${label}</button>`)}</div></section>`}
      ${course.rows}
      ${me && !over && (view.invite || (!started && map.holes.length > 9)) && html`<ul class="fx-open">${view.invite && row('user-plus', 'Bring your group in', 'Friends join from their own phones', () => setOpen({ is: 'invite' }))}${!started && map.holes.length > 9 && row('flag', `Playing ${me.plan} holes`, 'The course plans around this', () => act('plan', { holes: me.plan === 9 ? 18 : 9 }, me.plan === 9 ? 'Set to 18 holes.' : 'Set to 9 holes.'), html`<em>Make it ${me.plan === 9 ? 18 : 9}</em>`)}</ul>`}
      ${pings.length > 0 && html`<section><h3>Earlier today</h3><ul class="pings">${pings.slice(0, all ? 12 : 3).map(x => html`<li key=${x.id}><time>${t(x.at)}</time><p><b>${x.title}</b>${x.text}</p></li>`)}</ul>${pings.length > 3 && html`<button class="plain" onClick=${() => setAll(!all)}>${all ? 'Show fewer' : 'Show more'}</button>`}</section>`}
      <section><h3>Your round</h3><ul class="fx-open">
        ${started && !over && !memory && row('rotate-ccw', 'Start over', 'Clear the card and begin again', () => setOpen({ is: 'again' }))}
        ${started && !over && row('flag', 'Finish early', 'Keep the holes you played', () => setOpen({ is: 'stop' }))}
        ${(me || r) && row('log-out', me ? 'Leave this tee time' : 'Leave this course', me ? 'You can join again today' : 'Pick another place to play', () => setOpen({ is: 'leave' }))}</ul></section>
      ${!memory && site() !== null && html`<a class="cl-site" href=${site()}>Back to the website</a>`}</div>${course.panels}</div>`;
}
