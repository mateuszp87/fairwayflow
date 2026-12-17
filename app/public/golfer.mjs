// What a golfer sees. It works on its own at any course: yardages, targets, hazards, clubs and a card.
// With `api` it is also joined to the course: waits, finish time, other groups, food and messages. `api` is the live server, or a pretend day.
import { html, useState, useEffect, useRef, useMemo } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { useLive, useToast, Sheet, HolePicker, clockText, ordinal, duration, minutes, toMap, saved, Root } from './ui.mjs';
import { HoleView, GolfMap, hasPhoto, keepPhotos, pinAt, yards as yardsBetween, cupOf, lengthOf } from './map.mjs';
import { beside, locate } from '../shared/walk.mjs';
import { qr } from './qr.mjs';
import { Score, CardTable, Stats, Summary, Tees, TypeCard, Marker } from './card.mjs';
import { Glance, ShotBar, MyGame, Learned } from './game.mjs';
import * as R from './round.mjs';

const REPORTS = [['hand', 'We need a hand', 'hand-helping'], ['slow', 'Slow group ahead', 'hourglass'], ['gear', 'Cart or bag problem', 'triangle-alert'], ['course', 'Something on the course needs fixing', 'flag']];
const WHERE = { tee: 'on the tee of', fairway: 'in the fairway on', green: 'near the green on' };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const near5 = m => Math.round(R.show(m) / 5) * 5; // a group is spread out and walking, so an exact number would be a guess
const LOOK = { tee: 'still on the tee', fairway: 'in the landing area', green: 'on or near the green' };
const TABS = [['hole', 'Hole', 'flag'], ['card', 'Card', 'clipboard-list'], ['pace', 'Pace', 'clock'], ['club', 'Clubhouse', 'store']];
const SOLO = { subscribe: (_, link) => { link(true); return () => {}; }, post: async () => ({}) };
export const Icon = ({ name }) => html`<span class="ic" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
const unit = () => (R.units() === 'metres' ? 'metres' : 'yards');

// `first` is a round to open with, `memory` keeps it out of the golfer's real history, and `preview` shows the app inside a web page.
export function Golfer({ api, map, dayKey: scanned, startJoin = false, canLocate = true, first = null, memory = false, start = 'hole', onHome, tabs = true, goLive = null, onMove, hello = '', link: linkTo, onCard = null, onWhich = null, quiet = false }) {
  const link = api || SOLO, [again, setAgain] = useState(0), [view, linked] = useLive(link, again), [say, toast] = useToast(), [dayKey, setDayKey] = useState(scanned);
  const [r, put, finish] = R.useRound(first && first.course === map.id ? first : null, memory), [tab, setTab] = useState(start), [open, setOpen] = useState(startJoin && scanned ? { is: 'join' } : null), [look, setLook] = useState('auto'), [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState(true), [target, setTarget] = useState(null), [drag, setDrag] = useState(null), [where, setWhere] = useState(null), [ping, setPing] = useState(null), [rule, setRule] = useState(null), ctl = useRef(null), [, redraw] = useState(0), [big, setBig] = useState(false), [risk, setRisk] = useState(false), [more, setMore] = useState(false), [thanks, setThanks] = useState(!memory && !globalThis.FF_PREVIEW), [shot, setShot] = useState(undefined);
  useEffect(() => { if (!thanks) return; const timer = setTimeout(() => setThanks(false), 5000); return () => clearTimeout(timer); }, []); // the map credit shows as the course opens, then lives in the Clubhouse
  const me = view?.me || null, t = ms => clockText(ms, view?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone), seq = r ? R.seqOf(r) : map.holes.map(h => h.hole);

  // Where the round is. The course knows best when they have joined, otherwise the phone does.
  const started = me ? me.started && !!me.lastHole : !!r?.began, over = me ? !!me.finished : !!r?.done, cur = me ? me.lastHole || me.start : r ? r.hole : 1;
  const next = me ? me.next : r ? (r.began ? seq[seq.indexOf(r.hole) + 1] || 19 : r.start) : null, hole = look === 'auto' ? (over ? seq[0] : cur) : look, H = map.holes[hole - 1], playing = !!(me || r) && !over;
  const act = async (action, body, done) => { setBusy(true); try { await link.post(action, body); if (done) say(done); return true; } catch (e) { say(e.message, true); return false; } finally { setBusy(false); } };
  const keep = useOutbox(api, map.id);
  useEffect(() => { if (hello) say(hello); if (/^You are in/.test(hello) && !saved.get('ff-name')) setOpen({ is: 'name' }); }, []);
  // Friends in the group see each other's scores, so send this phone's whenever they change.
  const mine = me && view.invite && r?.course === map.id ? JSON.stringify(Object.fromEntries(Object.entries(r.scores).filter(([, x]) => x.strokes?.[0]).map(([h, x]) => [h, x.strokes[0]]))) : null, myName = saved.get('ff-name') || '';
  useEffect(() => { if (mine === null) return; let tries = 0, timer; const go = () => link.post('card', { name: myName || 'Golfer', scores: JSON.parse(mine) }).catch(() => { if (tries++ < 20) timer = setTimeout(go, 15_000); }); go(); return () => clearTimeout(timer); }, [mine, myName, me?.id]);
  const begin = async (o, share) => { const round = R.newRound(map, o); if (share) { setBusy(true); try { const on = await goLive({ size: share, start: o.start, holes: o.plan }); if (on.moved) { onMove(on.moved, { ...round, course: on.moved.id }); return; } setAgain(n => n + 1); say('Your round is live. Invite your group from the Card tab.'); } catch (e) { say(`${e.message} You can still play on your own.`, true); } finally { setBusy(false); } } put(round); setLook('auto'); setTab('hole'); setOpen(null); };

  // When they join a tee time, start a card to go with it.
  useEffect(() => { if (me && (!r || r.course !== map.id || (r.done && !me.finished))) put(R.newRound(map, { plan: me.plan, start: me.start, players: ['You'] })); }, [me?.id]);
  useEffect(() => { if (open?.is === 'join' && me) setOpen(null); }, [!!me]);
  useEffect(() => { setTarget(null); setDrag(null); setMore(false); setRule(x => x && []); }, [hole]);
  // A pretend day knows where this group is standing, like location would.
  useEffect(() => { if (!api?.where) return; const tick = () => setWhere(api.where()); tick(); const timer = setInterval(tick, 250); return () => clearInterval(timer); }, [api]);
  const rang = useRef(null); useEffect(() => { const list = me && view.pings; if (!list) return; const seen = rang.current; rang.current = new Set(list.map(p => p.id)); const fresh = seen && list.find(p => !seen.has(p.id)); if (fresh && (!quiet || /course/.test(fresh.kind))) { setPing(fresh); tellPhone(fresh); } }, [me?.id, view?.pings?.[0]?.id]);
  useEffect(() => { if (!ping) return; const timer = setTimeout(() => setPing(null), 9000); return () => clearTimeout(timer); }, [ping]);

  // In a pretend day the group plays on by itself, so its card fills in too.
  useEffect(() => { if (!memory || !api?.scoreFor || !me || !r) return; const upTo = me.finished ? seq.length : seq.indexOf(me.lastHole), missing = seq.slice(0, Math.max(0, upTo)).filter(h => !r.scores[h]); if (missing.length) put(x => ({ ...x, players: x.players.length > 1 ? x.players : api.names?.() || x.players, scores: { ...x.scores, ...Object.fromEntries(missing.map(h => [h, api.scoreFor(h, map.holes[h - 1].par)])) } })); }, [me?.lastHole, me?.finished, r?.id]);

  // Moving on: one tap saves the score and checks the group in at the next tee.
  const moveOn = async (to, by) => {
    const now = Date.now(); put(x => x && ({ ...x, began: x.began || now, hole: to === 19 ? x.hole : to, marks: { ...x.marks, [to]: now } }));
    if (me) { setBusy(true); try { await link.post('check', { hole: to, by }); } catch (e) { if (e.offline) { keep({ hole: to, by, at: now }); say(`No signal. Hole ${to === 19 ? 18 : to} is saved and will send by itself.`); } else say(e.message, true); } finally { setBusy(false); } }
    if (to === 19) { finish(map); setTab('card'); }
    setLook('auto'); setOpen(null);
  };
  const teeOff = () => moveOn(me ? me.start : r.start);
  const saveScore = (h, s, go) => { put(x => ({ ...(x || R.newRound(map)), scores: { ...(x?.scores || {}), [h]: s } })); if (go) moveOn(next); else setOpen(null); };
  const [gps, setGps] = useGps({ map, holes: next && next !== 19 ? seq.slice(seq.indexOf(next), seq.indexOf(next) + 3) : [], cur: started ? cur : null, api, joined: !!me, on: playing, say, onTee: h => { if (h !== cur || !started) { moveOn(h, 'gps'); if (started) say(`You are on hole ${h}. Add your score for ${cur} any time.`); } } });

  const tee = (memory ? [...map.tees].sort((a, b) => b.yards[0] - a.yards[0])[0] : map.tees.find(x => x.name === r?.tee)) || map.tees[Math.floor((map.tees.length - 1) / 2)]; // the pretend group plays the back tees
  const onHoleNow = where && where.hole === hole ? where : null, teeSpot = useMemo(() => beside(H.path, Math.max(0, lengthOf(H.path) - tee.yards[hole - 1] / 1.09361)), [map, hole, tee.name]);
  const live = gps.point && !gps.far ? gps.point : onHoleNow?.at || null, you = live || drag || teeSpot, pin = view?.pins?.[hole], flag = pinAt(H, pin);
  const aimAt = target || R.aim(H, you), to = R.toGreen(H, you), from = live ? 'From you' : drag ? 'From the dot' : `${tee.name} tee`;
  // Everyone else on the course. No names or tee times. Groups that share their location are placed closely, the rest roughly.
  const actors = useRef([]); actors.current = [...(me && view.others ? view.others.map(g => { const o = map.holes[g.hole - 1]; const at = beside(o.path, lengthOf(o.path) * g.frac, g.side), out = started && cur === hole && g.hole === hole ? dist(you, at) : 0, front = out > 45 && Math.hypot(you[0] - flag[0], you[1] - flag[1]) > Math.hypot(at[0] - flag[0], at[1] - flag[1]);
    return { id: g.key, hole: g.hole, at, kind: g.ahead ? 'ahead' : 'other', strong: g.ahead, ...(front ? { size: g.size || 1, sure: g.sure, kind: 'front', label: g.ahead ? 'Group ahead' : 'Another group', note: g.sure ? `About ${near5(out)} ${unit()}` : 'Rough spot', strong: true } : { label: g.ahead ? 'Group ahead' : '' }) }; }) : [])];
  const mates = onHoleNow?.people ? [{ id: 'us', hole, at: onHoleNow.at, people: onHoleNow.people, shots: onHoleNow.shots, kind: 'me' }] : [];
  const [title, text, tone, same] = me ? headline(me, view, t) : [];
  const seenGroup = me && started && view.look?.zone && view.look.hole === hole && view.look.zone !== 'tee', busyChip = !!(me && !over && hole === cur && /wait|move/.test(tone || '') && !((same || /wait/.test(tone || '')) && seenGroup)), chips = (busyChip ? 1 : 0) + (seenGroup ? 1.2 : 0), risks = risk ? R.hazards(map, H, you) : [];
  const bar = useRef(), [inset, setInset] = useState(0); useEffect(() => { if (bar.current) setInset(Math.max(0, parseFloat(getComputedStyle(bar.current).top) - 10 || 0)); });
  useEffect(() => { if (playing && !memory && hasPhoto(map)) keepPhotos(map); }, [playing, map]); // the whole course, for holes with no signal
  const wide = useWide(), body = { map, r, put, view, me, t, act, setOpen, say, seq, cur, next, started, over, hole, tee, gps, setGps, canLocate, setTab, setLook, redraw, link, api, memory, finish, onHome, linkTo, photo, setPhoto };
  if (api && !view && !r) return html`<${Root()} class="golfer"><p class="loading">${linked ? 'Finding the course…' : 'No signal yet. Still trying…'}</p></${Root()}>`;

  // The ruler: tap any spots on the photo and read the yards between them.
  const ruler = rule && { points: rule, show: y => R.show(y / 1.09361), onAdd: p => setRule(x => [...x, p].slice(0, 8)), onUndo: () => setRule(x => x.slice(0, -1)), onMove: (i, p) => setRule(x => x.map((q, j) => (j === i ? p : q))) };
  const run = shot ? Math.hypot((shot.to || you)[0] - shot.from[0], (shot.to || you)[1] - shot.from[1]) : 0, roughly = live && gps.accuracy > 8 ? R.show(gps.accuracy) : null;
  const saveShot = club => { const x = R.addShot(club, run * 1.09361); say(x ? (x.n >= 3 ? `${club}, ${R.show(run)}. Your ${club.toLowerCase()} usually goes ${R.units() === 'metres' ? Math.round(x.middle / 1.09361) : x.middle}.` : `${club}, ${R.show(run)} ${unit()}. ${3 - x.n} more and the app knows this club.`) : 'Not saved.'); setShot(undefined); };
  const traced = shot && { points: [shot.from, shot.to || you], show: y => R.show(y / 1.09361), onAdd: () => {}, onUndo: () => {}, onMove: (i, p) => setShot(x => (x?.done && i === 1 ? { ...x, to: p } : x)) };
  const long = rule ? rule.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - rule[i][0], p[1] - rule[i][1]), 0) : 0;
  const tracking = shot !== undefined, go = (text, on, off) => html`<button class="main" disabled=${off} onClick=${on}>${text}</button>`;
  const mainButton = over ? go('See your card', () => setTab('card')) : !playing ? go('Start a round', () => setOpen({ is: 'setup' })) : hole !== cur ? go(`Back to hole ${cur}`, () => setLook('auto'))
    : me?.status === 'unseen' ? go('Which hole are you on?', () => setOpen({ is: 'pick' })) : !started ? go('We are teeing off', teeOff, busy) : go(`Finish hole ${cur}`, () => setOpen({ is: 'score', hole: cur, go: true }), busy);

  // The photo gets the screen. One slim bar says which hole, two small buttons open the rest, and the numbers sit by your thumb.
  const far = p => R.show(Math.hypot(p[0] - you[0], p[1] - you[1])), low = (wide ? 80 : 126) + chips * 42 + (rule ? 8 : tracking ? (shot?.done ? 88 : 46) : 0), tool = f => () => { setMore(false); f(); };
  const holeScreen = html`<section class="g-hole" aria-label=${`Hole ${hole}`}>
    <${GolfMap} map=${map} hole=${hole} photo=${photo} pin=${pin} you=${you} spread=${live ? gps.accuracy || 0 : 0} target=${aimAt} onTarget=${setTarget} onYou=${live ? null : setDrag} actors=${() => [...actors.current.filter(g => g.hole === hole), ...mates]} touch=${!tabs ? false : memory ? true : 'wheel'} ctl=${ctl} ruler=${ruler || traced} show=${y => R.show(y / 1.09361)} club=${R.clubFor} hazards=${risk ? R.hazards(map, H, you) : null} credit=${false} pad=${{ top: 74 + inset, bottom: low + 10, left: 30, right: 56 }}/>
    <header class="g-bar glass" ref=${bar}><button aria-label="Hole before" onClick=${() => setLook(hole > 1 ? hole - 1 : map.holes.length)}><${Icon} name="chevron-left"/></button>
      <button class="g-title" aria-label=${`Hole ${hole}, par ${H.par}. Pick another hole`} onClick=${() => setOpen({ is: 'holes' })}><b>${hole}</b><span>Par ${H.par}</span><span>${R.show(tee.yards[hole - 1] / 1.09361)} ${unit() === 'metres' ? 'm' : 'yd'}</span></button>
      <button aria-label="Next hole" onClick=${() => setLook(hole < map.holes.length ? hole + 1 : 1)}><${Icon} name="chevron-right"/></button></header>
    <div class="g-rail"><button class="glass" aria-pressed=${risk} aria-label="Show bunkers and water" onClick=${() => { setRule(null); setShot(undefined); setMore(false); setRisk(!risk); }}><${Icon} name="waves"/></button><button class="glass" aria-expanded=${more} aria-label="More tools" onClick=${() => setMore(!more)}><${Icon} name=${more ? 'x' : 'ellipsis'}/></button>
      ${more && html`<ul class="g-more glass"><li><button onClick=${tool(() => ctl.current.green())}><${Icon} name="flag"/>Green up close</button></li><li><button onClick=${tool(() => { setRisk(false); setShot(undefined); setRule([]); })}><${Icon} name="ruler"/>Measure</button></li>${started && !over && hole === cur && html`<li><button onClick=${tool(() => { setRisk(false); setRule(null); setShot(null); })}><${Icon} name="footprints"/>Track a shot</button></li>`}${(target || drag) && html`<li><button onClick=${tool(() => { setTarget(null); setDrag(null); })}><${Icon} name="rotate-ccw"/>Reset the target</button></li>`}${wide && html`<li><button onClick=${() => ctl.current.in()}><${Icon} name="plus"/>Zoom in</button></li><li><button onClick=${() => ctl.current.out()}><${Icon} name="minus"/>Zoom out</button></li>`}${!playing && onHome && !memory && html`<li><button onClick=${onHome}><${Icon} name="search"/>Other courses</button></li>`}</ul>`}</div>
    <div class="g-low">${busyChip && html`<button class="a-chip glass ${tone}" onClick=${() => setTab('pace')}><i></i><span>${title}</span><${Icon} name="chevron-right"/></button>`}
      ${seenGroup && html`<p class="a-chip seen" role="status"><${Icon} name="eye"/><span>Group ${LOOK[view.look.zone]}<small>Always look before you hit</small><i class="sr">${view.look.out ? `About ${near5(dist(you, beside(H.path, lengthOf(H.path) * Math.round(view.look.out * 50) / 50, view.look.side || 0)))} ${unit()} away. ` : ''}</i></span></p>`}
      <p class="sr">${from}. ${aimAt ? `${far(aimAt)} ${unit()} to the target, ${R.show(Math.hypot(flag[0] - aimAt[0], flag[1] - aimAt[1]))} from there to the pin.` : `${far(flag)} ${unit()} to the pin.`}</p>
      ${rule ? html`<div class="g-rule glass" role="status"><p>${rule.length < 2 ? html`<b>${rule.length ? 'Tap the next spot' : 'Tap a spot to start'}</b>` : html`<b>${R.show(long)} ${unit()}</b><span>Tap to add, drag to move</span>`}</p><button class="quiet" disabled=${!rule.length} onClick=${ruler.onUndo}>Undo</button><button class="main" onClick=${() => setRule(null)}>Done</button></div>`
        : tracking ? html`<${ShotBar} shot=${shot} far=${R.show(run)} rough=${roughly} onStart=${() => setShot({ from: you, hole })} onStop=${() => setShot(x => ({ ...x, to: you, done: true, yards: run * 1.09361 }))} onSave=${saveShot} onClose=${() => setShot(undefined)}/>`
        : risk ? html`<div class="g-rule glass" role="status"><p><b>${risks.length ? 'Reach it, then clear it' : 'Nothing in your way'}</b><span>${risks.length ? `${unit() === 'metres' ? 'Metres' : 'Yards'} ${live ? 'from you' : `from ${drag ? 'the dot' : `the ${tee.name} tee`}`}` : 'From where you are'}</span></p>${risks.length > 0 && html`<button class="quiet" onClick=${() => setOpen({ is: 'hazards' })}>List</button>`}<button class="main" onClick=${() => setRisk(false)}>Done</button></div>`
        : html`<div class="g-dock glass"><button class="g-yards" aria-label="Show these yardages in big numbers" onClick=${() => setBig(true)}>${to.on ? html`<b class="on">On the green</b>` : html`${to.front !== null && html`<span>${to.front}<i>Front</i></span>`}<b>${far(flag)}<i>${pin ? 'Pin' : 'Middle'}</i></b>${to.back !== null && html`<span>${to.back}<i>Back</i></span>`}`}</button>${mainButton}</div>`}</div>
    ${thanks && html`<small class="g-thanks">${photo && hasPhoto(map) ? 'Photo: USDA, USGS. ' : ''}Map © OpenStreetMap</small>`}</section>`;
  const Screen = { card: Card, pace: Pace, club: Clubhouse }[tab === 'hole' ? 'pace' : tab];

  return html`<${Root()} class="golfer ${wide ? 'a-wide' : ''}" data-tab=${tab}>
    ${(tab === 'hole' || wide) && holeScreen}
    ${(tab !== 'hole' || wide) && html`<section class="g-page"><${Screen} ...${body} actors=${actors} tone=${tone} title=${title} text=${text} mainButton=${mainButton} headlineFor=${headline}/></section>`}
    ${tabs && html`<nav class="g-tabs" aria-label="App">${TABS.filter(([k]) => !wide || k !== 'hole').map(([k, label, pic]) => (k === 'pace' && !r && !view ? [k, 'Course', 'map'] : [k, label, pic])).map(([k, label, pic]) => html`<button key=${k} aria-current=${(wide && tab === 'hole' ? 'pace' : tab) === k ? 'page' : null} onClick=${() => { setTab(k); if (k === 'hole') setLook('auto'); }}><${Icon} name=${pic}/><span>${label}</span>${k === 'club' && view?.messages?.length ? html`<i aria-label="New message"></i>` : ''}</button>`)}</nav>`}
    ${big && html`<${Glance} hole=${hole} par=${H.par} middle=${R.show(Math.hypot(flag[0] - you[0], flag[1] - you[1]))} front=${to.front} back=${to.back} rough=${roughly} ahead=${(x => x && x.sure && near5(dist(you, x.at)))(actors.current.find(a => a.kind === 'front' && a.hole === hole))} onHole=${d => setLook(((hole - 1 + d + map.holes.length) % map.holes.length) + 1)} onClose=${() => setBig(false)}/>`}
    ${ping && html`<button class="g-ping ${ping.urgent ? 'urgent' : ''}" role="status" onClick=${() => { setPing(null); if (/food|ready/.test(ping.kind)) { setTab('club'); if (ping.kind === 'food') setOpen({ is: 'food' }); } else if (/course/.test(ping.kind)) setTab('club'); else if (/^hidden/.test(ping.kind)) { setTab('hole'); setLook('auto'); } else setTab('pace'); }}><img src=${new URL('icon-192.png', import.meta.url).href} alt="" width="38" height="38"/><span><b>${ping.title}</b>${ping.text}</span></button>`}
    ${!linked && api && html`<p class="g-offline" role="status"><${Icon} name="wifi-off"/>No signal. Scores and check-ins are saved.</p>`}
    ${playing && canLocate && !memory && !gps.on && !gps.asked && saved.get('ff-location') !== 'no' && html`<div class="g-ask"><p><b>See yardages from where you stand?</b>Your phone works out your spot.${me ? ' The course gets your hole and roughly where you are on it, never your name.' : ' It never leaves your phone.'}</p><div><button class="quiet" onClick=${() => { saved.set('ff-location', 'no'); redraw(n => n + 1); }}>Not now</button><button class="main" onClick=${() => setGps(true)}>Turn on</button></div></div>`}
    ${open?.is === 'score' && html`<${Score} map=${map} yards=${R.show(tee.yards[open.hole - 1] / 1.09361)} hole=${open.hole} r=${r} last=${next === 19} next=${next} go=${open.go} onClose=${() => setOpen(null)} onSave=${s => saveScore(open.hole, s, open.go)} onSkip=${open.go ? () => moveOn(next) : null} onClear=${!open.go && r.scores[open.hole] ? () => { put(x => { const scores = { ...x.scores }; delete scores[open.hole]; return { ...x, scores }; }); setOpen(null); } : null}/>`}
    ${open?.is === 'holes' && html`<${Sheet} title="Pick a hole to look at" onClose=${() => setOpen(null)}><div class="holegrid">${map.holes.map(h => html`<button key=${h.hole} aria-current=${h.hole === cur && playing ? 'true' : null} onClick=${() => { setLook(h.hole); setTab('hole'); setOpen(null); }}><b>${h.hole}</b><span>Par ${h.par}</span><span>${R.show(tee.yards[h.hole - 1] / 1.09361)}</span></button>`)}</div></${Sheet}>`}
    ${open?.is === 'hazards' && html`<${Hazards} list=${R.hazards(map, H, you)} from=${from} onClose=${() => setOpen(null)}/>`}
    ${open?.is === 'setup' && html`<${Setup} onWhich=${onWhich} onType=${onCard ? () => setOpen({ is: 'type' }) : null} map=${map} api=${api} dayKey=${dayKey} onClose=${() => setOpen(null)} onCode=${k => { setDayKey(k); setOpen({ is: 'join' }); }} posted=${!!view?.posted} live=${!!goLive} busy=${busy} onStart=${begin}/>`}
    ${open?.is === 'type' && html`<${TypeCard} map=${map} tee=${saved.get('ff-tee')} onClose=${() => setOpen({ is: 'setup' })} onSave=${(c, name) => { onCard(c); saved.set('ff-tee', name); setOpen({ is: 'setup' }); say('Saved. Those yards are on your card now.'); }}/>`}
    ${open?.is === 'name' && html`<${Sheet} title="What should your group call you?" onClose=${() => setOpen(null)}><form class="stack" onSubmit=${e => { e.preventDefault(); saved.set('ff-name', new FormData(e.target).get('n').trim().slice(0, 14) || null); setOpen(null); redraw(n => n + 1); }}><label for="nn">First name or nickname</label><input id="nn" name="n" maxlength="14" autocomplete="given-name" required/><p>Only your group sees it, on the card.</p><button class="main a-big">Save</button></form></${Sheet}>`}
    ${open?.is === 'invite' && view?.invite && html`<${Invite} url=${linkTo(view.invite)} onClose=${() => setOpen(null)} onName=${() => redraw(n => n + 1)} say=${say}/>`}
    ${open?.is === 'code' && html`<${Sheet} title="Join your tee time" onClose=${() => setOpen(null)}><${Code} start=${dayKey} onCode=${k => { setDayKey(k); setOpen({ is: 'join' }); }}/></${Sheet}>`}
    ${open?.is === 'join' && html`<${Join} api=${link} dayKey=${dayKey} t=${t} onClose=${() => setOpen(null)} onWrong=${() => setDayKey(null)} onJoined=${() => { setOpen(null); setLook('auto'); setAgain(n => n + 1); say('You are in. Save your score after each hole and the course stays up to date.'); }}/>`}
    ${open?.is === 'pick' && html`<${Sheet} title="Which tee are you on?" onClose=${() => setOpen(null)}><p>This fixes your finish time, and the wait for groups behind you.</p><${HolePicker} size=${map.holes.length} current=${cur} onPick=${h => moveOn(h)}/></${Sheet}>`}
    ${open?.is === 'tell' && html`<${Sheet} title="Tell the course" onClose=${() => setOpen(null)}><p>Only staff see this, with your hole number. For an emergency, call 911 first.</p><div class="choices">${REPORTS.map(([k, label, pic]) => html`<button key=${k} onClick=${async () => { if (await act('report', { kind: k, hole: me.hole }, 'Sent to the course.')) setOpen(null); }}><${Icon} name=${pic}/>${label}</button>`)}</div></${Sheet}>`}
    ${open?.is === 'food' && view?.food && html`<${Food} food=${view.food} onClose=${() => setOpen(null)} send=${async items => { if (await act('order', { items, after: view.food.after }, 'Order sent to the kitchen.')) setOpen(null); }}/>`}
    ${open?.is === 'by' && html`<${By} by=${me.by} t=${t} onClose=${() => setOpen(null)} save=${async m => { if (await act('finishby', { minutes: m }, m === null ? 'Cleared.' : 'Set. Only you see this.')) setOpen(null); }}/>`}
    ${open?.is === 'bag' && html`<${Bag} onClose=${() => { setOpen(null); redraw(n => n + 1); }}/>`}
    ${open?.is === 'past' && html`<${MyGame} onClose=${() => setOpen(null)} onBag=${() => setOpen({ is: 'bag' })}/>`}
    ${open?.is === 'stop' && html`<${Sheet} title="Stop here?" onClose=${() => setOpen(null)}><p>Your card is saved with the holes you played${me ? ', and the course stops looking for your group' : ''}.</p><button class="main a-big" onClick=${async () => { if (me && !(await act('stop'))) return; finish(map); setTab('card'); setOpen(null); }}>Stop the round</button><button class="quiet" onClick=${() => setOpen(null)}>Keep playing</button></${Sheet}>`}
    ${open?.is === 'leave' && html`<${Sheet} title=${me ? 'Leave this tee time?' : 'Close this round?'} onClose=${() => setOpen(null)}><p>${me ? 'Your group stays on the course map. You can join again with today’s code.' : r?.done ? 'Your card is in My game.' : 'This round is not finished, so it will not be saved.'}</p><button class="main a-big" onClick=${async () => { if (me && !(await act('leave'))) return; put(null); setOpen(null); setLook('auto'); setTab('hole'); if (me) setAgain(n => n + 1); else onHome?.(); }}>${me ? 'Leave' : 'Close it'}</button></${Sheet}>`}
    ${toast}</${Root()}>`;
}

// Wide enough to show the hole and a page side by side, like a tablet.
function useWide() { const [w, set] = useState(false); useEffect(() => { if (globalThis.FF_PREVIEW) return; const m = matchMedia('(min-width:900px)'), f = () => set(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []); return w; }
const tellPhone = p => { if (globalThis.FF_PREVIEW || document.visibilityState === 'visible') return; if (globalThis.FF_NATIVE?.notify) return globalThis.FF_NATIVE.notify(p); if (globalThis.Notification?.permission === 'granted') navigator.serviceWorker?.ready.then(s => s.showNotification(p.title, { body: p.text, tag: p.id, icon: '/icon-192.png' })).catch(() => {}); };

function headline(me, view, t) {
  const a = view.ahead, where = a ? `The group ahead is ${WHERE[a.phase]} hole ${a.hole}.` : 'Nobody is right in front of you.';
  if (view.hold) return ['Play is on hold', `${view.hold.why ? `Reason: ${view.hold.why}. ` : ''}Your time has stopped. The course will tell you when to go again.`, 'wait'];
  if (!me.started) { const late = Math.round(((view.upcoming[0]?.at ?? me.tee) - me.tee) / 60000) + (view.upcoming[0]?.wait || 0); return me.status === 'late' ? ['Have you teed off?', 'Tap when you do, so your finish time starts counting.', 'good'] : [`You tee off at ${t(me.tee)}${me.start > 1 ? ` on ${me.start}` : ''}`, late >= 4 ? `The first tee is running about ${minutes(late)} behind.` : 'The first tee is running on time.', late >= 4 ? 'wait' : 'good']; }
  if (me.status === 'unseen') return ['Which hole are you on?', `Your last check-in was hole ${me.lastHole || me.start}. We think you are near hole ${me.hole}.`, 'move'];
  if (me.waiting >= 2) return [`Wait about ${minutes(me.waiting)}`, `${where} This wait does not count against you.`, 'wait'];
  if (view.look?.hole === me.hole && view.look.zone && view.look.zone !== 'tee') return ['Group ahead on this hole', `${where} Wait until they are well out of reach.`, 'wait', true];
  if (me.status === 'slow' || (me.status === 'behind' && me.gapOpen >= 8)) return ['Please move up', `You are about ${minutes(Math.max(1, me.gapOpen))} off the group ahead. Pick up the pace when you can.`, 'move'];
  if (me.status === 'heldup' && a?.near) return ['Held up, not slow', `${minutes(me.waited)} of waiting so far. ${where}`, 'wait'];
  const soon = view.upcoming.find(u => u.wait >= 4);
  if (soon) return [`${soon.wait} min wait on ${soon.hole}`, `Expect about ${minutes(soon.wait)} at that tee. ${where}`, 'wait'];
  return ['No waits ahead', me.waited >= 5 ? `${where} You have waited ${minutes(me.waited)} so far today.` : where, 'good'];
}

// ---------- The card ----------
function Card({ map, r, put, setOpen, started, over, me, view, seq, t, memory, act, finish, onHome, cur, tee }) {
  const [tab, setTab] = useState('card'), [games, setGames] = useState(false), [name, setName] = useState('');
  if (!r) return html`<div class="pagein"><h2>Your card</h2><p class="why">Start a round and your scores show up here.</p><button class="main a-big" onClick=${() => setOpen({ is: 'setup' })}>Start a round</button></div>`;
  const T = R.totals(map, r), half = [seq.slice(0, 9), seq.slice(9)].filter(x => x.length), mins = me?.finished ? me.elapsed : r.done && r.began ? Math.round((r.done - r.began) / 60000) : null, sk = games && r.players.length > 1 ? R.skins(map, r) : null;
  const share = async () => { const blob = await R.cardPicture(map, r, mins ? duration(mins) : null), file = new File([blob], 'fairway-flow-card.png', { type: 'image/png' }); if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], title: 'My round' }).catch(() => {}); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const edit = h => (started || over ? setOpen({ is: 'score', hole: h, go: false }) : null), yours = map.tees.find(x => x.name === r.tee) || tee;
  return html`<div class="c-page"><${Summary} map=${map} r=${r} tee=${yours} over=${over} mins=${mins}/><div class="pagein">
    ${me?.finished && html`<p class="done-pace">${me.waited >= 5 ? `${minutes(me.waited)} of that was waiting on groups ahead.` : 'Hardly any waiting today.'}</p>`}
    <div class="c-seg" role="tablist">${[['card', 'Card'], ['stats', 'Stats']].map(([k, label]) => html`<button key=${k} role="tab" aria-selected=${tab === k} onClick=${() => setTab(k)}>${label}</button>`)}</div>
    ${tab === 'stats' ? html`<${Stats} map=${map} r=${r}/>` : html`${half.map((holes, n) => html`<${CardTable} key=${n} map=${map} r=${r} holes=${holes} tee=${yours} label=${n ? 'In' : 'Out'} onHole=${edit}/>`)}<p class="hint">Tap any hole to add or change it.</p>`}
    ${me && view.invite && html`<div class="friends"><header><h3>Your group, live</h3>${!over && html`<button class="quiet" onClick=${() => setOpen({ is: 'invite' })}><${Icon} name="user-plus"/>Invite</button>`}</header>${view.cards.length > 1 || view.cards.some(c => !c.mine) ? html`<ul>${view.cards.map(c => { const hs = Object.keys(c.scores).map(Number), n = hs.reduce((a, h) => a + c.scores[h], 0), par = hs.reduce((a, h) => a + R.parOf(map, h), 0); return { ...c, n, par, thru: hs.length }; }).sort((a, b) => (a.n - a.par) - (b.n - b.par)).map(c => html`<li key=${c.name + c.mine}><span><b>${c.name}${c.mine ? ' (you)' : ''}</b>${c.thru ? `After ${c.thru} hole${c.thru === 1 ? '' : 's'}` : 'No scores yet'}</span><strong>${c.thru ? c.n : '–'}</strong><em>${c.thru ? R.toPar(c.n - c.par) : ''}</em></li>`)}</ul>` : html`<p>Only this phone so far. Invite the others and everyone’s scores show here as they go in.</p>`}</div>`}
    ${sk && html`<div class="skins"><h3>Skins</h3><ul>${r.players.map((p, i) => html`<li key=${i}><span>${p}</span><b>${sk.won[i]}</b></li>`)}</ul>${sk.carry > 0 && html`<p class="hint">${sk.carry} carried to the next hole.</p>`}</div>`}
    ${!over && r.players.length < 4 && html`<form class="addone" onSubmit=${e => { e.preventDefault(); const n = name.trim().slice(0, 12); if (!n) return; put(x => ({ ...x, players: [...x.players, n] })); setName(''); }}><label for="pl">Keep score for someone else</label><div><input id="pl" value=${name} maxlength="12" placeholder="Their name" onInput=${e => setName(e.target.value)}/><button class="quiet">Add</button></div></form>`}
    <div class="stack">${r.players.length > 1 && html`<button class="quiet" aria-pressed=${games} onClick=${() => setGames(!games)}>${games ? 'Hide skins' : 'Play skins'}</button>`}
      ${T.holes > 0 && html`<button class=${over ? 'main a-big' : 'quiet'} onClick=${share}><${Icon} name="share-2"/>Share your card</button>`}${over && !me && html`<button class="quiet" onClick=${() => setOpen({ is: 'leave' })}>Close this round</button>`}</div>
    ${me?.finished && (me.rated ? html`<p class="why">Thanks for telling the course how it went.</p>` : html`<${Rate} act=${act}/>`)}</div></div>`;
}

// ---------- Pace ----------
function Pace({ tee, map, view, me, r, t, setOpen, seq, cur, next, started, over, title, text, tone, actors, act, setLook, setTab, api }) {
  const [now, tick] = useState(Date.now()); useEffect(() => { const timer = setInterval(() => tick(Date.now()), 15_000); return () => clearInterval(timer); }, []);
  if (me && view.perk?.earned) tone = 'good';
  if (me) {
    const [lo, hi] = me.finish, perk = view.perk;
    return html`<div class="p-page"><header class="p-hero"><${GolfMap} credit=${false} map=${map} loads=${view.holes} actors=${() => [...actors.current, ...(me.started && !over ? [{ id: 'me', hole: me.hole, at: beside(map.holes[me.hole - 1].path, lengthOf(map.holes[me.hole - 1].path) * me.frac), kind: 'me', label: 'You', strong: true }] : [])].map(g => (g.id === 'me' ? g : { ...g, kind: g.strong && /ahead/.test(g.label) ? 'ahead' : 'other', label: /ahead/.test(g.label) ? 'Ahead' : '', strong: /ahead/.test(g.label) }))} onHole=${h => { setLook(h); setTab('hole'); }} touch=${false} pad=${{ top: 104, bottom: 112, left: 20, right: 20, credit: 8 }}/>
      <div class="p-top"><p class=${`p-state ${tone}`}><i></i>${over ? 'Round finished' : title}</p>${over ? html`<b>${duration(me.elapsed)}</b><span>${`The target is ${duration(me.target)}`}</span>` : html`<b>${t(lo)} to ${t(hi)}</b><span>when you should finish</span>`}</div></header><div class="pagein">
      <p class="p-say">${over ? `${me.waited >= 5 ? `About ${minutes(me.waited)} of it was waiting.` : 'Hardly any waiting today.'}` : text}</p>
      ${!over && started && html`<dl class="a-facts"><div><dt>This hole</dt><dd>${me.here}<small> of ${me.holeTarget} min</small></dd></div><div><dt>So far</dt><dd>${duration(me.elapsed)}</dd></div><div><dt>Waited</dt><dd>${me.waited}<small> min</small></dd></div></dl>`}
      ${!over && started && html`<button class=${`by ${me.by?.chance || ''}`} onClick=${() => setOpen({ is: 'by' })}><${Icon} name="clock"/>${me.by ? { likely: `You should make ${t(me.by.at)}`, close: `${t(me.by.at)} will be close`, unlikely: `You will probably miss ${t(me.by.at)}` }[me.by.chance] : 'Need to be done by a certain time?'}</button>`}
      ${view.upcoming.length > 0 && html`<div><h3>Coming up</h3><ul class="a-ahead">${view.upcoming.map(u => html`<li key=${u.hole}><button onClick=${() => { setLook(u.hole); setTab('hole'); }}><b>${u.hole}</b><span>Par ${u.par}, around ${t(u.at)}</span><em class=${u.wait >= 2 ? 'wait' : ''}>${u.wait >= 2 ? `${u.wait} min wait` : 'No wait'}</em></button></li>`)}</ul></div>`}
      ${perk && !over && html`<div class="perkbar"><p><b>${perk.text[0].toUpperCase()}${perk.text.slice(1)} for good pace</b><span>${perk.spare === null ? `Finish in ${duration(perk.minutes)} of golf. Waiting does not count.` : perk.spare >= 0 ? `On track, with ${minutes(perk.spare)} to spare. Waiting does not count.` : `${minutes(-perk.spare)} over right now. Waiting does not count.`}</span></p></div>`}
      ${perk?.earned && html`<div class="perk"><b>Good pace. You earned ${perk.text}.</b><p>${perk.used ? 'Already picked up. Enjoy.' : html`Show this code in the pro shop: <strong>${perk.code}</strong>`}</p></div>`}
      ${!over && html`<div class="stack"><button class="quiet" onClick=${() => setOpen({ is: 'pick' })}>We are on a different hole</button></div>`}</div></div>`;
  }
  if (api && view) { // the course is on Fairway Flow, but they have not joined a tee time
    const jams = view.holes.filter(h => h.busy === 2);
    return html`<div class="pagein"><h2>${view.hold ? 'Play is on hold' : view.playing ? (jams.length ? `${jams.length === 1 ? 'One hole is' : `${jams.length} holes are`} backed up` : 'The course is moving well') : 'Nobody is out yet'}</h2><p class="why">${view.playing ? `${view.playing} group${view.playing === 1 ? '' : 's'} playing.${view.nextRound ? ` Tee off around ${t(view.nextTee)} and a round should take about ${duration(Math.round(view.nextRound / 5) * 5)}.` : ''}` : 'Check back once the first groups tee off.'}</p>
      <div class="g-course"><${GolfMap} credit=${false} map=${map} loads=${view.holes} onHole=${h => { setLook(h); setTab('hole'); }} touch=${false}/></div>
      ${jams.length > 0 && html`<ul class="a-ahead">${jams.map(h => html`<li key=${h.hole}><button onClick=${() => { setLook(h.hole); setTab('hole'); }}><b>${h.hole}</b><span>Par ${map.holes[h.hole - 1].par}</span><em class="wait">${Math.max(1, h.wait)} min wait</em></button></li>`)}</ul>`}
      ${r && !over ? html`${view.posted && html`<button class="main a-big" onClick=${() => setOpen({ is: 'code' })}>Join your tee time</button>`}<p class="why">${started && r.began ? `You have been out for ${duration(Math.max(1, Math.round((now - r.began) / 60000)))}. ` : ''}Joining shows your waits and finish time.</p>` : html`<button class="main a-big" onClick=${() => setOpen({ is: 'setup' })}>Start a round</button>`}</div>`;
  }
  if (!r) return html`<${About} map=${map} tee=${tee} setLook=${setLook} setTab=${setTab} setOpen=${setOpen}/>`;
  // On their own: the phone's clock against a fair time for this course.
  const weight = h => ({ 3: 11.2, 4: 13.6, 5: 16.2 }[R.parOf(map, h)]), doneHoles = r ? seq.slice(0, Math.max(0, seq.indexOf(r.hole))) : [], target = doneHoles.reduce((n, h) => n + weight(h), 0), whole = seq.reduce((n, h) => n + weight(h), 0), gone = r?.began ? ((r.done || now) - r.began) / 60000 : 0, rate = target > 20 ? Math.max(0.6, Math.min(2, gone / Math.max(1, target + weight(r.hole) * 0.5))) : 1;
  const took = r ? seq.map((h, i) => { const a = r.marks[h], b = r.marks[seq[i + 1] ?? 19] || (i === seq.length - 1 ? r.done : null); return a && b ? { h, m: Math.round((b - a) / 60000) } : null; }).filter(Boolean) : [];
  return html`<div class="pagein">${!r?.began ? html`<h2>Your pace</h2><p class="why">Start a round to see how long each hole takes and when you should finish. A fair time here is about ${duration(Math.round(whole / 5) * 5)}.</p>`
    : html`<h2>${over ? `Round done in ${duration(Math.round(gone))}` : `You should finish around ${t(r.began + gone * 60000 + (whole - target) * rate * 60000)}`}</h2><p class="why">${duration(Math.round(gone))} so far. A fair time for this course is about ${duration(Math.round(whole / 5) * 5)}.</p>
      ${took.length > 0 && html`<h3>Time on each hole</h3><ul class="times-l">${took.map(x => html`<li key=${x.h}><b>${x.h}</b><i style=${`width:${Math.min(100, (x.m / 26) * 100)}%`} class=${x.m > weight(x.h) + 5 ? 'long' : ''}></i><span>${x.m} min</span></li>`)}</ul>`}`}
    <div class="a-soon"><${Icon} name="users"/><p><b>Groups ahead and waits</b>You see these when the course you are playing uses Fairway Flow.</p></div></div>`;
}

// ---------- The course, before a round ----------
function About({ map, tee, setLook, setTab, setOpen }) {
  const [pick, set] = useState(tee.name), T = map.tees.find(x => x.name === pick) || tee, rate = R.rateOf(T), sum = a => a.reduce((n, y) => n + y, 0), par = sum(map.holes.map(h => h.par)), n = k => map.areas.filter(a => a.k === k).length, halves = map.holes.length > 9 ? [map.holes.slice(0, 9), map.holes.slice(9)] : [map.holes];
  return html`<div class="k-page"><header><${GolfMap} credit=${false} map=${map} touch=${false} onHole=${h => { setLook(h); setTab('hole'); }} pad=${{ top: 26, bottom: 26, left: 22, right: 22 }}/></header><div class="pagein">
    <div class="k-name"><h2>${map.name}</h2><p>${map.region}</p></div>
    <dl class="k-facts"><div><dt>Par</dt><dd>${par}</dd></div><div><dt>${unit() === 'metres' ? 'Metres' : 'Yards'}</dt><dd>${Math.round(R.units() === 'metres' ? sum(T.yards) / 1.09361 : sum(T.yards)).toLocaleString('en-US')}</dd></div>${rate ? html`<div><dt>Rating</dt><dd>${rate[0]}</dd></div><div><dt>Slope</dt><dd>${rate[1]}</dd></div>` : html`<div><dt>Holes</dt><dd>${map.holes.length}</dd></div>${n('sand') ? html`<div><dt>Bunkers</dt><dd>${n('sand')}</dd></div>` : ''}`}</dl>
    ${map.tees.length > 1 && html`<div class="k-tees" role="group" aria-label="Tees">${map.tees.map(x => html`<button key=${x.name} aria-pressed=${x.name === T.name} onClick=${() => { set(x.name); saved.set('ff-tee', x.name); }}><${Marker} tee=${x}/>${x.name}</button>`)}</div>`}
    <button class="main a-big" onClick=${() => setOpen({ is: 'setup' })}>Start a round</button>
    ${halves.map((hs, i) => html`<div class="k-nine" key=${i}><h3>${halves.length > 1 ? (i ? 'Back nine' : 'Front nine') : 'The holes'}<span>Par ${sum(hs.map(h => h.par))}, ${Math.round(R.units() === 'metres' ? sum(hs.map(h => T.yards[h.hole - 1])) / 1.09361 : sum(hs.map(h => T.yards[h.hole - 1]))).toLocaleString('en-US')} ${unit()}</span></h3><ul>${hs.map(h => html`<li key=${h.hole}><button aria-label=${`Hole ${h.hole}, par ${h.par}, ${T.yards[h.hole - 1]} yards`} onClick=${() => { setLook(h.hole); setTab('hole'); }}><${HoleView} map=${map} hole=${h.hole}/><b>${h.hole}</b><span>Par ${h.par}<em>${R.show(T.yards[h.hole - 1] / 1.09361)}</em></span></button></li>`)}</ul></div>`)}</div></div>`;
}

// ---------- Clubhouse ----------
// The installed app has no website around it to go back to.
const site = () => (globalThis.FF_NATIVE || navigator.standalone || globalThis.matchMedia?.('(display-mode: standalone)').matches ? null : globalThis.FF_STATIC?.base || '/');
function Clubhouse({ photo, setPhoto, map, r, view, me, t, act, setOpen, gps, setGps, canLocate, started, over, redraw, seq, put, onHome, memory, say }) {
  const food = view?.food, sent = food?.order?.after === food?.after ? food?.order : null, past = R.pastRounds(), metric = R.units() === 'metres';
  const row = (pic, label, sub, go, extra) => html`<li><button onClick=${go}><${Icon} name=${pic}/><span><b>${label}</b>${sub}</span>${extra || html`<${Icon} name="chevron-right"/>`}</button></li>`;
  return html`<div class="b-page"><header class="b-hero" style=${`background-image:linear-gradient(180deg,#07140e66,#07140e14 45%,#07140ed1),url(${new URL('photos/real/golden.webp', import.meta.url).href})`}><h2>Clubhouse</h2><p>${map.name}</p></header><div class="pagein">
    ${view?.messages?.map(m => html`<div class="note" key=${m.id} role="status"><p><b>From the course</b>${m.text}</p><button onClick=${() => act('seen', { id: m.id })}>Got it</button></div>`)}
    ${me && !over && food && (sent ? html`<div class="ask"><p><b>${sent.state === 'ready' ? 'Your order is ready' : 'Order in'}</b>${sent.items.map(i => `${i.n} ${i.name}`).join(', ')}. ${sent.state === 'ready' ? 'Pay when you pick it up.' : 'The kitchen is timing it for when you get there.'}</p>${sent.state === 'new' && html`<button onClick=${() => setOpen({ is: 'food' })}>Change</button>`}</div>`
      : html`<div class="ask"><p><b>${food.after === 9 ? 'Food at the turn' : 'Food when you finish'}</b>Order now and it will be ready when you get there.</p><button onClick=${() => setOpen({ is: 'food' })}>Order</button></div>`)}
    <ul class="a-more">${me && view.invite && !over && row('user-plus', 'Bring your group in', 'Friends join from their own phones', () => setOpen({ is: 'invite' }))}${me && !over && row('message-square', 'Tell the course', 'Ask for a hand or report something', () => setOpen({ is: 'tell' }))}
      ${row('gauge', 'My clubs', 'How far you hit each one', () => setOpen({ is: 'bag' }))}
      ${row('chart-line', 'My game', past.length ? `${past.length} round${past.length === 1 ? '' : 's'} on this phone` : 'Your average, misses and clubs', () => setOpen({ is: 'past' }))}
      ${row('ruler', 'Distances', metric ? 'In metres' : 'In yards', () => { saved.set('ff-units', metric ? null : 'metres'); redraw(n => n + 1); }, html`<em>${metric ? 'Use yards' : 'Use metres'}</em>`)}
      ${hasPhoto(map) && row(photo ? 'satellite' : 'map', 'Course map', photo ? 'A photo from above' : 'Drawn', () => setPhoto(!photo), html`<em>${photo ? 'Use the drawing' : 'Use the photo'}</em>`)}
      ${r && !started && !me && row('flag', `${r.plan} holes from hole ${r.start}`, 'Change the round', () => setOpen({ is: 'setup' }))}
      ${me && !started && map.holes.length > 9 && row('flag', `Playing ${me.plan} holes`, 'The course plans around this', () => act('plan', { holes: me.plan === 9 ? 18 : 9 }, me.plan === 9 ? 'Set to 18 holes.' : 'Set to 9 holes.'), html`<em>Make it ${me.plan === 9 ? 18 : 9}</em>`)}</ul>
    ${canLocate && html`<label class="switch"><input type="checkbox" checked=${gps.on} onChange=${e => setGps(e.target.checked)}/><span><b>Use my location</b>Yardages from where you stand, and it moves you to the next hole by itself${globalThis.FF_NATIVE ? ', even with your phone in your pocket' : ', while this page is open'}.${me ? ' The course gets your hole and where you are on it, to about 10 metres.' : ''}${gps.far ? ' You are not at this course right now.' : ''}</span></label>`}
    ${me && view.pings?.length > 0 && html`<div><h3>Earlier today</h3><ul class="pings">${view.pings.slice(0, 8).map(p => html`<li key=${p.id}><time>${t(p.at)}</time><p><b>${p.title}</b>${p.text}</p></li>`)}</ul></div>`}
    <p class="b-credit">Photos from above: USDA and USGS. Course maps © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>. Scorecards: OpenGolfAPI.</p><div class="stack">${(me || r) && started && !over && html`<button class="quiet" onClick=${() => setOpen({ is: 'stop' })}>Stop the round early</button>`}${(me || r) && html`<button class="plain a-mid" onClick=${() => setOpen({ is: 'leave' })}>${me ? 'Leave this tee time' : 'Close this round'}</button>`}${!me && !r && onHome && html`<button class="quiet" onClick=${onHome}>Pick another course</button>`}${!memory && site() !== null && html`<a class="plain a-mid" href=${site()}>Back to the website</a>`}</div></div></div>`;
}

// ---------- Sheets ----------
function Hazards({ list, from, onClose }) {
  return html`<${Sheet} title="Bunkers and water" onClose=${onClose}><p>${from}, in ${unit()}. Nearest first.</p>${list.length ? html`<table class="haz"><thead><tr><th>What</th><th>Reach</th><th>Clear</th></tr></thead><tbody>${list.map((h, i) => html`<tr key=${i}><td><i class=${h.k}></i><b>${h.what}</b> ${h.where}</td><td>${R.show(h.reach)}</td><td>${R.show(h.clear)}</td></tr>`)}</tbody></table>` : html`<p><b>Nothing in your way from here.</b></p>`}</${Sheet}>`;
}
function Code({ start, onCode }) {
  const [code, setCode] = useState(start || '');
  return html`<form class="scan" onSubmit=${e => { e.preventDefault(); if (code.trim()) onCode(code.trim().toUpperCase()); }}><label for="code">Have a tee time here today?</label><p>Type the code from the sign at the first tee to see waits and other groups.</p><div class="codebox"><input id="code" value=${code} onInput=${e => setCode(e.target.value)} autocapitalize="characters" autocomplete="off" maxlength="8" placeholder="Today’s code"/><button class="main">Join</button></div></form>`;
}
function Setup({ onWhich, onType, map, api, dayKey, posted, live, busy, onClose, onCode, onStart }) {
  const [share, setShare] = useState(saved.get('ff-share') !== 'no'), [people, setPeople] = useState(4), [me, setMe] = useState(saved.get('ff-name') || ''), can = live && !posted, long = map.holes.length > 9, [plan, setPlan] = useState(map.holes.length), [start, setStart] = useState(1), mid = map.tees[Math.floor((map.tees.length - 1) / 2)].name, [tee, setTee] = useState(saved.get('ff-tee') || mid), [others, setOthers] = useState('');
    return html`<${Sheet} title="Start a round" onClose=${onClose}>
    ${api && posted && html`<${Code} start=${dayKey} onCode=${onCode}/>`}
    ${onWhich && map.rounds?.length > 1 && html`<fieldset><legend>Which course?</legend><div class="a-pick">${map.rounds.slice(0, 9).map((n, k) => html`<button key=${k} type="button" aria-pressed=${k === map.which} onClick=${() => k !== map.which && onWhich(k)}>${n}</button>`)}</div></fieldset>`}
    ${long && html`<fieldset><legend>How many holes?</legend><div class="a-pick">${[18, 9].map(n => html`<button key=${n} type="button" aria-pressed=${plan === n} onClick=${() => setPlan(n)}>${n} holes</button>`)}</div></fieldset>
    <fieldset><legend>Where do you start?</legend><div class="a-pick">${[1, 10].map(n => html`<button key=${n} type="button" aria-pressed=${start === n} onClick=${() => setStart(n)}>Hole ${n}</button>`)}<select aria-label="Another hole" class=${start !== 1 && start !== 10 ? 'on' : ''} value=${start} onChange=${e => setStart(+e.target.value)}><option value=${start}>${start === 1 || start === 10 ? 'Other' : `Hole ${start}`}</option>${map.holes.map(h => html`<option key=${h.hole} value=${h.hole}>Hole ${h.hole}</option>`)}</select></div></fieldset>`}
    <${Tees} map=${map} value=${map.tees.some(x => x.name === tee) ? tee : mid} onPick=${v => { setTee(v); saved.set('ff-tee', v); }} onEdit=${onType}/>
    <label for="mates">Keeping score for anyone else? (optional)</label><input id="mates" value=${others} placeholder="Names, with commas between" onInput=${e => setOthers(e.target.value)}/>
    ${can && html`<div class="sharebox"><label class="switch"><input type="checkbox" checked=${share} onChange=${e => { setShare(e.target.checked); saved.set('ff-share', e.target.checked ? null : 'no'); }}/><span><b>Make this round live</b>Friends join from their own phones and you see each other’s scores. Other groups here only see a dot, never a name.</span></label>
      ${share && html`<label for="myname">Your name on the card</label><input id="myname" maxlength="14" autocomplete="given-name" value=${me} placeholder="Friends in your group see this" onInput=${e => setMe(e.target.value)}/><fieldset><legend>How many of you?</legend><div class="a-pick">${[1, 2, 3, 4].map(n => html`<button key=${n} type="button" aria-pressed=${people === n} onClick=${() => setPeople(n)}>${n}</button>`)}</div></fieldset>`}</div>`}
    <button class="main a-big" disabled=${busy} onClick=${() => { if (me.trim()) saved.set('ff-name', me.trim().slice(0, 14)); onStart({ plan, start, tee: map.tees.some(x => x.name === tee) ? tee : mid, players: ['You', ...others.split(',').map(x => x.trim().slice(0, 12)).filter(Boolean)].slice(0, 4) }, can && share ? people : 0); }}>${busy ? 'Starting…' : `Start on hole ${start}`}</button></${Sheet}>`;
}
function Invite({ url, onClose, onName, say }) {
  const [name, setName] = useState(saved.get('ff-name') || ''), keep = v => { setName(v); saved.set('ff-name', v.trim() ? v.trim().slice(0, 14) : null); };
  const send = async () => { if (navigator.share) return navigator.share({ title: 'Join my round', text: 'Join our round on Fairway Flow', url }).catch(() => {}); try { await navigator.clipboard.writeText(url); say('Link copied. Send it to your group.'); } catch { say('Copy the link under the code.', true); } };
  return html`<${Sheet} title="Bring your group in" onClose=${onClose}><p>Friends point their camera at this, or open your link. It works today only.</p><div class="qr" role="img" aria-label="Code that opens this round" dangerouslySetInnerHTML=${{ __html: qr(url) }}></div><button class="main a-big" onClick=${send}>Send the link</button><p class="linktext">${url}</p><label for="nm">Your name on the card</label><input id="nm" maxlength="14" value=${name} placeholder="Golfer" onInput=${e => setName(e.target.value)} onBlur=${e => { keep(e.target.value); onName(); }}/></${Sheet}>`;
}
function Bag({ onClose }) {
  const [clubs, set] = useState(R.bag), save = c => { set(c); R.write('ff-bag', c); }, seven = clubs.find(c => c.name === '7 iron')?.yards || 150;
  return html`<${Sheet} title="My clubs" onClose=${onClose}><p>Set how far you hit a 7 iron and the rest follows. Then change any that look wrong.</p><${Learned} clubs=${clubs} use=${real => save(clubs.map(c => { const l = real.find(x => x.name === c.name); return l ? { ...c, yards: l.yards } : c; }))}/><label class="slide" for="seven"><span>7 iron</span><b>${seven} yards</b></label><input id="seven" type="range" min="60" max="210" step="5" value=${seven} onInput=${e => save(R.bagFrom(+e.target.value))}/>
    <ul class="bag">${clubs.map((c, i) => html`<li key=${c.name} class=${c.on ? '' : 'off'}><label><input type="checkbox" checked=${c.on} onChange=${e => save(clubs.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))}/>${c.name}</label><input type="number" inputmode="numeric" min="10" max="400" aria-label=${`${c.name} distance in yards`} value=${c.yards} onChange=${e => save(clubs.map((x, j) => (j === i ? { ...x, yards: Math.max(10, Math.min(400, +e.target.value || x.yards)) } : x)))}/></li>`)}</ul></${Sheet}>`;
}
function By({ by, t, onClose, save }) {
  const [at, set] = useState(() => { if (!by) return ''; let [h, m] = t(by.at).split(':').map(Number); if (h < 7) h += 12; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; });
  return html`<${Sheet} title="When do you need to be done?" onClose=${onClose}><form onSubmit=${e => { e.preventDefault(); const [h, m] = at.split(':').map(Number); save(h * 60 + m); }}><label for="by">Finish by</label><input id="by" type="time" value=${at} required onInput=${e => set(e.target.value)}/><p>We will tell you if you are on track. Only you see this.</p><button class="main a-big">Set time</button>${by && html`<button type="button" class="quiet" onClick=${() => save(null)}>Clear</button>`}</form></${Sheet}>`;
}
function Rate({ act }) {
  const [enjoy, setEnjoy] = useState(0), [rushed, setRushed] = useState(false), [note, setNote] = useState('');
  return html`<form class="rate" onSubmit=${e => { e.preventDefault(); act('feedback', { enjoy, rushed, note }, 'Sent. Thank you.'); }}><fieldset><legend>How was your round?</legend><div class="five">${[1, 2, 3, 4, 5].map(n => html`<button type="button" key=${n} aria-pressed=${enjoy === n} aria-label=${`${n} out of 5`} onClick=${() => setEnjoy(n)}>${n}</button>`)}</div><p class="ends"><span>Not fun</span><span>Great</span></p></fieldset>
    <label class="switch"><input type="checkbox" checked=${rushed} onChange=${e => setRushed(e.target.checked)}/><span><b>I felt rushed</b></span></label><label for="note">Anything the course should know? (optional)</label><input id="note" maxlength="200" value=${note} onInput=${e => setNote(e.target.value)}/><p class="hint">The course sees this without your tee time.</p><button class="main a-big" disabled=${!enjoy}>Send</button></form>`;
}
function Food({ food, onClose, send }) {
  const [n, set] = useState(() => Object.fromEntries((food.order?.after === food.after ? food.order.items : []).map(i => [i.name, i.n])));
  const items = Object.entries(n).filter(([, x]) => x > 0).map(([name, x]) => ({ name, n: x }));
  return html`<${Sheet} title=${food.after === 9 ? 'Order for the turn' : 'Order for the finish'} onClose=${onClose}><p>Pay when you pick it up.</p>
    <ul class="menu">${food.menu.map(name => html`<li key=${name} class=${n[name] ? 'on' : ''}><span>${name}</span>${n[name] > 0 && html`<button aria-label=${`One less ${name}`} onClick=${() => set({ ...n, [name]: n[name] - 1 })}>−</button><b aria-live="polite">${n[name]}</b>`}<button aria-label=${`One more ${name}`} disabled=${n[name] >= 12} onClick=${() => set({ ...n, [name]: (n[name] || 0) + 1 })}>+</button></li>`)}</ul>
    <button class="main a-big" disabled=${!items.length} onClick=${() => send(items)}>Send order</button></${Sheet}>`;
}
function Join({ api, dayKey, t, onClose, onJoined, onWrong }) {
  const [list, setList] = useState(null), [error, setError] = useState('');
  useEffect(() => { api.post('sheet', { key: dayKey }).then(r => setList(r.groups), e => { setError(e.message); onWrong(); }); }, []);
  return html`<${Sheet} title="Which tee time is yours?" onClose=${onClose}>
    ${error ? html`<p class="error" role="alert">${error}</p>` : !list ? html`<p>Loading tee times…</p>` : list.length ? html`<p>One phone per group is enough. No account needed.</p><div class="times">${list.map(g => html`<button key=${g.id} onClick=${() => api.post('join', { key: dayKey, group: g.id }).then(onJoined, e => setError(e.message))}><b>${t(g.tee)}</b><span>${g.size} player${g.size === 1 ? '' : 's'}${g.start > 1 ? `, hole ${g.start}` : ''}${g.joined ? ', joined' : ''}</span></button>`)}</div>` : html`<p>No tee times are posted yet. Ask the starter.</p>`}</${Sheet}>`;
}

// Check-ins made without signal wait here, with the time they happened, and go out when the signal is back.
function useOutbox(api, course) {
  const key = `ff-outbox-${course}`, list = () => R.read(key, []), sending = useRef(false);
  const flush = async () => {
    if (sending.current || !api) return; sending.current = true;
    try { for (let l = list(); l.length; l = list()) { const c = l[0]; try { await api.post('check', { hole: c.hole, by: c.by, ago: Math.round((Date.now() - c.at) / 1000) }); } catch (e) { if (e.offline) return; } const rest = list().slice(1); R.write(key, rest.length ? rest : null); } } finally { sending.current = false; }
  };
  useEffect(() => { flush(); const timer = setInterval(flush, 20_000); addEventListener('online', flush); return () => { clearInterval(timer); removeEventListener('online', flush); }; }, [api]);
  return c => R.write(key, [...list(), c]);
}

// Browsers can only watch location while the page is open. The apps replace this with one that also works in a pocket.
const browserWatch = (onPlace, onError) => { const id = navigator.geolocation.watchPosition(p => onPlace(p.coords), onError, { enableHighAccuracy: true, maximumAge: 5_000, timeout: 30_000 }); return () => navigator.geolocation.clearWatch(id); };
// Coordinates stay on the phone. It works out the hole and, for a course they have joined, sends that and roughly where on it they are.
function useGps({ map, holes, cur, onTee, on, say, api, joined }) {
  const [state, set] = useState({ on: false, point: null, asked: false }), stopper = useRef(null), live = useRef({}), sent = useRef({ hole: 0, spot: 0 });
  live.current = { holes, cur, onTee, api, joined };
  const stop = () => { stopper.current?.(); stopper.current = null; set(s => ({ ...s, on: false, point: null, far: false })); };
  const start = () => {
    const native = globalThis.FF_NATIVE?.watch;
    if (!native && (!globalThis.isSecureContext || !navigator.geolocation)) { set(s => ({ ...s, asked: true })); return say('This browser will not share location here. You can still drag the dot.', true); }
    set(s => ({ ...s, on: true, asked: true, point: null }));
    stopper.current = (native || browserWatch)(place => {
      const L = live.current, point = toMap(map, place.latitude, place.longitude), far = point[0] < -700 || point[1] < -700 || point[0] > map.w + 700 || point[1] > map.h + 700;
      set(s => ({ ...s, on: true, point, far, accuracy: place.accuracy })); if (far || place.accuracy > 35) return;
      let best = null; for (const h of L.holes) { const p = map.holes[h - 1].path[0], d = Math.hypot(p[0] - point[0], p[1] - point[1]); if (d < 30 && (!best || d < best.d)) best = { d, h }; }
      if (best) { if (sent.current.hole !== best.h) { sent.current.hole = best.h; L.onTee(best.h); } return; }
      if (!L.joined || !L.cur || Date.now() - sent.current.spot < 15_000) return;
      const at = locate(map.holes[L.cur - 1].path, point); if (at.d < 90) { sent.current.spot = Date.now(); L.api.post('spot', { hole: L.cur, frac: Math.round(at.frac * 40) / 40, side: Math.round(at.side / 10) * 10 }).catch(() => {}); }
    }, e => { if (e.code === 1) { stop(); saved.set('ff-location', 'no'); say('Location is off. You can still use the buttons and drag the dot.', true); } }); // anything else is a weak signal, so keep trying
  };
  const toggle = want => { saved.set('ff-location', want ? 'on' : 'no'); if (want) start(); else stop(); };
  useEffect(() => { if (!on && stopper.current) stop(); else if (on && !stopper.current && saved.get('ff-location') === 'on' && !globalThis.FF_PREVIEW) start(); }, [on]);
  useEffect(() => () => stopper.current?.(), []);
  return [state, toggle];
}
