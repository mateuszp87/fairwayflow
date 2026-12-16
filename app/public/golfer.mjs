// What a golfer sees. `api` is the live server, or the in-page demo.
import { html, useState, useEffect, useRef } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { useLive, useToast, CourseMap, Sheet, HolePicker, clockText, ordinal, duration, minutes, toMap, greenYards, alongHole, saved, Root } from './ui.mjs';

const REPORTS = [['slow', 'Slow group ahead'], ['hand', 'We need a hand'], ['gear', 'Cart or bag problem'], ['course', 'Something on the course needs fixing']];
const WHERE = { tee: 'on the tee of', fairway: 'in the fairway on', green: 'near the green on' };
const LOOK = { tee: 'still on the tee', fairway: 'in the landing area', green: 'on or near the green' };

const Icon = ({ name }) => html`<span class="ic" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;

export function Golfer({ api, map, dayKey: scanned, startJoin = false, canLocate = true }) {
  const [again, setAgain] = useState(0), [view, linked] = useLive(api, again), [say, toast] = useToast(), [dayKey, setDayKey] = useState(scanned);
  const [open, setOpen] = useState(startJoin && scanned ? 'join' : null), [focus, setFocus] = useState('auto'), [busy, setBusy] = useState(false);
  const me = view?.me, last = me?.lastHole || 0;
  const act = async (action, body, done) => { setBusy(true); try { await api.post(action, body); if (done) say(done); return true; } catch (e) { say(e.message, true); return false; } finally { setBusy(false); } };
  const saveForLater = useOutbox(api, map.id);
  const checkIn = async (hole, by) => {
    setBusy(true);
    try { await api.post('check', { hole, by }); say(hole === 19 ? 'Round finished. Thanks for checking in.' : `Checked in on hole ${hole}.`); }
    catch (e) { if (e.offline) { saveForLater({ hole, by, at: Date.now() }); say(`No signal. Hole ${hole} is saved and will send by itself.`); } else { say(e.message, true); return; } }
    finally { setBusy(false); }
    setOpen(null); setFocus('auto');
  };
  const [gps, setGps] = useGps({ map, last, api, onTee: h => checkIn(h, 'gps'), on: !!me && !me.finished, say });

  useEffect(() => { if (open === 'join' && me) setOpen(null); }, [!!me]);
  if (!view) return html`<${Root()} class="golfer"><p class="loading">${linked ? 'Finding the course…' : 'No signal yet. Still trying…'}</p></${Root()}>`;
  const t = ms => clockText(ms, view.tz);
  const auto = me && me.started && !me.finished ? me.hole : null, shown = focus === 'auto' ? auto : focus;
  // Other groups are dots in one of three places on a hole. No names, no tee times, no exact spot.
  const groups = me ? [...view.others.map((g, i) => ({ id: `o${i}`, hole: g.hole, frac: g.frac, kind: g.ahead ? 'ahead' : 'other', label: g.ahead ? 'Ahead' : '' })), ...(me.started && !me.finished ? [{ id: 'me', hole: me.hole, frac: me.frac, kind: 'me', label: 'You' }] : [])] : [];
  const next = last + 1;

  return html`<${Root()} class="golfer">
    <div class="stage ${me && !me.finished ? 'playing' : ''}"><${CourseMap} map=${map} holes=${view.holes} groups=${groups} focus=${shown} onHole=${setFocus} here=${gps.point} marks room=${me && !me.finished ? { top: 70, bottom: 104, left: 24, right: 24 } : { top: 70, bottom: 40, left: 24, right: 24 }}/>
      <div class="over"><h1>${map.name}</h1>${me?.started && !me.finished && html`<button onClick=${() => setFocus(shown ? null : 'auto')}>${shown ? 'Whole course' : 'My hole'}</button>`}${!me && shown && html`<button onClick=${() => setFocus(null)}>Whole course</button>`}</div>
      ${me && !me.finished && html`<${Distance} me=${me} map=${map} gps=${gps} pins=${view.pins}/>`}</div>
    <section class="round">
      ${!linked && html`<p class="offline" role="status">No signal. Showing the last update from ${t(view.now)}.</p>`}
      ${view.messages?.map(m => html`<div class="note" key=${m.id} role="status"><p><b>From the course</b>${m.text}</p><button onClick=${() => act('seen', { id: m.id })}>Got it</button></div>`)}
      ${me ? html`<${Round} act=${act} me=${me} view=${view} map=${map} t=${t} next=${next} busy=${busy} checkIn=${checkIn} setOpen=${setOpen} gps=${gps} setGps=${setGps} canLocate=${canLocate} shown=${shown} setFocus=${setFocus}/>`
        : html`<${Watching} view=${view} t=${t} map=${map} dayKey=${dayKey} focus=${shown} setFocus=${setFocus} join=${key => { setDayKey(key); setOpen('join'); }}/>`}
    </section>
    ${open === 'join' && html`<${Join} api=${api} dayKey=${dayKey} t=${t} onClose=${() => setOpen(null)} onWrong=${() => setDayKey(null)} onJoined=${() => { setOpen(null); setFocus('auto'); setAgain(n => n + 1); say('You are in. Check in at each tee.'); }}/>`}
    ${open === 'hole' && html`<${Sheet} title="Which tee are you on?" onClose=${() => setOpen(null)}><p>This fixes your finish time and the wait for groups behind you.</p><${HolePicker} from=${next} onPick=${h => checkIn(h)}/></${Sheet}>`}
    ${open === 'tell' && html`<${Sheet} title="Tell the course" onClose=${() => setOpen(null)}><p>Only staff see this, with your hole number. Other golfers do not. For an emergency, call 911 first.</p><div class="choices">${REPORTS.map(([k, label]) => html`<button key=${k} onClick=${async () => { if (await act('report', { kind: k, hole: me.hole }, 'Sent to the course.')) setOpen(null); }}>${label}</button>`)}</div></${Sheet}>`}
    ${open === 'food' && view.food && html`<${Food} food=${view.food} onClose=${() => setOpen(null)} send=${async items => { if (await act('order', { items, after: view.food.after }, 'Order sent to the kitchen.')) setOpen(null); }}/>`}
    ${open === 'by' && html`<${By} by=${me.by} t=${t} onClose=${() => setOpen(null)} save=${async m => { if (await act('finishby', { minutes: m }, m === null ? 'Cleared.' : 'Set. Only you see this.')) setOpen(null); }}/>`}
    ${open === 'leave' && html`<${Sheet} title="Leave this round?" onClose=${() => setOpen(null)}><p>Your group stays on the course map. You can join again with today's code.</p><button class="main" onClick=${async () => { if (await act('leave')) { setOpen(null); setFocus('auto'); setAgain(n => n + 1); } }}>Leave round</button></${Sheet}>`}
    ${toast}</${Root()}>`;
}

function headline(me, view, t) {
  const a = view.ahead, where = a ? `The group ahead is ${WHERE[a.phase]} hole ${a.hole}.` : 'Nobody is right in front of you.';
  if (!me.started) { const late = Math.round(((view.upcoming[0]?.at ?? me.tee) - me.tee) / 60000) + (view.upcoming[0]?.wait || 0); return me.status === 'late' ? ['Have you teed off?', 'Check in so your finish time starts counting.'] : [`You tee off at ${t(me.tee)}`, late >= 4 ? `The first tee is running about ${minutes(late)} behind.` : 'The first tee is running on time.']; }
  if (me.status === 'unseen') return ['Which hole are you on?', `Your last check-in was hole ${me.lastHole || 1}. We think you are near hole ${me.hole}.`];
  if (me.waiting >= 2) return [`Wait about ${minutes(me.waiting)}`, `${where} This wait does not count against you.`];
  if (me.status === 'slow' || (me.status === 'behind' && me.gapOpen >= 8)) return ['The way ahead is open', `You are about ${minutes(Math.max(1, me.gapOpen))} off the group ahead. Please move up when you can.`];
  if (me.status === 'heldup' && a?.near) return ['You are held up, not slow', `${minutes(me.waited)} of waiting so far. ${where}`];
  const soon = view.upcoming.find(u => u.wait >= 4);
  if (soon) return [`Short wait coming on ${soon.hole}`, `Expect about ${minutes(soon.wait)} at that tee. ${where}`];
  return ['Nothing in your way', me.waited >= 5 ? `${where} You have waited ${minutes(me.waited)} so far today.` : where];
}

function Distance({ me, map, gps, pins }) {
  const hole = map.holes[(me.started ? me.hole : 1) - 1], [tee, setTee] = useState(() => saved.get('ff-tee') || '');
  const set = map.tees.find(x => x.name === tee) || map.tees[Math.floor((map.tees.length - 1) / 2)], pin = pins?.[hole.hole], live = gps.point && greenYards(hole, gps.point), near = live && live.middle < 700;
  const flag = pin && `Pin ${pin.depth}${pin.side === 'center' ? '' : ` ${pin.side}`}`;
  return html`<div class="now"><div class="plate"><span>Hole</span><b>${hole.hole}</b><span>Par ${hole.par}</span></div>
    ${near ? html`<div class="yards"><span>${live.on ? 'On the green' : 'Yards to the middle'}</span><b>${live.middle}</b><p>${live.front !== null && !live.on ? `Front ${live.front}, back ${live.back}. ` : ''}${flag || ''}</p></div>`
      : html`<div class="yards"><span>Yards from tee</span><b>${set.yards[hole.hole - 1]}</b>${flag && html`<p class="flag"><span>Pin</span><span>${flag.slice(4)}</span></p>`}</div><label class="tees"><span class="sr">Your tees</span><select value=${set.name} onChange=${e => { setTee(e.target.value); saved.set('ff-tee', e.target.value); }}>${map.tees.map(x => html`<option value=${x.name}>${x.name}</option>`)}</select></label>`}</div>`;
}

// Never says it is safe to hit. It only says what we can see, and how old that is.
function Look({ look, map }) {
  if (!look) return null;
  const set = map.tees[Math.floor((map.tees.length - 1) / 2)], out = look.out && look.zone !== 'tee' ? Math.round((look.out * set.yards[look.hole - 1]) / 10) * 10 : null;
  return html`<div class="look ${look.zone ? 'seen' : ''}"><b>${look.zone ? `Hole ${look.hole}: a group is ${look.measured ? '' : 'probably '}${LOOK[look.zone]}` : `Hole ${look.hole}: no group we can see`}</b>
    <p>${out ? `About ${out} yards out, ${look.age < 60 ? 'seen just now' : `seen ${minutes(Math.round(look.age / 60))} ago`}. ` : look.zone && !look.measured ? 'Estimated from check-ins. ' : ''}Always look before you hit.</p></div>`;
}

function Round({ act, me, view, map, t, next, busy, checkIn, setOpen, gps, setGps, canLocate, shown, setFocus }) {
  const { food, perk } = view;
  if (me.finished) return html`<div class="done"><h2>Round done in ${duration(me.elapsed)}</h2>
    <p>${me.waited >= 5 ? `You spent about ${minutes(me.waited)} waiting on groups ahead. Without that, it was ${duration(me.elapsed - me.waited)} of golf.` : 'Hardly any waiting today.'} The course target is ${duration(me.target)}.</p>
    ${perk?.earned && html`<div class="perk"><b>Good pace. You earned ${perk.text}.</b><p>${perk.used ? 'Already picked up. Enjoy.' : html`Show this code in the pro shop: <strong>${perk.code}</strong>`}</p></div>`}
    ${me.rated ? html`<p>Thanks for telling the course how it went.</p>` : html`<${Rate} act=${act}/>`}
    <button class="quiet" onClick=${() => setOpen('leave')}>Leave round</button></div>`;
  const [title, text] = headline(me, view, t), [lo, hi] = me.finish, sent = food?.order?.after === food?.after ? food.order : null;
  const tone = me.waiting >= 2 || me.status === 'heldup' ? 'wait' : me.status === 'slow' || (me.status === 'behind' && me.gapOpen >= 8) ? 'move' : 'good';
  return html`<div class="mood ${tone}"><${Icon} name=${{ wait: 'hourglass', move: 'arrow-up-right', good: 'check' }[tone]}/><div><h2>${title}</h2><p class="why">${text}</p></div></div>
    <div class="finish"><p><span>You should finish</span><b>${t(lo)} to ${t(hi)}</b></p>${me.started && html`<button class=${`by ${me.by?.chance || ''}`} onClick=${() => setOpen('by')}>${me.by ? { likely: `You should make ${t(me.by.at)}`, close: `${t(me.by.at)} will be close`, unlikely: `You will probably miss ${t(me.by.at)}` }[me.by.chance] : 'Need to finish by a certain time?'}</button>`}</div>
    <button class="main" disabled=${busy} onClick=${() => (me.status === 'unseen' ? setOpen('hole') : checkIn(next))}>${me.status === 'unseen' ? 'Pick our hole' : next === 1 ? 'We are teeing off' : next === 19 ? 'We finished the round' : `We are on the ${ordinal(next)} tee`}</button>
    ${me.status !== 'unseen' && html`<${Look} look=${view.look} map=${map}/>`}
    ${sent ? html`<div class="ask"><p><b>${sent.state === 'ready' ? 'Your order is ready' : 'Order in'}</b>${sent.items.map(i => `${i.n} ${i.name}`).join(', ')}. ${sent.state === 'ready' ? 'Pay when you pick it up.' : `The kitchen is timing it for when you finish hole ${sent.after}.`}</p>${sent.state === 'new' && html`<button onClick=${() => setOpen('food')}>Change</button>`}</div>`
      : food?.ask && html`<div class="ask"><p><b>${food.after === 9 ? 'Hungry at the turn?' : 'Want food when you finish?'}</b>Order now and it will be ready when you get there.</p><button onClick=${() => setOpen('food')}>Order</button></div>`}
    ${canLocate && html`<label class="switch"><input type="checkbox" checked=${gps.on} onChange=${e => setGps(e.target.checked)}/><span><b>Use my location</b>Shows yards to the green and checks you in at each tee${globalThis.FF_NATIVE ? ', even with your phone in your pocket' : ', while this page is open'}. The course only gets your hole and roughly how far along it you are.</span></label>`}
    ${view.upcoming.length > 0 && html`<div><h3>Coming up</h3><ul class="strip">${view.upcoming.map(u => html`<li key=${u.hole}><button onClick=${() => setFocus(u.hole)} aria-pressed=${shown === u.hole}><b><i class="sr">Hole </i>${u.hole}</b><span>${t(u.at)}</span><em class=${u.wait >= 2 ? 'wait' : ''}>${u.wait >= 2 ? html`${u.wait} min<i class="sr"> wait</i>` : 'No wait'}</em></button></li>`)}</ul></div>`}
    <ul class="more"><li><button onClick=${() => setOpen('hole')}><${Icon} name="flag"/>We are on a different hole</button></li><li><button onClick=${() => setOpen('tell')}><${Icon} name="message-square"/>Tell the course something</button></li></ul>
    ${perk && html`<p class="hint">Finish in ${duration(perk.minutes)} of golf or less and get ${perk.text}. Time spent waiting does not count. Check in on at least 12 holes.</p>`}
    <button class="plain leave" onClick=${() => setOpen('leave')}>Leave round</button>`;
}

function By({ by, t, onClose, save }) {
  const [at, set] = useState(() => { if (!by) return ''; let [h, m] = t(by.at).split(':').map(Number); if (h < 7) h += 12; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; });
  return html`<${Sheet} title="When do you need to be done?" onClose=${onClose}><form onSubmit=${e => { e.preventDefault(); const [h, m] = at.split(':').map(Number); save(h * 60 + m); }}><label for="by">Finish by</label><input id="by" type="time" value=${at} required onInput=${e => set(e.target.value)}/><p>We will tell you if you are on track. Only you see this.</p><button class="main">Set time</button>${by && html`<button type="button" class="quiet" onClick=${() => save(null)}>Clear</button>`}</form></${Sheet}>`;
}

function Rate({ act }) {
  const [enjoy, setEnjoy] = useState(0), [rushed, setRushed] = useState(false), [note, setNote] = useState('');
  return html`<form class="rate" onSubmit=${e => { e.preventDefault(); act('feedback', { enjoy, rushed, note }, 'Sent. Thank you.'); }}><fieldset><legend>How was your round?</legend><div class="five">${[1, 2, 3, 4, 5].map(n => html`<button type="button" key=${n} aria-pressed=${enjoy === n} aria-label=${`${n} out of 5`} onClick=${() => setEnjoy(n)}>${n}</button>`)}</div><p class="ends"><span>Not fun</span><span>Great</span></p></fieldset>
    <label class="switch"><input type="checkbox" checked=${rushed} onChange=${e => setRushed(e.target.checked)}/><span><b>I felt rushed</b></span></label><label for="note">Anything the course should know? (optional)</label><input id="note" maxlength="200" value=${note} onInput=${e => setNote(e.target.value)}/><p class="hint">The course sees this without your tee time.</p><button class="main" disabled=${!enjoy}>Send</button></form>`;
}

function Food({ food, onClose, send }) {
  const [n, set] = useState(() => Object.fromEntries((food.order?.after === food.after ? food.order.items : []).map(i => [i.name, i.n])));
  const items = Object.entries(n).filter(([, x]) => x > 0).map(([name, x]) => ({ name, n: x }));
  return html`<${Sheet} title=${food.after === 9 ? 'Order for the turn' : 'Order for the finish'} onClose=${onClose}><p>Pay when you pick it up.</p>
    <ul class="menu">${food.menu.map(name => html`<li key=${name}><span>${name}</span><button aria-label=${`One less ${name}`} disabled=${!n[name]} onClick=${() => set({ ...n, [name]: (n[name] || 0) - 1 })}>−</button><b aria-live="polite">${n[name] || 0}</b><button aria-label=${`One more ${name}`} disabled=${n[name] >= 12} onClick=${() => set({ ...n, [name]: (n[name] || 0) + 1 })}>+</button></li>`)}</ul>
    <button class="main" disabled=${!items.length} onClick=${() => send(items)}>Send order</button></${Sheet}>`;
}

function Watching({ view, t, map, dayKey, join, focus, setFocus }) {
  const jams = view.holes.filter(h => h.busy === 2), hole = focus ? view.holes[focus - 1] : null, [code, setCode] = useState('');
  return html`${hole ? html`<div><h2>Hole ${focus}, par ${map.holes[focus - 1].par}</h2><p class="why">${hole.busy === 2 ? `Backed up. About ${minutes(Math.max(1, hole.wait))} to wait on the tee.` : hole.busy ? 'A group is playing it now. Nobody is waiting.' : 'Empty right now.'}</p></div>`
    : html`<div><h2>${view.playing ? (jams.length ? `${jams.length === 1 ? 'One hole is' : `${jams.length} holes are`} backed up` : 'The course is moving well') : 'Nobody is out yet'}</h2>
      <p class="why">${view.playing ? `${view.playing} group${view.playing === 1 ? '' : 's'} playing.${view.nextRound ? ` Tee off around ${t(view.nextTee)} and a round should take about ${duration(Math.round(view.nextRound / 5) * 5)}.` : ''}` : 'Check back once the first groups tee off.'}</p></div>`}
    ${dayKey ? html`<button class="main" onClick=${() => join(dayKey)}>Find our tee time</button>` : html`<form class="scan" onSubmit=${e => { e.preventDefault(); if (code.trim()) join(code.trim().toUpperCase()); }}><label for="code">Playing today?</label><p>Scan the sign at the first tee, or type today's code from it.</p><div class="codebox"><input id="code" value=${code} onInput=${e => setCode(e.target.value)} autocapitalize="characters" autocomplete="off" maxlength="8" placeholder="Today's code"/><button class="main">Join</button></div></form>`}
    ${jams.length > 0 && html`<div><h3>Where it is slow</h3><ul class="next">${jams.map(h => html`<li key=${h.hole}><button onClick=${() => setFocus(h.hole)} aria-pressed=${focus === h.hole}><b>${h.hole}</b><span>Par ${map.holes[h.hole - 1].par}</span><em class="wait">${Math.max(1, h.wait)} min wait</em></button></li>`)}</ul></div>`}
    ${hole && html`<p class="hint">${map.tees.map(x => `${x.name} ${x.yards[focus - 1]}`).join(', ')} yards.</p>`}`;
}

function Join({ api, dayKey, t, onClose, onJoined, onWrong }) {
  const [list, setList] = useState(null), [error, setError] = useState('');
  useEffect(() => { api.post('sheet', { key: dayKey }).then(r => setList(r.groups), e => { setError(e.message); onWrong(); }); }, []);
  return html`<${Sheet} title="Which tee time is yours?" onClose=${onClose}>
    ${error ? html`<p class="error" role="alert">${error}</p>` : !list ? html`<p>Loading tee times…</p>` : list.length ? html`<p>One phone per group is enough. No account needed.</p><div class="times">${list.map(g => html`<button key=${g.id} onClick=${() => api.post('join', { key: dayKey, group: g.id }).then(onJoined, e => setError(e.message))}><b>${t(g.tee)}</b><span>${g.size} player${g.size === 1 ? '' : 's'}${g.joined ? ', joined' : ''}</span></button>`)}</div>` : html`<p>No tee times are posted yet. Ask the starter.</p>`}</${Sheet}>`;
}

// Check-ins made without signal wait here, with the time they happened, and go out when the signal is back.
function useOutbox(api, course) {
  const key = `ff-outbox-${course}`, read = () => { try { return JSON.parse(saved.get(key)) || []; } catch { return []; } }, sending = useRef(false);
  const flush = async () => {
    if (sending.current) return;
    sending.current = true;
    try { for (let list = read(); list.length; list = read()) { const c = list[0]; try { await api.post('check', { hole: c.hole, by: c.by, ago: Math.round((Date.now() - c.at) / 1000) }); } catch (e) { if (e.offline) return; } const rest = read().slice(1); saved.set(key, rest.length ? JSON.stringify(rest) : null); } } finally { sending.current = false; }
  };
  useEffect(() => { flush(); const timer = setInterval(flush, 20_000); addEventListener('online', flush); return () => { clearInterval(timer); removeEventListener('online', flush); }; }, []);
  return c => { saved.set(key, JSON.stringify([...read(), c])); };
}

// Browsers can only watch location while the page is open. The apps replace this with one that also works in a pocket.
const browserWatch = (onPlace, onError) => { const id = navigator.geolocation.watchPosition(p => onPlace(p.coords), onError, { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 }); return () => navigator.geolocation.clearWatch(id); };

// Coordinates stay on the phone. It works out the hole and sends that, plus how far along it, to the nearest tenth.
function useGps({ map, last, onTee, on, say, api }) {
  const [state, set] = useState({ on: false, point: null }), stopper = useRef(null), live = useRef({}), sent = useRef({ hole: 0, spot: 0 });
  live.current = { last, onTee, api };
  const stop = () => { stopper.current?.(); stopper.current = null; set({ on: false, point: null }); };
  const start = () => {
    const native = globalThis.FF_NATIVE?.watch;
    if (!native && (!globalThis.isSecureContext || !navigator.geolocation)) return say('This browser will not share location here. Use the button instead.', true);
    set({ on: true, point: null });
    stopper.current = (native || browserWatch)(place => {
      const point = toMap(map, place.latitude, place.longitude), { onTee, api } = live.current, last = Math.max(live.current.last, sent.current.hole); // updates can lag while the phone is in a pocket
      set({ on: true, point });
      if (place.accuracy > 35) return;
      let best = null;
      for (const h of map.holes) { if (h.hole <= last || h.hole > last + 3) continue; const d = Math.hypot(h.path[0][0] - point[0], h.path[0][1] - point[1]); if (d < 35 && (!best || d < best.d)) best = { d, hole: h.hole }; }
      if (best) { if (sent.current.hole !== best.hole) { sent.current.hole = best.hole; onTee(best.hole); } return; }
      const along = last && Date.now() - sent.current.spot > 40_000 ? alongHole(map.holes[last - 1].path, point) : null;
      if (along !== null) { sent.current.spot = Date.now(); api.post('spot', { hole: last, frac: Math.round(along * 10) / 10 }).catch(() => {}); }
    }, e => { if (e.code === 1) { stop(); saved.set('ff-location', null); say('Location is off. Use the button at each tee instead.', true); } }); // anything else is a weak signal, so keep trying
  };
  const toggle = want => { saved.set('ff-location', want ? 'on' : null); if (want) start(); else stop(); };
  useEffect(() => { if (!on && stopper.current) stop(); else if (on && !stopper.current && saved.get('ff-location') === 'on' && api.post && !globalThis.FF_PREVIEW) start(); }, [on]);
  useEffect(() => () => stopper.current?.(), []);
  return [state, toggle];
}
