// What a golfer sees. It works on its own at any course: yardages, targets, hazards, clubs and a card.
// With `api` it is also joined to the course: waits, finish time, other groups, food and messages. `api` is the live server, or a pretend day.
import { Shared } from './checkin.mjs';
import { WatchLink } from './watch-link.mjs';
import { watchScore } from './watch-score.mjs';
import { coursePack, takeQueued, groundPack } from './watch-pack.mjs';
import { html, useState, useEffect, useRef, useMemo } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { LocHelp } from './loc.mjs';
import { useLive, useToast, useBack, Sheet, HolePicker, clockText, clockAm, ordinal, duration, minutes, toMap, saved, Root } from './ui.mjs';
import { saveCourse, useOnline } from './offline.mjs';
import { InviteFriends } from './friends.mjs';
import { useGroup, GroupSheet, JoinSheet } from './group.mjs';
import { HoleView, GolfMap, hasPhoto, pinAt, yards as yardsBetween, cupOf, lengthOf, inside } from './map.mjs';
import { beside, locate } from '../shared/walk.mjs';
import { qr } from './qr.mjs';
import { Score, Tees, TypeCard, Marker, paintOf, shapeOf } from './card.mjs';
import { Glance } from './game.mjs';
import { Card, Recap } from './pages.mjs';
import { Pace, timing, wants } from './pace.mjs';
import { Hill, Loading, Logo } from './walkers.mjs';
import { You } from './you.mjs';
import { Course } from './course.mjs';
import { Clubhouse, REPORTS } from './clubhouse.mjs';
import { findPhone, dial } from '../shared/phone.mjs';
import { Setup } from './setup.mjs';
import { teeSpots } from '../shared/teebox.mjs';
import { lieAt, around } from '../shared/caddie.mjs';
import { Side } from './side.mjs';
import { Green } from './green.mjs';
import { groundOf, plays, headingOf, heightAt, tiltAt, putt, puttWords } from '../shared/ground.mjs';
import { advise } from '../shared/caddie.mjs';
import { Plus } from './plus.mjs';
import { lettersOf, hue } from './badge.mjs';
import * as R from './round.mjs';

const withReal = () => { const real = new Map(R.learned().map(c => [c.name, c.yards])); return R.bag().filter(c => c.on).map(c => ({ ...c, yards: real.get(c.name) || c.yards })); };
const WHERE = { tee: 'on the tee of', fairway: 'in the fairway on', green: 'near the green on' };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const near5 = m => Math.round(R.show(m) / 5) * 5; // a group is spread out and walking, so an exact number would be a guess
const LOOK = { tee: 'still on the tee', fairway: 'in the landing area', green: 'on or near the green' };
// While a round is on, the first tab is the Clubhouse. There is no other course to look for until it is over.
const CLUB = ['course', 'Clubhouse', 'store'];
export const TABS = [['course', 'Courses', 'map'], ['hole', 'Play', 'flag'], ['card', 'Card', 'clipboard-list'], ['pace', 'Pace', 'clock'], ['you', 'You', 'user']];
const LIES = { green: 'Green', fairway: 'Fairway', rough: 'Rough', sand: 'Sand', water: 'Water', trees: 'Trees', tee: 'Tee box' };
const SOLO = { subscribe: (_, link) => { link(true); return () => {}; }, post: async () => ({}) };
export const Icon = ({ name }) => html`<span class="ic" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
const unit = () => (R.units() === 'metres' ? 'metres' : 'yards');

// `first` is a round to open with, `memory` keeps it out of the golfer's real history, and `preview` shows the app inside a web page.
export function Golfer({ joinCode = null, locateNow = false, api, map: course, dayKey: scanned, startJoin = false, canLocate = true, first = null, memory = false, start = 'hole', onHome, tabs = true, goLive = null, onMove, hello = '', link: linkTo, onCard = null, onWhich = null, quiet = false, outNow = null, shelve = null, scoreModal = true, companion = globalThis.FF_NATIVE?.companion || null, previewTee = null }) {
  const link = api || SOLO, [again, setAgain] = useState(0), [view, linked] = useLive(link, again), [say, toast] = useToast(), [dayKey, setDayKey] = useState(scanned);
  const [r, put, finish] = R.useRound(first && first.course === course.id ? first : null, memory, course);
  // Some courses set a different par from some tees (a par 5 from the forward tees, say). Everything in a round reads its par
  // from the tees this golfer plays, for men or women as they chose, so score to par, net and handicap all count right.
  const map = useMemo(() => R.playMap(course, r?.tee), [course, r?.tee, saved.get('ff-rate')]);
  const [tab, setTab] = useState(start), [open, setOpen] = useState(startJoin && scanned ? { is: 'join' } : null), [look, setLook] = useState('auto'), [busy, setBusy] = useState(false);
  const online = useOnline(), [photo, setPhoto] = useState(true), [target, setTarget] = useState(null), [drag, setDrag] = useState(null), [where, setWhere] = useState(null), [ping, setPing] = useState(null), [rule, setRule] = useState(null), ctl = useRef(null), [, redraw] = useState(0), [big, setBig] = useState(false), [tile, setTile] = useState(null), [side, setSide] = useState(start !== 'hole'), [shooting, setShooting] = useState(false), [putts, setPutts] = useState(null), [fixing, setFixing] = useState(false), [traps, setTraps] = useState(false), [club, setClub] = useState(null), [holed, setHoled] = useState(false), stood = useRef({}), [, tock] = useState(0), [moved, setMoved] = useState(null), [more, setMore] = useState(false), [thanks, setThanks] = useState(!memory && !globalThis.FF_PREVIEW), [sheetH, setSheetH] = useState(150), sheet = useRef(null), [flags, setFlagsRaw] = useState(() => (globalThis.FF_PREVIEW ? {} : readPins(map.id))), [cheer, setCheer] = useState(null), [chip, setChip] = useState(null), [peek, setPeek] = useState(null), [tools, setTools] = useState(false), [rail, setRail] = useState(() => R.read('ff-rail', ['shot', 'green'])), ground = useMemo(() => groundOf(map, { base: import.meta.url }), [map]);
  useEffect(() => { const f = () => redraw(n => n + 1); ground.watch.add(f); ground.course(); if (!api?.air) ground.air(); return () => ground.watch.delete(f); }, [ground]);
  useEffect(() => { if (api?.air) return; const k = setInterval(() => { ground.air(); redraw(n => n + 1); }, 300_000); return () => clearInterval(k); }, [ground, api]);
  useEffect(() => { if (!thanks) return; const timer = setTimeout(() => setThanks(false), 5000); return () => clearTimeout(timer); }, []); // the map credit shows as the course opens, then lives in the Clubhouse
  const me = view?.me || null, t = ms => clockText(ms, view?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone), seq = r ? R.seqOf(r) : map.holes.map(h => h.hole);

  // Where the round is. The course knows best when they have joined, otherwise the phone does.
  // With no signal the course is behind, so what is waiting to be sent wins.
  const unsent = me && !memory && r?.course === map.id ? R.read(`ff-outbox-${map.id}`, []).at(-1) : null, late = unsent && !me.finished ? (unsent.stop ? 19 : unsent.hole) : null;
  const started = late ? true : me ? me.started && !!me.lastHole : !!r?.began, over = late === 19 || (me ? !!me.finished : !!r?.done), cur = late && late !== 19 ? late : me ? me.lastHole || me.start : r ? r.hole : 1;
  const next = late ? (late === 19 ? null : seq[seq.indexOf(late) + 1] || 19) : me ? me.next : r ? (r.began ? seq[seq.indexOf(r.hole) + 1] || 19 : r.start) : null, hole = look === 'auto' ? (over ? seq[0] : cur) : look, H = map.holes[hole - 1], playing = !!(me || r) && !over;
  const out = !!me || playing, phone = usePhone(map, memory);
  const act = async (action, body, done) => { setBusy(true); try { await link.post(action, body); if (done) say(done); return true; } catch (e) { say(e.message, true); return false; } finally { setBusy(false); } };
  const keep = useOutbox(api, map.id, text => say(text, true));
  useEffect(() => { if (hello) say(hello, !/^You are in/.test(hello)); if (/^You are in/.test(hello) && !saved.get('ff-name')) setOpen({ is: 'name' }); }, [hello]);
  useEffect(() => { if (memory) return; const f = () => say('This phone is full, so that did not save. Free up some space and score it again.', true); addEventListener('ff-full', f); return () => removeEventListener('ff-full', f); }, []);
  useBack(!memory && !!(open || big), () => { setBig(false); setOpen(null); });
  // Friends in the group see each other's scores, so send this phone's whenever they change.
  // Friends scored on this phone ("extras") go too, with each golfer's handicap when it is known, so the group result can show net.
  const scoresOf = i => Object.fromEntries(Object.entries(r.scores).filter(([, x]) => x.strokes?.[i]).map(([h, x]) => [h, x.strokes[i]])), hiOf = i => { const v = r.net ? r.hcps?.[i] : null; /* typed handicaps only count with 'Use handicaps' on; blank ones read as 0 */ if (v !== '' && v != null && Number.isFinite(+v)) return +v; if (i) return null; const own = R.myIndex(R.pastRounds())?.value; return own != null && Number.isFinite(+own) ? +own : null; };
  const mine = me && view.invite && r?.course === map.id ? JSON.stringify({ scores: scoresOf(0), hi: hiOf(0), extras: r.players.slice(1).map((name, i) => ({ name, scores: scoresOf(i + 1), hi: hiOf(i + 1) })) }) : null, myName = saved.get('ff-name') || '';
  // Keep the group's standings with the round, so the recap and You can show them after the day's cards are cleared.
  const group = me && view?.cards?.some(c => !c.mine) && r?.course === map.id ? JSON.stringify(R.groupOf(map, r, view.cards)) : null;
  useEffect(() => { if (group && group !== JSON.stringify(r?.group || null)) put(o => (o && o.id === r.id ? { ...o, group: JSON.parse(group) } : o)); }, [group]);
  useEffect(() => { if (mine === null) return; let tries = 0, timer; const go = () => link.post('card', { name: myName || 'Golfer', ...JSON.parse(mine) }).catch(e => { if (e.offline || tries++ < 5) timer = setTimeout(go, 15_000); }); go(); return () => clearTimeout(timer); }, [mine, myName, me?.id]);
  const begin = async (o, share) => { if (!memory) await shelve?.(); const round = { ...R.newRound(map, o), ...(share ? {} : { began: Date.now(), marks: { [o.start || 1]: Date.now() } }) }; saved.set('ff-strict', o.type === 'tournament' ? 'yes' : null); if (share) { setBusy(true); try { const on = await goLive({ size: share, start: o.start, holes: o.plan, badge: saved.get('ff-badge') === 'no' ? null : { t: lettersOf(), hue: hue() }, ...(o.pick || {}) }); if (on.near) { setOpen({ is: 'near', near: on.near, o, share, where: on.where }); return; } if (on.moved) { onMove(on.moved, { ...round, course: on.moved.id }); return; } setAgain(n => n + 1); say(on.seen === false ? 'Your round is live. Other golfers see your group once your phone finds you on the course.' : 'Your round is live. Invite your group from the Card tab.'); } catch (e) { say(`${e.message} You can still play on your own.`, true); } finally { setBusy(false); } } put(round); setLook('auto'); setTab('hole'); setOpen(null); };

  // The same round from the top. Their shots go too, or a test round would change how far the app thinks they hit it.
  // The golfer's own pins for today stay on this phone until tomorrow, and go to the course as a report when they are joined.
  const setFlags = f => setFlagsRaw(x => { const n = typeof f === 'function' ? f(x) : f; if (!globalThis.FF_PREVIEW) savePins(map.id, n); return n; });
  const movePin = (h, at) => { setFlags(x => ({ ...x, [h]: at })); if (api && me && at) api.post('pin', { hole: h, at }).catch(() => {}); };
  const startOver = () => { const now = Date.now(); R.forgetShots(r); stood.current = {}; saved.set('ff-fed', null); setFlags({}); setMoved(null); put(x => ({ ...x, id: now, scores: {}, shots: {}, done: null, ...(me ? {} : { hole: x.start, began: now, marks: { [x.start]: now } }) })); setLook('auto'); setTab('hole'); setSide(false); setOpen(null); say(me ? 'Your card is clear.' : 'Fresh card. Good luck.'); };

  // When they join a tee time, start a card to go with it.
  useEffect(() => { if (me && (!r || r.course !== map.id || (r.done && !me.finished && late !== 19))) (async () => { if (!memory) await shelve?.(); })().then(() => put(R.newRound(map, { plan: me.plan, start: me.start, players: ['You'] }))); }, [me?.id]);
  useEffect(() => { if (open?.is === 'join' && me) setOpen(null); }, [!!me]);
  useEffect(() => { setPeek(null); setTarget(null); setDrag(null); setMore(false); setRule(x => x && []); setPutts(null); setClub(null); setHoled(false); setTraps(false); }, [hole]);
  // The clock on the Pace tile keeps up by itself.
  useEffect(() => { if (!playing || memory) return; const x = setInterval(() => tock(n => n + 1), 20_000); return () => clearInterval(x); }, [playing, memory]);
  // The shape of this green and the next, ready before anyone asks.
  useEffect(() => { const timer = setTimeout(() => { for (const h of [H, map.holes[hole]]) if (h) ground.green(h.hole, cupOf(h)); }, 900); return () => clearTimeout(timer); }, [hole, ground]);
  // A pretend day knows where this group is standing, like location would.
  useEffect(() => { if (!api?.where) return; const tick = () => setWhere(api.where()); tick(); const timer = setInterval(tick, 250); return () => clearInterval(timer); }, [api]);
  // In the store app, a checked-in phone gives the course its push address, so alerts reach a locked phone. Then the server sends them, not this page.
  const pushed = useRef(false); useEffect(() => { if (!me || memory || !globalThis.FF_NATIVE?.pushToken) return; const send = () => globalThis.FF_NATIVE.pushToken().then(token => token && link.post('push', { token, platform: 'ios', off: R.read('ff-alerts-off', []) })).then(ok => { if (ok) pushed.current = true; }, () => {}); send(); addEventListener('ff-alerts', send); return () => removeEventListener('ff-alerts', send); }, [me?.id]);
  const rang = useRef(null); useEffect(() => { const list = me && view.pings; if (!list) return; const seen = rang.current; rang.current = new Set(list.map(p => p.id)); const fresh = seen && list.find(p => !seen.has(p.id)); if (fresh && wants(fresh.kind) && (!quiet || /^course-(weather|note)-/.test(fresh.kind))) { setPing(fresh); if (!pushed.current) tellPhone(fresh); } }, [me?.id, view?.pings?.[0]?.id]);
  // Playing alone, the phone's own clock can say when a round is slipping. Once, then not again unless it gets a lot worse.
  const pace = useRef(null), told = useRef(0); useEffect(() => { if (memory || me || !playing) return; const x = setInterval(() => { const c = pace.current; if (!c || c.at < 2 || c.behind < told.current + 10 || !wants('over')) return; told.current = c.behind; const p = { id: `over-${c.hole}`, kind: 'over', title: `About ${c.behind} minutes behind`, text: `You should finish around ${t(c.finish)} at this speed.` }; setPing(p); tellPhone(p); }, 30_000); return () => clearInterval(x); }, [memory, !!me, playing]);
  // Around hole 8 is the time to think about food at the turn. A course on Fairway Flow sends this itself. Anywhere else the phone does it, if there is a number to ring.
  useEffect(() => { if (memory || !started || over || !phone || view?.food || view?.phones?.kitchen || seq.length < 18 || seq.indexOf(cur) !== 7 || !wants('food') || saved.get('ff-fed') === String(r?.id)) return; saved.set('ff-fed', String(r?.id)); const p = { id: `food-${r?.id}`, kind: 'food', title: 'Hungry at the turn?', text: 'Tap to call ahead, so it’s ready after 9.' }; setPing(p); tellPhone(p); }, [cur, started, over, phone, memory]);
  useEffect(() => { if (!ping) return; const timer = setTimeout(() => setPing(null), 9000); return () => clearTimeout(timer); }, [ping]);

  // In a pretend day the group plays on by itself, so its card fills in too.
  useEffect(() => { if (!memory || !api?.scoreFor || !me || !r) return; const upTo = me.finished ? seq.length : seq.indexOf(me.lastHole), missing = seq.slice(0, Math.max(0, upTo)).filter(h => !r.scores[h]); if (missing.length) put(x => ({ ...x, players: x.players.length > 1 ? x.players : api.names?.() || x.players, scores: { ...x.scores, ...Object.fromEntries(missing.map(h => [h, api.scoreFor(h, map.holes[h - 1].par)])) } })); }, [me?.lastHole, me?.finished, r?.id]);

  // Moving on: one tap saves the score and checks the group in at the next tee.
  const moveOn = async (to, by) => {
    const now = Date.now(); put(x => x && ({ ...x, began: x.began || now, hole: to === 19 ? x.hole : to, marks: { ...x.marks, [to]: now } }));
    if (me) { setBusy(true); try { await link.post('check', { hole: to, by }); } catch (e) { if (e.offline) { keep({ hole: to, by, at: now }); say(to === 19 ? 'No signal. Your round is saved and will send by itself.' : `No signal. You are on hole ${to}, and the course will hear when it is back.`); } else say(e.message, true); } finally { setBusy(false); } }
    if (to === 19) { finish(map); setTab('card'); }
    setLook('auto'); setOpen(null);
  };
  const teeOff = () => moveOn(me ? me.start : r.start);
  const after = h => seq[seq.indexOf(h) + 1] || 19, ahead = h => seq.indexOf(h) >= seq.indexOf(cur);
  // A score belongs to the hole on the screen. Scoring the hole they are on, or one further along, is what moves the round on. Nothing else does.
  const saveScore = (h, s, go, at = Date.now()) => { put(x => ({ ...(x || R.newRound(map)), scores: { ...(x?.scores || {}), [h]: { ...s, at } } })); /* when it changed, so the watch and phone agree on the newest edit */ if (!memory && r) { if (feet && (r.shots?.[h] || []).length && !saved.get('ff-home-ft')) saved.set('ff-home-ft', String(feet)); /* real distances carry the altitude they were hit at */ R.keepShots(map, r, h); } setShooting(false); setMoved(null); const par = map.holes[h - 1].par; if (go && s.strokes[0]) globalThis.FF_NATIVE?.buzz?.(s.strokes[0] < par ? 'win' : 'tap');
      if (go && s.strokes[0] < par && !matchMedia('(prefers-reduced-motion: reduce)').matches) { setCheer({ n: s.strokes[0], par, h, first: !Object.entries(r?.scores || {}).some(([k, x]) => +k !== h && x.strokes?.[0] < map.holes[k - 1].par) }); setTimeout(() => setCheer(null), s.strokes[0] === 1 || s.strokes[0] <= par - 2 ? 3200 : 2400); } else if (go && s.strokes[0]) { setChip({ n: s.strokes[0], par, h, at: Date.now() }); setTimeout(() => setChip(c => (c && Date.now() - c.at >= 1500 ? null : c)), 1600); } if (go) return moveOn(after(h)); setOpen(null); if (h !== cur) setLook('auto'); }; // a hole filled in late: save it, then back to where they are
  const scoreIt = (h, pre) => { if (!r && !me) return setOpen({ is: 'setup' }); setOpen({ is: 'score', hole: h, go: playing && h === cur, jump: playing && started && h !== cur && ahead(h), pre }); };
  const [gps, setGps, findAgain, hushGps] = useGps({ map, holes: next && next !== 19 ? [next] : [] /* only ever the next hole in order */, cur: started ? cur : null, api, joined: !!me, on: playing || saved.get('ff-location') === 'on', round: playing, say, onTee: h => { if (h === cur && started) return; if (!started) return me ? moveOn(h, 'gps') : undefined; setMoved(h); tellPhone({ id: `moved-${h}`, title: `Are you on hole ${h} now?`, text: r?.scores[cur] ? 'Tap to move to it.' : `Hole ${cur} has no score yet.` }); } });
  // Playing together at any course: the group's live card, and joining from a friend's link.
  const together = useGroup({ map, r, say }), [joining, setJoining] = useState(joinCode);
  useEffect(() => { if (me || !r || !together.cards?.some(c => !c.mine)) return; const g = R.groupOf(map, r, together.cards); if (JSON.stringify(g) !== JSON.stringify(r.group || null)) put(o => (o && o.id === r.id ? { ...o, group: g } : o)); }, [JSON.stringify(together.cards)]);
  useEffect(() => { if (locateNow && canLocate && !memory && !gps.on && saved.get('ff-location') !== 'no') setGps(true); }, [locateNow]);

  const tee = (memory ? [...map.tees].sort((a, b) => b.yards[0] - a.yards[0])[0] : map.tees.find(x => x.name === r?.tee)) || map.tees[Math.floor((map.tees.length - 1) / 2)]; // the pretend group plays the back tees
  const onHoleNow = where && where.hole === hole ? where : null, [fixed, setFixed] = useState(() => R.read(`ff-tees-${map.id}`, {})), spots = useMemo(() => teeSpots(map, hole, fixed), [map, map.tees, hole, fixed]), teeSpot = (spots.find(x => x.name === tee.name) || spots[0]).at;
  const live = gps.point && !gps.far ? gps.point : onHoleNow?.at || null, you = live || drag || teeSpot, pin = pinFor(hole, H, flags, view), flag = pinAt(H, pin);
  // The watch works on its own from this: the course, today's pins, the tees and the trouble on each hole.
  const pinKey = JSON.stringify([flags, view?.pins, view?.pinsCrowd, view?.today]);
  const watchPack = useMemo(() => companion && !memory ? coursePack(map, { tee, units: unit(), phone, teeSpots: h => teeSpots(map, h, fixed), cup: h => pinAt(map.holes[h - 1], pinFor(h, map.holes[h - 1], flags, view)), pinFrom: h => pinFor(h, map.holes[h - 1], flags, view)?.src, hazards: (h, from) => R.hazards(map, map.holes[h - 1], from), rate: R.rateOf }) : null, [companion, map, tee.name, phone, fixed, pinKey]);
  // Each green's slope goes to the watch once a course, so it reads putts the same way this phone does.
  useEffect(() => {
    if (!companion?.ground || memory || !map.ground) return; let on = true;
    Promise.all(map.holes.map(h => { const c = ground.green(h.hole, cupOf(h)); return c?.ready ? c.ready.then(v => v?.smooth || null, () => null) : Promise.resolve(c?.value?.smooth || null); }))
      .then(gs => { const p = on && groundPack(map.id, gs); if (p) companion.ground(p); });
    return () => { on = false; };
  }, [companion, map.id]);
  // What was entered on the watch while this phone was asleep: newest edit of each hole wins.
  const fresh = useRef(null); fresh.current = { r, playing, started, over, cur, moveOn, put };
  useEffect(() => {
    if (!companion?.pending || memory) return;
    let on = true;
    const take = async () => {
      const items = await companion.pending().catch(() => []), f = fresh.current; if (!on || !f.r || !items.length) return;
      const startOf = h => { const sp = teeSpots(map, h, fixed); return (sp.find(x => x.name === tee.name) || sp[0])?.at || map.holes[h - 1]?.path?.[0]; };
      const got = takeQueued(f.r, map, items, { startOf, addBall: R.addBall });
      if (Object.keys(got.scores).length || Object.keys(got.shots).length) f.put(x => x && String(x.id) === String(f.r.id) ? { ...x, scores: { ...(x.scores || {}), ...got.scores }, shots: { ...(x.shots || {}), ...got.shots } } : x);
      if (got.hole && f.playing && f.started && !f.over && got.hole !== f.cur) f.moveOn(got.hole, 'watch');
      if (got.done.length) companion.ack(got.done).catch(() => {});
    };
    take(); const stop = companion.queued?.(take);
    return () => { on = false; stop?.(); };
  }, [companion, map.id, r?.id]);
  // Hills, wind and cold change how far a shot plays. Off for tournaments, where the rules do not allow it.
  const strict = saved.get('ff-strict') === 'yes', hills = strict ? null : ground.course().value, air = strict ? null : api?.air ? api.air() || null : ground.air().value, feet = hills ? Math.round(heightAt(hills, map.holes[0].path[0]) * 3.28084) : 0, higher = feet - (+saved.get('ff-home-ft') || 0), like = hills ? (a, b) => plays(dist(a, b), heightAt(hills, b) - heightAt(hills, a), air, headingOf(a, b), higher) : null;
  const aimAt = target || R.aim(H, you, undefined, like), to = R.toGreen(H, you), from = live ? 'From you' : drag ? 'From the dot' : `${tee.name} tee`;
  // Inside about 110 yards the green's slope matters: arrows on the green, and on it the read for the putt.
  const closeIn = !strict && dist(you, flag) * 1.09361 <= 150, [gg, setGg] = useState(undefined);
  useEffect(() => { setGg(undefined); if (!closeIn) return; const c = ground.green(hole, cupOf(H)); let on = true; const take = v => on && setGg(v === undefined ? undefined : v?.smooth || null); take(c.value); c.ready?.then(take, () => on && setGg(null)); return () => { on = false; }; }, [hole, closeIn]);
  // From 150 yards in, the green on the map wears its slope: colours from flat to steep, and chevrons pointing downhill.
  const slopes = useMemo(() => { if (!closeIn || !gg || !H.green) return null; const xs = H.green.map(p => p[0]), ys = H.green.map(p => p[1]), arrows = [], heat = [], step = 0.8;
    for (let x = Math.min(...xs) - 1; x <= Math.max(...xs) + 1; x += step) for (let y = Math.min(...ys) - 1; y <= Math.max(...ys) + 1; y += step) { const t = tiltAt(gg, [x, y]); heat.push({ p: [x, y], m: Math.hypot(t[0], t[1]) }); }
    for (let x = Math.min(...xs) + 2; x <= Math.max(...xs); x += 5) for (let y = Math.min(...ys) + 2; y <= Math.max(...ys); y += 5) { if (!inside(H.green, [x, y])) continue; const t = tiltAt(gg, [x, y]), m = Math.hypot(t[0], t[1]); if (m >= 0.01) arrows.push({ p: [x, y], d: [-t[0] / m, -t[1] / m], k: Math.min(1, m / 0.04) }); }
    return { heat, arrows, step }; }, [gg, hole, closeIn]);
  // Standing on the green for 10 seconds with a good fix: the hole screen moves onto the green, once per hole. Close it and it stays closed.
  const onSince = useRef({ hole: 0, at: 0, done: false });
  useEffect(() => { const o = onSince.current; if (o.hole !== hole) Object.assign(o, { hole, at: 0, done: false }); if (!(playing && live && to.on && gps.accuracy <= 10)) { o.at = 0; return; } if (!o.at) o.at = Date.now(); if (!o.done && !open && Date.now() - o.at > (globalThis.FF_ON_MS ?? 10_000)) { o.done = true; setOpen({ is: 'green' }); } });
  const chipAt = !to.on && dist(you, flag) * 1.09361 <= 30 ? (d => (d > 17 ? [flag[0] + ((you[0] - flag[0]) * 17) / d, flag[1] + ((you[1] - flag[1]) * 17) / d] : you))(dist(you, flag)) : null;
  const read = to.on && gg ? (l => l && { line: l, words: puttWords(l) })(putt(gg, you, flag)) : null;
  useEffect(() => { if (memory && previewTee?.hole === next && next !== 19) setMoved(previewTee.hole); }, [previewTee]);

  // Everyone else on the course. No names or tee times. Groups that share their location are placed closely, the rest roughly.
  const actors = useRef([]); actors.current = [...(me && view.others ? view.others.map(g => { const o = map.holes[g.hole - 1]; const at = beside(o.path, lengthOf(o.path) * g.frac, g.side), out = started && cur === hole && g.hole === hole ? dist(you, at) : 0, front = out > 45 && Math.hypot(you[0] - flag[0], you[1] - flag[1]) > Math.hypot(at[0] - flag[0], at[1] - flag[1]);
    return { id: g.key, hole: g.hole, at, kind: g.ahead ? 'ahead' : 'other', strong: g.ahead, badge: g.badge, fresh: g.fresh, size2: g.size, gap: g.gap, frac: g.frac, tee: g.tee, ...(front ? { size: g.size || 1, sure: g.sure, kind: 'front', label: g.ahead ? 'Group ahead' : 'Another group', note: g.sure ? `About ${near5(out)} ${unit()}` : 'Rough spot', strong: true } : { label: g.ahead ? 'Group ahead' : '' }) }; }) : [])];
  const mates = onHoleNow?.people ? [{ id: 'us', hole, at: onHoleNow.at, people: onHoleNow.people, shots: onHoleNow.shots, kind: 'me' }] : [];
  const [title, text, tone, same] = me ? headline(me, view, t) : [];
  const seenGroup = me && started && view.look?.zone && view.look.hole === hole && view.look.zone !== 'tee', busyChip = !!(me && !over && hole === cur && (!started || /wait|move|good/.test(tone || '')) && !((same || /wait/.test(tone || '')) && seenGroup)), chips = (busyChip ? 1 : 0) + (seenGroup ? 1.2 : 0), risks = useMemo(() => R.hazards(map, H, you), [map, hole, Math.round(you[0] / 3), Math.round(you[1] / 3)]), risk = traps && tile === 'aim';
  useEffect(() => { const h = sheet.current?.offsetHeight; if (h && Math.abs(h - sheetH) > 2) setSheetH(h); });
  const bar = useRef(), [inset, setInset] = useState(0); useEffect(() => { if (bar.current) setInset(Math.max(0, parseFloat(getComputedStyle(bar.current).top) - 10 || 0)); });
  useEffect(() => { if (playing && !memory) { new Image().src = new URL('photos/real/swing.webp', import.meta.url).href; /* for the last page, with or without signal */ saveCourse(map, ground); } }, [playing, map]); // the whole course, for holes with no signal
  const wide = useWide(), roomy = useWide(1280), body = { grid: hills, sky: air, map, r, put, view, me, t, act, setOpen, say, seq, cur, next, started, over, hole, tee, gps, setGps, canLocate, setTab, setLook, redraw, phone, link, api, memory, finish, onHome, linkTo, photo, setPhoto, outNow: outNow || (api?.out ? () => api.out() : null), here: live, like, pinOf: h => { const H = map.holes[h - 1], p = pinFor(h, H, flags, view); return p ? { ...p, xy: pinAt(H, p) } : null; } };
  const past = useMemo(() => (memory ? null : R.history(map.id, hole)), [map.id, hole, r?.done]);
  const caddie = useMemo(() => (tile === 'aim' && !strict && (R.hasPlus() || memory) ? advise({ map, hole, from: you, clubs: withReal(), shots: R.shotsHit(), plays: like ? (a, b) => like(a, b).metres : null }) : null), [tile, hole, Math.round(you[0] / 4), Math.round(you[1] / 4), !!like, strict]);
  if (api && !view && !r) return html`<${Root()} class="golfer"><${Loading}>${linked ? 'Finding the course…' : 'No signal yet. Still trying…'}</${Loading}></${Root()}>`;

  // The ruler: tap any spots on the photo and read the yards between them.
  const ruler = rule && { points: rule, show: y => R.show(y / 1.09361), onAdd: p => setRule(x => [...x, p].slice(0, 8)), onUndo: () => setRule(x => x.slice(0, -1)), onMove: (i, p) => setRule(x => x.map((q, j) => (j === i ? p : q))) };
  const roughly = live && gps.accuracy > 8 ? R.show(gps.accuracy) : null;
  // Shots: tap the photo where the ball stopped, or stand over it and press once. Drag a ball to fix it. The score adds itself up.
  const balls = R.shotsOf(r, hole), setBalls = f => put(x => ({ ...(x || R.newRound(map)), shots: { ...(x?.shots || {}), [hole]: f(R.shotsOf(x, hole)) } })), canTrack = !!r || !!me, near = useMemo(() => (shooting ? around(map, H) : null), [shooting, map, hole]);
  const trail = balls.length ? balls.map(q => ({ from: q.at, to: q.to })) : null, tallied = shooting || balls.length ? R.tally(map, hole, balls, putts) : null;
  // The first shot starts where they really stood on the tee, if the phone saw it. After that, each one starts at the ball before.
  // The closest they came to their own markers is where they hit from. Walking past the forward tees later must not move it.
  if (live && !balls.length) stood.current[hole] = R.teedFrom(stood.current[hole], live, teeSpot);
  const teedAt = stood.current[hole] || teeSpot, lastBall = balls.at(-1)?.to || teedAt, gone = live ? dist(lastBall, live) : 0, guess = club || (gone * 1.09361 > 20 ? R.addBall(balls, teedAt, live, flag).at(-1).club : null);
  const markBall = p => { const l = R.addBall(R.shotsOf(r, hole), teedAt, p, balls.length ? flag : R.aim(H, teedAt) || flag), q = l.at(-1); if (club) q.club = club; setBalls(() => l); setClub(null); say(`Shot ${l.length}${q.club ? `, ${q.club}` : ''}, ${R.show(dist(q.at, q.to))} ${unit()}.`); };
  const track = shooting && { from: teedAt, balls, now: live && gone > 8 && !holed ? live : null, onAdd: p => { if (!holed) markBall(p); }, onMove: (i, p) => setBalls(l => R.moveBall(l, i, p)), onUndo: () => setBalls(l => l.slice(0, -1)) };
  const openShots = () => { if (!canTrack) return setOpen({ is: 'setup' }); setTile(null); setRule(null); setMore(false); setFixing(false); setHoled(false); setPutts(null); setShooting(!shooting); };
  const long = rule ? rule.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - rule[i][0], p[1] - rule[i][1]), 0) : 0;
  const go = (text, on, off) => html`<button class="main" disabled=${off} onClick=${on}>${text}</button>`;
  const scored = r?.scores[hole]?.strokes?.[0], mainButton = over ? go('See your card', () => { setTab('card'); setSide(true); }) : !playing ? go('Start a round', () => setOpen({ is: 'setup' })) : me?.status === 'unseen' ? go('Which hole are you on?', () => setOpen({ is: 'pick' })) : !started ? go('We are teeing off', teeOff, busy) : go(scored ? html`<b>${scored}</b>${R.nameOf(scored, H.par)}` : `Score hole ${hole}`, () => scoreIt(hole, tallied?.strokes && putts !== null ? tallied : null), busy);

  // The hole is the page. Its number and yards are printed at the top, and four quiet tiles at the bottom answer the four things people ask on a tee. Each opens on its own.
  const far = p => R.show(Math.hypot(p[0] - you[0], p[1] - you[1])), low = sheetH + (wide ? 16 : 0), tool = f => () => { setMore(false); f(); }, turn = k => { setMore(false); setRule(null); setShooting(false); setTile(tile === k ? null : k); };
  const aheadWay = beside(H.path, 30), wayOf = at => { const d = dist(aheadWay, at) || 1; return [(aheadWay[0] - at[0]) / d, (aheadWay[1] - at[1]) / d]; }, teeMarks = (fixing ? spots : live ? spots.filter(x => x.name === tee.name).slice(0, 1) : []).map(x => ({ ...x, way: wayOf(x.at), paint: paintOf(map.tees.find(t => t.name === x.name))?.[0] || '#dfe6da', on: x.name === tee.name })), toPin = like?.(you, flag), hill = hills ? Math.round((heightAt(hills, flag) - heightAt(hills, you)) * 3.28084) : 0, gust = air && air.mph >= 2 ? air : null, shotAt = aimAt || flag, toShot = like?.(you, shotAt), need = toShot ? toShot.metres * 1.09361 : dist(you, shotAt) * 1.09361;
  const clock = playing && started && (me || r?.began) && cur !== 19 ? timing({ map, r, me, view, seq, now: view?.now || Date.now() }) : null;
  pace.current = clock;
  const front = actors.current.find(a => a.kind === 'front' && a.hole === hole), away = front ? near5(dist(you, front.at)) : null, clubNow = strict ? null : R.clubFor(need), blown = gust ? html`<i class="y-arrow" style=${`transform:rotate(${Math.round(gust.from + 180 - headingOf(H.path[0], cupOf(H)))}deg)`}><${Icon} name="arrow-up"/></i>` : null;
  const note = memory ? '' : R.noteOf(map.id, hole), reasons = shot => shot && [[shot.hill, shot.hill > 0 ? 'uphill' : 'downhill', shot.hill > 0 ? 'trending-up' : 'trending-down'], [shot.wind, shot.wind > 0 ? 'into the wind' : 'wind behind', 'wind'], [shot.thin, shot.thin < 0 ? `thin air, ${feet.toLocaleString('en-US')} ft` : 'heavier air than home', 'arrow-up'], [shot.air, shot.air > 0 ? `${air?.f < 50 ? 'cold' : 'cool'}, ${air?.f}°` : `warm, ${air?.f}°`, 'thermometer']].filter(x => x[0]);
  const why = shot => shot && html`<ul class="y-why">${reasons(shot).map(([n, text, pic]) => html`<li key=${pic}><${Icon} name=${pic}/><b>${n > 0 ? `+${n}` : `−${-n}`}</b>${text}</li>`)}${!reasons(shot).length ? html`<li>Plays its number</li>` : ''}</ul>`;
  const panel = { pin: () => html`<div class="y-open"><dl class="y-big"><div><dt>Front</dt><dd>${to.front ?? '–'}</dd></div><div class="on"><dt>${pin ? 'Pin' : 'Middle'}</dt><dd>${far(flag)}</dd></div><div><dt>Back</dt><dd>${to.back ?? '–'}</dd></div>${toPin && html`<div class="like"><dt>Plays like</dt><dd>${R.show(toPin.metres)}</dd></div>`}</dl>${why(toPin)}
        <${PinNote} pin=${pin} areas=${view?.pinAreas?.[hole]} flag=${flag} onSpot=${at => movePin(hole, at)} onCourse=${() => setFlags(x => { const n = { ...x }; delete n[hole]; return n; })} onMove=${() => setOpen({ is: 'green' })}/>
        <div class="y-acts"><button class="quiet" onClick=${() => setOpen({ is: 'green' })}><${Icon} name="flag"/>See the green</button>${!memory && html`<button class="quiet" onClick=${() => setOpen({ is: 'note' })}><${Icon} name="pencil"/>${note ? 'Edit note' : 'Add a note'}</button>`}</div>${note && html`<p class="y-note">${note}</p>`}${past && html`<p class="y-past">${past.times === 1 ? `Last time: ${past.best}` : `Your average ${past.average.toFixed(1)}, best ${past.best}`}</p>`}</div>`,
    aim: () => html`<div class="y-open"><${Side} map=${map} hole=${hole} grid=${hills} you=${you} target=${aimAt} flag=${flag} onTarget=${setTarget} plays=${like}/>
        <dl class="y-big"><div class="on"><dt>${aimAt ? 'To your target' : 'To the pin'}</dt><dd>${far(shotAt)}</dd></div>${toShot && html`<div class="like"><dt>Plays like</dt><dd>${R.show(toShot.metres)}</dd></div>`}${clubNow && html`<div><dt>Your club</dt><dd class="word">${clubNow}</dd></div>`}</dl>${why(toShot)}
        ${strict ? '' : caddie ? html`<details class="y-caddie"><summary><${Icon} name="target"/>Caddie's pick<em>${caddie.club}</em></summary><p><b>${caddie.club}, at ${caddie.aim}</b><span>${caddie.why}${caddie.known || memory ? '' : ' Mark your shots and this learns your real distances.'}</span></p>${dist(caddie.at, shotAt) > 12 && html`<button class="quiet" onClick=${() => { setTarget(caddie.at); say(`Aiming at ${caddie.aim}.`); }}>Aim there</button>`}</details>` : R.hasPlus() || memory ? '' : html`<button class="y-plus" aria-label="Caddie's pick, a Plus feature that picks your club and line from your own shots" onClick=${() => setOpen({ is: 'plus' })}><span><${Icon} name="target"/><b>Caddie's pick</b></span><em>Plus</em></button>`}${risks.length ? html`<button class="y-traps" aria-pressed=${traps} onClick=${() => setTraps(!traps)}><span><b>${risks[0].what} ${risks[0].where}</b>${R.show(risks[0].reach)} to reach it, ${R.show(risks[0].clear)} to clear it</span><em>${traps ? 'Hide' : 'Show all'}</em></button>` : ''}</div>`,
    pace: () => html`<div class="y-open">${!clock ? html`<p class="y-say"><b>${over ? 'Round finished' : me ? title : 'Starts when you tee off'}</b>${over ? '' : me ? text : ''}</p>` : html`<dl class="y-big"><div class="on"><dt>Hole ${clock.hole}</dt><dd>${clock.here}<small>of ${clock.want(clock.hole)} min</small></dd></div><div class="like"><dt>You finish about</dt><dd>${t(clock.finish)}</dd></div></dl><p class="y-say"><b>${clock.behind >= 5 ? `${clock.behind} min behind` : clock.behind <= -5 ? `${-clock.behind} min ahead` : 'On pace'}</b>${clock.wait ? `About ${minutes(clock.wait.wait)} wait on ${clock.wait.hole}` : ''}</p>`}<div class="y-acts"><button class="quiet" onClick=${() => { setTile(null); setTab('pace'); }}><${Icon} name="clock"/>See your whole round</button></div></div>`,
    ahead: () => html`<div class="y-open">${!me ? html`${air ? html`<dl class="y-big"><div class="on"><dt>${gust ? `Wind, ${(air.side || 'N').slice(-2)}` : 'Wind'}</dt><dd>${gust ? html`${blown}${gust.mph}<small>mph</small>` : 'Calm'}</dd></div><div><dt>Air</dt><dd>${air.f}°</dd></div>${toPin && (toPin.wind || toPin.air) ? html`<div class="like"><dt>${(toPin.wind || 0) + (toPin.air || 0) > 0 ? 'Adds' : 'Takes off'}</dt><dd>${Math.abs((toPin.wind || 0) + (toPin.air || 0))}<small>${unit() === 'metres' ? 'm' : 'yds'}</small></dd></div>` : ''}</dl>${air.gust && air.gust > (air.mph || 0) + 4 ? html`<p class="y-when">Gusts to ${air.gust} mph</p>` : ''}${air.at && Date.now() - air.at > 2400e3 ? html`<p class="y-when">From ${t(air.at)}. No signal for a newer one.</p>` : ''}` : html`<p class="y-say"><b>${strict ? 'Wind is off in tournament mode' : 'No wind reading right now'}</b></p>`}` : front || seenGroup ? html`<dl class="y-big"><div class="on"><dt>Group ahead</dt><dd>${away ?? '–'}</dd></div><div><dt>Players</dt><dd>${front?.size || view.ahead?.size || '–'}</dd></div></dl><p class="y-say"><b>They are ${LOOK[view.look?.zone] || 'on this hole'}</b>Their spot can be a few minutes old. Look before you hit.</p>` : html`<p class="y-say"><b>${title}</b>${text}</p>`}<div class="y-acts">${me ? html`<button class="quiet" onClick=${() => { setTile(null); setTab('pace'); }}><${Icon} name="clock"/>See your whole round</button>` : ''}</div></div>` };
  const tiles = [['pin', to.on ? 'On the green' : pin ? 'To pin' : 'To middle', to.on ? null : far(flag), to.on ? 'Read putt' : toPin && Math.abs(R.show(toPin.metres) - far(flag)) >= 3 ? `plays ${R.show(toPin.metres)}` : hill >= 5 ? `${hill} ft up` : hill <= -5 ? `${-hill} ft down` : 'level'], ['aim', 'Aim', far(shotAt), clubNow || (strict ? (R.units() === 'metres' ? 'metres' : 'yards') : need < 60 ? (to.on ? 'putt' : 'short one') : 'lay up')],
    me ? ['ahead', 'Ahead', front || seenGroup ? away ?? '?' : me.waiting >= 2 ? `${me.waiting}` : '–', front || seenGroup ? `${front?.size || view.ahead?.size || ''} players` : me.waiting >= 2 ? 'min wait' : 'not here'] : ['ahead', 'Wind', gust ? html`${blown}${gust.mph}` : air ? 'Calm' : '–', gust ? 'mph' : ''],
  ]; // pace has its own bar below the yards once the round has started
  const placeNote = !gps.on ? '' : gps.far ? (playing ? 'Not at this course. Yards are from the tee.' : '') : gps.weak && gps.point ? `Weak GPS. From your spot at ${t(gps.at)}.` : gps.point && gps.accuracy > 25 ? `Rough GPS, could be off by ${R.show(gps.accuracy)}.` : '';
  // Every tool, once. The Tools sheet lists them all; the golfer pins the ones they want on the side of the hole (aim and the green to start).
  const TOOLS = [
    { id: 'shot', part: 'shot', pic: 'crosshair', name: 'Your shot', short: 'Aim', note: 'Club, hazards, where to aim', go: () => turn('aim'), on: !strict },
    { id: 'green', part: 'shot', pic: 'flag', name: 'The green', short: 'Green', note: 'Slopes, pin and the putt', go: () => setOpen({ is: 'green' }) },
    { id: 'ahead', part: 'shot', pic: me ? 'users' : 'wind', name: me ? 'Group ahead' : 'Wind', short: me ? 'Ahead' : 'Wind', note: me ? 'Where they are and how far' : 'Speed and which way', go: () => turn('ahead') },
    { id: 'measure', part: 'shot', pic: 'ruler', name: 'Measure', short: 'Measure', note: 'Tap spots, or press and hold the map', go: () => { setTile(null); setShooting(false); setRule([]); } },
    { id: 'map', part: 'shot', pic: photo ? 'book-open' : 'image', name: photo ? 'Drawn map' : 'Photo', short: photo ? 'Map' : 'Photo', note: photo ? 'Plain lines, easy in sun' : 'The real course from above', go: () => setPhoto(!photo), on: hasPhoto(map) },
    { id: 'locate', part: 'shot', pic: 'locate-fixed', name: gps.on ? 'Find me again' : 'Use my location', short: 'Locate', note: gps.on ? 'If the yards look off' : 'Yards from where you stand', go: () => { if (gps.on) { findAgain(); say('Finding you again'); } else { setGps(true); askAlerts(); } }, on: canLocate && !memory },
    { id: 'big', part: 'shot', pic: 'eye', name: 'Big numbers', short: 'Big', note: 'Front, middle, back, huge', go: () => setBig(true) },
    { id: 'strict', part: 'shot', pic: 'trophy', name: strict ? 'Leave tournament mode' : 'Tournament mode', short: 'Rules', note: 'Plain yards only', go: () => { saved.set('ff-strict', strict ? null : 'yes'); redraw(n => n + 1); say(strict ? 'Plays-like yards and green slopes are back on.' : 'Tournament mode. Plain yards only, the way the rules want it.'); } },
    { id: 'group', part: 'round', pic: 'user-plus', name: together.grp ? 'Your group' : 'Add your group', short: 'Group', note: together.grp ? `Code ${together.grp.code}` : 'Friends join on their own phones', go: () => setOpen({ is: 'grp' }), on: !!r && !over && !me },
    { id: 'pace', part: 'round', pic: 'clock', name: 'Pace', short: 'Pace', note: 'Where you stand, when you finish', go: () => { setTab('pace'); setSide(true); } },
    { id: 'card', part: 'round', pic: 'clipboard-list', name: 'Card', short: 'Card', note: 'Everyone’s scores', go: () => { setTab('card'); setSide(true); } },
    { id: 'finish', part: 'round', pic: 'flag', name: 'Finish round', short: 'Finish', note: 'Keep the holes you played', go: () => setOpen({ is: 'stop' }), on: started && !over, pin: false },
    { id: 'leave', part: 'round', pic: 'log-out', name: 'Pause and leave', short: 'Leave', note: 'Pick it up again from Home', go: () => setOpen({ is: 'leave' }), on: !!(me || r), pin: false },
    { id: 'again', part: 'round', pic: 'rotate-ccw', name: 'Start over', short: 'Restart', note: 'Clear the card and begin again', go: () => setOpen({ is: 'again' }), on: started && !over && !memory, pin: false },
    { id: 'tees', part: 'round', pic: 'locate-fixed', name: 'Fix the tee boxes', short: 'Tees', note: 'Drag them to where they really are', go: () => { setTile(null); setShooting(false); setRule(null); setFixing(true); }, pin: false },
    { id: 'reset', part: 'round', pic: 'rotate-ccw', name: 'Reset the target', short: 'Reset', note: 'Back to the usual line', go: () => { setTarget(null); setDrag(null); }, on: !!(target || drag), pin: false },
  ];
  const holeScreen = html`<section class="g-hole" aria-label=${`Hole ${hole}`}>
    <${GolfMap} onHold=${shooting || fixing ? null : q => { setPeek(null); setTile(null); setTools(false); setRule([q]); say('Measuring. Tap more spots, or Done.'); }} slopes=${slopes} onTag=${shooting || rule || fixing ? null : (kind, t) => { setTile(null); setTools(false); setPeek({ kind, ...t, num: R.show(t.n / 1.09361) }); }} onPick=${id => { const g = me && view.others?.find(o => o.key === id); if (g) setOpen({ is: 'group', g }); }} map=${map} hole=${hole} photo=${photo} grid=${hills} pin=${pin} you=${you} ghost=${!live} spread=${live ? gps.accuracy || 0 : 0} target=${aimAt} onTarget=${setTarget} onYou=${live ? null : setDrag} from=${live || drag ? Math.floor(locate(H.path, you).frac * 16) / 16 : 0} track=${track} onTeeMove=${fixing ? (name, p) => setFixed(f => { const n = { ...f, [`${name}|${hole}`]: p }; R.write(`ff-tees-${map.id}`, n); return n; }) : null} actors=${() => [...actors.current.filter(g => g.hole === hole), ...mates]} touch=${!tabs ? false : memory ? true : 'wheel'} ctl=${ctl} ruler=${ruler} plays=${like ? (a, b) => like(a, b).metres : null} trail=${rule || shooting ? null : trail} teeMarks=${teeMarks} onTee=${name => { saved.set('ff-tee', name); put(x => x && ({ ...x, tee: name })); setDrag(null); redraw(n => n + 1); say(`${name} tees. ${R.show(map.tees.find(x => x.name === name).yards[hole - 1] / 1.09361)} ${unit()} from here.`); }} onGreen=${() => setOpen({ is: 'green' })} show=${y => R.show(y / 1.09361)} club=${strict ? null : R.clubFor} hazards=${risk ? risks : null} credit=${false} pad=${wide ? { top: 62, bottom: 24, left: 60, right: 60 } : !globalThis.FF_PREVIEW && globalThis.innerHeight <= 520 ? { top: 58, bottom: 14, left: 60, right: Math.min(420, globalThis.innerWidth * 0.56) + 14 } : { top: 62 + inset, bottom: low + (shooting || rule || fixing || tile ? 8 : 60), left: 18, right: 46 }}/>
    <header class="g-bar" ref=${bar}><button aria-label="Hole before" onClick=${() => setLook(hole > 1 ? hole - 1 : map.holes.length)}><${Icon} name="chevron-left"/></button>
      <button class="g-title" aria-label=${`Hole ${hole}, par ${H.par}. Pick another hole`} onClick=${() => setOpen({ is: 'holes' })}><b>${hole}</b><span>Par ${H.par}</span><span class="t-yds" aria-label=${`${R.show(tee.yards[hole - 1] / 1.09361)} ${unit()} from the ${tee.name} tees`}><strong>${R.show(tee.yards[hole - 1] / 1.09361)}</strong>${R.units() === 'metres' ? 'm' : 'yds'}</span>${me && gust ? html`<span class="y-wind" role="img" aria-label=${`Wind ${gust.mph} miles an hour`}>${blown}${gust.mph}<small>mph</small></span>` : ''}</button>
      <button aria-label="Next hole" onClick=${() => setLook(hole < map.holes.length ? hole + 1 : 1)}><${Icon} name="chevron-right"/></button></header>
    <div class="g-rail">${canLocate && !memory && (gps.on ? html`<button class="g-again" aria-label="Find my spot again" onClick=${() => { findAgain(); say('Finding you again'); }}><${Icon} name="locate-fixed"/><small>Locate</small></button>` : html`<button aria-label="Use my location" onClick=${() => { setGps(true); askAlerts(); }}><${Icon} name="locate-fixed"/><small>Locate</small></button>`)}${hasPhoto(map) && html`<button aria-pressed=${!photo} aria-label=${photo ? 'Show the drawn page' : 'Show the photo'} onClick=${() => { setPhoto(!photo); }}><${Icon} name=${photo ? 'book-open' : 'image'}/><small>${photo ? 'Map' : 'Photo'}</small></button>`}<button aria-label="See the green" onClick=${() => { setMore(false); setOpen({ is: 'green' }); }}><${Icon} name="flag"/><small>Green</small></button><button aria-expanded=${more} aria-label="More tools" onClick=${() => setMore(!more)}><${Icon} name=${more ? 'x' : 'ellipsis'}/><small>More</small></button>
      ${more && html`<ul class="g-more"><li><button onClick=${tool(() => setBig(true))}><${Icon} name="eye"/>Big numbers</button></li><li><button onClick=${tool(() => { setTile(null); setShooting(false); setRule([]); })}><${Icon} name="ruler"/>Measure</button></li><li><button onClick=${tool(() => { setTile(null); setShooting(false); setRule(null); setFixing(true); })}><${Icon} name="locate-fixed"/>Fix the tee boxes</button></li>${(target || drag) && html`<li><button onClick=${tool(() => { setTarget(null); setDrag(null); })}><${Icon} name="rotate-ccw"/>Reset the target</button></li>`}${flags[hole] && html`<li><button onClick=${tool(() => setFlags(x => { const n = { ...x }; delete n[hole]; return n; }))}><${Icon} name="flag"/>Put the flag back</button></li>`}<li><button onClick=${tool(() => { saved.set('ff-strict', strict ? null : 'yes'); redraw(n => n + 1); say(strict ? 'Plays-like yards and green slopes are back on.' : 'Tournament mode. Plain yards only, the way the rules want it.'); })}><${Icon} name="trophy"/>${strict ? 'Leave tournament mode' : 'Tournament mode'}</button></li>${wide && html`<li><button onClick=${() => ctl.current.in()}><${Icon} name="plus"/>Zoom in</button></li><li><button onClick=${() => ctl.current.out()}><${Icon} name="minus"/>Zoom out</button></li>`}<li><button onClick=${tool(() => setOpen({ is: 'wrong', hole }))}><${Icon} name="message-square"/>This yardage is wrong</button></li></ul>`}</div>
    <div class="y-sheet" ref=${sheet}>
      ${seenGroup && tile !== 'ahead' ? html`<button class="y-strip seen" role="status" onClick=${() => turn('ahead')}><${Icon} name="eye"/><span><b>Group ${LOOK[view.look.zone]}</b> Always look before you hit</span></button>` : busyChip && !(clock && !tile && !rule && !fixing) /* the slim pace bar already says it */ && html`<button class="y-strip ${tone}" onClick=${() => setTab('pace')}><i></i><span><b>${title}</b></span><${Icon} name="chevron-right"/></button>`}
      ${clock && !seenGroup && !tile && !rule && !fixing && (() => { const late = me?.waiting >= 2 ? ['wait', `Wait about ${me.waiting} min`] : clock.behind >= 5 ? ['move', `${clock.behind} min behind`] : clock.behind <= -5 ? ['good', `${-clock.behind} min ahead`] : ['good', 'On pace']; return html`<button class=${`y-strip y-pace ${late[0]}`} aria-label=${`${late[1]}. Done about ${clockAm(clock.finish, view?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone)}. Open Pace`} onClick=${() => { setTab('pace'); setSide(true); }}><i></i><span class="yp-txt"><strong>${late[1]}</strong><small>Done about ${clockAm(clock.finish, view?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone)}, in ${duration(clock.left)}</small></span><${Icon} name="chevron-right"/></button>`; })()}
      <p class="sr">${from}. ${aimAt ? `${far(aimAt)} ${unit()} to the target, ${R.show(Math.hypot(flag[0] - aimAt[0], flag[1] - aimAt[1]))} from there to the pin.` : `${far(flag)} ${unit()} to the pin.`}</p>
      ${rule ? html`<div class="g-rule" role="status"><p>${rule.length < 2 ? html`<b>${rule.length ? 'Tap the next spot' : 'Tap a spot to start'}</b>` : html`<b>${R.show(long)} ${unit()}</b><span>Tap to add, drag to move</span>`}</p><button class="quiet" disabled=${!rule.length} onClick=${ruler.onUndo}>Undo</button><button class="main" onClick=${() => setRule(null)}>Done</button></div>`
        : fixing ? html`<div class="g-rule" role="status"><p><b>Drag each tee to its box</b><span>It stays on this phone for next time</span></p><button class="quiet" onClick=${() => setFixed(f => { const n = Object.fromEntries(Object.entries(f).filter(([k]) => !k.endsWith(`|${hole}`))); R.write(`ff-tees-${map.id}`, n); return n; })}>Undo</button><button class="main" onClick=${() => setFixing(false)}>Done</button></div>`
        : shooting ? html`<div class="t-sheet"><header><h2>${holed ? 'How many putts?' : `Hole ${hole}, shot ${balls.length + 1}`}</h2>${balls.length > 0 && !holed && html`<button class="word" onClick=${() => setBalls(l => l.slice(0, -1))}><${Icon} name="undo-2"/>Undo</button>`}<button aria-label=${holed ? 'Back to shots' : 'Close shots'} onClick=${() => (holed ? setHoled(false) : setShooting(false))}><${Icon} name="x"/></button></header>
            ${holed ? html`<div class="t-putt" role="group" aria-label="Putts">${[0, 1, 2, 3, 4, 5].map(n => html`<button key=${n} onClick=${() => { setPutts(n); setHoled(false); scoreIt(hole, R.tally(map, hole, balls, n)); }}>${n === 5 ? '5+' : n}</button>`)}</div><p class="t-hint">${balls.length} shot${balls.length === 1 ? '' : 's'} to get there. Pick your putts and the score adds itself up.</p>`
            : html`${live ? html`<div class="t-now"><p><span>${balls.length ? 'From your last ball' : 'From the tee'}</span><b>${live ? R.show(gone) : '–'}</b><small>${live ? unit() : ''}</small></p><label><span class="sr">Club for this shot</span><select value=${club || guess || ''} onChange=${e => setClub(e.target.value || null)}><option value="">${live ? 'Pick a club' : 'Club'}</option>${R.bag().filter(c => c.on).map(c => html`<option key=${c.name} value=${c.name} selected=${c.name === (club || guess)}>${c.name}</option>`)}</select></label></div>` : ''}
            ${live ? html`<button class="t-mark" disabled=${gone < 3} onClick=${() => markBall(live)}><${Icon} name="map-pin"/>My ball is here</button>` : canLocate && !gps.on ? html`<button class="t-mark" onClick=${() => { setGps(true); askAlerts(); }}><${Icon} name="locate-fixed"/>Use my location</button>` : ''}
            <p class="t-hint">${live ? (gone < 3 ? 'Walk to your ball and press this. Or tap the hole where it stopped.' : gps.accuracy > 15 ? `Your phone is sure to about ${R.show(gps.accuracy)} ${unit()}. Drag a ball to fix it.` : 'You can also tap the hole. Drag a ball to fix it.') : gps.on && gps.far ? 'You are not at this course. Tap the hole where your ball stopped.' : gps.on ? 'Finding you. Or tap the hole where your ball stopped.' : 'Or just tap the hole where your ball stopped.'}</p>
            ${balls.length > 0 && html`<ol>${balls.map((q, i) => html`<li key=${i}><b>${i + 1}</b><select aria-label=${`Club for shot ${i + 1}`} value=${q.club || ''} onChange=${e => setBalls(l => l.map((x, j) => (j === i ? { ...x, club: e.target.value || null } : x)))}><option value="">No club</option>${R.bag().filter(c => c.on).map(c => html`<option key=${c.name} value=${c.name} selected=${c.name === q.club}>${c.name}</option>`)}</select><strong>${R.show(dist(q.at, q.to))}</strong><span>${LIES[lieAt(near, q.to, H)]}</span><button aria-label=${`Delete shot ${i + 1}`} onClick=${() => setBalls(l => R.dropBall(l, i))}><${Icon} name="trash-2"/></button></li>`)}</ol><button class="quiet t-green" onClick=${() => setHoled(true)}><${Icon} name="flag"/>I’m on the green, score it</button>`}`}</div>`
        : tile ? html`<div class="y-panel"><nav class="y-switch" aria-label="Shot details">${tiles.map(([k, label]) => html`<button key=${k} aria-current=${tile === k ? 'true' : null} onClick=${() => (k === 'pin' && to.on ? setOpen({ is: 'green' }) : turn(k))}>${{ pin: 'Green', aim: 'Shot', ahead: me ? 'Ahead' : 'Wind', pace: 'Pace' }[k]}</button>`)}<button class="y-shut" aria-label="Close details" onClick=${() => setTile(null)}><${Icon} name="chevron-down"/></button></nav>${panel[tile]()}</div>` : html`<div class="y-fmb" role="group" aria-label="Yards to the green">${to.on ? read ? html`<button class="y-putt" onClick=${() => setOpen({ is: 'green' })} aria-label="Open the green to move your ball"><span class="ft"><b>${R.units() === 'metres' ? (read.line.feet / 3.28084).toFixed(1) : Math.round(read.line.feet)}</b><small>${R.units() === 'metres' ? 'metres' : 'feet'} to the hole</small></span><span class="rd"><i><${Icon} name=${read.line.rise > 0.04 ? 'trending-up' : read.line.rise < -0.04 ? 'trending-down' : 'minus'}/>${read.words.hill}</i>${read.words.brk && html`<i><${Icon} name="route"/>${read.words.brk}</i>`}<i><${Icon} name="crosshair"/>${read.words.line}</i>${read.line.plays && !read.line.steep && Math.abs(read.line.plays - read.line.feet) >= 2 ? html`<small>Hit it like ${Math.round(read.line.plays)} ft</small>` : ''}<small class="mv">Ball in the wrong spot? Tap to move it</small></span></button>` : html`<button class="m on" onClick=${() => setOpen({ is: 'green' })}><span>On the green</span><b class="word">Read the putt</b></button>` : html`<div class="fb"><span>Front</span><b>${to.front ?? '–'}</b></div><button class="m" aria-label=${`${pin ? 'Pin' : 'Middle'}, ${far(flag)} ${unit()}. Peek at the green`} onClick=${() => setPeek({ kind: 'green', from: you, to: flag, num: far(flag), like: toPin ? R.show(toPin.metres) : null, card: true })}><span>${pin ? 'Pin' : 'Middle'}</span><b>${far(flag)}</b>${toPin && Math.abs(R.show(toPin.metres) - far(flag)) >= 3 ? html`<em>plays ${R.show(toPin.metres)}</em>` : hill >= 5 || hill <= -5 ? html`<em>${hill > 0 ? `${hill} ft uphill` : `${-hill} ft downhill`}</em>` : ''}</button><div class="fb"><span>Back</span><b>${to.back ?? '–'}</b></div>`}</div><div class="y-do in">${playing && started ? hole !== cur ? html`<button class="y-shots" onClick=${() => setLook('auto')}><${Icon} name="rotate-ccw"/>Back to hole ${cur}</button>` : html`<button class="y-shots" onClick=${openShots}><${Icon} name="crosshair"/>${balls.length ? `${balls.length} shot${balls.length === 1 ? '' : 's'}` : 'Track shots'}</button>` : html`<i></i>`}${mainButton}</div>`}</div>
    ${placeNote && !tile && !peek && !shooting && !rule && !fixing && html`<p class="g-where" role="status" style=${wide ? undefined : `bottom:${sheetH + 10}px`}><${Icon} name="map-pin"/>${placeNote === 'Not at this course. Yards are from the tee.' ? html`<span><b>Away from the course</b>Yards are from the tee</span>` : placeNote}</p>`}
    ${!shooting && !rule && !fixing && !tile && !peek && html`<button class="g-toolsb" style=${wide ? undefined : `bottom:${sheetH + 10}px`} aria-expanded=${tools} onClick=${() => setTools(true)}><${Icon} name="sliders-horizontal"/>Tools</button>`}
    ${tools && html`<${Sheet} title="Tools" onClose=${() => setTools(false)}><p class="tl-say">Tap the pin on any tool to keep it on the side of the hole.</p><div class="tl-grid">
      ${[['Help with this shot', TOOLS.filter(x => x.part === 'shot')], ['Your round', TOOLS.filter(x => x.part === 'round')]].map(([head, list]) => html`<p class="tl-h">${head}</p>${list.map(x => x.on === false ? null : html`<div class="tl-t" key=${x.id}><button class="tl-go" onClick=${() => { setTools(false); x.go(); }}><${Icon} name=${x.pic}/><b>${x.name}</b><small>${x.note}</small></button>${x.pin !== false && html`<button class="tl-pin" aria-pressed=${rail.includes(x.id)} aria-label=${rail.includes(x.id) ? `Take ${x.name} off the hole` : `Keep ${x.name} on the hole`} onClick=${() => { const n = rail.includes(x.id) ? rail.filter(k => k !== x.id) : [...rail, x.id].slice(-5); setRail(n); R.write('ff-rail', n); }}><${Icon} name="map-pin"/></button>`}</div>`)}`)}
    </div></${Sheet}>`}
    ${!shooting && !rule && !fixing && !tile && !peek && rail.length > 0 && html`<nav class="g-pins" aria-label="Tools on the hole">${rail.map(k => TOOLS.find(x => x.id === k)).filter(x => x && x.on !== false).map(x => html`<button key=${x.id} onClick=${x.go}><${Icon} name=${x.pic}/><small>${x.short}</small></button>`)}</nav>`}
    ${peek?.kind === 'aim' && html`<${AimPeek} peek=${peek} like=${like} air=${air} hills=${hills} onClose=${() => setPeek(null)}/>`}
    ${peek?.kind === 'green' && html`<${GreenPeek} peek=${peek} map=${map} hole=${hole} pin=${pin} flag=${flag} like=${like} air=${air} ground=${strict ? null : ground} photo=${photo} onOpen=${() => { setPeek(null); setOpen({ is: 'green' }); }} onClose=${() => setPeek(null)}/>`}
    ${thanks && html`<small class="g-thanks">${photo && hasPhoto(map) ? 'Photo: USDA, USGS. ' : ''}Map © OpenStreetMap</small>`}</section>`;
  const cardOver = me?.finished && (me.rated ? html`<p class="why">Thanks for telling the course how it went.</p>` : html`<${Rate} act=${act}/>`), mins = me?.finished ? me.elapsed : r?.done && r.began ? Math.round((r.done - r.began) / 60000) : null, share = async () => { const blob = await R.cardPicture(map, r, mins ? duration(mins) : null, { from: document.querySelector('.rc-top') || document.querySelector('.fx-shot'), line: R.roundLine({ id: r.id, course: map.id, name: map.name, holes: R.totals(map, r).holes, strokes: R.totals(map, r).strokes, when: r.done }) }), file = new File([blob], 'fairway-flow-card.png', { type: 'image/png' }); if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], title: 'My round' }).catch(() => {}); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const page = tab === 'hole' ? null : tab, Screen = { course: out ? Clubhouse : Course, card: Card, pace: !me && (!r || (api && view && !(started && !over))) ? Before : Pace, you: You }[page], showPage = page && (!wide || side);
  const visit = k => { setTab(k); setSide(true); }, openTab = k => { const same = k === tab; if (k === 'hole') { if (tab !== 'hole' && playing && started) setLook('auto'); setTab('hole'); setSide(false); return; } if (wide && same && side) { setSide(false); setTab('hole'); return; } setTab(k); setSide(true); };

  // On a computer the book lies open: the list of holes, the hole, and the page you are reading.
  const index = roomy && html`<aside class="y-index" aria-label="Holes"><header><h2>${map.name}</h2><p>${map.region}</p></header><ol>${map.holes.map(h => { const s = r?.scores[h.hole]?.strokes?.[0], d = s ? s - h.par : 0; return html`<li key=${h.hole}><button aria-current=${h.hole === hole ? 'true' : null} onClick=${() => setLook(h.hole)}>${(x => x ? html`<i class=${`hg-sc ${x < h.par ? 'under' : x > h.par ? 'over' : ''}`} aria-label=${`You: ${x}`}>${x}</i>` : '')(r?.scores[h.hole]?.strokes?.[0])}<b>${h.hole}</b><span>Par ${h.par}</span><span>${R.show(tee.yards[h.hole - 1] / 1.09361)}</span><i class=${s ? (d < 0 ? 'under' : d > 0 ? 'over' : '') : 'none'}>${s || ''}</i></button></li>`; })}</ol></aside>`;

  const watchHole = cur && cur <= map.holes.length ? cur : hole, watchH = map.holes[watchHole - 1];
  const watchLive = gps.point && !gps.far ? gps.point : where?.hole === watchHole ? where.at : null;
  const watchYou = companion ? watchLive || (hole === watchHole ? drag : null) || (teeSpots(map, watchHole, fixed).find(x => x.name === tee.name) || { at: watchH.path[0] }).at : you;
  const watchFlag = companion ? pinAt(watchH, pinFor(watchHole, watchH, flags, view)) : flag, watchGreen = companion ? R.toGreen(watchH, watchYou) : to;
  const watchLike = companion ? like?.(watchYou, watchFlag) : null;
  return html`<${Root()} class="golfer ${wide ? 'a-wide' : ''} ${index ? 'a-open' : ''}" data-tab=${tab}>${companion && html`<${WatchLink} companion=${companion} pack=${watchPack} snapshot=${{
      courseId: String(map.id), players: r?.players || ['You'], tee: tee.name, start: r?.start || 1, plan: r?.plan || map.holes.length,
      roundId: String(r?.id || `${map.id}-${me?.id || 'solo'}`), course: map.name, hole: watchHole, par: watchH.par, active: playing && started, finished: over, units: unit(), strict,
      onGreen: watchGreen.on, greenFeet: Math.round(dist(watchYou, watchFlag) * 3.28084), greenMetres: +dist(watchYou, watchFlag).toFixed(1), front: watchGreen.front, middle: R.show(dist(watchYou, watchFlag)), back: watchGreen.back, playsLike: watchLike ? R.show(watchLike.metres) : null, source: watchLive ? 'Phone location' : hole === watchHole && drag ? 'Manual position' : 'Tee estimate', wind: air ? `${Math.round(air.mph)} mph ${air.side || ''}`.trim() : null, waiting: me?.waiting || 0,
      location: { kind: gps.point && !gps.far ? 'gps' : memory && watchLive ? 'simulated' : hole === watchHole && drag ? 'manual' : gps.on && !gps.far ? 'updating' : 'tee', fixAt: gps.point && !gps.far ? gps.at : null, accuracy: gps.accuracy ?? null }, nextHolePrompt: moved === next && next !== 19 ? moved : null, courseConnected: !!me,
      roundTime: view?.now || Date.now(), remaining: clock?.left ?? null,
      finish: clock?.finish || null, finishLow: me?.finish?.[0] || null, finishHigh: me?.finish?.[1] || null, tz: view?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone, timeZoneLabel: view?.tz ? 'Course local time' : 'Phone local time',
      behind: Math.round(clock?.behind || 0), elapsed: me?.elapsed ?? clock?.played ?? 0, scores: r?.scores || {}, shots: R.shotsOf(r, watchHole).length,
      messages: (view?.messages || []).map(m => ({ id: m.id, text: m.text })),
      upcoming: view?.upcoming || [], ahead: view?.look?.zone || null,
    }} command=${action => {
      if (action.roundId && action.roundId !== String(r?.id || `${map.id}-${me?.id || 'solo'}`)) return false;
      if (busy || (action.hole && action.hole !== watchHole)) return false;
      if (action.type === 'score' && playing && started && !over) {
        const score = watchScore(action, r?.scores?.[watchHole], watchH.par); if (!score) return false;
        saveScore(watchHole, score, false);
        const persisted = memory ? null : R.openRound();
        const kept = memory ? score : persisted?.course === map.id && persisted?.id === r?.id ? persisted.scores?.[watchHole] : null;
        return !!kept && ['strokes', 'putts', 'chips', 'fairway', 'green'].every(k => JSON.stringify(kept[k]) === JSON.stringify(score[k]));
      }
      if (action.type === 'dismiss-next') { setMoved(null); return true; }
      if (action.type === 'next' && playing && !over) { if (action.to && (action.to !== moved || action.to !== next)) return false; setMoved(null); moveOn(after(cur)); return true; }
      if (action.type === 'report' && me && playing && started && !over && ['waiting','hand'].includes(action.kind)) return act('report', { kind: action.kind, hole: watchHole }, 'Sent to the course.');
      if (action.type === 'shot') { if (hole !== watchHole || !live || dist(lastBall, live) < 8) return false; markBall(live); return true; }
      if (action.type === 'clubhouse') { setTab('course'); setSide(true); return true; }
      return false;
    }}/>`}${index}
    ${(tab === 'hole' || wide) && holeScreen}
    ${r && (open?.is === 'recap' || (over && r.done && !r.recapSeen && !memory)) && html`<${Recap} map=${map} r=${r} mins=${mins} photo=${photo} onShare=${share} onClose=${() => { const first = !r.recapSeen; setOpen(null); put(x => x && ({ ...x, recapSeen: true })); if (first) setTab('card'); }}/>`}
    ${showPage && html`<section class="g-page" key=${page === 'course' && out ? 'club' : page}><${Screen} ...${body} clock=${clock} ...${page === 'card' && !me && together.cards ? { me: { together: true }, view: { ...(view || {}), cards: together.cards, invite: together.grp.code } } : {}} scoreIt=${scoreIt} fixed=${fixed} actors=${actors} tone=${tone} title=${title} text=${text} mins=${mins} mainButton=${mainButton} share=${share} rate=${cardOver}/></section>`}
    ${tabs && html`<nav class="g-tabs" aria-label="App">${TABS.map(x => (out && x[0] === 'course' ? CLUB : x)).map(([k, label, pic]) => html`<button key=${k} data-k=${k} aria-current=${(showPage ? page : 'hole') === k ? 'page' : null} onClick=${() => openTab(k)}><${Icon} name=${pic}/><span>${label}</span>${k === 'course' && out && (view?.messages?.length || (view?.food?.order?.state === 'ready' && !over)) ? html`<i aria-label="New from the course"></i>` : ''}</button>`)}</nav>`}
    ${moved && started && !over && moved !== cur && html`<div class="g-ask"><p><b>On the ${ordinal(moved)} tee?</b>${r?.scores[cur] ? 'We only move on when you say so.' : `Hole ${cur} has no score yet.`}</p><div><button class="quiet" onClick=${() => setMoved(null)}>Not yet</button>${!r?.scores[cur] && html`<button class="quiet" onClick=${() => { setMoved(null); setLook('auto'); scoreIt(cur); }}>Score ${cur}</button>`}<button class="main" onClick=${() => { const h = moved; setMoved(null); moveOn(h, 'gps'); }}>Go to ${moved}</button></div></div>`}
    ${r && !me && (open?.is === 'grp' || (open?.is === 'invite' && !view?.invite)) && html`<${GroupSheet} map=${map} r=${r} put=${put} say=${say} onClose=${() => setOpen(null)}/>`}
    ${joining && !r?.grp && html`<${JoinSheet} map=${map} code=${joining} onClose=${() => setJoining(null)} onJoin=${o => { setJoining(null); if (r && !r.done && r.course === map.id && Object.keys(r.scores || {}).length) { put(x => x && ({ ...x, tee: o.tee, grp: o.grp })); setTab('hole'); } else begin({ tee: o.tee, start: o.start, plan: o.plan, players: ['You'] }).then(() => put(x => x && ({ ...x, grp: o.grp }))); say(`You’re in. Scores show on everyone’s card.`); }}/>`}
    ${open?.is === 'green' && html`<${Green} key=${hole} map=${map} hole=${hole} ground=${strict ? null : ground} flag=${flag} areas=${view?.pinAreas?.[hole]} ball=${to.on ? you : chipAt} chip=${chipAt ? { pin: far(flag), front: to.front, back: to.back, read: gg ? greenRead(gg, H, you, flag) : null } : null} photo=${photo} onFlag=${p => movePin(hole, p)} onClose=${() => setOpen(null)}/>`}
    ${big && html`<${Glance} hole=${hole} par=${H.par} middle=${R.show(Math.hypot(flag[0] - you[0], flag[1] - you[1]))} front=${to.front} back=${to.back} rough=${roughly} ahead=${(x => x && x.sure && near5(dist(you, x.at)))(actors.current.find(a => a.kind === 'front' && a.hole === hole))} onHole=${d => setLook(((hole - 1 + d + map.holes.length) % map.holes.length) + 1)} onClose=${() => setBig(false)}/>`}
    ${ping && html`<button class="g-ping ${ping.urgent ? 'urgent' : ''}" role="status" onClick=${() => { setPing(null); if (/food|ready|course/.test(ping.kind)) { visit('course'); if (ping.kind === 'food') setOpen({ is: view?.food ? 'food' : 'turn' }); } else if (/^hidden/.test(ping.kind)) { setTab('hole'); setLook('auto'); } else visit('pace'); }}><img src=${new URL('icon-192.png', import.meta.url).href} alt="" width="38" height="38"/><span><b>${ping.title}</b>${ping.text}</span></button>`}
    ${!linked && api ? html`<p class="g-offline" role="status"><${Icon} name="wifi-off"/>No signal. Scores and check-ins are saved.</p>` : !online && !memory && tab === 'hole' && html`<p class="g-offline" role="status"><${Icon} name="wifi-off"/>No signal. Yards and scores still work.</p>`}
    ${gps.blocked && html`<${LocHelp} onAgain=${findAgain} onClose=${hushGps}/>`}
    ${gps.left && !gps.on && html`<div class="g-ask"><p><b>You left the course, so location sharing stopped</b>Your scores are kept. If you are still playing, turn it back on.</p><div><button class="quiet" onClick=${hushGps}>OK</button><button class="main" onClick=${findAgain}>Turn it back on</button></div></div>`}
    ${playing && canLocate && !memory && !gps.on && !gps.asked && saved.get('ff-location') !== 'no' && html`<div class="g-ask"><p><b>See yardages from where you stand?</b>Your phone works out your spot, and can nudge you at the next tee.${me ? ' The course gets your hole and roughly where you are on it, never your name.' : ' It never leaves your phone.'}</p><div><button class="quiet" onClick=${() => { saved.set('ff-location', 'no'); redraw(n => n + 1); }}>Not now</button><button class="main" onClick=${() => { setGps(true); askAlerts(); }}>Turn on</button></div></div>`}
    ${open?.is === 'score' && r && html`<${Score} key=${open.hole} modal=${scoreModal} pre=${open.pre} map=${map} yards=${R.show(tee.yards[open.hole - 1] / 1.09361)} hole=${open.hole} r=${r} last=${after(open.hole) === 19} next=${after(open.hole)} go=${open.go} here=${cur} onJump=${open.jump ? s => saveScore(open.hole, s, true) : null} onClose=${() => setOpen(null)} onSave=${s => saveScore(open.hole, s, open.go)} onSkip=${open.go ? () => moveOn(after(open.hole)) : null} onClear=${!open.go && r.scores[open.hole] ? () => { put(x => { const scores = { ...x.scores }; delete scores[open.hole]; return { ...x, scores }; }); setOpen(null); } : null}/>`}
    ${open?.is === 'holes' && html`<${Sheet} title="Pick a hole to look at" onClose=${() => setOpen(null)}><div class="holegrid">${map.holes.map(h => html`<button key=${h.hole} aria-current=${h.hole === cur && playing ? 'true' : null} onClick=${() => { setLook(h.hole); setTab('hole'); setOpen(null); }}><b>${h.hole}</b><span>Par ${h.par}</span><span>${R.show(tee.yards[h.hole - 1] / 1.09361)}</span></button>`)}</div></${Sheet}>`}
    ${open?.is === 'note' && html`<${Sheet} title=${`Your note for hole ${hole}`} onClose=${() => setOpen(null)}><form class="stack" onSubmit=${e => { e.preventDefault(); R.setNote(map.id, hole, new FormData(e.target).get('n')); setOpen(null); redraw(n => n + 1); }}><label for="note">Where to aim, what to avoid, what you learned</label><textarea id="note" name="n" rows="3" maxlength="140" defaultValue=${R.noteOf(map.id, hole)}>${R.noteOf(map.id, hole)}</textarea><p>It shows up here every time you play this hole.</p><button class="main a-big">Save note</button></form></${Sheet}>`}
    ${open?.is === 'plus' && html`<${Plus} onClose=${() => setOpen(null)} onChange=${() => redraw(n => n + 1)}/>`}
    ${open?.is === 'setup' && html`<${Setup} Code=${Code} onWhich=${onWhich} onType=${onCard ? () => setOpen({ is: 'type' }) : null} map=${map} api=${api} dayKey=${dayKey} onClose=${() => setOpen(null)} onCode=${k => { setDayKey(k); setOpen({ is: 'join' }); }} posted=${!!view?.posted} live=${!!goLive} busy=${busy} onStart=${begin}/>`}
    ${open?.is === 'type' && html`<${TypeCard} map=${map} tee=${saved.get('ff-tee')} onClose=${() => setOpen({ is: 'setup' })} onSave=${(c, name) => { onCard(c); saved.set('ff-tee', name); setOpen({ is: 'setup' }); say('Saved. Those yards are on your card now.'); }}/>`}
    ${open?.is === 'name' && html`<${Sheet} title="What should your group call you?" onClose=${() => setOpen(null)}><form class="stack" onSubmit=${e => { e.preventDefault(); saved.set('ff-name', new FormData(e.target).get('n').trim().slice(0, 14) || null); setOpen(null); redraw(n => n + 1); }}><label for="nn">First name or nickname</label><input id="nn" name="n" maxlength="14" autocomplete="given-name" required/><p>Only your group sees it, on the card.</p><button class="main a-big">Save</button></form></${Sheet}>`}
    ${open?.is === 'invite' && view?.invite && html`<${Invite} url=${linkTo(view.invite)} course=${map.name} onClose=${() => setOpen(null)} onName=${() => redraw(n => n + 1)} say=${say}/>`}
    ${open?.is === 'code' && html`<${Sheet} title="Join your tee time" onClose=${() => setOpen(null)}><${Code} start=${dayKey} onCode=${k => { setDayKey(k); setOpen({ is: 'join' }); }}/></${Sheet}>`}
    ${open?.is === 'group' && html`<${GroupCard} g=${open.g} t=${t} onClose=${() => setOpen(null)}/>`}
    ${open?.is === 'join' && html`<${Join} api=${link} dayKey=${dayKey} t=${t} onClose=${() => setOpen(null)} onWrong=${() => setDayKey(null)} onJoined=${() => { setOpen(null); setLook('auto'); setAgain(n => n + 1); if (canLocate && !memory && !gps.on) setGps(true); say('You are checked in. Sharing stops by itself when you finish or leave the course.'); }}/>`}
    ${open?.is === 'pick' && html`<${Sheet} title="Which tee are you on?" onClose=${() => setOpen(null)}><p>This fixes your finish time, and the wait for groups behind you.</p><${HolePicker} size=${map.holes.length} current=${cur} onPick=${h => moveOn(h)}/></${Sheet}>`}
    ${open?.is === 'tell' && html`<${Sheet} title="Tell the course" onClose=${() => setOpen(null)}><p>Only staff see this, with your hole number. For an emergency, call 911 first.</p>${REPORTS.filter(x => x[0] === open.kind).map(([k, label, pic]) => html`<p key=${k} class="tell-it"><${Icon} name=${pic}/><b>${label}</b><span>From hole ${me.hole}</span></p><button class="main a-big" onClick=${async () => { if (await act('report', { kind: k, hole: me.hole }, 'Sent to the course.')) setOpen(null); }}>Send it</button>`)}</${Sheet}>`}
    ${open?.is === 'turn' && html`<${Turn} view=${view} phone=${phone} memory=${memory} onClose=${() => setOpen(null)} onOrder=${() => setOpen({ is: 'food' })} onOff=${() => { const was = R.read('ff-alerts-off', []); R.write('ff-alerts-off', [...new Set([...was, 'food'])]); setOpen(null); say('Turned off. Turn it back on in Pace, under alerts.'); }}/>`}
    ${open?.is === 'food' && view?.food && html`<${Food} food=${view.food} onClose=${() => setOpen(null)} send=${async items => { if (await act('order', { items, after: view.food.after }, 'Order sent to the kitchen.')) setOpen(null); }}/>`}
    ${open?.is === 'stop' && html`<${Sheet} title="Stop here?" onClose=${() => setOpen(null)}><p>Your card is saved with the holes you played${me ? ', and the course stops looking for your group' : ''}.</p><button class="main a-big" onClick=${async () => { if (me) { try { await link.post('stop'); } catch (e) { if (!e.offline) return say(e.message, true); keep({ stop: true, at: Date.now() }); say('Stopped. The course will hear when your signal is back.'); } } finish(map); setTab('card'); setOpen(null); }}>Stop the round</button><button class="quiet" onClick=${() => setOpen(null)}>Keep playing</button></${Sheet}>`}
    ${open?.is === 'leave' && html`<${Sheet} title=${me ? 'Leave this tee time?' : 'Close this round?'} onClose=${() => setOpen(null)}><p>${me ? 'Your group stays on the course map. You can join again with today’s code.' : r?.done ? 'Your card is under You, in Rounds.' : 'This round is not finished, so it will not be saved.'}</p><button class="main a-big" onClick=${async () => { if (me && !(await act('leave'))) return; put(null); setOpen(null); setLook('auto'); setTab('hole'); if (me) setAgain(n => n + 1); else onHome?.(); }}>${me ? 'Leave' : 'Close it'}</button></${Sheet}>`}
    ${open?.is === 'near' && html`<${Sheet} title="Is this your group?" onClose=${() => setOpen(null)}><p>${open.near.length === 1 ? 'Another phone just started a round right where you are.' : 'Other phones just started rounds right where you are.'} Join them so the course sees one group, not two.</p><div class="stack">${open.near.map(n => html`<button key=${n.id} class="main a-big" onClick=${() => begin({ ...open.o, pick: { with: n.id, where: open.where } }, open.share)}>Join the ${t(n.tee)} group${n.size > 1 ? ` (${n.size} players)` : ''}</button>`)}<button class="quiet" onClick=${() => begin({ ...open.o, pick: { alone: true, where: open.where } }, open.share)}>We are a separate group</button></div></${Sheet}>`}
    ${open?.is === 'again' && html`<${Sheet} title="Start over?" onClose=${() => setOpen(null)}><p>${Object.keys(r?.scores || {}).length ? `This clears the ${Object.keys(r.scores).length === 1 ? 'score' : `${Object.keys(r.scores).length} scores`} on your card and every shot you marked. It cannot be undone.` : 'This clears any shots you marked and restarts the clock.'}</p><p>${me ? `The course keeps your group on hole ${cur}, so waits and finish times stay right.` : `Same course, same tees${r?.players.length > 1 ? ', same players' : ''}. You go back to hole ${r?.start || 1}.`}</p><button class="main a-big" onClick=${startOver}>Clear it and start over</button><button class="quiet" onClick=${() => setOpen(null)}>Keep my round</button></${Sheet}>`}
    ${open?.is === 'wrong' && html`<${Wrong} map=${map} hole=${open.hole} tee=${tee.name} say=${say} onClose=${() => setOpen(null)}/>`}
    ${cheer && html`<div class=${`cheer pass ${markOf(cheer.n, cheer.par)}`} role="status"><i class="mark"><b>${cheer.n}</b></i><strong>${cheer.n === 1 ? 'Hole in one!' : `${R.nameOf(cheer.n, cheer.par)}!`}</strong><span>Hole ${cheer.h}${cheer.first ? ', your first today' : ''}</span><${Hill}/></div>`}
    ${chip && html`<div class=${`score-chip ${markOf(chip.n, chip.par)}`} role="status" key=${chip.at}><i class="mark"><b>${chip.n}</b></i><span><strong>${R.nameOf(chip.n, chip.par)}</strong>Hole ${chip.h}</span></div>`}
    ${toast}</${Root()}>`;
}

// Wide enough to show the hole and a page side by side, like a tablet.
// Tap a yardage on the map: why it plays longer or shorter, line by line. Tap anywhere else to put it away.
const sgn = n => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0'), yd = n => R.show(n / 1.09361);
function windWords(air, from, to) { if (!air) return 'No reading right now'; if (air.mph < 2) return 'Calm'; const into = Math.cos(((air.from - headingOf(from, to)) * Math.PI) / 180); return `${air.mph} mph, ${into > 0.35 ? 'into you' : into < -0.35 ? 'behind you' : 'across'}`; }
function slopeWords(hills, from, to) { const ft = hills ? Math.round((heightAt(hills, to) - heightAt(hills, from)) * 3.28084) : 0; return ft >= 3 ? `Uphill ${ft} ft` : ft <= -3 ? `Downhill ${-ft} ft` : 'Level'; }
function AimPeek({ peek, like, air, hills, onClose }) {
  const born = useRef(Date.now()); // the tap that opened it must not also close it (its click lands on the layer behind)
  const s = like ? like(peek.from, peek.to) : null, [L, T, Rt] = peek.box, w = 236, x = Math.max(8, Math.min((globalThis.innerWidth || 390) - w - 8, (L + Rt) / 2 - w / 2)), heat = s ? (s.air || 0) + (s.thin || 0) : 0;
  useBack(true, onClose);
  return html`<button class="pk-back" aria-label="Close" onClick=${() => Date.now() - born.current > 400 && onClose()}></button><div class="pk-aim" style=${`left:${x}px;top:${T}px;width:${w}px`} role="dialog" aria-label=${`${peek.num}, plays ${peek.like}`}><div class="n">${peek.num}</div><div class="p">plays ${peek.like} <i>▴</i></div>
    <div class="dd"><p><${Icon} name="wind"/><b>Wind</b><span>${windWords(air, peek.from, peek.to)}</span><em>${s ? sgn(yd(s.wind)) : '–'}</em></p><p><${Icon} name=${s && s.hill < 0 ? 'trending-down' : 'trending-up'}/><b>Slope</b><span>${slopeWords(hills, peek.from, peek.to)}</span><em>${s ? sgn(yd(s.hill)) : '–'}</em></p>${heat ? html`<p><${Icon} name="thermometer"/><b>Air</b><span>${air?.f ?? ''}°${s.thin ? ', thin air' : ''}</span><em>${sgn(yd(heat))}</em></p>` : ''}<p class="t"><span>Plays like</span><em>${peek.like}</em></p></div></div>`;
}
// The green's tilt in a few words, the way you come in: which way it falls, and what that means for the next putt.
function greenRead(g, H, from, cup) {
  if (!g || !H.green) return null; let gx = 0, gy = 0, n = 0; const xs = H.green.map(p => p[0]), ys = H.green.map(p => p[1]);
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1.5) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1.5) if (inside(H.green, [x, y])) { const t = tiltAt(g, [x, y]); gx += t[0]; gy += t[1]; n++; }
  if (!n) return null; gx /= n; gy /= n; const d = Math.hypot(cup[0] - from[0], cup[1] - from[1]) || 1, ux = (cup[0] - from[0]) / d, uy = (cup[1] - from[1]) / d, along = gx * ux + gy * uy, across = gx * -uy + gy * ux;
  if (Math.hypot(along, across) < 0.008) return { text: 'Fairly flat', next: 'Putts stay mostly straight.' };
  return Math.abs(along) >= Math.abs(across) ? (along > 0 ? { text: 'Slopes back to front, toward you', next: 'Long leaves a downhill putt.' } : { text: 'Slopes front to back, away from you', next: 'Balls run out after they land.' }) : across > 0 ? { text: 'Slopes right to left', next: 'Putts break to the left.' } : { text: 'Slopes left to right', next: 'Putts break to the right.' };
}
// Tap the yardage to the green: a peek at it in the bottom card's place. Tap the hole or swipe down to put it away.
function GreenPeek({ peek, map, hole, pin, flag, like, air, ground, photo, onOpen, onClose }) {
  const born = useRef(Date.now()); // the tap that opened it must not also close it (its click lands on the layer behind)
  const H = map.holes[hole - 1], to = R.toGreen(H, peek.from), s = like ? like(peek.from, peek.to) : null, [read, setRead] = useState(undefined), y0 = useRef(null);
  useBack(true, onClose);
  useEffect(() => { if (!ground) return setRead(null); const c = ground.green(hole, cupOf(H)); let on = true; const take = v => on && setRead(v === undefined ? undefined : greenRead(v?.smooth, H, peek.from, flag)); take(c.value); c.ready?.then(take, () => on && setRead(null)); return () => { on = false; }; }, [hole]);
  const swipe = { onPointerDown: e => { y0.current = e.clientY; }, onPointerUp: e => { if (y0.current !== null && e.clientY - y0.current > 50) onClose(); y0.current = null; } };
  return html`<button class="pk-back" aria-label="Close" onClick=${() => Date.now() - born.current > 400 && onClose()}></button><section class="pk-green" role="dialog" aria-label=${`Green ${hole}`} ...${swipe}><button class="grab" aria-label="Close" onClick=${onClose}></button>
    <header><b>${peek.num}</b>${peek.like && Math.abs(peek.like - peek.num) >= 3 ? html`<span>plays ${peek.like}</span>` : ''}<small>Green ${hole}</small></header>
    <div class="bd"><div class="mg"><${Green} mini map=${map} hole=${hole} ground=${ground} flag=${flag} photo=${photo}/></div><div class="rt"><div class="fmb"><p><small>Front</small><b>${to.front ?? '–'}</b></p><p class="k"><small>${pin ? 'Pin' : 'Middle'}</small><b>${peek.num}</b></p><p><small>Back</small><b>${to.back ?? '–'}</b></p></div>
      <p class="ln"><${Icon} name="layers"/><span>${read === undefined ? 'Reading the green…' : read ? html`${read.text}. ${read.next}` : ground ? 'No slope data for this green yet.' : 'Slopes are off in tournament mode.'}</span></p>
      ${s && (s.wind || s.hill) ? html`<p class="ln"><${Icon} name="wind"/><span>Wind ${sgn(yd(s.wind))}, slope ${sgn(yd(s.hill))}</span></p>` : ''}</div></div>
    <button class="main" onClick=${onOpen}>Open green view</button></section>`;
}

function useWide(from = 900) { const [w, set] = useState(false); useEffect(() => { if (globalThis.FF_PREVIEW) return; const m = matchMedia(`(min-width:${from}px)`), f = () => set(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []); return w; }
const askAlerts = () => { if (!globalThis.FF_NATIVE && globalThis.Notification?.permission === 'default') Notification.requestPermission().catch(() => {}); };
const tellPhone = p => { if (globalThis.FF_PREVIEW || document.visibilityState === 'visible') return; if (globalThis.FF_NATIVE?.notify) return globalThis.FF_NATIVE.notify(p); if (globalThis.Notification?.permission === 'granted') navigator.serviceWorker?.ready.then(s => s.showNotification(p.title, { body: p.text, tag: p.id, icon: '/icon-192.png' })).catch(() => {}); };

function headline(me, view, t) {
  const a = view.ahead, where = a ? `The group ahead is ${WHERE[a.phase]} hole ${a.hole}.` : 'Nobody is right in front of you.';
  if (view.hold) return ['Play is on hold', `${view.hold.why ? `Reason: ${view.hold.why}. ` : ''}Your time has stopped. The course will tell you when to go again.`, 'wait'];
  if (!me.started) { const late = Math.round(((view.upcoming[0]?.at ?? me.tee) - me.tee) / 60000) + (view.upcoming[0]?.wait || 0); return me.status === 'late' ? [`Your ${t(me.tee)} tee time. Have you teed off?`, 'Tap when you do, so your finish time starts counting.', 'good'] : [`You tee off at ${t(me.tee)}${me.start > 1 ? ` on ${me.start}` : ''}`, late >= 4 ? `The first tee is running about ${minutes(late)} behind.` : 'The first tee is running on time.', late >= 4 ? 'wait' : 'good']; }
  if (me.status === 'unseen') return ['Which hole are you on?', `Your last check-in was hole ${me.lastHole || me.start}. We think you are near hole ${me.hole}.`, 'move'];
  if (me.waiting >= 2) return [`Wait about ${minutes(me.waiting)}`, `${where} This wait does not count against you.`, 'wait'];
  if (view.look?.hole === me.hole && view.look.zone && view.look.zone !== 'tee') return ['Group ahead on this hole', `${where} Wait until they are well out of reach.`, 'wait', true];
  if (me.status === 'slow' || (me.status === 'behind' && me.gapOpen >= 8)) return ['Please move up', `You are about ${minutes(Math.max(1, me.gapOpen))} off the group ahead. Pick up the pace when you can.`, 'move'];
  if (me.status === 'heldup' && a?.near) return ['Held up, not slow', `${minutes(me.waited)} of waiting so far. ${where}`, 'wait'];
  const soon = view.upcoming.find(u => u.wait >= 4);
  if (soon) return [`${soon.wait} min wait on ${soon.hole}`, `Expect about ${minutes(soon.wait)} at that tee. ${where}`, 'wait'];
  return [me.behind >= 4 ? `${me.behind} min behind, no waits ahead` : 'On pace, no waits ahead', me.waited >= 5 ? `${where} You have waited ${minutes(me.waited)} so far today.` : where, 'good'];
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
  return html`<div class="fx"><header class="fx-hero"><div><p><span>Your pace</span></p><${Logo} w=${128}/></div></header><div class="fx-sheet"><h2>The clock starts when you tee off</h2><p class="why">Then this follows you round: when you will finish, how each hole is going, and any waits ahead.</p><button class="main" onClick=${() => setOpen({ is: 'setup' })}>Start a round</button></div></div>`;
}

// ---------- Sheets ----------
// A number to ring. Looked up once for a course, then kept on the phone, because the turn is often where the signal is worst.
function usePhone(map, memory) {
  // The course's own outline comes first: it is the club's listing. Otherwise we look the number up.
  const own = map.info?.phone || null, key = `ff-phone-${map.id}`, had = memory || own ? null : R.read(key, null), [n, set] = useState(own || had?.n || null);
  useEffect(() => { if (own) return set(own); if (memory || !map.origin || map.mine || (had && Date.now() - had.at < 14 * 864e5)) return; let on = true; findPhone(map).then(x => { R.write(key, { n: x || had?.n || null, at: Date.now() }); if (on && x) set(x); }).catch(() => {}); return () => { on = false; }; }, [map.id]);
  return n;
}
// Golfers on the hole see mistakes first. With a server it goes straight to us. On the plain website it opens an email.
function Wrong({ map, hole, tee, say, onClose }) {
  const [what, set] = useState(null), [busy, setBusy] = useState(false), still = globalThis.FF_STATIC, mail = still?.contact || 'hello@playfairwayflow.com', box = useRef(null), server = still && !still.live ? null : globalThis.FF_SERVER || '';
  const send = async () => {
    const extra = box.current.value.trim(), note = `Hole ${hole}, ${tee} tees. ${what}.${extra ? ` ${extra}` : ''}`, course = `${map.name} (${map.id})`;
    if (globalThis.FF_PREVIEW) { onClose(); return say('In the real app this goes to us.'); }
    if (server === null) { location.href = `mailto:${mail}?subject=${encodeURIComponent(`Map fix: ${map.name}, hole ${hole}`)}&body=${encodeURIComponent(`${course}\n${note}`)}`; onClose(); return say(`Your email should open, ready to send. If not, write to ${mail}.`); }
    setBusy(true); const res = await fetch(`${server}/api/contact`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'map', course, note }) }).catch(() => null); setBusy(false); if (!res?.ok) return say('That did not send. Try again when you have signal.', true); onClose(); say('Thanks. We will check it.');
  };
  return html`<${Sheet} title=${`What is wrong on hole ${hole}?`} onClose=${onClose}><div class="wrong" role="group" aria-label="What is wrong">${['The yardage', 'The green or the pin', 'The tee boxes', 'The par', 'The way it is drawn'].map(x => html`<button key=${x} aria-pressed=${what === x} onClick=${() => set(x)}>${x}</button>`)}</div><label for="wr">What should it be? (optional)</label><textarea id="wr" ref=${box} rows="2" maxlength="300"></textarea><button class="main a-big" disabled=${!what || busy} onClick=${send}>Send it</button></${Sheet}>`;
}
function Code({ start, onCode }) {
  const [code, setCode] = useState(start || '');
  return html`<form class="scan" onSubmit=${e => { e.preventDefault(); if (code.trim()) onCode(code.trim().toUpperCase()); }}><label for="code">Have a tee time here today?</label><p>Type the code from the sign at the first tee to see waits and other groups.</p><div class="codebox"><input id="code" value=${code} onInput=${e => setCode(e.target.value)} autocapitalize="characters" autocomplete="off" maxlength="8" placeholder="Today’s code"/><button class="main">Join</button></div></form>`;
}
function Invite({ url, course, onClose, onName, say }) {
  const [name, setName] = useState(saved.get('ff-name') || ''), keep = v => { setName(v); saved.set('ff-name', v.trim() ? v.trim().slice(0, 14) : null); };
  const send = async () => { if (navigator.share) return navigator.share({ title: 'Join my round', text: 'Join our round on Fairway Flow', url }).catch(() => {}); try { await navigator.clipboard.writeText(url); say('Link copied. Send it to your group.'); } catch { say('Copy the link under the code.', true); } };
  return html`<${Sheet} title="Bring your group in" onClose=${onClose}><p>Friends point their camera at this, or open your link. It works today only.</p><div class="qr" role="img" aria-label="Code that opens this round" dangerouslySetInnerHTML=${{ __html: qr(url) }}></div><button class="main a-big" onClick=${send}>Send the link</button><p class="linktext">${url}</p><${InviteFriends} url=${url} course=${course} say=${say}/><label for="nm">Your name on the card</label><input id="nm" maxlength="14" value=${name} placeholder="Golfer" onInput=${e => setName(e.target.value)} onBlur=${e => { keep(e.target.value); onName(); }}/></${Sheet}>`;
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
// A tap on another group: their tee time and where they are, never a name and never a pace verdict. Pace is the course's job.
function GroupCard({ g, t, onClose }) {
  const rows = [['Hole', g.hole], ['Players', g.size || 'Not sure'], ['Spot', g.sure ? (g.fresh ? 'From a phone in the group, just now' : 'From a phone in the group, a few minutes ago') : 'Worked out from their tee time']];
  return html`<${Sheet} title=${g.tee ? `${t(g.tee)} group` : 'A group out today'} onClose=${onClose}><div class="gc">
    ${g.ahead && html`<p class="gc-ahead">This is the group right ahead of you.</p>`}
    <dl>${rows.map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
    ${g.waiting && html`<p class="why">They are waiting on the group ahead of them.</p>`}
    <p class="hint">Names are never shown. If play is slow, the course can see it and will help.</p>
  </div></${Sheet}>`;
}
function Join({ api, dayKey, t, onClose, onJoined, onWrong }) {
  const [list, setList] = useState(null), [error, setError] = useState('');
  // The shop may still be posting them, so keep looking while this is open.
  useEffect(() => { let on = true; const ask = () => api.post('sheet', { key: dayKey }).then(r => { if (on) { setList(r.groups); setError(''); } }, e => { if (!on) return; setError(e.message); if (!e.offline) { setList(null); onWrong(); } }); ask(); const timer = setInterval(ask, 10_000); return () => { on = false; clearInterval(timer); }; }, []);
  return html`<${Sheet} title="Which tee time is yours?" onClose=${onClose}>
    ${error && html`<p class="error" role="alert">${error}${list ? ' Tap your time to try again.' : ''}</p>`}${!list ? (error ? '' : html`<p>Loading tee times…</p>`) : list.length ? html`<p>Tap your tee time to check in. Your phone then asks to share location, so your group shows on the course map. One phone per group is enough.</p><${Shared}/><div class="times">${list.map(g => html`<button key=${g.id} onClick=${() => api.post('join', { key: dayKey, group: g.id }).then(onJoined, e => setError(e.message.replace(/ Try again.*$/, '')))}><b>${t(g.tee)}</b><span>${g.size} player${g.size === 1 ? '' : 's'}${g.start > 1 ? `, hole ${g.start}` : ''}${g.joined ? ', joined' : ''}</span></button>`)}</div>` : html`<p>No tee times are posted yet. This list fills in by itself when the shop adds them.</p>`}</${Sheet}>`;
}

// Check-ins made without signal wait here, with the time they happened, and go out when the signal is back.
function useOutbox(api, course, tell) {
  const key = `ff-outbox-${course}`, list = () => R.read(key, []), sending = useRef(false);
  const flush = async () => {
    if (sending.current || !api) return; sending.current = true;
    try { for (let l = list(); l.length; l = list()) { const c = l[0]; try { if (c.stop) await api.post('stop'); else await api.post('check', { hole: c.hole, by: c.by, ago: Math.round((Date.now() - c.at) / 1000) }); } catch (e) { if (e.offline) return; tell?.(`The course did not take ${c.stop ? 'the end of your round' : `hole ${c.hole === 19 ? 18 : c.hole}`}. ${e.message}`); } const rest = list().slice(1); R.write(key, rest.length ? rest : null); } } finally { sending.current = false; }
  };
  useEffect(() => { flush(); const timer = setInterval(flush, 20_000); addEventListener('online', flush); return () => { clearInterval(timer); removeEventListener('online', flush); }; }, [api]);
  return c => R.write(key, [...list(), c]);
}

// Browsers can only watch location while the page is open. The apps replace this with one that also works in a pocket.
// Today's pin for a hole, and where it came from. Yours first; then the course's from today; then where golfers agree; then an older one from the course, said as old.
const pinDay = () => new Date().toLocaleDateString('en-CA');
const pinKey = id => `ff-pins-${id}-${pinDay()}`;
const readPins = id => { try { return JSON.parse(localStorage.getItem(pinKey(id)) || '{}') || {}; } catch { return {}; } };
const savePins = (id, pins) => { try { localStorage.setItem(pinKey(id), JSON.stringify(pins)); } catch { /* full or private */ } };
// Around the 8th hole: food for the turn. Partner courses take the order; anywhere else it is a phone call.
function Turn({ view, phone, onClose, onOrder, onOff }) {
  const kitchen = view?.phones?.kitchen, shop = view?.phones?.shop || phone, call = (n, who) => html`<a class="main" href=${dial(n)}><${Icon} name="phone"/>Call the ${who}</a>`;
  return html`<${Sheet} title="Making the turn soon" onClose=${onClose}><div class="turn">
    <p>${view?.food ? 'Order now and the kitchen times it to your group.' : kitchen ? 'Call ahead and it can be ready when you get there.' : 'We don’t have the kitchen’s number for this course. The pro shop can put you through.'}</p>
    ${view?.food ? html`<button class="main" onClick=${onOrder}><${Icon} name="utensils"/>Order food</button>` : kitchen ? call(kitchen, 'kitchen') : call(shop, 'pro shop')}
    <button class="quiet" onClick=${onClose}>Not now</button><button class="plain" onClick=${onOff}>Don’t ask again</button></div></${Sheet}>`;
}
function pinFor(h, H, flags, view) {
  const own = flags[h], course = view?.pins?.[h], crowd = view?.pinsCrowd?.[h], fresh = course && (!course.on || !view?.today || course.on === view.today || (course.until && course.on <= view.today && view.today <= course.until)); // a course can set a pin for one day or several
  if (own) return { at: own, src: 'yours', area: (view?.pinAreas?.[h] || []).find(a => Math.hypot(a.at[0] - own[0], a.at[1] - own[1]) < 1)?.n, back: !!(course || crowd) };
  if (course && fresh) { const c = pinAt(H, course), off = crowd && Math.hypot(crowd.at[0] - c[0], crowd.at[1] - c[1]) > 5 ? crowd : null; return { ...course, src: 'course', off }; }
  if (crowd) return { at: crowd.at, src: 'crowd', n: crowd.n };
  if (course) return { ...course, src: 'old' };
  return null;
}
const YD = 1.09361, onDay = d => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
// Says where the pin came from, lets the golfer pick one of the course's numbered spots, and move it themselves.
const PinNote = ({ pin, areas, flag, onSpot, onCourse, onMove }) => {
  const said = !pin ? 'Pin not set today. These numbers are to the middle of the green.' : pin.src === 'yours' ? `You moved the pin${pin.area ? ` to spot ${pin.area}` : ''}.` : pin.src === 'course' ? `Set by the course today${pin.area ? `, spot ${pin.area}` : ''}.` : pin.src === 'crowd' ? `Confirmed by ${pin.n} groups today.` : `Set by the course on ${onDay(pin.on)}. It may have moved since.`;
  const here = areas?.find(a => Math.hypot(a.at[0] - flag[0], a.at[1] - flag[1]) < 1)?.n;
  return html`<div class="y-pin"><p><${Icon} name=${pin?.src === 'crowd' || pin?.src === 'course' ? 'check' : 'flag'}/><span>${said}${pin?.off ? html` <b>${pin.off.n} groups put it about ${Math.round(Math.hypot(pin.off.at[0] - flag[0], pin.off.at[1] - flag[1]) * YD)} yards from there.</b>` : ''}</span></p>
    ${areas?.length ? html`<div class="y-spots" role="group" aria-label="Pin spot"><span>Pin spot</span>${areas.map(a => html`<button key=${a.n} aria-pressed=${here === a.n} onClick=${() => onSpot(a.at)}>${a.n}</button>`)}</div>` : ''}
    <div class="y-pin-do">${pin?.off ? html`<button class="quiet" onClick=${() => onSpot(pin.off.at)}>Use theirs</button>` : ''}${pin?.src === 'yours' && pin.back ? html`<button class="quiet" onClick=${onCourse}>Use the course's pin</button>` : ''}<button class="quiet" onClick=${onMove}><${Icon} name="move"/>Move the pin</button></div></div>`;
};
// The scorecard mark for a score: circles under par, squares over it.
const markOf = (n, par) => { const d = n - par; return n === 1 ? 'ace' : d <= -3 ? 'albatross' : d === -2 ? 'eagle' : d === -1 ? 'birdie' : d === 0 ? 'par' : d === 1 ? 'bogey' : 'double'; };
// Some go quiet when the signal drops instead of saying so. After half a minute of nothing, ask outright.
const browserWatch = (onPlace, onError) => { let last = Date.now(); const heard = p => { last = Date.now(); onPlace({ latitude:p.coords.latitude, longitude:p.coords.longitude, accuracy:p.coords.accuracy, time:p.timestamp }); }, how = { enableHighAccuracy: true, maximumAge: 5_000, timeout: 30_000 }, id = navigator.geolocation.watchPosition(heard, onError, how), timer = setInterval(() => { if (Date.now() - last > 30_000 && document.visibilityState === 'visible') navigator.geolocation.getCurrentPosition(heard, onError, { ...how, maximumAge: 0, timeout: 9_000 }); }, 10_000); return () => { clearInterval(timer); navigator.geolocation.clearWatch(id); }; };
// Coordinates stay on the phone. It works out the hole and, for a course they have joined, sends that and roughly where on it they are.
function useGps({ map, holes, cur, onTee, on, say, api, joined, round = false }) {
  const stay = useRef({ h: 0, at: 0 });
  const [state, set] = useState({ on: false, point: null, asked: false }), stopper = useRef(null), live = useRef({}), sent = useRef({ hole: 0, spot: 0 }), away = useRef(0);
  live.current = { holes, cur, onTee, api, joined, round };
  const stop = () => { stopper.current?.(); stopper.current = null; set(s => ({ ...s, on: false, point: null, far: false, weak: false })); };
  const start = () => {
    const native = globalThis.FF_NATIVE?.watch;
    if (!native && (!globalThis.isSecureContext || !navigator.geolocation)) { set(s => ({ ...s, asked: true })); return say('This browser will not share location here. You can still drag the dot.', true); }
    set(s => ({ ...s, on: true, asked: true, point: null, blocked: false }));
    stopper.current = (native || browserWatch)(place => {
      const L = live.current, point = toMap(map, place.latitude, place.longitude), far = point[0] < -700 || point[1] < -700 || point[0] > map.w + 700 || point[1] > map.h + 700;
      // Ten minutes away from the course during a round means they have gone, so the phone stops watching and says so.
      if (far && L.round) { away.current ||= Date.now(); if (Date.now() - away.current > (globalThis.FF_AWAY_MS ?? 10 * 60_000)) { away.current = 0; stop(); set(s => ({ ...s, left: true })); return; } } else away.current = 0;
      set(s => ({ ...s, on: true, point, far, accuracy: place.accuracy, at: Number.isFinite(place.time) ? Math.min(Date.now(), place.time) : Date.now(), weak: false })); if (far || place.accuracy > 35) return;
      // On the next tee, sure of it: a good fix (about 15 yards or better), within about 25 yards of that tee, well away from the green just played, and still there 20 seconds later. Then it only asks.
      let best = null; const lastGreen = L.cur && map.holes[L.cur - 1] ? cupOf(map.holes[L.cur - 1]) : null, byGreen = lastGreen && Math.hypot(lastGreen[0] - point[0], lastGreen[1] - point[1]) < 40;
      if (place.accuracy <= 14 && !byGreen) for (const h of L.holes) { const p = map.holes[h - 1].path[0], d = Math.hypot(p[0] - point[0], p[1] - point[1]); if (d < 23 && (!best || d < best.d)) best = { d, h }; }
      if (best) { if (stay.current.h !== best.h) stay.current = { h: best.h, at: Date.now() }; if (Date.now() - stay.current.at < (globalThis.FF_TEE_MS ?? 20_000)) best = null; } else stay.current = { h: 0, at: 0 };
      if (sent.current.hole && Math.hypot(map.holes[sent.current.hole - 1].path[0][0] - point[0], map.holes[sent.current.hole - 1].path[0][1] - point[1]) > 60) sent.current.hole = 0; // they walked off that tee, so it can ask again next time
      if (best) { if (sent.current.hole !== best.h) { sent.current.hole = best.h; L.onTee(best.h); } return; }
      if (!L.joined || !L.cur || Date.now() - sent.current.spot < 15_000) return;
      const at = locate(map.holes[L.cur - 1].path, point); if (at.d < 90) { sent.current.spot = Date.now(); L.api.post('spot', { hole: L.cur, frac: Math.round(at.frac * 40) / 40, side: Math.round(at.side / 10) * 10 }).catch(() => {}); }
    }, e => { if (e.code === 1) { stop(); saved.set('ff-location', 'no'); set(s => ({ ...s, blocked: true })); } else set(s => ({ ...s, weak: true })); }); // anything else is a weak signal: keep trying, and say the number is old
  };
  // A fresh start: drops the old watch so the phone gets a new fix, and clears a block once they have changed the setting.
  const again = () => { stop(); set(s => ({ ...s, blocked: false, left: false })); saved.set('ff-location', 'on'); start(); };
  const hush = () => set(s => ({ ...s, blocked: false, left: false }));
  const toggle = want => { saved.set('ff-location', want ? 'on' : 'no'); if (want) start(); else stop(); };
  // Outside a round, location stops the moment the app goes to the background, so it never tracks in a pocket unless a round is on.
  useEffect(() => { if (round) return; const f = () => { if (document.hidden) { if (stopper.current) stop(); } else if (on && !stopper.current && saved.get('ff-location') === 'on') start(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [round, on]);
  useEffect(() => { if (!on && stopper.current) stop(); else if (on && !stopper.current && saved.get('ff-location') === 'on' && !globalThis.FF_PREVIEW) start(); }, [on]);
  useEffect(() => () => stopper.current?.(), []);
  return [state, toggle, again, hush];
}
