// Pace: where you are, when you finish, how this hole is going, and what is ahead. It moves as you move. Nothing here plays by itself.
import { html, useState, useEffect, useMemo } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { Sheet, duration, minutes, minuteOfDay, saved, useBack, clockAm } from './ui.mjs';
import { GolfMap, lengthOf } from './map.mjs';
import { beside, locate } from '../shared/walk.mjs';
import { People, lettersOf, hue } from './badge.mjs';
import { Walker } from './walkers.mjs';
import * as R from './round.mjs';

const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`, sum = a => a.reduce((x, y) => x + y, 0), plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const usual = par => ({ 3: 11.2, 4: 13.6, 5: 16.2 }[par] || 13.6); // minutes a hole takes when nothing is in the way

const LONG = 4; // a wait shorter than this is just golf
// Everything the page shows, worked out in one place. The course knows best when they have joined. Alone, the phone keeps time.
export function timing({ map, r, me, view, seq, now }) {
  const par = h => map.holes[h - 1].par, ride = R.RIDE[r?.ride]?.[1] || 1, want = h => (view?.holes?.[h - 1]?.target) || Math.round(usual(par(h)) * ride), order = me ? me.order : seq, hole = me ? me.hole : r.hole, at = order.indexOf(hole);
  const took = new Map(me ? (me.took || []).map(x => [x.hole, x.min]) : order.map((h, i) => { const a = r.marks?.[h], b = r.marks?.[order[i + 1] ?? 19] || (i === order.length - 1 ? r.done : null); return a && b && b > a ? [h, Math.max(1, Math.round((b - a) / 60000))] : null; }).filter(Boolean));
  const here = me ? me.here : Math.max(0, Math.round((now - (r.marks?.[r.hole] || r.began)) / 60000)), played = me ? me.elapsed : Math.round(((r.done || now) - r.began) / 60000), done = order.slice(0, at), known = done.filter(h => took.has(h));
  const total = sum(order.map(want)), behind = me ? me.behind : Math.round(sum(known.map(h => took.get(h) - want(h))) + Math.max(0, here - want(hole)));
  // Alone: the holes still to come at the speed they have been going, but never wildly faster or slower than usual.
  const rate = known.length > 1 ? Math.max(0.75, Math.min(1.6, sum(known.map(h => took.get(h))) / sum(known.map(want)))) : 1;
  const rest = new Map(); if (me) for (const x of view.rest || view.upcoming || []) rest.set(x.hole, x); else { let t = now + Math.max(1, want(hole) * rate - here) * 60000; for (const h of order.slice(at + 1)) { rest.set(h, { hole: h, at: t, wait: 0 }); t += want(h) * rate * 60000; } rest.end = t; }
  const finish = me ? (me.finish[0] + me.finish[1]) / 2 : rest.end, next = [...rest.values()], wait = next.find(x => x.wait >= LONG) || null, clear = []; for (const x of next) { if (x.wait >= 2 || (view?.holes && view.holes[x.hole - 1]?.busy) || clear.length === 4) break; if (view?.holes) clear.push(x.hole); }
  return { order, hole, at, want, took, here, played, behind, total, rest, finish, wait, clear, left: Math.max(1, Math.round((finish - now) / 60000)) };
}
const list = l => (l.length === 1 ? `Hole ${l[0]} is` : `Holes ${l.slice(0, -1).join(', ')} and ${l.at(-1)} are`);

// Which alerts they want. Everything is on until they say otherwise.
export const ALERTS = [['wait', 'Waits ahead', 'When a tee coming up is busy', /^(wait|open)$/], ['clear', 'Open holes', 'When there is room in front of you', /^clear$/], ['hidden', 'Group you cannot see', 'When somebody is still out on your hole', /^hidden/], ['behind', 'Group behind you', 'When someone is waiting on you', /^behind$/], ['slow', 'Falling behind', 'One quiet nudge, just to you', /^(ahead|over)$/], ['tee', 'Tee time', '15 minutes before, or if it is late', /^tee$/], ['food', 'Food at the turn', 'Around hole 8, so it is ready after 9', /^food$/]];
const off = () => R.read('ff-alerts-off', []);
export const wants = kind => { const a = ALERTS.find(x => x[3].test(kind)); return !a || !off().includes(a[0]); };
function Alerts({ onClose, live }) {
  const [, again] = useState(0), no = off(), flip = k => { R.write('ff-alerts-off', no.includes(k) ? no.filter(x => x !== k) : [...no, k]); again(n => n + 1); if (globalThis.Notification?.permission === 'default' && !globalThis.FF_NATIVE && !globalThis.FF_PREVIEW) Notification.requestPermission().catch(() => {}); };
  return html`<${Sheet} title="Alerts" onClose=${onClose}><p>Only during your round, and at least ten minutes apart, apart from food and anything that needs you right away.</p><ul class="fx-alerts">${ALERTS.map(([k, t, d]) => html`<li key=${k}><span><b>${t}</b>${d}</span><button role="switch" aria-checked=${!no.includes(k)} aria-label=${t} onClick=${() => flip(k)}><i></i></button></li>`)}</ul>${!live && html`<p class="hint">Waits, open holes and other groups need a course that uses Fairway Flow. Falling behind and food at the turn work anywhere.</p>`}</${Sheet}>`;
}

function Every({ T, t, onClose, onHole, me }) {
  const diff = T.behind, where = diff >= 2 ? html`<b>${plural(diff, 'minute')} behind</b> that` : diff <= -2 ? html`<b>${plural(-diff, 'minute')} ahead</b> of that` : html`<b>right on</b> that`;
  return html`<${Sheet} title="Every hole" onClose=${onClose}><p>${me ? 'The course expects' : 'A round here usually takes'} ${duration(T.total)} for ${T.order.length} holes. You are ${where}.</p>
    <table class="fx-every"><thead><tr><th>Hole</th><th>Expected</th><th>You</th><th></th></tr></thead><tbody>${T.order.map((h, i) => { const here = i === T.at, past = i < T.at, n = T.took.get(h), x = T.rest.get(h), late = n > T.want(h) + 4; return html`<tr key=${h} class=${here ? 'now' : past ? 'past' : ''} onClick=${() => onHole(h)}><th scope="row">${h}</th><td>${T.want(h)} min</td><td class=${late ? 'late' : ''}>${here ? `${T.here} min so far` : past ? (n ? `${n} min` : '–') : x ? t(x.at) : ''}</td><td>${here ? html`<${Walker} h=${30}/>` : past ? (n && !late ? html`<${Icon} name="check"/>` : late ? html`<em class="late">+${n - T.want(h)}</em>` : '') : x?.wait >= LONG ? html`<em class="wait">${x.wait} min wait</em>` : T.clear.includes(h) ? html`<em class="open">Open</em>` : ''}</td></tr>`; })}</tbody></table></${Sheet}>`;
}
// The whole round as eighteen small blocks, with a walker standing on the one you are playing.
function Track({ T, onOpen }) {
  const n = T.order.length, w = 346 / n, part = Math.min(0.92, T.here / Math.max(1, T.want(T.hole))), shown = new Set([0, T.at, n - 1, ...(T.wait ? [T.order.indexOf(T.wait.hole)] : [])]);
  return html`<button class="fx-track" aria-label=${`On hole ${T.hole}, ${T.at + 1} of ${n}. ${T.wait ? `A wait is likely on ${T.wait.hole}. ` : ''}See every hole`} onClick=${onOpen}><svg viewBox="0 0 346 82" aria-hidden="true">${T.order.map((h, i) => { const late = T.took.get(h) > T.want(h) + 4, wait = T.rest.get(h)?.wait >= LONG; return html`<rect key=${h} x=${i * w + 1.5} y="46" width=${w - 3} height="12" rx="4" class=${i === T.at ? 'now' : i < T.at ? (late ? 'late' : 'done') : wait ? 'wait' : ''}/>`; })}${[...shown].filter(i => i === T.at || Math.abs(i - T.at) > 1.2).map(i => html`<text key=${i} x=${i * w + w / 2} y="78" class=${i === T.at ? 'on' : ''}>${T.order[i]}</text>`)}</svg><i style=${`left:${((T.at + 0.15 + part * 0.7) / n) * 100}%`}><${Walker} h=${42}/></i></button>`;
}

// The whole round as a list: done holes with your time, the one you're on, and when you'll reach each one ahead.
function Line({ T, t, onHole }) {
  return html`<ol class="pc-line">${T.order.map((h, i) => { const here = i === T.at, past = i < T.at, n = T.took.get(h), x = T.rest.get(h), late = n > T.want(h) + 4, wait = x?.wait >= LONG;
    return html`<li key=${h} class=${here ? 'now' : past ? 'past' : ''}><button onClick=${() => onHole(h)} aria-label=${`Hole ${h}`}><b>${h}</b><span>${here ? html`<em>Now</em>${T.here} of ${T.want(h)} min` : past ? (n ? `${n} min, usual ${T.want(h)}` : 'Played') : `${T.want(h)} min`}</span><i>${here ? html`<${Walker} h=${26}/>` : past ? (late ? html`<em class="late">+${n - T.want(h)}</em>` : n ? html`<${Icon} name="check"/>` : '') : wait ? html`<em class="wait">${x.wait} min wait</em>` : x ? t(x.at) : ''}</i></button></li>`; })}</ol>`;
}

export function Pace({ map, view, me, r, put, t, setOpen, over, title, text, tone, actors, act, setLook, setTab, seq, here: spot = null, photo = true, memory }) {
  const [, beat] = useState(0), [show, set] = useState(null), [who, setWho] = useState(null), [all, setAll] = useState(false); useEffect(() => { const x = setInterval(() => beat(n => n + 1), 10_000); return () => clearInterval(x); }, []);
  useBack(!memory && !!show, () => set(null));
  const look = saved.get('ff-pace-look') === 'a' ? 'a' : 'b'; // two layouts while we choose: a leads with the round as a list, b with the map
  const tz = view?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone, am = ms => clockAm(ms, tz);
  const now = view?.now || Date.now(), started = me ? me.started : !!r?.began, on = started && !over, T = started && (me || r) ? timing({ map, r, me, view, seq, now }) : null, H = T && map.holes[T.hole - 1];
  const at = T ? spot || beside(H.path, lengthOf(H.path) * (me ? me.frac : Math.min(0.9, T.here / T.want(T.hole)))) : null, out = actors.current.filter(g => g.id !== 'us').sort((a, b) => (b.gap ?? 0) - (a.gap ?? 0)), heads = sum(out.map(g => g.size2 || 0)) + (me?.size || 0);
  const everyone = () => [...actors.current.filter(g => g.id !== 'us').map(g => ({ id: g.id, hole: g.hole, at: g.at, kind: 'other', strong: who === g.id, label: who === g.id ? `${g.size2} on ${g.hole}` : '', size: g.size2, badge: g.badge || null, live: g.fresh, on: who === g.id })), ...(T && on ? [{ id: 'me', hole: T.hole, at, kind: 'me', strong: true, badge: { t: '', c: -1 }, walk: true }] : [])];
  // One plain line for how it is going.
  const state = !T ? ['wait', 'Not started'] : over ? ['good', 'Round finished'] : view?.hold ? ['wait', 'Play is on hold'] : me?.waiting >= 2 ? ['wait', `Wait about ${me.waiting} min`] : tone === 'move' ? ['move', title] : T.behind >= 5 ? ['move', `${T.behind} min behind`] : T.behind <= -5 ? ['good', `${-T.behind} min ahead`] : ['good', 'On pace'];
  const pill = html`<p class=${`fx-pill ${state[0]}`} role="status"><${Icon} name=${state[0] === 'good' ? 'check' : state[0] === 'wait' ? 'hourglass' : 'clock'}/>${state[1]}</p>`, bell = html`<button class="pc-bell" aria-label="Alerts" onClick=${() => set('alerts')}><${Icon} name="bell"/></button>`;
  // A time to be done by: the course keeps it for joined groups, the phone keeps it for everyone else.
  const chance = at => (at - T.finish >= 5 * 60000 ? 'likely' : at - T.finish >= -10 * 60000 ? 'close' : 'unlikely');
  const by = me ? me.by : T && r?.by ? { at: r.by, chance: chance(r.by) } : null, near = T ? Math.round(T.finish / 900000) * 900000 : 0;
  const setBy = ms => (me ? act('finishby', { minutes: ms === null ? null : minuteOfDay(ms, view.tz) }) : put(x => x && ({ ...x, by: ms }))), go = h => { set(null); setLook(h); setTab('hole'); };
  // Your own rounds here: how long they usually take, and the holes that take you longest.
  const mine = useMemo(() => (memory ? [] : R.pastRounds().filter(x => x.course === map.id && x.minutes > 45 && x.id !== r?.id)), [map.id]);
  const slow = useMemo(() => { if (!T) return []; const m = new Map(); for (const x of mine) (x.took || []).forEach((n, i) => { const h = x.line?.[i]?.[0]; if (n && h) m.set(h, [...(m.get(h) || []), n - T.want(h)]); }); return [...m].filter(([, a]) => a.length >= 2).map(([h, a]) => [h, Math.round(sum(a) / a.length)]).filter(([, d]) => d >= 3).sort((a, b) => b[1] - a[1]).slice(0, 2); }, [mine.length, !!T]);
  const row = (kind, pic, head, body, more) => html`<li class=${kind}><i><${Icon} name=${pic}/></i><span><b>${head}</b>${body}</span>${more || ''}</li>`;
  const texting = async () => { const line = `I should be done with golf around ${am(T.finish)}.`; if (navigator.share) return navigator.share({ text: line }).catch(() => {}); try { await navigator.clipboard.writeText(line); } catch { /* not allowed here */ } };
  const vs = !T ? '' : me ? `The course expects ${duration(T.total)} today.` : Math.abs(T.behind) < 2 ? `Right on a typical round here, ${duration(T.total)}.` : `${plural(Math.abs(T.behind), 'minute')} ${T.behind > 0 ? 'slower' : 'quicker'} than a typical round here.`;
  const hero = T && html`<div class="pc-hero">${look === 'a' ? html`<div class="pc-top">${pill}${bell}</div>` : ''}<p class="pc-fin"><span>Done about</span><b>${am(T.finish)}</b><em>in ${duration(T.left)}</em></p><p class="pc-vs">${duration(T.played)} played. ${vs}</p></div>`;
  const hole = T && html`<section class="fx-hole"><p><b>Hole ${T.hole}</b><b>${T.here} of ${T.want(T.hole)} min</b></p><div><i class=${T.here > T.want(T.hole) + 2 ? 'late' : ''} style=${`width:${Math.min(100, (T.here / T.want(T.hole)) * 100)}%`}></i></div><span>${me?.waiting >= 2 ? `About ${minutes(me.waiting)} of waiting left here. It does not count against you.` : T.here > T.want(T.hole) + 2 ? `${plural(T.here - T.want(T.hole), 'minute')} over what this hole usually takes.` : `${me ? 'The course expects' : `A par ${H.par} usually takes`} ${T.want(T.hole)} minutes${me ? ' here' : ''}.`}</span></section>`;
  const rows = T && html`<ul class="fx-rows">${view?.hold || tone === 'move' ? row('move', 'clock', title, text) : ''}${T.wait ? row('wait', 'hourglass', `${T.wait.wait} min wait on ${T.wait.hole}`, `You get there about ${am(T.wait.at)}. ${T.clear.length ? `${list(T.clear)} open before that.` : 'No need to hurry.'}`) : me ? row('good', 'check', T.clear.length > 1 ? `${list(T.clear)} open` : 'No waits ahead', T.clear.length > 1 ? 'Nobody is on them, so play at your own speed.' : text) : ''}${me?.waited >= 5 ? row('', 'clock', `${minutes(me.waited)} spent waiting`, 'That time does not count against your group.') : ''}</ul>`;
  const goal = on && T && html`<section class="pc-goal ${by?.chance || ''}"><p><b>${by ? { likely: 'You should make it', close: 'It will be close', unlikely: 'You will probably miss it' }[by.chance] : 'Somewhere to be?'}</b><span>${by ? 'Only you see this.' : 'Set a time to be done by and this keeps an eye on it.'}</span></p>${by ? html`<div class="pc-by"><button aria-label="15 minutes earlier" onClick=${() => setBy(by.at - 900000)}><${Icon} name="minus"/></button><output>${am(by.at)}</output><button aria-label="15 minutes later" onClick=${() => setBy(by.at + 900000)}><${Icon} name="plus"/></button><button class="plain" onClick=${() => setBy(null)}>Clear</button></div>` : html`<button class="quiet" onClick=${() => setBy(near)}>Be done by ${am(near)}</button>`}</section>`;
  const yours = !memory && T && html`<section class="pc-mine"><h3>Your rounds here</h3>${mine.length ? html`<p><b>You usually take ${duration(Math.round(sum(mine.map(x => x.minutes)) / mine.length))}</b>${plural(mine.length, 'round')} here${slow.length ? html`. ${slow.length > 1 ? `Holes ${slow[0][0]} and ${slow[1][0]}` : `Hole ${slow[0][0]}`} take you longest, about ${slow[0][1]} min over.` : '.'}</p>` : html`<p class="why">After a round here you'll see how long you usually take, and which holes slow you down.</p>`}</section>`;
  const groups = me && !over && out.length > 0 && html`<section class="p-out"><h3>Out on the course now<small>${heads} golfers in ${out.length + 1} groups</small></h3><${People} list=${out.slice(0, who || all ? 40 : 4)} pick=${setWho} at=${who}/>${out.length > 4 && !who && html`<button class="plain" onClick=${() => setAll(!all)}>${all ? 'Show fewer' : `Show all ${out.length}`}</button>`}${me.badge ? '' : html`<button class="quiet" onClick=${() => act('badge', { t: lettersOf(), hue: hue() })}>Put our letters on the map</button>`}</section>`;
  const finished = over && T && html`<div class="fx-finish"><p><span>Your round took</span><b>${duration(T.played)}</b></p><p class="fx-side">${me ? html`${duration(Math.max(0, me.elapsed - me.waited))} playing<span>${duration(me.waited)} waiting</span>` : html`${T.behind >= 2 ? `${T.behind} min over` : T.behind <= -2 ? `${-T.behind} min under` : 'Right on'}<span>the usual ${duration(T.total)}</span>`}</p></div>${me && html`<p class="why">${me.elapsed - me.waited <= me.target ? 'Take out the waiting and your group kept a good pace.' : `Without the waiting you were ${minutes(me.elapsed - me.waited - me.target)} over a fair time.`}</p>`}<button class="main" onClick=${() => setTab('card')}>See your card</button><button class="quiet" onClick=${() => set('every')}>See every hole</button>`;
  const head = look === 'b' || !started || over ? html`<header class="fx-map"><${GolfMap} credit=${false} map=${map} photo=${photo} loads=${view?.holes} focus=${on ? at : null} reach=${1.5} actors=${everyone} onHole=${go} onPick=${id => setWho(id === 'me' || id === who ? null : id)} touch=${false} pad=${{ top: 64, bottom: 40, left: 16, right: 16 }}/><div class="fx-top">${pill}${bell}</div></header>` : '';
  return html`<div class=${`fx fx-pace look-${look} ${head ? '' : 'no-map'}`}>${head}
    <div class="fx-sheet">${!started ? html`<h2>${me ? title : 'Your round has not started'}</h2><p class="why">${me ? text : 'Tee off and this shows when you will be done, how each hole is going and what is ahead.'}</p>`
      : over ? finished
      : look === 'a' ? html`${hero}${rows}<h3 class="pc-h">Every hole</h3><${Line} T=${T} t=${am} onHole=${go}/>${goal}${yours}`
      : html`${hero}<${Track} T=${T} onOpen=${() => set('every')}/>${hole}${rows}<button class="fx-link" onClick=${() => set('every')}>See every hole<${Icon} name="chevron-right"/></button>${goal}${yours}`}
      ${me && !over && view?.seen === false && html`<p class="p-unseen" role="status"><b>Other golfers cannot see your group yet</b>That happens once your phone finds you on the course. Keep location on for this app.</p>`}
      ${groups}
      ${on && !memory && html`<button class="quiet" onClick=${texting}><${Icon} name="share-2"/>Send someone your finish time</button>`}${me && !over && html`<button class="quiet" onClick=${() => setOpen({ is: 'pick' })}>We are on a different hole</button>`}</div>
    ${show === 'every' && T && html`<${Every} T=${T} t=${am} me=${me} onClose=${() => set(null)} onHole=${go}/>`}${show === 'alerts' && html`<${Alerts} live=${!!me} onClose=${() => set(null)}/>`}</div>`;
}
