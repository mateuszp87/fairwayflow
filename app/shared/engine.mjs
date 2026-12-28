// Fairway Flow traffic engine.
// Pure functions, no I/O. The server, the demo and the tests all run this same file.
//
// The only input from golfers is "our group reached the tee of hole N at time T".
// Everything else (where a group is now, waits, finish times, the staff to-do list) is worked out here.

import { tidyPhone } from './phone.mjs';
export const MIN = 60_000;
const PAR_WEIGHT = { 3: 0.8, 4: 1, 5: 1.25 };
// Share of a hole the group ahead must finish before the next group can tee off.
const CLEAR = { 3: 1, 4: 0.55, 5: 0.45 };
const BEHIND = 8; // minutes behind target before a golfer is told
const FLAG = 12; // minutes of their own delay before staff are sent, with at least 3 real check-ins behind it
const UNSEEN = 35; // minutes without a check-in before staff are told
const SNOOZE = 15; // minutes a handled item stays off the list
const OUTCOME = 20; // minutes after a staff action when we measure if it worked

export const REPORTS = {
  slow: 'Slow group ahead',
  waiting: 'Our group is waiting',
  hand: 'We need a hand',
  gear: 'Cart or bag problem',
  course: 'Something on the course needs fixing',
};

export function makeCourse(data, { tz = 'America/Los_Angeles', interval = 10 } = {}) {
  const total = data.holes.reduce((n, h) => n + PAR_WEIGHT[h.par], 0);
  return {
    id: data.id, name: data.name, region: data.region, tz, interval, target: data.target,
    holes: data.holes.map(h => ({ hole: h.hole, par: h.par, target: (data.target * PAR_WEIGHT[h.par]) / total, clear: CLEAR[h.par] })),
  };
}

export const newDay = (date, key, size = 18) => ({ date, key, size, groups: [], messages: [], reports: [], orders: [], handled: {}, log: [], holds: [], nextId: 1 });

// Groups can start on any hole and play 9 or 18. `place` is how far into their own round a hole comes, counting from 0.
const size = day => day.size || 18, startOf = g => g.start || 1, planned = (g, N) => Math.min(N, g.n || N);
const place = (g, hole, N) => (hole - startOf(g) + N) % N;
export const DONE = 19; // the "hole" a group checks in on when they walk off their last green

// Choices a course makes once and keeps from day to day. Everything optional starts switched off.
export const newSettings = () => ({
  pins: {}, // hole number -> { depth, side } or { area } or { at: [x, y] }, with `on`, the date the course set it
  pinAreas: {}, // hole number -> [{ n, at: [x, y] }]: a course's numbered pin spots on each green, like Pine Ridge's 1 to 6
  phones: { shop: null, kitchen: null }, // numbers golfers can ring from the app
  photo: null, // the course's own photo for the top of the golfer's Clubhouse (a web address); without one golfers see the course from above
  rules: [], // short lines golfers see in the Clubhouse, like "Cart path only on 3 and 7 today"
  spots: [], // [{ k: 'restroom' | 'water', at: [x, y] }] in course-map metres, added to what the open map lists
  anywhere: false, // for testing: groups count even when their phones are not on the course
  food: { on: false, menu: ['Hot dog', 'Turkey sandwich', 'Breakfast burrito', 'Water', 'Sports drink'] },
  flagAfter: FLAG, // minutes of a group's own delay before staff are told
  closes: null, // minutes after midnight, course time
});

// ---------- Commands. Each one changes the day or throws an Error with a message people can read. ----------

const fail = text => { throw Object.assign(new Error(text), { expected: true }); };
export const findGroup = (day, id) => day.groups.find(g => g.id === id) || fail('That tee time is no longer on the sheet.');
const lastCheck = g => g.checks.at(-1) || null;

export function setTeeSheet(day, rows) {
  if (!rows.length) fail('Add at least one tee time.');
  if (rows.length > 160) fail('That is more than 160 groups. Check the list and try again.');
  const N = size(day), count = new Map(), clean = rows.map(r => {
    if (!Number.isFinite(r.tee)) fail('One of the tee times could not be read.');
    const start = r.start ? Math.round(r.start) : 1; if (!(start >= 1 && start <= N)) fail(`Starting holes go from 1 to ${N}.`);
    const key = `${r.tee}-${start}`, n = (count.get(key) || 0) + 1; count.set(key, n); if (n > 2) fail('More than two groups have the same time and starting hole.');
    return { tee: r.tee, start, n: r.holes === 9 && N > 9 ? 9 : null, size: Math.max(1, Math.min(6, Math.round(r.size) || 4)), key: `${key}-${n}` };
  });
  // Keep groups that already started, even if the new sheet leaves them out.
  const seen = new Map(), old = new Map(day.groups.map(g => { const k = `${g.tee}-${startOf(g)}`, n = (seen.get(k) || 0) + 1; seen.set(k, n); return [`${k}-${n}`, g]; }));
  const next = clean.map(({ key, ...r }) => {
    const kept = old.get(key), extra = { ...(r.start > 1 ? { start: r.start } : {}), ...(r.n ? { n: r.n } : {}) };
    if (kept) { old.delete(key); return { ...kept, ...extra, size: r.size }; }
    return { id: day.nextId++, tee: r.tee, size: r.size, ...extra, checks: [], joined: false, finished: null };
  });
  for (const g of old.values()) if (g.checks.length) next.push(g);
  day.groups = next.sort((a, b) => a.tee - b.tee || startOf(a) - startOf(b));
}
// At a course with no tee sheet, a group that opens the app puts itself on the list and starts when it is ready.
export function walkOn(day, { tee, size: people, start = 1, holes = 18 }) {
  const N = size(day), from = Math.round(start) || 1; if (!(from >= 1 && from <= N)) fail(`Starting holes go from 1 to ${N}.`); if (!Number.isFinite(tee)) fail('Pick a time.');
  const g = { id: day.nextId++, tee: Math.floor(tee / MIN) * MIN, size: Math.max(1, Math.min(6, Math.round(people) || 1)), ...(from > 1 ? { start: from } : {}), ...(holes === 9 && N > 9 ? { n: 9 } : {}), checks: [], joined: true, finished: null, walk: true, made: tee };
  day.groups.push(g); day.groups.sort((a, b) => a.tee - b.tee || startOf(a) - startOf(b)); return g;
}
// Nine or eighteen, and where they start. Golfers can set it until they tee off, and staff any time.
export function setPlan(day, id, holes, start, by = 'golfer') {
  const g = findGroup(day, id), N = size(day);
  if (holes !== 9 && holes !== 18) fail('Choose 9 or 18 holes.');
  if (start !== undefined && start !== startOf(g)) { if (g.checks.length && by !== 'staff') fail('You have already started. Ask staff to change it.'); if (!(Number.isInteger(start) && start >= 1 && start <= N)) fail(`Choose a hole from 1 to ${N}.`); if (g.checks.length) fail('That group is already playing.'); g.start = start; }
  if (holes >= N) delete g.n; else if (g.checks.length && place(g, lastCheck(g).hole, N) >= holes) fail('You are past that already.'); else g.n = holes;
}

export function checkIn(day, id, hole, at, by = 'golfer') {
  const g = findGroup(day, id), N = size(day); let last = lastCheck(g);
  if (!Number.isInteger(hole) || hole < 1 || (hole > N && hole !== DONE)) fail(`Choose a hole from 1 to ${N}.`);
  if (g.finished && by !== 'staff') fail('This round is already finished.');
  const k = hole === DONE ? planned(g, N) : place(g, hole, N);
  if (by !== 'staff') {
    if (at < g.tee - 20 * MIN) fail('Check-in opens 20 minutes before your tee time.');
    if (last && hole === last.hole) return g;
    // A wrong tap is easy to make, so golfers can step back to fix one they just made.
    if (last && k < place(g, last.hole, N)) { if (at - last.at > 6 * MIN) fail(`You are already checked in on hole ${last.hole}. Ask staff if that is wrong.`); g.checks = g.checks.filter(c => place(g, c.hole, N) < k); last = lastCheck(g); }
    if (last && k > place(g, last.hole, N) + 6) fail('That is a long way ahead of your last check-in. Ask staff to move you.');
  } else {
    g.checks = g.checks.filter(c => place(g, c.hole, N) < k);
    g.finished = null;
  }
  if (hole !== DONE && g.n && place(g, hole, N) >= g.n) delete g.n; // they decided to keep going
  if (by === 'gps' || by === 'staff') g.seen ||= at;
  if (hole === DONE) g.finished = at; else g.checks.push({ hole, at, by });
  return g;
}
// Stopping early: at the turn, for weather, or because the light went. The round ends at the hole they were on.
export function stopRound(day, id, at) {
  const g = findGroup(day, id), last = lastCheck(g); if (g.finished) return g; if (!last) fail('You have not started yet.');
  g.n = place(g, last.hole, size(day)) + 1; g.finished = at; g.stopped = true; return g;
}
// Lightning, frost or a shotgun that is not ready: every clock stops until staff start it again.
export function holdCourse(day, on, at, why = '') {
  day.holds ||= []; const open = day.holds.find(h => !h.to);
  if (on) { if (open) fail('The course is already on hold.'); day.holds.push({ from: at, to: null, why: String(why || '').trim().slice(0, 80) }); message(day, 'all', why ? `Play is on hold: ${why}. Your time stops until we start again.` : 'Play is on hold. Your time stops until we start again.', at, 'Course', 'weather'); }
  else { if (!open) fail('The course is not on hold.'); open.to = Math.max(at, open.from + 1000); message(day, 'all', 'Play is open again. Your finish time has been updated.', at, 'Course', 'weather'); }
}
// Playing time leaves out every hold. `play` turns a clock time into playing time, and `real` turns it back.
function clocks(day, now) {
  const holds = (day.holds || []).map(h => ({ from: h.from, to: h.to ?? Math.max(now, h.from) })).filter(h => h.to > h.from);
  if (!holds.length) return { play: t => t, real: t => t };
  return { play: t => { let off = 0; for (const h of holds) { if (t >= h.to) off += h.to - h.from; else if (t > h.from) off += t - h.from; } return t - off; }, real: t => { if (!Number.isFinite(t)) return t; for (const h of holds) if (t > h.from) t += h.to - h.from; return t; } };
}

// A phone with location on can say how far along the hole it is and how far to the side, to about 10 metres. Never coordinates.
// Several phones in a group can share, so each has its own dot, and the group is in the middle of them.
// Two or three letters and a colour, so people out today can spot each other on the map. Only letters and numbers, only if the group turns it on, and gone at night.
export const COLOURS = 8;
export function badge(day, id, letters, colour = 0) {
  const g = findGroup(day, id), t = String(letters || '').normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  if (!t) { delete g.badge; return; } g.badge = { t, c: Number.isInteger(colour) && colour >= 0 && colour < COLOURS ? colour : 0 };
}
export function spot(day, id, hole, frac, at, side = 0, who = 0) {
  const g = findGroup(day, id), last = lastCheck(g);
  if (!last || g.finished || hole !== last.hole || !(frac >= 0 && frac <= 1)) return;
  g.spots ||= {}; if (Object.keys(g.spots).length >= 6 && !g.spots[who]) return;
  g.spots[who] = round10(hole, frac, side, at); g.seen ||= at;
  if (!(g.heldHoles ||= []).includes(hole)) g.heldHoles.push(hole); // for the pilot numbers: which holes had a real position at least once
  const fresh = Object.values(g.spots).filter(s => s.hole === hole && at - s.at < 2 * MIN), mean = k => fresh.reduce((n, s) => n + s[k], 0) / fresh.length;
  g.spot = round10(hole, mean('frac'), mean('side'), at);
}
const round10 = (hole, frac, side, at) => ({ hole, frac: Math.round(frac * 40) / 40, side: Number.isFinite(side) ? Math.max(-80, Math.min(80, Math.round(side / 10) * 10)) : 0, at });

// Food for the turn or the finish. Golfers pay at the counter.
export function order(day, settings, id, items, at, hole) {
  const g = findGroup(day, id);
  if (!settings.food.on) fail('This course is not taking food orders here.');
  if (g.finished) fail('Your round is finished. Order at the counter.');
  const clean = (Array.isArray(items) ? items : []).map(x => ({ name: String(x?.name), n: Math.round(x?.n) })).filter(x => settings.food.menu.includes(x.name) && x.n > 0 && x.n <= 12);
  if (!clean.length) fail('Pick at least one thing.');
  const at9 = hole <= 9 ? 9 : 18, open = day.orders.find(o => o.group === id && o.after === at9 && o.state === 'new');
  if (open) { open.items = clean; return; }
  if (day.orders.some(o => o.group === id && o.after === at9)) fail('The kitchen already started that order. Ask at the counter.');
  day.orders.push({ id: day.nextId++, group: id, items: clean, at, after: at9, state: 'new' });
}
export function orderState(day, id, state) {
  const o = day.orders.find(o => o.id === id) || fail('That order is gone.');
  if (!['new', 'seen', 'ready', 'done'].includes(state)) fail('That did not work.');
  o.state = state;
}

const spotOk = at => Array.isArray(at) && at.length === 2 && at.every(Number.isFinite);
// The course says where today's pin is: a zone, one of its numbered spots, or an exact spot on the green. `on` is the day it was set, so golfers can tell a stale one.
export function setPin(settings, hole, depth, side, { area, at, on } = {}) {
  if (!Number.isInteger(hole) || hole < 1 || hole > 18) fail('Pick a spot on the green.');
  if (area !== undefined && area !== null) { const spot = (settings.pinAreas?.[hole] || []).find(a => a.n === area); if (!spot) fail(`Hole ${hole} has no pin spot ${area}.`); settings.pins[hole] = { area, at: spot.at, on: on || null }; return; }
  if (at !== undefined && at !== null) { if (!spotOk(at)) fail('Pick a spot on the green.'); settings.pins[hole] = { at: at.map(v => Math.round(v * 10) / 10), on: on || null }; return; }
  if (!['front', 'middle', 'back'].includes(depth) || !['left', 'center', 'right'].includes(side)) fail('Pick a spot on the green.');
  settings.pins[hole] = { depth, side, on: on || null };
}
// The numbered spots a course rotates its pins through. Set once, used every morning.
export function setPinAreas(settings, hole, areas) {
  if (!Number.isInteger(hole) || hole < 1 || hole > 18 || !Array.isArray(areas) || areas.length > 12) fail('Add up to 12 pin spots for a hole.');
  const seen = new Set(); for (const a of areas) { if (!Number.isInteger(a?.n) || a.n < 1 || a.n > 99 || seen.has(a.n) || !spotOk(a.at)) fail('Each pin spot needs its own number and a place on the green.'); seen.add(a.n); }
  settings.pinAreas = { ...(settings.pinAreas || {}), [hole]: areas.map(a => ({ n: a.n, at: a.at.map(v => Math.round(v * 10) / 10) })) };
}
// A golfer on the green says where the pin really is. One report per group per hole; the newest counts.
export const AGREE = 4; // metres: two reports this close are the same pin
export function reportPin(day, groupId, hole, at, clock) {
  if (!Number.isInteger(hole) || hole < 1 || hole > (day.size || 18) || !spotOk(at)) fail('Pick a spot on the green.');
  day.pinReports ||= {}; const list = (day.pinReports[hole] ||= []).filter(r => r.g !== groupId);
  list.push({ g: groupId, at: at.map(v => Math.round(v * 10) / 10), t: clock }); day.pinReports[hole] = list.slice(-30);
}
// Where golfers agree the pin is: the biggest cluster of reports within AGREE metres, once two or more groups put it there.
export function crowdPins(day) {
  const out = {};
  for (const [hole, list] of Object.entries(day.pinReports || {})) {
    let best = null;
    for (const r of list) { const near = list.filter(o => Math.hypot(o.at[0] - r.at[0], o.at[1] - r.at[1]) <= AGREE); if (!best || near.length > best.length || (near.length === best.length && Math.max(...near.map(o => o.t)) > Math.max(...best.map(o => o.t)))) best = near; }
    if (best && best.length >= 2) out[hole] = { at: [best.reduce((n, o) => n + o.at[0], 0) / best.length, best.reduce((n, o) => n + o.at[1], 0) / best.length].map(v => Math.round(v * 10) / 10), n: best.length, t: Math.max(...best.map(o => o.t)) };
  }
  return out;
}
export function setPhones(settings, shop, kitchen) {
  const read = (v, what) => { if (!String(v || '').trim()) return null; return tidyPhone(v) || fail(`That ${what} number does not look right. Write it like 541 555 0100.`); };
  settings.phones = { shop: read(shop, 'pro shop'), kitchen: read(kitchen, 'kitchen') };
}
export function setFood(settings, on, menu) {
  const clean = [...new Set((Array.isArray(menu) ? menu : []).map(x => String(x).trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
  if (on && !clean.length) fail('Add at least one thing to the menu.');
  settings.food = { on: !!on, menu: clean };
}

export function setRules(settings, flagAfter, closes) {
  if (!Number.isInteger(flagAfter) || flagAfter < 8 || flagAfter > 30) fail('Choose between 8 and 30 minutes.');
  if (closes !== null && !(Number.isInteger(closes) && closes >= 600 && closes < 1440)) fail('Choose a closing time after 10 in the morning.');
  settings.flagAfter = flagAfter; settings.closes = closes;
}
// The golfer's own deadline. Only they see it.
export function finishBy(day, id, at) { const g = findGroup(day, id); if (at !== null && !Number.isFinite(at)) fail('Pick a time.'); g.by = at; }
// Optional, after the round. Staff see the answers without the tee time.
export function feedback(day, id, enjoy, rushed, note) {
  const g = findGroup(day, id);
  if (!g.finished) fail('You can rate the round when you finish.');
  if (!Number.isInteger(enjoy) || enjoy < 1 || enjoy > 5) fail('Pick a number from 1 to 5.');
  g.said = { enjoy, rushed: !!rushed, note: String(note || '').trim().slice(0, 200) };
}

export function undoCheckIn(day, id) {
  const g = findGroup(day, id);
  if (g.finished) g.finished = null; else g.checks.pop();
}

export function report(day, id, kind, at, hole) {
  findGroup(day, id);
  if (!REPORTS[kind]) fail('Choose what you need.');
  if (day.reports.some(r => r.group === id && r.kind === kind && !r.done && at - r.at < 10 * MIN)) return;
  day.reports.push({ id: day.nextId++, group: id, kind, at, hole, done: null });
}

// Four kinds of message. Weather and safety always reach the phone; golfers can mute the rest. Pace notes are capped so they never feel like nagging.
export const MESSAGE_KINDS = ['weather', 'pace', 'food', 'note'], PACE_NOTES = 2;
export function message(day, to, text, at, by, kind = 'note') {
  const clean = String(text || '').trim().slice(0, 160);
  if (!clean) fail('Write a message first.');
  if (!MESSAGE_KINDS.includes(kind)) fail('Pick what kind of message this is.');
  if (to !== 'all') findGroup(day, to);
  if (kind === 'pace') { if (to === 'all') fail('Pace notes go to one group at a time.'); if (day.messages.filter(m => m.kind === 'pace' && m.to === to).length >= PACE_NOTES) fail(`This group has had ${PACE_NOTES} pace notes this round. Send a ranger instead.`); }
  day.messages.push({ id: day.nextId++, to, text: clean, at, by, kind, seen: [] });
  if (day.messages.length > 200) day.messages.shift();
}

export function seenMessage(day, group, id) {
  const m = day.messages.find(m => m.id === id);
  if (m && (m.to === 'all' || m.to === group) && !m.seen.includes(group)) m.seen.push(group);
}

export function holdStart(day, id, minutes) {
  const g = findGroup(day, id);
  if (g.checks.length) fail('That group has already started.');
  if (!Number.isInteger(minutes) || Math.abs(minutes) > 60) fail('Choose up to 60 minutes.');
  const i = day.groups.indexOf(g);
  let floor = g.tee + minutes * MIN;
  g.tee = floor;
  // Later starts move only if they would now collide.
  for (const n of day.groups.slice(i + 1)) { if (n.checks.length) continue; floor += 6 * MIN; if (n.tee >= floor) break; n.tee = floor; }
  day.groups.sort((a, b) => a.tee - b.tee);
}

export function removeGroup(day, id) { const g = findGroup(day, id); day.groups = day.groups.filter(x => x !== g); }

// Mark a to-do as handled, and remember how the group was doing so we can tell later if it helped.
export function handle(course, day, key, did, at, by, time) {
  const todo = staffView(course, day, at, time).todo.find(t => t.key === key);
  if (!todo) fail('Someone already took care of that.');
  const g = todo.group ? analyse(course, day, at).find(x => x.id === todo.group) : null;
  day.handled[key] = at;
  if (todo.report) day.reports.find(r => r.id === todo.report).done = at;
  day.log.unshift({ id: day.nextId++, at, by, title: todo.title, did: String(did || 'Done').slice(0, 80), group: todo.group || null, kind: todo.kind, before: g && todo.kind === 'slow' ? Math.round(g.gapOpen) : null, after: null });
  if (day.log.length > 200) day.log.pop();
}

// ---------- Telling people things ----------
// Golfers get a short note when something changes that they would want to know. Never more than one every 10 minutes, unless it is about them directly.
// Staff get a running feed. Both come from comparing the day now with the day a moment ago.
function ping(g, at, kind, title, text, urgent) {
  g.pings ||= []; const last = g.pings.find(p => !p.urgent);
  if (g.pings.some(p => p.kind === kind && at - p.at < 25 * MIN) || (!urgent && kind !== 'food' && last && at - last.at < 10 * MIN)) return false;
  g.pings.unshift({ id: `${g.id}-${kind}-${at}`, at, kind, title, text, urgent: !!urgent }); if (g.pings.length > 30) g.pings.pop();
  return true;
}
function news(day, at, kind, text, hole, group) { day.feed ||= []; day.feed.unshift({ id: day.nextId++, at, kind, text, hole: hole || null, group: group || null }); if (day.feed.length > 150) day.feed.pop(); }

export function watch(course, day, now, settings = newSettings(), time = t => new Date(t).toISOString().slice(11, 16)) {
  if (onHold(day)) return false;
  const N = course.holes.length, pnow = clocks(day, now).play(now), groups = analyse({ ...course, flagAfter: settings.flagAfter }, day, now), load = holeLoad(course, groups, pnow), was = day.was || null, is = { g: {}, h: {} };
  let changed = false;
  groups.forEach((g, i) => {
    const real = day.groups.find(x => x.id === g.id), old = was?.g[g.id], name = `${time(g.tee)} group`, upTo = g.order[Math.min(g.n - 1, g.at + 1)] + 1;
    is.g[g.id] = { status: g.status, hole: g.hole, at: g.at, waiting: g.waitingNow >= 2, finished: g.finished };
    if (!old) return;
    const note = (...a) => { if (ping(real, now, ...a)) changed = true; }, tell = (...a) => { news(day, now, ...a); changed = true; };
    if (g.finished && !old.finished) {
      const took = Math.round((g.finish - g.arr[0]) / MIN); tell('in', `${name} ${g.stopped ? `stopped after ${g.n}` : 'finished'} in ${Math.floor(took / 60)}h ${took % 60}m`, g.hole, g.id);
      note('done', 'That is the round', 'See your card and tell the course how it went.', true);
      return;
    }
    // Food comes first, because it is only useful at this moment.
    const turn = g.n > 9 && g.at === 7, home = g.at === g.n - 2, here = real.joined && active(g); if (here && settings.food.on && (turn || home) && old.at < g.at && !day.orders.some(o => o.group === g.id && o.after === (turn ? 9 : 18))) note('food', turn ? 'Hungry at the turn?' : 'Food when you finish?', `Order now and it will be ready around ${time(roundTo(g.real(turn ? g.arrive[9] : g.finish), 5))}.`);
    else if (here && !settings.food.on && settings.phones?.kitchen && turn && old.at < g.at) note('food', 'Hungry at the turn?', `Call the kitchen now and it can be ready around ${time(roundTo(g.real(g.arrive[9]), 5))}.`);
    if (real.joined && !g.started && g.tee - now <= 15 * MIN && g.tee - now > 5 * MIN) { const late = Math.round((g.arrive[0] - g.tee) / MIN + (g.waits[0] || 0)); note('tee', `Your ${time(g.tee)} tee time is in ${Math.round((g.tee - now) / MIN)} minutes`, late >= 4 ? `The first tee is running about ${late} minutes late.` : 'The first tee is running on time.'); }
    if (!active(g)) return;
    if (g.status === 'slow' && old.status !== 'slow') tell('slow', `${name} has an open hole ahead`, g.hole, g.id);
    if (old.status === 'slow' && g.status !== 'slow') tell('good', `${name} closed the gap`, g.hole, g.id);
    if (g.status === 'unseen' && old.status !== 'unseen') tell('unseen', `No check-in from the ${name} for a while`, g.hole, g.id);
    if (!real.joined) return;
    // On the tee with a group still out on the hole, where a bend or a hill can hide them. This comes before anything else.
    const out = g.frac < 0.2 && g.waitingNow < 1 && (old.waiting || old.at < g.at) ? lookAhead(course, g, groups, now) : null, them = out && (out.zone === 'fairway' || out.zone === 'green') && groups.find(x => active(x) && x.id !== g.id && x.hole === g.hole && x.frac >= 0.2);
    if (them) note(`hidden-${g.hole}`, `Group ahead on hole ${g.hole}`, `${them.size > 1 ? `${them.size} players` : 'One player'} ${out.zone === 'fairway' ? 'in the landing area' : 'on or near the green'}. You may not see them from the tee. Tap to look.`, true);
    else if (old.waiting && g.waitingNow < 1) note('open', 'You are up', `The ${ord(g.hole)} tee looks open. Have a look before you hit.`, true);
    else if (g.status === 'slow' && old.status !== 'slow') note('ahead', 'Please move up', 'There is a gap in front of you. Pick up the pace when you can.');
    else if (g.at < g.n - 1 && g.frac >= 0.5 && g.waits[g.at + 1] >= 5 && !g.finished) note('wait', `About ${Math.round(g.waits[g.at + 1])} minutes to wait on ${upTo}`, 'No need to hurry this one.');
    else if (g.frac < 0.5) {
      // Somebody is standing around behind them, and it is not because they are waiting themselves.
      const after = groups.find(x => x.aheadId === g.id && active(x)), soon = [1, 2, 3].map(k => g.order[g.at + k]).filter((h, k) => h !== undefined && g.at + k + 1 < g.n), clear = soon.findIndex(h => load[h].groups || load[h].waiting), free = (clear < 0 ? soon : soon.slice(0, clear)).map(h => h + 1);
      if (after && after.waitingNow >= 4 && after.hole === g.hole && g.gapOpen >= 5 && free.length) note('behind', 'A group is waiting behind you', 'There is room ahead of you. The next tee is a good place to let them through.');
      else if (free.length >= 2 && old.at < g.at && g.behind < 8 && !g.waits.slice(g.at + 1, g.at + 5).some(w => w >= 5)) note('clear', `Holes ${free.slice(0, -1).join(', ')} and ${free.at(-1)} are open`, 'Nobody is on them right now, so play at your own speed.');
    }
    if (g.n > 9 && g.at === 9 && old.at < 9) { const took = Math.round((g.arr[9] - g.arr[0]) / MIN); note('turn', `Front nine in ${Math.floor(took / 60)}h ${took % 60}m`, `You should finish around ${time(roundTo(g.real(g.finish), 5))}.`); }
  });
  for (const h of load) {
    is.h[h.hole] = h.waiting >= 2 || (h.waiting === 1 && h.wait >= 10); if (!was) continue;
    if (is.h[h.hole] && !was.h[h.hole]) { news(day, now, 'jam', `Hole ${h.hole} is backing up, about ${h.wait} min to wait`, h.hole); changed = true; }
    if (!is.h[h.hole] && was.h[h.hole] && !h.waiting) { news(day, now, 'good', `Hole ${h.hole} is moving again`, h.hole); changed = true; }
    else if (was.h[h.hole] && h.waiting) is.h[h.hole] = true; // not over until the tee is empty
  }
  for (const r of day.reports) if (!r.told) { r.told = true; const g = day.groups.find(g => g.id === r.group); news(day, now, r.kind === 'hand' ? 'hand' : 'report', `${g ? `${time(g.tee)} group: ` : ''}${REPORTS[r.kind]}`, r.hole, r.group); changed = true; }
  for (const o of day.orders) { const g = day.groups.find(g => g.id === o.group); if (!g) continue; if (!o.told) { o.told = true; news(day, now, 'food', `${time(g.tee)} group ordered for the ${o.after === 9 ? 'turn' : 'finish'}`, null, g.id); changed = true; } if (o.state === 'ready' && !o.rang) { o.rang = true; ping(g, now, `ready${o.after}`, 'Your food is ready', 'Pay when you pick it up.', true); changed = true; } }
  for (const m of day.messages) if (!m.rang) { m.rang = true; for (const g of day.groups) if ((m.to === 'all' || m.to === g.id) && g.joined && !g.finished) { const k = m.kind || 'note'; ping(g, now, `course-${k}-${m.id}`, k === 'weather' ? 'Weather and safety' : k === 'food' ? 'Your food' : 'From the course', m.text, k === 'weather' || k === 'note'); } changed = true; }
  for (const x of joinUp(day, now)) {
    const [la, lb] = [`${time(x.a.tee)} group`, `${time(x.b.tee)} group`];
    if (x.kind === 'join') { ping(x.a, now, 'join', `Playing with the ${lb}`, 'Your finish time now counts you as one group. Undo it in Pace if that is wrong.', false); ping(x.b, now, 'join', `Playing with the ${la}`, 'Your finish time now counts you as one group. Undo it in Pace if that is wrong.', false); news(day, now, 'join', `${la} and ${lb} joined up on hole ${x.hole}, now ${Math.min(8, x.a.size + x.b.size)} players`, x.hole, x.a.id); }
    else { ping(x.a, now, 'split', `The ${lb} went its own way`, 'Your finish time is back to just your group.', false); ping(x.b, now, 'split', `You split off from the ${la}`, 'Your finish time is back to just your group.', false); news(day, now, 'split', `${lb} split off from the ${la} near hole ${x.hole}`, x.hole, x.b.id); }
    changed = true;
  }
  day.was = is;
  return changed;
}
const ord = n => `${n}${['th', 'st', 'nd', 'rd'][n % 10 < 4 && Math.floor(n / 10) !== 1 ? n % 10 : 0]}`;
// The day so far against the target, per hole played, with waiting included.
function average(course, groups) { const g = groups.filter(g => g.started && !g.phantom && g.checkins > 2 && g.n === course.holes.length); return g.length ? { round: Math.round(g.reduce((n, x) => n + (x.finish - x.arr[0]) / MIN, 0) / g.length), target: course.target } : null; }

export function tick(course, day, now) {
  let changed = false;
  for (const e of day.log) {
    if (e.before === null || e.after !== null || now - e.at < OUTCOME * MIN) continue;
    const g = analyse(course, day, now).find(x => x.id === e.group);
    if (g) { e.after = Math.round(g.gapOpen); changed = true; }
  }
  return changed;
}

// ---------- Analysis ----------

// Fixed table of normal random numbers, so forecasts do not jitter between refreshes.
const DRAWS = 80;
const NOISE = (() => { let a = 12345; const u = () => ((a = (a * 1103515245 + 12345) % 2147483648) + 0.5) / 2147483648; return Float64Array.from({ length: 8192 }, () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u())); })();
const noise = (a, b, c) => NOISE[(a * 1657 + b * 433 + c * 89) & 8191];

// Play the rest of the day many times. Small delays pile up into queues, which a single average round would miss.
function spread(course, rows, now, prev, rounds) {
  const { holes } = course;
  for (const g of rows) { g.ends = new Float64Array(DRAWS); g.waitSum = new Float64Array(g.n); g.arrSum = new Float64Array(g.n); g.o = []; g.e = []; }
  for (let s = 0; s < DRAWS; s++) {
    for (const g of rows) { g.o = null; g.e = null; }
    // Groups that start on different holes run into each other both ways, so go round until it settles.
    for (let r = 0; r < rounds; r++) for (const [i, g] of rows.entries()) {
      const off = g.off.slice(), end = g.done.slice(), last = r === rounds - 1;
      const speed = Math.max(0.75, g.pace + noise(s, g.id, 99) * g.paceSd);
      if (!g.finished) {
        let t = g.arr[g.from];
        for (let k = g.from; k < g.n; k++) {
          const h = g.order[k], p = prev(i, h), q = p && p.o ? p.place(h + 1) : -1, pOff = q >= 0 ? p.o[q] : null, pEnd = q >= 0 ? p.e[q] : null;
          const o = Math.max(t, pOff === null ? -Infinity : pOff + (pEnd - pOff) * holes[h].clear);
          let e = o + holes[h].target * speed * Math.max(0.6, 1 + noise(s, g.id, h) * 0.13) * MIN;
          if (pEnd !== null && e < pEnd + 2 * MIN) e = pEnd + 2 * MIN; // cannot putt out until the group ahead is off the green
          if (k === g.from && g.holding && e < now) e = now + MIN;
          if (g.cap[k + 1] < e) e = Math.max(g.cap[k + 1], t + 5 * MIN);
          if (last) { g.waitSum[k] += o - t; g.arrSum[k] += t; }
          off[k] = o; end[k] = e; t = e;
        }
        if (last) g.ends[s] = t;
      }
      g.o = off; g.e = end;
    }
  }
  for (const g of rows) {
    if (g.finished) continue;
    const sorted = g.ends.slice().sort();
    g.finish = sorted[DRAWS >> 1];
    g.finishLow = Math.max(now, sorted[Math.floor(DRAWS * 0.1)] - 1 * MIN);
    g.finishHigh = sorted[Math.floor(DRAWS * 0.92)] + 1 * MIN;
    for (let k = g.at + 1; k < g.n; k++) { g.waits[k] = g.waitSum[k] / DRAWS / MIN; g.arrive[k] = g.arrSum[k] / DRAWS; }
  }
}

// Playing order. Normally tee order, but if a group clearly passed another, the faster one is now ahead.
export function playingOrder(groups) {
  const order = [...groups].sort((a, b) => a.tee - b.tee || startOf(a) - startOf(b));
  const passed = (a, b) => {
    if (startOf(a) !== startOf(b)) return false;
    const at = new Map(a.checks.map(c => [c.hole, c.at]));
    for (let i = b.checks.length - 1; i >= 0; i--) { const t = at.get(b.checks[i].hole); if (t !== undefined) return b.checks[i].hole !== startOf(b) && t - b.checks[i].at > 2 * MIN; }
    return false;
  };
  for (let n = 0; n < order.length; n++) for (let i = 0; i + 1 < order.length; i++) if (passed(order[i], order[i + 1])) [order[i], order[i + 1]] = [order[i + 1], order[i]];
  return order;
}

// ---------- Groups that join up or split off on the course ----------
// Two groups that reach the same hole within a few minutes of each other, two holes in a row, are playing together.
// Groups stuck on a backed-up tee never pass this: one tees off and leaves first, so they stay a hole apart.
// The earlier tee time leads. Each group keeps its own phones, cards and messages; pace, the map and waits treat them as one.
export const TOGETHER = 3 * MIN;
const lastTwo = g => g.checks.filter(c => c.by !== 'staff').slice(-2);
const playTogether = (a, b) => { const x = lastTwo(a), y = lastTwo(b); return x.length === 2 && y.length === 2 && x.every((c, i) => c.hole === y[i].hole && Math.abs(c.at - y[i].at) <= TOGETHER); };
const playApart = (a, b) => { const x = a.checks.slice(-2).map(c => c.hole), y = b.checks.slice(-2).map(c => c.hole); return x.length === 2 && y.length === 2 && !x.some(h => y.includes(h)); };
const pairKey = (a, b) => `${Math.min(a, b)}-${Math.max(a, b)}`;
export const leadOf = (day, id) => { const g = day.groups.find(x => x.id === id); return g?.joinedTo ? day.groups.find(x => x.id === g.joinedTo) || g : g; };
export const together = (day, id) => { const lead = leadOf(day, id); if (!lead) return []; return [lead, ...(lead.joinedBy || []).map(i => day.groups.find(x => x.id === i)).filter(Boolean)].filter(g => g.id !== id); };
function asOne(day, g) {
  if (!g.joinedBy?.length) return g;
  const more = g.joinedBy.map(id => day.groups.find(x => x.id === id)).filter(Boolean), first = new Map();
  for (const c of [g, ...more].flatMap(x => x.checks)) { const o = first.get(c.hole); if (!o || c.at < o.at) first.set(c.hole, c); }
  const spots = { ...(g.spots || {}) }; for (const f of more) for (const [k, v] of Object.entries(f.spots || {})) spots[`${f.id}:${k}`] = v;
  const spot = [g.spot, ...more.map(f => f.spot)].filter(Boolean).sort((a, b) => b.at - a.at)[0];
  return { ...g, size: Math.min(8, g.size + more.reduce((n, f) => n + f.size, 0)), checks: [...first.values()].sort((a, b) => a.at - b.at), spots, ...(spot ? { spot } : {}), seen: g.seen || more.find(f => f.seen)?.seen };
}
function link(day, a, b) { b.joinedTo = a.id; a.joinedBy = [...(a.joinedBy || []), b.id]; }
function unlink(day, b) { const a = day.groups.find(x => x.id === b.joinedTo); if (a) { a.joinedBy = (a.joinedBy || []).filter(i => i !== b.id); if (!a.joinedBy.length) delete a.joinedBy; } delete b.joinedTo; }
// Runs with every watch. Returns what changed, so watch can tell people.
export function joinUp(day, now) {
  const live = day.groups.filter(g => !g.finished && g.checks.length), out = [];
  day.apart ||= [];
  for (const b of live.filter(g => g.joinedTo)) { const a = day.groups.find(x => x.id === b.joinedTo); if (!a || a.finished || playApart(a, b)) { unlink(day, b); day.apart.push(pairKey(b.id, a?.id ?? 0)); if (a) out.push({ kind: 'split', a, b, hole: b.checks.at(-1).hole }); } }
  const free = live.filter(g => !g.joinedTo && !g.joinedBy?.length).sort((x, y) => x.tee - y.tee);
  for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
    const a = free[i], b = free[j];
    if (b.joinedTo || b.joinedBy?.length || a.joinedTo || a.joinedBy?.length || day.apart.includes(pairKey(a.id, b.id)) || a.size + b.size > 8 || !playTogether(a, b)) continue; // two groups at a time, eight players at most
    link(day, a, b); out.push({ kind: 'join', a, b, hole: b.checks.at(-1).hole });
  }
  return out;
}
// A golfer or staff says it is wrong: undo it, and do not join those two again today.
export function unjoin(day, id) {
  const g = findGroup(day, id), lead = leadOf(day, id), gone = g.joinedTo ? [g] : (lead.joinedBy || []).map(i => findGroup(day, i));
  if (!gone.length) fail('This group is not playing with another one.');
  day.apart ||= []; for (const b of gone) { day.apart.push(pairKey(b.id, lead.id)); unlink(day, b); }
  return { lead, gone };
}

// Rows come back in playing order. Inside each row, arr, off, done and waits are in the order that group plays the holes,
// in playing time. `place(hole)` finds a hole in them (-1 if they are not playing it) and `real(t)` gives the clock time.
// A group that started from the app is only real once a phone has put it on the course. Until then it is left out of
// everyone else's waits, counts and maps, so a hundred people tapping Start at home do not fill the first tee.
// Tee times the course posted are real anyway. A started group that goes quiet for an hour drops out again.
export const SEEN_FOR = 60;
export const lastSeen = g => Math.max(g.seen || 0, g.spot?.at || 0, ...g.checks.filter(c => c.by === 'gps' || c.by === 'staff').map(c => c.at));
export const counts = (g, now) => !g.walk || g.phantom || (!!g.seen && (!!g.finished || now - lastSeen(g) < SEEN_FOR * MIN));
export function here(day, id, at) { const g = findGroup(day, id); g.seen ||= at; return g; }
export function analyse(course, day, clockNow, extra = [], keep = null) {
  const { holes } = course, N = holes.length, flag = course.flagAfter ?? FLAG, { play, real } = clocks(day, clockNow), now = play(clockNow);
  const order = playingOrder([...day.groups.filter(g => !g.joinedTo && (g.id === keep || counts(g, clockNow))).map(g => asOne(day, g)), ...extra]).map(g => {
    const start = startOf(g) - 1, n = planned(g, N), seq = Array.from({ length: n }, (_, k) => (start + k) % N), before = [0]; // target minutes to reach each tee
    for (const h of seq) before.push(before.at(-1) + holes[h].target);
    const at = hole => { const k = (hole - 1 - start + N) % N; return k < n ? k : -1; };
    return { g, n, seq, before, at, tee: play(g.tee), finished: g.finished ? play(g.finished) : null, checks: g.checks.map(c => ({ hole: c.hole, k: at(c.hole), at: play(c.at), clock: c.at })).filter(c => c.k >= 0) };
  });
  // Who plays each hole just before whom. With one starting hole that is simply the playing order.
  const mixed = order.some(o => o.seq[0] || o.n < N), lists = holes.map((_, h) => {
    const on = order.map((o, i) => ({ i, k: o.at(h + 1) })).filter(x => x.k >= 0); if (!mixed) return on.map(x => x.i);
    const when = ({ i, k }) => { const o = order[i], own = o.checks.find(c => c.k === k); if (own) return own.at; const c = o.checks.filter(c => c.k < k).at(-1) || null; return c ? c.at + (o.before[k] - o.before[c.k]) * MIN : o.tee + o.before[k] * MIN; };
    return on.map(x => ({ i: x.i, t: when(x) })).sort((a, b) => a.t - b.t || a.i - b.i).map(x => x.i);
  });
  const prior = lists.map(l => new Map(l.map((i, n) => [i, n ? l[n - 1] : null]))), out = Array(order.length).fill(null), prev = (i, h) => { const p = prior[h].get(i); return p === null || p === undefined ? null : out[p]; };

  // If a later group has reached a tee, everyone ahead of it got there earlier. Work out the latest
  // each group can have reached each tee, from the back of the field forward.
  const caps = order.map(o => Array(o.n + 1).fill(Infinity));
  lists.forEach((l, h) => { for (let n = l.length - 2; n >= 0; n--) { const a = order[l[n]], b = order[l[n + 1]], own = b.checks.find(c => c.hole === h + 1)?.at; caps[l[n]][a.at(h + 1)] = Math.min(own ?? Infinity, caps[l[n + 1]][b.at(h + 1)]) - holes[h].target * holes[h].clear * 0.9 * MIN; } });

  const rounds = mixed ? Math.min(14, 3 + new Set(order.map(o => o.seq[0])).size) : 1;
  for (let round = 0; round < rounds; round++) for (let i = 0; i < order.length; i++) {
    const o = order[i], { g, n, seq, before, checks } = o, cap = caps[i], T = k => holes[seq[k]].target;
    const on = k => { const p = prev(i, seq[k]); if (!p) return null; const q = p.place(seq[k] + 1); return { p, q, off: p.off[q], done: p.done[q], arr: p.arr[q] }; };
    // arr[k] reached the tee, off[k] teed off, done[k] holed out.
    const arr = Array(n + 1).fill(null), off = Array(n).fill(null), done = Array(n).fill(null);
    for (const c of checks) arr[c.k] = c.at;
    if (g.finished) arr[n] = o.finished;
    const capped = cap.findLastIndex(Number.isFinite), started = checks.length > 0 || capped >= 0, first = on(0);
    if (started && arr[0] === null) arr[0] = Math.min(Math.max(o.tee, first ? first.off + T(0) * holes[seq[0]].clear * MIN : o.tee), cap[0], checks.length ? checks[0].at - 5 * MIN * checks[0].k : Infinity);
    // Fill holes nobody checked in on, in proportion to how long each should take.
    const last = g.finished ? n : Math.max(0, ...checks.map(c => c.k));
    if (started) {
      let a = 0;
      for (let b = 1; b <= last; b++) {
        if (arr[b] === null) continue;
        for (let k = a + 1; k < b; k++) arr[k] = arr[a] + ((arr[b] - arr[a]) * (before[k] - before[a])) / (before[b] - before[a]);
        a = b;
      }
    }
    const clearAt = k => { const a = on(k); return a ? a.off + (a.done - a.off) * holes[seq[k]].clear : -Infinity; };

    // Their own speed, with time spent waiting on the group ahead taken out.
    let played = 0, expected = 0, waited = 0;
    const waits = Array(n).fill(0);
    if (started) for (let k = 0; k < last; k++) {
      const span = arr[k + 1] - arr[k], a = on(k);
      let wait = Math.max(0, Math.min(clearAt(k) - arr[k], span - T(k) * 0.6 * MIN));
      // Walking off the green right behind the group ahead means they were held up all the way down the hole.
      if (a && a.p.at >= a.q && arr[k + 1] - a.done < 5 * MIN) wait = Math.max(wait, span - T(k) * MIN);
      off[k] = arr[k] + wait; done[k] = arr[k + 1]; waits[k] = wait / MIN;
      waited += wait / MIN; played += (span - wait) / MIN; expected += T(k);
    }
    const prior = 40; // minutes of "average golfer" mixed in, so one slow hole does not swing the forecast
    const pace = Math.max(0.8, Math.min(1.6, (prior + played) / (prior + expected)));

    const realChecks = checks.length, steady = realChecks >= 3 && realChecks >= 0.7 * (last + 1);
    let holding = false;
    const spotAt = g.spot ? play(g.spot.at) : null, spotted = g.spot && !g.finished && checks.length && g.spot.hole === checks.at(-1).hole && now - spotAt < 4 * MIN ? { ...g.spot, at: spotAt, clock: g.spot.at } : null;
    // From the last known tee, play the round forward behind the group ahead.
    const begin = started ? arr[last] : Math.max(o.tee, now > o.tee + 12 * MIN ? now : o.tee);
    if (!g.finished) {
      arr[last] = begin;
      for (let k = last; k < n; k++) {
        const a = on(k);
        off[k] = Math.max(arr[k], clearAt(k));
        done[k] = Math.max(off[k] + T(k) * pace * MIN, a ? a.done + 2 * MIN : 0);
        // Their phone told us where they are on this hole, so trust that over the clock.
        if (k === last && spotted && spotted.hole === seq[k] + 1) { if (spotted.frac >= 0.1) off[k] = Math.min(off[k], spotted.at); done[k] = Math.max(now + MIN, now + (1 - spotted.frac) * T(k) * pace * MIN); holding = true; }
        // A group that checks in on every hole and has gone quiet is most likely still on this hole.
        if (k === last && steady && now > done[k] && now - done[k] < 10 * MIN) { done[k] = now + MIN; holding = true; }
        if (cap[k + 1] < done[k]) { off[k] = Math.min(off[k], cap[k + 1] - 5 * MIN); done[k] = Math.max(cap[k + 1], arr[k] + 5 * MIN); }
        arr[k + 1] = done[k];
        waits[k] = Math.max(0, off[k] - arr[k]) / MIN;
      }
    }

    // Where they are right now.
    let at = 0;
    while (at < n - 1 && now >= arr[at + 1]) at++;
    const finished = !!g.finished, front = on(at), ahead = front && front.p;
    const waitingNow = !finished && started && now < off[at] ? (off[at] - now) / MIN : 0;
    const seen = spotted && seq[at] + 1 === spotted.hole;
    const frac = finished ? 1 : seen ? Math.min(0.99, spotted.frac) : now < off[at] ? 0 : Math.min(0.99, (now - off[at]) / Math.max(MIN, done[at] - off[at]));
    const lastReal = checks.at(-1) || null;
    const seenAge = lastReal ? (now - lastReal.at) / MIN : null;
    const start = started ? arr[0] : o.tee;
    const ref = finished ? n : at; // compare with target at the tee they last reached
    const behind = Math.max(-60, (arr[ref] - start) / MIN - before[ref]) + (finished || now < off[at] || !steady ? 0 : Math.max(0, (now - off[at]) / MIN - T(at)));
    const waitedHere = waits.slice(0, ref).reduce((a, b) => a + b, 0) + (finished || !started ? 0 : Math.min(waits[at], Math.max(0, (now - arr[at]) / MIN)));
    const own = behind - waitedHere;
    // How much further back from the group ahead than when they started. Only if that group also came through this group's first hole.
    const theirs = k => (ahead ? ahead.place(seq[k] + 1) : -1), shared = ahead && theirs(0) >= 0 && theirs(0) <= ahead.at && theirs(0) + at <= ahead.n;
    const aheadAt = k => ahead.arr[theirs(0) + k];
    let gapOpen = 0;
    if (ahead && started && !finished) {
      if (shared) {
        const base = (arr[0] - aheadAt(0)) / MIN, next = Math.min(n, at + 1), then = theirs(0) + next <= ahead.n ? aheadAt(next) : Infinity;
        const here = (arr[at] - aheadAt(at)) / MIN - base, soon = (Math.max(arr[next], now) - then) / MIN - base;
        gapOpen = then <= now ? Math.max(here, soon) : here;
      } else gapOpen = Math.max(0, Math.min(own, (arr[at] - (front.done ?? arr[at])) / MIN));
    }
    // Before sending staff, use only what was measured: their last check-in, next to a group ahead we can also see.
    let blame = 0;
    if (realChecks >= 3 && !finished && (!ahead || ahead.realChecks >= 3)) {
      const r = lastReal.k, lost = (arr[r] - arr[0]) / MIN - before[r] - waits.slice(0, r).reduce((a, b) => a + b, 0);
      const gap = !ahead ? lost : !shared ? Math.min(lost, gapOpen) : ahead.finished || ahead.lastPlace >= theirs(0) + r ? (arr[r] - aheadAt(r) - arr[0] + aheadAt(0)) / MIN : 0;
      blame = at - r <= 1 ? Math.min(lost, gap + 2) : 0;
    }
    const unseen = started && !finished && seenAge > UNSEEN && at - lastReal?.k >= 2 || (started && !lastReal && !finished);
    const late = !started && now > o.tee + 12 * MIN, apart = ahead ? ((ahead.hole - seq[at] - 1 + N) % N) + ahead.frac - frac : Infinity;
    let status = 'moving';
    if (finished) status = 'finished';
    else if (late) status = 'late';
    else if (!started) status = 'scheduled';
    else if (unseen) status = 'unseen';
    else if (waitingNow < 2 && blame >= flag && blame > waitedHere) status = 'slow';
    else if (waitingNow >= 2) status = 'waiting';
    // Late because of waiting. They are only held up while the group ahead is still close. After that they are simply playing again.
    else if (behind >= BEHIND && waitedHere >= own) status = ahead && !ahead.finished && apart < 1.2 ? 'heldup' : 'again';
    else if (behind >= BEHIND) status = 'behind';

    const finish = finished ? o.finished : done[n - 1];
    out[i] = {
      id: g.id, tee: g.tee, size: g.size, joined: g.joined, started, finished, status, stopped: !!g.stopped,
      hole: seq[at] + 1, frac, waitingNow, seenAge, lastHole: lastReal?.hole || null, lastAt: lastReal?.clock || null, lastPlace: lastReal ? lastReal.k : -1,
      behind, waited: waitedHere, gapOpen, pace, finish, n, at, order: seq, start: seq[0] + 1, place: o.at, real, aheadId: ahead ? ahead.id : null, apart,
      finishLow: finish, finishHigh: finish, from: last, cap, holding, realChecks, checkins: realChecks, blame, paceSd: 0.07 * Math.sqrt(prior / (prior + expected)) + 0.015,
      spotAt: seen ? spotted.clock : null, dots: seen ? Object.values(g.spots || {}).filter(s => s.hole === spotted.hole && clockNow - s.at < 4 * MIN).map(s => [s.frac, s.side]) : [], side: seen ? spotted.side || 0 : 0, here: started && !finished ? (now - arr[at]) / MIN : 0, target: before[n],
      arr, arrive: arr.slice(), off, done, waits, phantom: !!g.phantom,
    };
  }
  spread(course, out, now, prev, rounds);
  return out;
}

export const roundTo = (ms, minutes, how = 'round') => Math[how](ms / (minutes * MIN)) * minutes * MIN;
const range = g => g.finished ? [g.real(g.finish), g.real(g.finish)] : [roundTo(g.real(g.finishLow), 5, 'floor'), roundTo(g.real(g.finishHigh), 5, 'ceil')];
const onHold = day => (day.holds || []).find(h => !h.to) || null;
const passed = (g, hole) => { const k = g.place(hole); return g.started && k >= 0 && (g.finished ? true : g.at > k) ? k : -1; }; // the place of a hole they have finished, or -1
const reached = (g, hole) => { const k = g.place(hole); return k >= 0 && g.at >= k; };
const sideOf = g => (g.at < 9 ? 9 : 18); // for food: at the turn, or at the finish
const phase = g => g.waitingNow > 0 ? 'tee' : g.frac < 0.2 ? 'tee' : g.frac > 0.75 ? 'green' : 'fairway';
// Other golfers are only ever shown as being in one of three places on a hole.
const ZONES = { tee: 0.06, fairway: 0.5, green: 0.92 };
const active = g => g.started && !g.finished && !g.phantom;

function holeLoad(course, groups, now) {
  return course.holes.map((h, i) => {
    const here = groups.filter(g => active(g) && g.hole === h.hole);
    // What a group arriving at this tee now would wait.
    const clear = Math.max(0, ...here.map(g => (g.off[g.at] + (g.done[g.at] - g.off[g.at]) * h.clear - now) / MIN));
    const through = groups.filter(g => !g.phantom && g.checkins > 2 && passed(g, h.hole) >= 0).map(g => { const k = g.place(h.hole); return (g.done[k] - g.arr[k]) / MIN; });
    return { hole: h.hole, par: h.par, target: Math.round(h.target), average: through.length ? Math.round(through.reduce((a, b) => a + b, 0) / through.length) : null, longest: here.length ? Math.round(Math.max(...here.map(g => g.here))) : null, groups: here.length, waiting: here.filter(g => g.waitingNow >= 1).length, wait: Math.round(clear) };
  });
}

// ---------- Views. Each audience only gets what it should see. ----------

// Anyone: how busy each hole is. No tee times, no group list, no positions.
export function publicView(course, day, clock) {
  let now = clock; const lastTee = Math.max(now, ...day.groups.map(g => g.tee + course.interval * MIN));
  const groups = analyse(course, day, now, [{ id: 0, tee: lastTee, size: 4, checks: [], joined: false, finished: null, phantom: true }]);
  const next = groups.find(g => g.phantom), on = groups.filter(active), hold = onHold(day); now = clocks(day, now).play(now);
  return {
    role: 'public', now: clock, hold: hold && { from: hold.from, why: hold.why }, course: course.id, holes: holeLoad(course, groups, now).map(h => ({ hole: h.hole, busy: h.waiting ? 2 : h.groups ? 1 : 0, wait: h.waiting ? h.wait : 0 })),
    playing: on.length, nextTee: roundTo(lastTee, 5, 'ceil'), nextRound: day.groups.length ? Math.round((next.finish - next.off[0]) / MIN) : null, target: course.target,
  };
}

const mark = (day, g, clock) => { const b = day.groups.find(x => x.id === g.id)?.badge; return { ...(b ? { badge: b } : {}), fresh: !!g.spotAt && clock - g.spotAt < 3 * MIN }; };
// Who is out right now, for someone looking at the course before they play. Rough places only, and no tee times.
export function outNow(course, day, clock) {
  const on = day.groups.length ? analyse(course, day, clock).filter(active) : [];
  return { groups: on.length, players: on.reduce((n, g) => n + g.size, 0), others: on.map(g => ({ key: (g.id * 7) % 997, hole: g.hole, size: g.size, frac: g.spotAt ? Math.round(g.frac * 10) / 10 : ZONES[phase(g)], side: 0, sure: !!g.spotAt, ...mark(day, g, clock) })) };
}

// A golfer in a group: their own round in full, other groups as unlabelled markers.
// `known` is the same analysis, if it has just been done for another group.
export function playerView(course, day, id, clock, settings = newSettings(), known = null) {
  const self = id, own = day.groups.find(g => g.id === self); if (own?.joinedTo) id = own.joinedTo; // playing with another group: their shared round, our own messages
  course = { ...course, flagAfter: settings.flagAfter };
  let groups = known || analyse(course, day, clock, [], id); if (!groups.some(g => g.id === id)) groups = analyse(course, day, clock, [], id); const i = groups.findIndex(g => g.id === id), now = clocks(day, clock).play(clock), hold = onHold(day);
  if (i < 0) fail('That tee time is no longer on the sheet.');
  const me = groups[i], front = groups.find(g => g.id === me.aheadId), ahead = front && !front.finished ? front : null;
  const upcoming = [], mine = day.groups.find(g => g.id === id);
  if (!me.finished) for (let k = me.at + 1; k < me.n && upcoming.length < 4; k++) { const h = me.order[k]; upcoming.push({ hole: h + 1, par: course.holes[h].par, at: me.real(me.arrive[k]), wait: Math.round(me.waits[k]) }); }
  return {
    role: 'player', now: clock, seen: counts(mine, clock), hold: hold && { from: hold.from, why: hold.why }, course: course.id, holes: holeLoad(course, groups, now).map(h => ({ hole: h.hole, busy: h.waiting ? 2 : h.groups ? 1 : 0, wait: h.waiting ? h.wait : 0, target: Math.round(course.holes[h.hole - 1].target) })),
    pins: settings.pins, pinAreas: settings.pinAreas || {}, photo: settings.photo || null, rules: settings.rules?.length ? settings.rules.slice(0, 8) : null, spots: settings.spots?.length ? settings.spots : null, pinsCrowd: crowdPins(day), today: day.date,
    me: {
      id: me.id, tee: me.tee, size: me.size, start: me.start, plan: me.n, next: me.finished ? null : nextTee(me), order: me.order.map(h => h + 1), place: me.at + 1, took: me.order.slice(0, Math.min(me.at + (me.finished ? 1 : 0), me.n)).map((h, k) => ({ hole: h + 1, min: Math.max(1, Math.round(((k + 1 < me.n && me.arr[k + 1] ? me.arr[k + 1] : me.finish) - me.arr[k]) / MIN)) })), stopped: me.stopped, undo: !me.finished && mine.checks.length > 1 && clock - mine.checks.at(-1).at < 6 * MIN, status: me.status, hole: me.hole, frac: me.frac, phase: phase(me), started: me.started, finished: me.finished,
      here: Math.round(me.here), holeTarget: Math.round(course.holes[me.hole - 1].target), waiting: Math.ceil(me.waitingNow), waited: Math.round(me.waited), behind: Math.round(me.behind), gapOpen: Math.round(me.gapOpen), finish: range(me), elapsed: me.started ? Math.round(((me.finished ? me.finish : now) - me.arr[0]) / MIN) : 0,
      by: mine.by ? { at: mine.by, chance: me.real(me.finishHigh) <= mine.by ? 'likely' : me.real(me.finishLow) > mine.by ? 'unlikely' : 'close' } : null, rated: !!mine.said, badge: mine.badge || null,
      lastHole: me.lastHole, lastAt: me.lastAt, guess: me.status === 'unseen' || (me.lastHole && me.at > me.lastPlace), target: Math.round(me.target),
    },
    ahead: ahead && active(ahead) ? { hole: ahead.hole, phase: phase(ahead), frac: ahead.spotAt ? Math.round(ahead.frac * 10) / 10 : null, near: me.apart < 1.2 } : null,
    // Who is on the hole you are about to play. `measured` means a phone reported it in the last few minutes.
    look: lookAhead(course, me, groups, clock),
    others: groups.filter(g => active(g) && g.id !== id).map((g, n) => ({ key: g.id * 7 % 997, hole: g.hole, size: g.size, tee: g.walk ? null : g.tee, waiting: (g.waitingNow || 0) >= 2, frac: g.spotAt ? (g.hole === me.hole ? Math.round(g.frac * 50) / 50 : Math.round(g.frac * 10) / 10) : ZONES[phase(g)], side: g.spotAt ? g.side : 0, sure: !!g.spotAt, ahead: g === ahead, ...mark(day, g, clock), gap: me.n === g.n && me.start === g.start ? Math.round((g.at + g.frac - me.at - me.frac) * 2) / 2 : null })),
    food: settings.food.on && !me.finished ? { menu: settings.food.menu, after: me.n > 9 ? sideOf(me) : 18, ask: me.started && ((me.n > 9 && me.at >= 6 && me.at <= 8) || me.at >= me.n - 3), order: day.orders.filter(o => o.group === id).map(o => ({ after: o.after, items: o.items, state: o.state, at: o.at })).at(-1) || null } : null,
    phones: settings.phones || null,
    pings: ((own || mine).pings || []).slice(0, 20),
    together: together(day, self).map(g => ({ tee: g.walk ? null : g.tee, size: g.size })),
    upcoming, rest: me.finished ? [] : me.order.slice(me.at + 1, me.n).map((h, n) => ({ hole: h + 1, at: me.real(me.arrive[me.at + 1 + n]), wait: Math.round(me.waits[me.at + 1 + n]) })),
    messages: day.messages.filter(m => (m.to === 'all' || m.to === self || m.to === id) && !m.seen.includes(self) && now - m.at < 120 * MIN).map(m => ({ id: m.id, text: m.text, at: m.at })),
    reports: day.reports.filter(r => r.group === self && now - r.at < 45 * MIN).map(r => ({ kind: r.kind, done: !!r.done })),
  };
}

const nextTee = g => (g.lastPlace < 0 ? g.order[0] + 1 : g.lastPlace + 1 < g.n ? g.order[g.lastPlace + 1] + 1 : DONE);
function lookAhead(course, me, groups, clock) {
  if (!me.started || me.finished) return null;
  const k = me.frac < 0.6 ? me.at : Math.min(me.n - 1, me.at + 1), hole = me.order[k] + 1, mine = me.arr[k] ?? Infinity;
  const g = groups.filter(g => active(g) && g.id !== me.id && g.hole === hole && g.arr[g.at] <= mine).sort((a, b) => a.arr[a.at] - b.arr[b.at]).at(-1);
  if (!g) return { hole, zone: null };
  return { hole, zone: phase(g), measured: !!g.spotAt, out: g.spotAt ? g.frac : null, side: g.spotAt ? g.side : 0, age: g.spotAt ? Math.round((clock - g.spotAt) / 1000) : null };
}

// When each hole will next be empty, and for how long. For mowing, pins, bunkers and sprinklers.
export function groundsView(course, groups, now, real = t => t) {
  return course.holes.map((h, i) => {
    const on = groups.filter(g => active(g) && g.hole === h.hole);
    const coming = groups.filter(g => !g.finished && g.place(h.hole) >= 0 && !(g.started && reached(g, h.hole))).map(g => g.arrive[g.place(h.hole)]).filter(t => t > now - 5 * MIN).sort((a, b) => a - b);
    const clearAt = on.length ? Math.max(...on.map(g => g.done[g.at])) : now;
    // Walk forward through arrivals to find the first gap worth using.
    let from = clearAt, until = null;
    for (const t of coming) { if (t - from >= 12 * MIN) { until = t; break; } from = Math.max(from, t + h.target * MIN); }
    return { hole: h.hole, busy: on.length, next: coming.length ? real(coming[0]) : null, from: real(from), until: until === null ? null : real(until), done: !coming.length };
  });
}

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function staffView(course, day, now, time = t => new Date(t).toISOString().slice(11, 16), settings = newSettings(), closesAt = null) {
  const clock = now, { play, real } = clocks(day, now), hold = onHold(day); now = play(now);
  course = { ...course, flagAfter: settings.flagAfter };
  const groups = analyse(course, day, clock), load = holeLoad(course, groups, now), todo = [], quiet = [];
  const name = g => `${time(g.tee)} group`;
  groups.forEach((g, i) => {
    if (g.status === 'slow') {
      let stuck = 0;
      for (let b = groups.find(x => x.aheadId === g.id && active(x)), n = 0; b && n < 40; b = groups.find(x => x.aheadId === b.id && active(x)), n++) { if (b.waited >= 3 && ['waiting', 'heldup', 'slow'].includes(b.status)) stuck++; else break; }
      todo.push({ key: `slow-${g.id}`, kind: 'slow', group: g.id, hole: g.hole, rank: 100 + stuck * 20 + g.gapOpen, title: `Go see the ${name(g)} on hole ${g.hole}`,
        why: `They are ${Math.round(g.behind)} minutes behind${g.gapOpen >= 3 ? ` and ${Math.round(g.gapOpen)} minutes off the group ahead` : ', with nobody in their way'}.${stuck ? ` ${plural(stuck, 'group')} behind them ${stuck === 1 ? 'is' : 'are'} stuck.` : ''}`,
        text: 'You have open holes ahead. Please pick up the pace when you can. Thank you!' });
    }
    if (g.status === 'unseen') {
      // A quiet group only needs finding when somebody is stuck behind them. The rest share one line.
      const behind = groups.find(x => x.aheadId === g.id && active(x)), blocking = behind && behind.waitingNow >= 5;
      if (blocking || groups.filter(x => x.status === 'unseen').length === 1) todo.push({ key: `unseen-${g.id}`, kind: 'unseen', group: g.id, hole: g.hole, rank: blocking ? 72 : 30, title: `Find the ${name(g)}`,
        why: `${g.lastAt ? `Last check-in was hole ${g.lastHole} at ${time(g.lastAt)}. They should be near hole ${g.hole}.` : `They never checked in. Groups behind them put them near hole ${g.hole}.`}${blocking ? ` The ${name(behind)} is waiting behind them.` : ''}`, text: 'Please check in at your next tee so we can keep everyone moving.' });
      else quiet.push(g);
    }
    if (g.status === 'late') todo.push({ key: `late-${g.id}`, kind: 'late', group: g.id, hole: 1, rank: 35, title: `Did the ${name(g)} tee off?`, why: 'No check-in since their tee time. Start them, or take them off the sheet.' });
  });
  if (quiet.length) todo.push({ key: `quiet-${Math.floor(quiet.length / 3)}`, kind: 'quiet', groups: quiet.map(g => g.id), rank: 12, title: `${plural(quiet.length, 'group')} ${quiet.length === 1 ? 'is' : 'are'} not checking in`, why: `${quiet.slice(0, 4).map(g => time(g.tee)).join(', ')}${quiet.length > 4 ? ` and ${quiet.length - 4} more` : ''}. Nobody is stuck behind them, so this can wait. Tap them in from the ranger screen when you pass.` });
  for (const h of load) if (h.waiting >= 2 || (h.waiting === 1 && h.wait >= 10)) {
    const slow = todo.some(t => t.kind === 'slow' && Math.abs(t.hole - h.hole) <= 1);
    if (!slow) todo.push({ key: `jam-${h.hole}`, kind: 'jam', hole: h.hole, rank: 60 + h.waiting * 12, title: `Ease the backup on hole ${h.hole}`,
      why: `${plural(h.waiting, 'group')} waiting. The next group to arrive will wait about ${h.wait} minutes. ${h.par === 3 ? 'Ask the group on the green to wave the next group up.' : 'Help the group ahead clear the landing area.'}` });
  }
  const next = groups.find(g => g.status === 'scheduled' && g.tee - now < 25 * MIN && !day.groups.find(x => x.id === g.id)?.walk); // a group that starts itself has no tee time to hold
  if (next) {
    const wait = Math.round(next.waits.slice(0, 3).reduce((a, b) => a + b, 0));
    if (wait >= 6) todo.push({ key: `hold-${next.id}`, kind: 'hold', group: next.id, hole: 1, minutes: Math.min(15, wait), rank: 50 + wait, title: `Hold the ${time(next.tee)} start ${Math.min(15, wait)} minutes`, why: `If they go on time they will stand around for about ${wait} minutes on the first three holes.` });
  }
  if (closesAt) {
    const late = groups.filter(g => !g.finished && real(g.finishLow) > closesAt);
    if (late.length && closesAt - clock < 5 * 60 * MIN) todo.push({ key: `closing-${late[0].id}`, kind: 'closing', group: late[0].id, hole: late[0].hole, rank: 45, title: `${plural(late.length, 'group')} may not finish by ${time(closesAt)}`, why: `The first is the ${name(late[0])}, likely in around ${time(roundTo(real(late[0].finish), 5))}. Let them know early.`, text: `We close at ${time(closesAt)}. You may not finish all 18 today. Please check with the pro shop.` });
  }
  const orders = (day.orders || []).filter(o => o.state !== 'done').map(o => { const g = groups.find(g => g.id === o.group); return g && { ...o, tee: g.tee, hole: g.finished ? null : g.hole, due: real(g.finished ? g.finish : o.after === 9 && g.n > 9 ? (g.at >= 9 ? g.arr[9] : g.arrive[9]) : g.finish) }; }).filter(Boolean).sort((a, b) => a.due - b.due);
  for (const r of day.reports) if (!r.done) {
    const g = groups.find(g => g.id === r.group);
    if (g) todo.push({ key: `report-${r.id}`, kind: 'report', report: r.id, group: g.id, hole: r.hole || g.hole, rank: r.kind === 'hand' ? 1000 : 70, title: r.kind === 'hand' ? `The ${name(g)} needs a hand` : `${REPORTS[r.kind]}, hole ${r.hole || g.hole}`, why: `Sent by the ${name(g)} at ${time(r.at)}.` });
  }
  const open = (hold ? todo.filter(t => t.kind === 'report') : todo).filter(t => !(day.handled[t.key] && clock - day.handled[t.key] < SNOOZE * MIN)).sort((a, b) => b.rank - a.rank);
  return {
    role: 'staff', now: clock, hold: hold && { from: hold.from, why: hold.why }, course: course.id, date: day.date, key: day.key, holes: load, todo: open, unseen: day.groups.filter(g => !g.finished && !counts(g, clock)).length,
    together: day.groups.filter(g => g.joinedBy?.length).map(g => ({ lead: g.id, with: g.joinedBy.slice() })),
    groups: groups.map(g => ({ id: g.id, tee: g.tee, size: g.size, joined: g.joined, status: g.status, hole: g.hole, frac: g.frac, side: g.side, phase: phase(g), dots: g.dots, apart: g.aheadId ? Math.round(g.gapOpen) : 0, here: Math.round(g.here), seenAt: g.spotAt, start: g.start, plan: g.n, place: g.at + 1, stopped: g.stopped, times: g.started ? g.order.slice(0, g.finished ? g.n : g.at).map((h, k) => ({ hole: h + 1, took: Math.round((g.done[k] - g.arr[k]) / MIN), waited: Math.round(g.waits[k]), target: Math.round(course.holes[h].target) })) : [], behind: Math.round(g.behind), waited: Math.round(g.waited), gapOpen: Math.round(g.gapOpen), waiting: Math.ceil(g.waitingNow), finish: range(g), lastHole: g.lastHole, lastAt: g.lastAt, started: g.started, finished: g.finished })),
    grounds: groundsView(course, groups, now, real), orders, settings, pinsCrowd: crowdPins(day),
    checking: groups.filter(g => active(g) && g.status !== 'unseen').length, onCourse: groups.filter(active).length,
    feed: (day.feed || []).slice(0, 60), pace: average(course, groups), log: day.log.slice(0, 40), messages: day.messages.slice(-20).reverse().map(m => ({ ...m, seen: m.seen.length })), learned: { ...learned(course, groups, now, time), said: said(day) },
  };
}

function said(day) {
  const all = day.groups.map(g => g.said).filter(Boolean);
  return { count: all.length, enjoy: all.length ? +(all.reduce((n, s) => n + s.enjoy, 0) / all.length).toFixed(1) : null, rushed: all.filter(s => s.rushed).length, notes: all.map(s => s.note).filter(Boolean).sort() };
}

// What the day so far says about the course itself.
export function learned(course, groups, now, time) {
  const holes = course.holes.map((h, i) => {
    const through = groups.filter(g => passed(g, h.hole) >= 0).map(g => { const k = g.place(h.hole); return { wait: g.waits[k], off: g.off[k], done: g.done[k], arr: g.arr[k], real: g.real }; });
    const wait = through.reduce((n, g) => n + g.wait, 0);
    const play = through.length ? through.reduce((n, g) => n + (g.done - g.off) / MIN, 0) / through.length : null;
    const held = through.filter(g => g.wait >= 3);
    return { hole: h.hole, par: h.par, target: Math.round(h.target), play: play === null ? null : Math.round(play), wait: Math.round(wait), groups: through.length, from: held.length ? Math.min(...held.map(g => g.real(g.arr))) : null, to: held.length ? Math.max(...held.map(g => g.real(g.off))) : null, cycle: play === null ? null : play * h.clear };
  });
  const done = groups.filter(g => g.finished && g.n === course.holes.length), started = groups.filter(g => g.started), total = holes.reduce((n, h) => n + h.wait, 0), advice = [];
  const worst = [...holes].sort((a, b) => b.wait - a.wait)[0];
  if (worst && worst.wait >= 15 && worst.groups >= 3) advice.push({ title: `Put someone on hole ${worst.hole}`, why: `It cost groups ${worst.wait} minutes of waiting, mostly between ${time(worst.from)} and ${time(worst.to)}. That is ${Math.round((worst.wait / Math.max(1, total)) * 100)}% of all waiting today.` });
  const tight = holes.filter(h => h.groups >= 4 && h.cycle).sort((a, b) => b.cycle - a.cycle)[0];
  const ordered = started.filter(g => g.tee && g.start === 1).sort((a, b) => a.tee - b.tee), gaps = ordered.slice(1).map((g, i) => (g.tee - ordered[i].tee) / MIN).sort((a, b) => a - b), between = gaps[Math.floor(gaps.length / 2)];
  if (tight && between && tight.cycle > between + 0.5) advice.push({ title: `Space tee times ${Math.ceil(tight.cycle)} minutes apart`, why: `Groups start every ${Math.round(between)} minutes, but hole ${tight.hole} takes more than ${Math.floor(tight.cycle)} to clear. The line grows with every group.` });
  const seen = started.length ? started.filter(g => g.lastHole && g.lastAt).reduce((n, g) => n + Math.min(1, g.lastHole ? 1 : 0), 0) / started.length : 0;
  const quiet = started.filter(g => g.status === 'unseen').length;
  if (quiet >= 2) advice.push({ title: 'Ask for check-ins at the first tee', why: `${quiet} groups went quiet today. Finish times get wider when that happens.` });
  return { holes: holes.map(({ cycle, from, to, ...h }) => h), advice, finished: done.length, started: started.length, seen, averageRound: done.length ? Math.round(done.reduce((n, g) => n + (g.finish - g.arr[0]) / MIN, 0) / done.length) : null, totalWait: total, target: course.target };
}

// One finished day in a few numbers, for comparing days with each other.
export function summary(course, day, now) {
  const groups = analyse(course, day, now), l = learned(course, groups, clocks(day, now).play(now), () => ''), said = day.groups.map(g => g.said?.enjoy).filter(Boolean), worst = [...l.holes].sort((a, b) => b.wait - a.wait)[0];
  return { date: day.date, rounds: groups.filter(g => g.started).length, players: groups.filter(g => g.started).reduce((n, g) => n + g.size, 0), round: l.averageRound, target: l.target, wait: l.totalWait, worst: worst?.wait ? worst.hole : null, holes: l.holes.map(h => h.wait), enjoy: said.length ? +(said.reduce((a, b) => a + b, 0) / said.length).toFixed(1) : null, helped: day.log.filter(e => e.after !== null && e.before !== null && e.after < e.before - 2).length };
}

// The shadow pilot's numbers for one day: did groups check in, how early, and how much of each round was on the map. No names, no phones.
export function pilotReport(day, now) {
  const booked = day.groups.filter(g => !g.walk), joined = booked.filter(g => g.joined), played = day.groups.filter(g => g.joined && g.checks.length);
  const lead = joined.filter(g => g.joinedAt).map(g => Math.round((g.tee - g.joinedAt) / MIN)).sort((a, b) => a - b), mid = l => (l.length ? l[Math.floor((l.length - 1) / 2)] : null);
  const cover = played.map(g => { const holes = new Set(g.checks.map(c => c.hole)).size; return holes ? Math.min(1, (g.heldHoles?.length || 0) / holes) : 0; });
  return { date: day.date, asOf: now, teeTimes: booked.length, checkedIn: joined.length, noPhone: booked.filter(g => g.noPhone).length, walkUps: day.groups.filter(g => g.walk).length,
    withPhoneSpot: played.filter(g => g.heldHoles?.length).length, minutesBeforeTee: mid(lead), onMap: cover.length ? Math.round((cover.reduce((a, b) => a + b, 0) / cover.length) * 100) : null };
}
