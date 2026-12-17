// What a golfer sees. It works on its own at any course: yardages, targets, hazards, clubs and a card.
// With `api` it is also joined to the course: waits, finish time, other groups, food and messages. `api` is the live server, or a pretend day.
import { html, useState, useEffect, useRef, useMemo } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { useLive, useToast, Sheet, HolePicker, clockText, ordinal, duration, minutes, toMap, saved, Root } from './ui.mjs';
import { HoleView, GolfMap, hasPhoto, keepPhotos, pinAt, yards as yardsBetween, cupOf, lengthOf } from './map.mjs';
import { beside, locate } from '../shared/walk.mjs';
import { qr } from './qr.mjs';
import { Score, Tees, TypeCard, Marker, paintOf } from './card.mjs';
import { Glance, Learned } from './game.mjs';
import { Card, Pace } from './pages.mjs';
import { You } from './you.mjs';
import { Course } from './course.mjs';
import { Setup } from './setup.mjs';
import { teeSpots } from '../shared/teebox.mjs';
import { lieAt, around } from '../shared/caddie.mjs';
import { Side } from './side.mjs';
import { Green } from './green.mjs';
import { groundOf, plays, headingOf, heightAt } from '../shared/ground.mjs';
import { advise } from '../shared/caddie.mjs';
import { Plus } from './plus.mjs';
import * as R from './round.mjs';

const withReal = () => { const real = new Map(R.learned().map(c => [c.name, c.yards])); return R.bag().filter(c => c.on).map(c => ({ ...c, yards: real.get(c.name) || c.yards })); };
const REPORTS = [['hand', 'We need a hand', 'hand-helping'], ['slow', 'Slow group ahead', 'hourglass'], ['gear', 'Cart or bag problem', 'triangle-alert'], ['course', 'Something on the course needs fixing', 'flag']];
const WHERE = { tee: 'on the tee of', fairway: 'in the fairway on', green: 'near the green on' };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const near5 = m => Math.round(R.show(m) / 5) * 5; // a group is spread out and walking, so an exact number would be a guess
const LOOK = { tee: 'still on the tee', fairway: 'in the landing area', green: 'on or near the green' };
export const TABS = [['course', 'Courses', 'map'], ['hole', 'Play', 'flag'], ['card', 'Card', 'clipboard-list'], ['pace', 'Today', 'clock'], ['you', 'You', 'user']];
const LIES = { green: 'Green', fairway: 'Fairway', rough: 'Rough', sand: 'Sand', water: 'Water', trees: 'Trees', tee: 'Tee box' };
const SOLO = { subscribe: (_, link) => { link(true); return () => {}; }, post: async () => ({}) };
export const Icon = ({ name }) => html`<span class="ic" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
const unit = () => (R.units() === 'metres' ? 'metres' : 'yards');

// `first` is a round to open with, `memory` keeps it out of the golfer's real history, and `preview` shows the app inside a web page.
export function Golfer({ api, map, dayKey: scanned, startJoin = false, canLocate = true, first = null, memory = false, start = 'hole', onHome, tabs = true, goLive = null, onMove, hello = '', link: linkTo, onCard = null, onWhich = null, quiet = false }) {
  const link = api || SOLO, [again, setAgain] = useState(0), [view, linked] = useLive(link, again), [say, toast] = useToast(), [dayKey, setDayKey] = useState(scanned);
  const [r, put, finish] = R.useRound(first && first.course === map.id ? first : null, memory), [tab, setTab] = useState(start), [open, setOpen] = useState(startJoin && scanned ? { is: 'join' } : null), [look, setLook] = useState('auto'), [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState(true), [target, setTarget] = useState(null), [drag, setDrag] = useState(null), [where, setWhere] = useState(null), [ping, setPing] = useState(null), [rule, setRule] = useState(null), ctl = useRef(null), [, redraw] = useState(0), [big, setBig] = useState(false), [tile, setTile] = useState(null), [side, setSide] = useState(start !== 'hole'), [shooting, setShooting] = useState(false), [putts, setPutts] = useState(null), [fixing, setFixing] = useState(false), [moved, setMoved] = useState(null), [more, setMore] = useState(false), [thanks, setThanks] = useState(!memory && !globalThis.FF_PREVIEW), [sheetH, setSheetH] = useState(150), sheet = useRef(null), [flags, setFlags] = useState({}), ground = useMemo(() => groundOf(map, { base: import.meta.url }), [map]);
  useEffect(() => { const f = () => redraw(n => n + 1); ground.watch.add(f); ground.course(); if (!api) ground.air(); return () => ground.watch.delete(f); }, [ground]);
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
  const begin = async (o, share) => { const round = { ...R.newRound(map, o), ...(share ? {} : { began: Date.now(), marks: { [o.start || 1]: Date.now() } }) }; saved.set('ff-strict', o.type === 'tournament' ? 'yes' : null); if (share) { setBusy(true); try { const on = await goLive({ size: share, start: o.start, holes: o.plan }); if (on.moved) { onMove(on.moved, { ...round, course: on.moved.id }); return; } setAgain(n => n + 1); say('Your round is live. Invite your group from the Card tab.'); } catch (e) { say(`${e.message} You can still play on your own.`, true); } finally { setBusy(false); } } put(round); setLook('auto'); setTab('hole'); setOpen(null); };

  // When they join a tee time, start a card to go with it.
  useEffect(() => { if (me && (!r || r.course !== map.id || (r.done && !me.finished))) put(R.newRound(map, { plan: me.plan, start: me.start, players: ['You'] })); }, [me?.id]);
  useEffect(() => { if (open?.is === 'join' && me) setOpen(null); }, [!!me]);
  useEffect(() => { setTarget(null); setDrag(null); setMore(false); setRule(x => x && []); setPutts(null); }, [hole]);
  // The shape of this green and the next, ready before anyone asks.
  useEffect(() => { const timer = setTimeout(() => { for (const h of [H, map.holes[hole]]) if (h) ground.green(h.hole, cupOf(h)); }, 900); return () => clearTimeout(timer); }, [hole, ground]);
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
  const after = h => seq[seq.indexOf(h) + 1] || 19, ahead = h => seq.indexOf(h) >= seq.indexOf(cur);
  // A score belongs to the hole on the screen. Scoring the hole they are on, or one further along, is what moves the round on. Nothing else does.
  const saveScore = (h, s, go) => { put(x => ({ ...(x || R.newRound(map)), scores: { ...(x?.scores || {}), [h]: s } })); if (!memory && r) R.keepShots(map, r, h); setShooting(false); setMoved(null); if (go) return moveOn(after(h)); setOpen(null); if (h !== cur) setLook('auto'); }; // a hole filled in late: save it, then back to where they are
  const scoreIt = (h, pre) => { if (!r && !me) return setOpen({ is: 'setup' }); setOpen({ is: 'score', hole: h, go: playing && ahead(h), pre }); };
  const [gps, setGps] = useGps({ map, holes: next && next !== 19 ? seq.slice(seq.indexOf(next), seq.indexOf(next) + 3) : [], cur: started ? cur : null, api, joined: !!me, on: playing, say, onTee: h => { if (h === cur && started) return; if (!started) return me ? moveOn(h, 'gps') : undefined; setMoved(h); tellPhone({ id: `moved-${h}`, title: `Are you on hole ${h} now?`, text: r?.scores[cur] ? 'Tap to move to it.' : `Hole ${cur} has no score yet.` }); } });

  const tee = (memory ? [...map.tees].sort((a, b) => b.yards[0] - a.yards[0])[0] : map.tees.find(x => x.name === r?.tee)) || map.tees[Math.floor((map.tees.length - 1) / 2)]; // the pretend group plays the back tees
  const onHoleNow = where && where.hole === hole ? where : null, [fixed, setFixed] = useState(() => R.read(`ff-tees-${map.id}`, {})), spots = useMemo(() => teeSpots(map, hole, fixed), [map, map.tees, hole, fixed]), teeSpot = (spots.find(x => x.name === tee.name) || spots[0]).at;
  const live = gps.point && !gps.far ? gps.point : onHoleNow?.at || null, you = live || drag || teeSpot, pin = flags[hole] ? { at: flags[hole] } : view?.pins?.[hole], flag = pinAt(H, pin);
  // Hills, wind and cold change how far a shot plays. Off for tournaments, where the rules do not allow it.
  const strict = saved.get('ff-strict') === 'yes', hills = strict ? null : ground.course().value, air = strict ? null : api ? api.air?.() || null : ground.air().value, like = hills ? (a, b) => plays(dist(a, b), heightAt(hills, b) - heightAt(hills, a), air, headingOf(a, b)) : null;
  const aimAt = target || R.aim(H, you, undefined, like), to = R.toGreen(H, you), from = live ? 'From you' : drag ? 'From the dot' : `${tee.name} tee`;
  // Everyone else on the course. No names or tee times. Groups that share their location are placed closely, the rest roughly.
  const actors = useRef([]); actors.current = [...(me && view.others ? view.others.map(g => { const o = map.holes[g.hole - 1]; const at = beside(o.path, lengthOf(o.path) * g.frac, g.side), out = started && cur === hole && g.hole === hole ? dist(you, at) : 0, front = out > 45 && Math.hypot(you[0] - flag[0], you[1] - flag[1]) > Math.hypot(at[0] - flag[0], at[1] - flag[1]);
    return { id: g.key, hole: g.hole, at, kind: g.ahead ? 'ahead' : 'other', strong: g.ahead, ...(front ? { size: g.size || 1, sure: g.sure, kind: 'front', label: g.ahead ? 'Group ahead' : 'Another group', note: g.sure ? `About ${near5(out)} ${unit()}` : 'Rough spot', strong: true } : { label: g.ahead ? 'Group ahead' : '' }) }; }) : [])];
  const mates = onHoleNow?.people ? [{ id: 'us', hole, at: onHoleNow.at, people: onHoleNow.people, shots: onHoleNow.shots, kind: 'me' }] : [];
  const [title, text, tone, same] = me ? headline(me, view, t) : [];
  const seenGroup = me && started && view.look?.zone && view.look.hole === hole && view.look.zone !== 'tee', busyChip = !!(me && !over && hole === cur && /wait|move/.test(tone || '') && !((same || /wait/.test(tone || '')) && seenGroup)), chips = (busyChip ? 1 : 0) + (seenGroup ? 1.2 : 0), risks = useMemo(() => R.hazards(map, H, you), [map, hole, Math.round(you[0] / 3), Math.round(you[1] / 3)]), risk = tile === 'trouble';
  useEffect(() => { const h = sheet.current?.offsetHeight; if (h && Math.abs(h - sheetH) > 2) setSheetH(h); });
  const bar = useRef(), [inset, setInset] = useState(0); useEffect(() => { if (bar.current) setInset(Math.max(0, parseFloat(getComputedStyle(bar.current).top) - 10 || 0)); });
  useEffect(() => { if (playing && !memory && hasPhoto(map)) keepPhotos(map); }, [playing, map]); // the whole course, for holes with no signal
  const wide = useWide(), roomy = useWide(1280), body = { grid: hills, sky: air, map, r, put, view, me, t, act, setOpen, say, seq, cur, next, started, over, hole, tee, gps, setGps, canLocate, setTab, setLook, redraw, link, api, memory, finish, onHome, linkTo, photo, setPhoto };
  const past = useMemo(() => (memory ? null : R.history(map.id, hole)), [map.id, hole, r?.done]);
  const caddie = useMemo(() => (tile === 'aim' && !strict && (R.hasPlus() || memory) ? advise({ map, hole, from: you, clubs: withReal(), shots: R.shotsHit(), plays: like ? (a, b) => like(a, b).metres : null }) : null), [tile, hole, Math.round(you[0] / 4), Math.round(you[1] / 4), !!like, strict]);
  if (api && !view && !r) return html`<${Root()} class="golfer"><p class="loading">${linked ? 'Finding the course…' : 'No signal yet. Still trying…'}</p></${Root()}>`;

  // The ruler: tap any spots on the photo and read the yards between them.
  const ruler = rule && { points: rule, show: y => R.show(y / 1.09361), onAdd: p => setRule(x => [...x, p].slice(0, 8)), onUndo: () => setRule(x => x.slice(0, -1)), onMove: (i, p) => setRule(x => x.map((q, j) => (j === i ? p : q))) };
  const roughly = live && gps.accuracy > 8 ? R.show(gps.accuracy) : null;
  // Shots: tap the photo where the ball stopped, or stand over it and press once. Drag a ball to fix it. The score adds itself up.
  const balls = R.shotsOf(r, hole), setBalls = f => put(x => ({ ...(x || R.newRound(map)), shots: { ...(x?.shots || {}), [hole]: f(R.shotsOf(x, hole)) } })), canTrack = !!r || !!me, near = useMemo(() => (shooting ? around(map, H) : null), [shooting, map, hole]);
  const trail = balls.length ? balls.map(q => ({ from: q.at, to: q.to })) : null, tallied = shooting || balls.length ? R.tally(map, hole, balls, putts) : null;
  const track = shooting && { from: teeSpot, balls, onAdd: p => setBalls(l => R.addBall(l, teeSpot, p, l.length ? flag : R.aim(H, teeSpot) || flag)), onMove: (i, p) => setBalls(l => R.moveBall(l, i, p)), onUndo: () => setBalls(l => l.slice(0, -1)) };
  const openShots = () => { if (!canTrack) return setOpen({ is: 'setup' }); setTile(null); setRule(null); setMore(false); setFixing(false); setShooting(!shooting); };
  const long = rule ? rule.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - rule[i][0], p[1] - rule[i][1]), 0) : 0;
  const go = (text, on, off) => html`<button class="main" disabled=${off} onClick=${on}>${text}</button>`;
  const scored = r?.scores[hole]?.strokes?.[0], mainButton = over ? go('See your card', () => { setTab('card'); setSide(true); }) : !playing ? go('Start a round', () => setOpen({ is: 'setup' })) : me?.status === 'unseen' ? go('Which hole are you on?', () => setOpen({ is: 'pick' })) : !started ? go('We are teeing off', teeOff, busy) : go(scored ? html`<b>${scored}</b>${R.nameOf(scored, H.par)}` : `Score hole ${hole}`, () => scoreIt(hole, tallied?.strokes && putts !== null ? tallied : null), busy);

  // The hole is the page. Its number and yards are printed at the top, and four quiet tiles at the bottom answer the four things people ask on a tee. Each opens on its own.
  const far = p => R.show(Math.hypot(p[0] - you[0], p[1] - you[1])), low = sheetH + (wide ? 16 : 0), tool = f => () => { setMore(false); f(); }, turn = k => { setMore(false); setRule(null); setShooting(false); setTile(tile === k ? null : k); };
  const aheadWay = beside(H.path, 30), wayOf = at => { const d = dist(aheadWay, at) || 1; return [(aheadWay[0] - at[0]) / d, (aheadWay[1] - at[1]) / d]; }, teeMarks = (fixing ? spots : Object.values(Object.fromEntries([...spots].sort((a, b) => (a.name === tee.name) - (b.name === tee.name)).map(x => [`${Math.round(x.at[0] / 4)},${Math.round(x.at[1] / 4)}`, x])))).map(x => ({ ...x, way: wayOf(x.at), paint: paintOf(map.tees.find(t => t.name === x.name))?.[0] || '#dfe6da', on: x.name === tee.name })), toPin = like?.(you, flag), hill = hills ? Math.round((heightAt(hills, flag) - heightAt(hills, you)) * 3.28084) : 0, gust = air && air.mph >= 2 ? air : null, shotAt = aimAt || flag, toShot = like?.(you, shotAt), need = toShot ? toShot.metres * 1.09361 : dist(you, shotAt) * 1.09361;
  const front = actors.current.find(a => a.kind === 'front' && a.hole === hole), away = front ? near5(dist(you, front.at)) : null, trap = risks.find(h => h.reach * 1.09361 < Math.max(150, ...R.bag().filter(c => c.on).map(c => c.yards)) + 40), club = R.clubFor(need), blown = gust ? html`<i class="y-arrow" style=${`transform:rotate(${Math.round(gust.from + 180 - headingOf(H.path[0], cupOf(H)))}deg)`}><${Icon} name="arrow-up"/></i>` : null;
  const note = memory ? '' : R.noteOf(map.id, hole), reasons = shot => shot && [[shot.hill, shot.hill > 0 ? 'uphill' : 'downhill', shot.hill > 0 ? 'trending-up' : 'trending-down'], [shot.wind, shot.wind > 0 ? 'into the wind' : 'wind behind', 'wind'], [shot.air, shot.air > 0 ? `${air?.f < 50 ? 'cold' : 'cool'}, ${air?.f}°` : `warm, ${air?.f}°`, 'thermometer']].filter(x => x[0]);
  const why = shot => shot && html`<ul class="y-why">${reasons(shot).map(([n, text, pic]) => html`<li key=${pic}><${Icon} name=${pic}/><b>${n > 0 ? `+${n}` : `−${-n}`}</b>${text}</li>`)}${!reasons(shot).length ? html`<li>Flat and calm. It plays its number.</li>` : ''}</ul>`;
  const panel = { pin: () => html`<div class="y-open"><dl class="y-big"><div><dt>Front</dt><dd>${to.front ?? '–'}</dd></div><div class="on"><dt>${pin ? 'Pin' : 'Middle'}</dt><dd>${far(flag)}</dd></div><div><dt>Back</dt><dd>${to.back ?? '–'}</dd></div>${toPin && html`<div class="like"><dt>Plays like</dt><dd>${R.show(toPin.metres)}</dd></div>`}</dl>${why(toPin)}
        <div class="y-acts"><button class="quiet" onClick=${() => setOpen({ is: 'green' })}><${Icon} name="flag"/>See the green</button>${!memory && html`<button class="quiet" onClick=${() => setOpen({ is: 'note' })}><${Icon} name="pencil"/>${note ? 'Edit note' : 'Add a note'}</button>`}</div>${note && html`<p class="y-note">${note}</p>`}${past && html`<p class="y-past">You have played this hole ${past.times === 1 ? 'once' : `${past.times} times`}. ${past.times === 1 ? `You made ${past.best}.` : `Average ${past.average.toFixed(1)}, best ${past.best}.`}</p>`}</div>`,
    aim: () => html`<div class="y-open"><${Side} map=${map} hole=${hole} grid=${hills} you=${you} target=${aimAt} flag=${flag} onTarget=${setTarget} plays=${like}/>
        <dl class="y-big"><div class="on"><dt>${aimAt ? 'To your target' : 'To the pin'}</dt><dd>${far(shotAt)}</dd></div>${toShot && html`<div class="like"><dt>Plays like</dt><dd>${R.show(toShot.metres)}</dd></div>`}${club && html`<div><dt>Your club</dt><dd class="word">${club}</dd></div>`}</dl>${why(toShot)}
        ${strict ? '' : caddie ? html`<div class="y-caddie"><p><b>${caddie.club}, at ${caddie.aim}</b><span>${caddie.why}${caddie.known || memory ? '' : ' Mark your shots and this learns your real distances.'}</span></p>${dist(caddie.at, shotAt) > 12 && html`<button class="quiet" onClick=${() => { setTarget(caddie.at); say(`Aiming at ${caddie.aim}.`); }}>Aim there</button>`}</div>` : R.hasPlus() || memory ? '' : html`<button class="y-plus" onClick=${() => setOpen({ is: 'plus' })}><span><b>Ask the smart caddie</b>Picks your club and line from your own shots</span><em>Plus</em></button>`}</div>`,
    trouble: () => html`<div class="y-open">${risks.length ? html`<table class="y-haz"><thead><tr><th>From ${live ? 'you' : drag ? 'the dot' : 'the tee'}</th><th>Reach</th><th>Clear</th></tr></thead><tbody>${risks.slice(0, 5).map((h, i) => html`<tr key=${i}><td><i class=${h.k}></i>${h.what} ${h.where}</td><td>${R.show(h.reach)}</td><td><b>${R.show(h.clear)}</b></td></tr>`)}</tbody></table>` : html`<p class="y-say">No bunkers or water between you and the green.</p>`}</div>`,
    ahead: () => html`<div class="y-open">${!me ? html`<p class="y-say"><b>You see the group ahead at courses that use Fairway Flow.</b>Everything else in the app works here.</p>` : front || seenGroup ? html`<dl class="y-big"><div class="on"><dt>Group ahead</dt><dd>${away ?? '–'}</dd></div><div><dt>Players</dt><dd>${front?.size || view.ahead?.size || '–'}</dd></div></dl><p class="y-say"><b>They are ${LOOK[view.look?.zone] || 'on this hole'}.</b>Their spot can be a few minutes old. Always look before you hit.</p>` : html`<p class="y-say"><b>${title}</b>${text}</p>`}<div class="y-acts"><button class="quiet" onClick=${() => { setTile(null); setTab('pace'); }}><${Icon} name="clock"/>See your whole round</button></div></div>` };
  const tiles = [['pin', to.on ? 'On the green' : pin ? 'Pin' : 'Middle', to.on ? null : far(flag), to.on ? 'Read putt' : toPin && Math.abs(R.show(toPin.metres) - far(flag)) >= 3 ? `plays ${R.show(toPin.metres)}` : hill >= 5 ? `${hill} ft up` : hill <= -5 ? `${-hill} ft down` : 'level'], ['aim', 'Aim', far(shotAt), club || (need < 60 ? (to.on ? 'putt' : 'short one') : 'lay up')], ['trouble', 'Trouble', trap ? R.show(trap.clear) : 'None', trap ? `past ${trap.k === 'water' ? 'water' : 'sand'}` : 'in reach'],
    me ? ['ahead', 'Ahead', front || seenGroup ? away ?? '?' : me.waiting >= 2 ? `${me.waiting}` : '–', front || seenGroup ? `${front?.size || view.ahead?.size || ''} players` : me.waiting >= 2 ? 'min wait' : 'not here'] : ['ahead', 'Wind', gust ? html`${blown}${gust.mph}` : air ? 'Calm' : '–', gust ? 'mph' : '']];
  const holeScreen = html`<section class="g-hole" aria-label=${`Hole ${hole}`}>
    <${GolfMap} map=${map} hole=${hole} photo=${photo} grid=${hills} pin=${pin} you=${you} spread=${live ? gps.accuracy || 0 : 0} target=${aimAt} onTarget=${setTarget} onYou=${live ? null : setDrag} from=${live || drag ? Math.floor(locate(H.path, you).frac * 8) / 8 : 0} track=${track} onTeeMove=${fixing ? (name, p) => setFixed(f => { const n = { ...f, [`${name}|${hole}`]: p }; R.write(`ff-tees-${map.id}`, n); return n; }) : null} actors=${() => [...actors.current.filter(g => g.hole === hole), ...mates]} touch=${!tabs ? false : memory ? true : 'wheel'} ctl=${ctl} ruler=${ruler} plays=${like ? (a, b) => like(a, b).metres : null} trail=${rule || shooting ? null : trail} teeMarks=${teeMarks} onTee=${name => { saved.set('ff-tee', name); put(x => x && ({ ...x, tee: name })); setDrag(null); redraw(n => n + 1); say(`${name} tees. ${map.tees.find(x => x.name === name).yards[hole - 1]} yards from here.`); }} onGreen=${() => setOpen({ is: 'green' })} show=${y => R.show(y / 1.09361)} club=${R.clubFor} hazards=${risk ? risks : null} credit=${false} pad=${wide ? { top: 62, bottom: 24, left: 60, right: 60 } : !globalThis.FF_PREVIEW && globalThis.innerHeight <= 520 ? { top: 58, bottom: 14, left: 60, right: Math.min(420, globalThis.innerWidth * 0.56) + 14 } : { top: 62 + inset, bottom: low + (shooting || rule || fixing || tile ? 8 : 60), left: 18, right: 46 }}/>
    <header class="g-bar" ref=${bar}><button aria-label="Hole before" onClick=${() => setLook(hole > 1 ? hole - 1 : map.holes.length)}><${Icon} name="chevron-left"/></button>
      <button class="g-title" aria-label=${`Hole ${hole}, par ${H.par}. Pick another hole`} onClick=${() => setOpen({ is: 'holes' })}><b>${hole}</b><span>Par ${H.par}</span><span><${Marker} tee=${tee}/>${R.show(tee.yards[hole - 1] / 1.09361)}</span>${me && gust ? html`<span class="y-wind" role="img" aria-label=${`Wind ${gust.mph} miles an hour`}>${blown}${gust.mph}<small>mph</small></span>` : ''}</button>
      <button aria-label="Next hole" onClick=${() => setLook(hole < map.holes.length ? hole + 1 : 1)}><${Icon} name="chevron-right"/></button></header>
    <div class="g-rail">${hasPhoto(map) && html`<button aria-pressed=${!photo} aria-label=${photo ? 'Show the drawn page' : 'Show the photo'} onClick=${() => { setPhoto(!photo); }}><${Icon} name=${photo ? 'book-open' : 'image'}/></button>`}<button aria-label="See the green" onClick=${() => { setMore(false); setOpen({ is: 'green' }); }}><${Icon} name="flag"/></button><button aria-expanded=${more} aria-label="More tools" onClick=${() => setMore(!more)}><${Icon} name=${more ? 'x' : 'ellipsis'}/></button>
      ${more && html`<ul class="g-more"><li><button onClick=${tool(() => setBig(true))}><${Icon} name="eye"/>Big numbers</button></li><li><button onClick=${tool(() => { setTile(null); setShooting(false); setRule([]); })}><${Icon} name="ruler"/>Measure</button></li><li><button onClick=${tool(() => { setTile(null); setShooting(false); setRule(null); setFixing(true); })}><${Icon} name="locate-fixed"/>Fix the tee boxes</button></li>${(target || drag) && html`<li><button onClick=${tool(() => { setTarget(null); setDrag(null); })}><${Icon} name="rotate-ccw"/>Reset the target</button></li>`}${flags[hole] && html`<li><button onClick=${tool(() => setFlags(x => { const n = { ...x }; delete n[hole]; return n; }))}><${Icon} name="flag"/>Put the flag back</button></li>`}<li><button onClick=${tool(() => { saved.set('ff-strict', strict ? null : 'yes'); redraw(n => n + 1); say(strict ? 'Plays-like yards and green slopes are back on.' : 'Tournament mode. Plain yards only, the way the rules want it.'); })}><${Icon} name="trophy"/>${strict ? 'Leave tournament mode' : 'Tournament mode'}</button></li>${wide && html`<li><button onClick=${() => ctl.current.in()}><${Icon} name="plus"/>Zoom in</button></li><li><button onClick=${() => ctl.current.out()}><${Icon} name="minus"/>Zoom out</button></li>`}${started && !over && html`<li><button onClick=${tool(() => setOpen({ is: 'stop' }))}><${Icon} name="x"/>Stop the round</button></li>`}</ul>`}</div>
    ${!shooting && !rule && !fixing && !tile && html`<div class=${wide && side ? 'y-do up' : 'y-do'} style=${wide ? undefined : `bottom:${sheetH + 10}px`}>${playing && started ? html`<button class="y-shots" onClick=${openShots}><${Icon} name="crosshair"/>${balls.length ? `${balls.length} shot${balls.length === 1 ? '' : 's'}` : 'Track shots'}</button>` : html`<i></i>`}${mainButton}</div>`}
    <div class="y-sheet" ref=${sheet}>
      ${seenGroup && tile !== 'ahead' ? html`<button class="y-strip seen" role="status" onClick=${() => turn('ahead')}><${Icon} name="eye"/><span><b>Group ${LOOK[view.look.zone]}</b> Always look before you hit</span></button>` : busyChip && html`<button class="y-strip ${tone}" onClick=${() => setTab('pace')}><i></i><span><b>${title}</b></span><${Icon} name="chevron-right"/></button>`}
      <p class="sr">${from}. ${aimAt ? `${far(aimAt)} ${unit()} to the target, ${R.show(Math.hypot(flag[0] - aimAt[0], flag[1] - aimAt[1]))} from there to the pin.` : `${far(flag)} ${unit()} to the pin.`}</p>
      ${rule ? html`<div class="g-rule" role="status"><p>${rule.length < 2 ? html`<b>${rule.length ? 'Tap the next spot' : 'Tap a spot to start'}</b>` : html`<b>${R.show(long)} ${unit()}</b><span>Tap to add, drag to move</span>`}</p><button class="quiet" disabled=${!rule.length} onClick=${ruler.onUndo}>Undo</button><button class="main" onClick=${() => setRule(null)}>Done</button></div>`
        : fixing ? html`<div class="g-rule" role="status"><p><b>Drag each tee to its box</b><span>It stays on this phone for next time</span></p><button class="quiet" onClick=${() => setFixed(f => { const n = Object.fromEntries(Object.entries(f).filter(([k]) => !k.endsWith(`|${hole}`))); R.write(`ff-tees-${map.id}`, n); return n; })}>Undo</button><button class="main" onClick=${() => setFixing(false)}>Done</button></div>`
        : shooting ? html`<div class="t-sheet"><header><h2>Shots on hole ${hole}</h2><button aria-label="Close shots" onClick=${() => setShooting(false)}><${Icon} name="x"/></button></header>
            ${balls.length ? html`<ol>${balls.map((q, i) => html`<li key=${i}><b>${i + 1}</b><select aria-label=${`Club for shot ${i + 1}`} value=${q.club || ''} onChange=${e => setBalls(l => l.map((x, j) => (j === i ? { ...x, club: e.target.value || null } : x)))}><option value="">No club</option>${R.bag().filter(c => c.on).map(c => html`<option key=${c.name} value=${c.name} selected=${c.name === q.club}>${c.name}</option>`)}</select><strong>${R.show(dist(q.at, q.to))}</strong><span>${LIES[lieAt(near, q.to, H)]}</span><button aria-label=${`Delete shot ${i + 1}`} onClick=${() => setBalls(l => R.dropBall(l, i))}><${Icon} name="trash-2"/></button></li>`)}</ol>` : html`<p class="t-hint">Tap the photo where your ball stopped. Drag a ball to fix it.</p>`}
            <div class="t-foot">${live ? html`<button class="quiet" onClick=${() => track.onAdd(live)}><${Icon} name="locate-fixed"/>Ball is here</button>` : ''}${balls.length > 0 && html`<div class="t-putts" role="group" aria-label="Putts"><button aria-label="One putt less" disabled=${!putts} onClick=${() => setPutts(Math.max(0, (putts || 0) - 1))}><${Icon} name="minus"/></button><output><b>${putts ?? 0}</b>${putts === 1 ? 'putt' : 'putts'}</output><button aria-label="One putt more" onClick=${() => setPutts((putts || 0) + 1)}><${Icon} name="plus"/></button></div><button class="main" onClick=${() => scoreIt(hole, R.tally(map, hole, balls, putts || 0))}>Score it: ${balls.length + (putts || 0)}</button>`}</div></div>`
        : html`${tile && panel[tile]()}<div class="y-four" role="group" aria-label="About this shot">${tiles.map(([k, label, big, small]) => html`<button key=${k} data-k=${k} class=${k === 'ahead' && seenGroup ? 'hot' : ''} aria-expanded=${tile === k} onClick=${() => (k === 'pin' && to.on ? setOpen({ is: 'green' }) : turn(k))}><span>${label}</span>${big !== null && html`<b class=${typeof big === 'string' && /[A-Za-z]/.test(big) ? 'word' : ''}>${big}</b>`}<small>${small}</small></button>`)}</div>`}</div>
    ${thanks && html`<small class="g-thanks">${photo && hasPhoto(map) ? 'Photo: USDA, USGS. ' : ''}Map © OpenStreetMap</small>`}</section>`;
  const cardOver = me?.finished && (me.rated ? html`<p class="why">Thanks for telling the course how it went.</p>` : html`<${Rate} act=${act}/>`), mins = me?.finished ? me.elapsed : r?.done && r.began ? Math.round((r.done - r.began) / 60000) : null, share = async () => { const blob = await R.cardPicture(map, r, mins ? duration(mins) : null), file = new File([blob], 'fairway-flow-card.png', { type: 'image/png' }); if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], title: 'My round' }).catch(() => {}); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const page = tab === 'hole' ? null : tab, Screen = { course: Course, card: Card, pace: (api && view && !me) || (!me && !r) ? Before : Pace, club: Clubhouse, you: You }[page], showPage = page && (!wide || side), today = !!view || !!r?.began;
  const openTab = k => { const same = k === tab || (k === 'pace' && tab === 'club'); if (k === 'hole') { setTab('hole'); setSide(false); return; } if (wide && same && side) { setSide(false); setTab('hole'); return; } setTab(k); setSide(true); };

  // On a computer the book lies open: the list of holes, the hole, and the page you are reading.
  const index = roomy && html`<aside class="y-index" aria-label="Holes"><header><h2>${map.name}</h2><p>${map.region}</p></header><ol>${map.holes.map(h => { const s = r?.scores[h.hole]?.strokes?.[0], d = s ? s - h.par : 0; return html`<li key=${h.hole}><button aria-current=${h.hole === hole ? 'true' : null} onClick=${() => setLook(h.hole)}><b>${h.hole}</b><span>Par ${h.par}</span><span>${R.show(tee.yards[h.hole - 1] / 1.09361)}</span><i class=${s ? (d < 0 ? 'under' : d > 0 ? 'over' : '') : 'none'}>${s || ''}</i></button></li>`; })}</ol></aside>`;

  return html`<${Root()} class="golfer ${wide ? 'a-wide' : ''} ${index ? 'a-open' : ''}" data-tab=${tab}>${index}
    ${(tab === 'hole' || wide) && holeScreen}
    ${showPage && html`<section class="g-page" key=${page}>${(page === 'pace' || page === 'club') && view ? html`<div class="c-seg y-today" role="tablist">${[['pace', 'Pace'], ['club', 'Clubhouse']].map(([k, label]) => html`<button key=${k} role="tab" aria-selected=${page === k} onClick=${() => setTab(k)}>${label}</button>`)}</div>` : ''}<${Screen} ...${body} scoreIt=${scoreIt} fixed=${fixed} actors=${actors} tone=${tone} title=${title} text=${text} mainButton=${mainButton} share=${share} rate=${cardOver}/></section>`}
    ${tabs && html`<nav class="g-tabs" aria-label="App">${TABS.filter(([k]) => k !== 'pace' || today).map(([k, label, pic]) => html`<button key=${k} data-k=${k} aria-current=${(showPage ? (page === 'club' ? 'pace' : page) : 'hole') === k ? 'page' : null} onClick=${() => openTab(k)}><${Icon} name=${pic}/><span>${k === 'pace' && !view ? 'Pace' : label}</span>${k === 'pace' && view?.messages?.length ? html`<i aria-label="New message"></i>` : ''}</button>`)}</nav>`}
    ${moved && started && !over && moved !== cur && html`<div class="g-ask"><p><b>Are you on hole ${moved} now?</b>${r?.scores[cur] ? 'We only move on when you say so.' : `Hole ${cur} has no score yet.`}</p><div><button class="quiet" onClick=${() => setMoved(null)}>Not yet</button>${!r?.scores[cur] && html`<button class="quiet" onClick=${() => { setMoved(null); setLook('auto'); scoreIt(cur); }}>Score ${cur}</button>`}<button class="main" onClick=${() => { const h = moved; setMoved(null); moveOn(h, 'gps'); }}>Go to ${moved}</button></div></div>`}
    ${open?.is === 'green' && html`<${Green} key=${hole} map=${map} hole=${hole} ground=${strict ? null : ground} flag=${flag} ball=${to.on ? you : null} photo=${photo} onFlag=${p => { setFlags(x => ({ ...x, [hole]: p })); }} onClose=${() => setOpen(null)}/>`}
    ${big && html`<${Glance} hole=${hole} par=${H.par} middle=${R.show(Math.hypot(flag[0] - you[0], flag[1] - you[1]))} front=${to.front} back=${to.back} rough=${roughly} ahead=${(x => x && x.sure && near5(dist(you, x.at)))(actors.current.find(a => a.kind === 'front' && a.hole === hole))} onHole=${d => setLook(((hole - 1 + d + map.holes.length) % map.holes.length) + 1)} onClose=${() => setBig(false)}/>`}
    ${ping && html`<button class="g-ping ${ping.urgent ? 'urgent' : ''}" role="status" onClick=${() => { setPing(null); if (/food|ready/.test(ping.kind)) { setTab('club'); if (ping.kind === 'food') setOpen({ is: 'food' }); } else if (/course/.test(ping.kind)) setTab('club'); else if (/^hidden/.test(ping.kind)) { setTab('hole'); setLook('auto'); } else setTab('pace'); }}><img src=${new URL('icon-192.png', import.meta.url).href} alt="" width="38" height="38"/><span><b>${ping.title}</b>${ping.text}</span></button>`}
    ${!linked && api && html`<p class="g-offline" role="status"><${Icon} name="wifi-off"/>No signal. Scores and check-ins are saved.</p>`}
    ${playing && canLocate && !memory && !gps.on && !gps.asked && saved.get('ff-location') !== 'no' && html`<div class="g-ask"><p><b>See yardages from where you stand?</b>Your phone works out your spot.${me ? ' The course gets your hole and roughly where you are on it, never your name.' : ' It never leaves your phone.'}</p><div><button class="quiet" onClick=${() => { saved.set('ff-location', 'no'); redraw(n => n + 1); }}>Not now</button><button class="main" onClick=${() => setGps(true)}>Turn on</button></div></div>`}
    ${open?.is === 'score' && html`<${Score} key=${open.hole} pre=${open.pre} map=${map} yards=${R.show(tee.yards[open.hole - 1] / 1.09361)} hole=${open.hole} r=${r} last=${after(open.hole) === 19} next=${after(open.hole)} go=${open.go} onClose=${() => setOpen(null)} onSave=${s => saveScore(open.hole, s, open.go)} onSkip=${open.go ? () => moveOn(after(open.hole)) : null} onClear=${!open.go && r.scores[open.hole] ? () => { put(x => { const scores = { ...x.scores }; delete scores[open.hole]; return { ...x, scores }; }); setOpen(null); } : null}/>`}
    ${open?.is === 'holes' && html`<${Sheet} title="Pick a hole to look at" onClose=${() => setOpen(null)}><div class="holegrid">${map.holes.map(h => html`<button key=${h.hole} aria-current=${h.hole === cur && playing ? 'true' : null} onClick=${() => { setLook(h.hole); setTab('hole'); setOpen(null); }}><b>${h.hole}</b><span>Par ${h.par}</span><span>${R.show(tee.yards[h.hole - 1] / 1.09361)}</span></button>`)}</div></${Sheet}>`}
    ${open?.is === 'note' && html`<${Sheet} title=${`Your note for hole ${hole}`} onClose=${() => setOpen(null)}><form class="stack" onSubmit=${e => { e.preventDefault(); R.setNote(map.id, hole, new FormData(e.target).get('n')); setOpen(null); redraw(n => n + 1); }}><label for="note">Where to aim, what to avoid, what you learned</label><textarea id="note" name="n" rows="3" maxlength="140" defaultValue=${R.noteOf(map.id, hole)}>${R.noteOf(map.id, hole)}</textarea><p>It shows up here every time you play this hole.</p><button class="main a-big">Save note</button></form></${Sheet}>`}
    ${open?.is === 'plus' && html`<${Plus} onClose=${() => setOpen(null)} onChange=${() => redraw(n => n + 1)}/>`}
    ${open?.is === 'hazards' && html`<${Hazards} list=${R.hazards(map, H, you)} from=${from} onClose=${() => setOpen(null)}/>`}
    ${open?.is === 'setup' && html`<${Setup} Code=${Code} onWhich=${onWhich} onType=${onCard ? () => setOpen({ is: 'type' }) : null} map=${map} api=${api} dayKey=${dayKey} onClose=${() => setOpen(null)} onCode=${k => { setDayKey(k); setOpen({ is: 'join' }); }} posted=${!!view?.posted} live=${!!goLive} busy=${busy} onStart=${begin}/>`}
    ${open?.is === 'type' && html`<${TypeCard} map=${map} tee=${saved.get('ff-tee')} onClose=${() => setOpen({ is: 'setup' })} onSave=${(c, name) => { onCard(c); saved.set('ff-tee', name); setOpen({ is: 'setup' }); say('Saved. Those yards are on your card now.'); }}/>`}
    ${open?.is === 'name' && html`<${Sheet} title="What should your group call you?" onClose=${() => setOpen(null)}><form class="stack" onSubmit=${e => { e.preventDefault(); saved.set('ff-name', new FormData(e.target).get('n').trim().slice(0, 14) || null); setOpen(null); redraw(n => n + 1); }}><label for="nn">First name or nickname</label><input id="nn" name="n" maxlength="14" autocomplete="given-name" required/><p>Only your group sees it, on the card.</p><button class="main a-big">Save</button></form></${Sheet}>`}
    ${open?.is === 'invite' && view?.invite && html`<${Invite} url=${linkTo(view.invite)} onClose=${() => setOpen(null)} onName=${() => redraw(n => n + 1)} say=${say}/>`}
    ${open?.is === 'code' && html`<${Sheet} title="Join your tee time" onClose=${() => setOpen(null)}><${Code} start=${dayKey} onCode=${k => { setDayKey(k); setOpen({ is: 'join' }); }}/></${Sheet}>`}
    ${open?.is === 'join' && html`<${Join} api=${link} dayKey=${dayKey} t=${t} onClose=${() => setOpen(null)} onWrong=${() => setDayKey(null)} onJoined=${() => { setOpen(null); setLook('auto'); setAgain(n => n + 1); say('You are in. Save your score after each hole and the course stays up to date.'); }}/>`}
    ${open?.is === 'pick' && html`<${Sheet} title="Which tee are you on?" onClose=${() => setOpen(null)}><p>This fixes your finish time, and the wait for groups behind you.</p><${HolePicker} size=${map.holes.length} current=${cur} onPick=${h => moveOn(h)}/></${Sheet}>`}
    ${open?.is === 'tell' && html`<${Sheet} title="Tell the course" onClose=${() => setOpen(null)}><p>Only staff see this, with your hole number. For an emergency, call 911 first.</p>${REPORTS.filter(x => x[0] === open.kind).map(([k, label, pic]) => html`<p key=${k} class="tell-it"><${Icon} name=${pic}/><b>${label}</b><span>From hole ${me.hole}</span></p><button class="main a-big" onClick=${async () => { if (await act('report', { kind: k, hole: me.hole }, 'Sent to the course.')) setOpen(null); }}>Send it</button>`)}</${Sheet}>`}
    ${open?.is === 'food' && view?.food && html`<${Food} food=${view.food} onClose=${() => setOpen(null)} send=${async items => { if (await act('order', { items, after: view.food.after }, 'Order sent to the kitchen.')) setOpen(null); }}/>`}
    ${open?.is === 'by' && html`<${By} by=${me.by} t=${t} onClose=${() => setOpen(null)} save=${async m => { if (await act('finishby', { minutes: m }, m === null ? 'Cleared.' : 'Set. Only you see this.')) setOpen(null); }}/>`}
    ${open?.is === 'bag' && html`<${Bag} onClose=${() => { setOpen(null); redraw(n => n + 1); }}/>`}
    ${open?.is === 'stop' && html`<${Sheet} title="Stop here?" onClose=${() => setOpen(null)}><p>Your card is saved with the holes you played${me ? ', and the course stops looking for your group' : ''}.</p><button class="main a-big" onClick=${async () => { if (me && !(await act('stop'))) return; finish(map); setTab('card'); setOpen(null); }}>Stop the round</button><button class="quiet" onClick=${() => setOpen(null)}>Keep playing</button></${Sheet}>`}
    ${open?.is === 'leave' && html`<${Sheet} title=${me ? 'Leave this tee time?' : 'Close this round?'} onClose=${() => setOpen(null)}><p>${me ? 'Your group stays on the course map. You can join again with today’s code.' : r?.done ? 'Your card is under You, in Rounds.' : 'This round is not finished, so it will not be saved.'}</p><button class="main a-big" onClick=${async () => { if (me && !(await act('leave'))) return; put(null); setOpen(null); setLook('auto'); setTab('hole'); if (me) setAgain(n => n + 1); else onHome?.(); }}>${me ? 'Leave' : 'Close it'}</button></${Sheet}>`}
    ${toast}</${Root()}>`;
}

// Wide enough to show the hole and a page side by side, like a tablet.
function useWide(from = 900) { const [w, set] = useState(false); useEffect(() => { if (globalThis.FF_PREVIEW) return; const m = matchMedia(`(min-width:${from}px)`), f = () => set(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []); return w; }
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

// ---------- Before a round ----------
function Before({ tee, map, view, r, t, setOpen, started, over, setLook, setTab, api }) {
  const now = Date.now();
  if (api && view) { // the course is on Fairway Flow, but they have not joined a tee time
    const jams = view.holes.filter(h => h.busy === 2);
    return html`<div class="pagein"><h2>${view.hold ? 'Play is on hold' : view.playing ? (jams.length ? `${jams.length === 1 ? 'One hole is' : `${jams.length} holes are`} backed up` : 'The course is moving well') : 'Nobody is out yet'}</h2><p class="why">${view.playing ? `${view.playing} group${view.playing === 1 ? '' : 's'} playing.${view.nextRound ? ` Tee off around ${t(view.nextTee)} and a round should take about ${duration(Math.round(view.nextRound / 5) * 5)}.` : ''}` : 'Check back once the first groups tee off.'}</p>
      <div class="g-course"><${GolfMap} credit=${false} map=${map} loads=${view.holes} onHole=${h => { setLook(h); setTab('hole'); }} touch=${false}/></div>
      ${jams.length > 0 && html`<ul class="a-ahead">${jams.map(h => html`<li key=${h.hole}><button onClick=${() => { setLook(h.hole); setTab('hole'); }}><b>${h.hole}</b><span>Par ${map.holes[h.hole - 1].par}</span><em class="wait">${Math.max(1, h.wait)} min wait</em></button></li>`)}</ul>`}
      ${r && !over ? html`${view.posted && html`<button class="main a-big" onClick=${() => setOpen({ is: 'code' })}>Join your tee time</button>`}<p class="why">${started && r.began ? `You have been out for ${duration(Math.max(1, Math.round((now - r.began) / 60000)))}. ` : ''}Joining shows your waits and finish time.</p>` : html`<button class="main a-big" onClick=${() => setOpen({ is: 'setup' })}>Start a round</button>`}</div>`;
  }
  return html`<div class="pagein"><h2>Nothing to time yet</h2><p class="why">Start a round and this shows how long each hole takes and when you will finish.</p></div>`;
}

// ---------- Clubhouse ----------
// The installed app has no website around it to go back to.
const site = () => (globalThis.FF_NATIVE || navigator.standalone || globalThis.matchMedia?.('(display-mode: standalone)').matches ? null : globalThis.FF_STATIC?.base || '/');
function Clubhouse({ sky, photo, setPhoto, map, r, view, me, t, act, setOpen, gps, setGps, canLocate, started, over, redraw, seq, put, onHome, memory, say }) {
  const jam = (view?.holes || []).filter(h => h.busy === 2).length, food = view?.food, sent = food?.order?.after === food?.after ? food?.order : null;
  const row = (pic, label, sub, go, extra) => html`<li><button onClick=${go}><${Icon} name=${pic}/><span><b>${label}</b>${sub}</span>${extra || html`<${Icon} name="chevron-right"/>`}</button></li>`;
  return html`<div class="b-page"><header class="b-hero" style=${`background-image:linear-gradient(180deg,#07140e66,#07140e14 45%,#07140ed1),url(${new URL('photos/real/golden.webp', import.meta.url).href})`}><div><h2>Clubhouse</h2><p>${map.name}</p></div>${(sky || view?.playing || me) && html`<dl>${sky && html`<div><dt>${sky.mph >= 2 ? `${sky.side} ${sky.mph} mph` : 'Calm'}</dt><dd>${sky.f}°</dd></div>`}${view?.holes && html`<div><dt>${jam === 1 ? 'busy hole' : 'busy holes'}</dt><dd>${jam || 'No'}</dd></div>`}</dl>`}</header><div class="pagein">
    ${view?.messages?.map(m => html`<div class="note" key=${m.id} role="status"><p><b>From the course</b>${m.text}</p><button onClick=${() => act('seen', { id: m.id })}>Got it</button></div>`)}
    ${me && !over && food && (sent ? html`<div class="ask"><p><b>${sent.state === 'ready' ? 'Your order is ready' : 'Order in'}</b>${sent.items.map(i => `${i.n} ${i.name}`).join(', ')}. ${sent.state === 'ready' ? 'Pay when you pick it up.' : 'The kitchen is timing it for when you get there.'}</p>${sent.state === 'new' && html`<button onClick=${() => setOpen({ is: 'food' })}>Change</button>`}</div>`
      : html`<div class="ask"><p><b>${food.after === 9 ? 'Food at the turn' : 'Food when you finish'}</b>Order now and it will be ready when you get there.</p><button onClick=${() => setOpen({ is: 'food' })}>Order</button></div>`)}
    ${me && !over && html`<section><h3>Tell the course</h3><div class="tiles">${REPORTS.map(([k, label, pic]) => html`<button key=${k} onClick=${() => setOpen({ is: 'tell', kind: k })}><${Icon} name=${pic}/>${label}</button>`)}</div></section>`}
    <ul class="a-more">${me && view.invite && !over && row('user-plus', 'Bring your group in', 'Friends join from their own phones', () => setOpen({ is: 'invite' }))}
      ${r && !started && !me && row('flag', `${r.plan} holes from hole ${r.start}`, 'Change the round', () => setOpen({ is: 'setup' }))}
      ${me && !started && map.holes.length > 9 && row('flag', `Playing ${me.plan} holes`, 'The course plans around this', () => act('plan', { holes: me.plan === 9 ? 18 : 9 }, me.plan === 9 ? 'Set to 18 holes.' : 'Set to 9 holes.'), html`<em>Make it ${me.plan === 9 ? 18 : 9}</em>`)}</ul>
    ${me && view.pings?.length > 0 && html`<div><h3>Earlier today</h3><ul class="pings">${view.pings.slice(0, 8).map(p => html`<li key=${p.id}><time>${t(p.at)}</time><p><b>${p.title}</b>${p.text}</p></li>`)}</ul></div>`}
    <div class="stack">${(me || r) && started && !over && html`<button class="quiet" onClick=${() => setOpen({ is: 'stop' })}>Stop the round early</button>`}${(me || r) && html`<button class="plain a-mid" onClick=${() => setOpen({ is: 'leave' })}>${me ? 'Leave this tee time' : 'Close this round'}</button>`}${!me && !r && onHome && html`<button class="quiet" onClick=${onHome}>Pick another course</button>`}${!memory && site() !== null && html`<a class="plain a-mid" href=${site()}>Back to the website</a>`}</div></div></div>`;
}

// ---------- Sheets ----------
function Hazards({ list, from, onClose }) {
  return html`<${Sheet} title="Bunkers and water" onClose=${onClose}><p>${from}, in ${unit()}. Nearest first.</p>${list.length ? html`<table class="haz"><thead><tr><th>What</th><th>Reach</th><th>Clear</th></tr></thead><tbody>${list.map((h, i) => html`<tr key=${i}><td><i class=${h.k}></i><b>${h.what}</b> ${h.where}</td><td>${R.show(h.reach)}</td><td>${R.show(h.clear)}</td></tr>`)}</tbody></table>` : html`<p><b>Nothing in your way from here.</b></p>`}</${Sheet}>`;
}
function Code({ start, onCode }) {
  const [code, setCode] = useState(start || '');
  return html`<form class="scan" onSubmit=${e => { e.preventDefault(); if (code.trim()) onCode(code.trim().toUpperCase()); }}><label for="code">Have a tee time here today?</label><p>Type the code from the sign at the first tee to see waits and other groups.</p><div class="codebox"><input id="code" value=${code} onInput=${e => setCode(e.target.value)} autocapitalize="characters" autocomplete="off" maxlength="8" placeholder="Today’s code"/><button class="main">Join</button></div></form>`;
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
