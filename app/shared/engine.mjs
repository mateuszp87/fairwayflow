// Fairway Flow traffic engine.
// Pure functions, no I/O. The server, the demo and the tests all run this same file.
//
// The only input from golfers is "our group reached the tee of hole N at time T".
// Everything else (where a group is now, waits, finish times, the staff to-do list) is worked out here.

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

export const newDay = (date, key) => ({ date, key, groups: [], messages: [], reports: [], orders: [], handled: {}, log: [], nextId: 1 });

// Choices a course makes once and keeps from day to day. Everything optional starts switched off.
export const newSettings = () => ({
  pins: {}, // hole number -> { depth: 'front' | 'middle' | 'back', side: 'left' | 'center' | 'right' }
  food: { on: false, menu: ['Hot dog', 'Turkey sandwich', 'Breakfast burrito', 'Water', 'Sports drink'] },
  perk: { on: false, text: 'a free bucket of range balls', minutes: null },
  flagAfter: FLAG, // minutes of a group's own delay before staff are told
  closes: null, // minutes after midnight, course time
});

// ---------- Commands. Each one changes the day or throws an Error with a message people can read. ----------

const fail = text => { throw Object.assign(new Error(text), { expected: true }); };
export const findGroup = (day, id) => day.groups.find(g => g.id === id) || fail('That tee time is no longer on the sheet.');
const lastCheck = g => g.checks.at(-1) || null;

export function setTeeSheet(day, rows) {
  if (!rows.length) fail('Add at least one tee time.');
  if (rows.length > 120) fail('That is more than 120 tee times. Check the list and try again.');
  const seen = new Set();
  for (const r of rows) {
    if (!Number.isFinite(r.tee)) fail('One of the tee times could not be read.');
    if (seen.has(r.tee)) fail('Two groups have the same tee time.');
    seen.add(r.tee);
  }
  // Keep groups that already started, even if the new sheet leaves them out.
  const old = new Map(day.groups.map(g => [g.tee, g]));
  const next = rows.map(r => {
    const size = Math.max(1, Math.min(6, Math.round(r.size) || 4));
    const kept = old.get(r.tee);
    if (kept) { old.delete(r.tee); return { ...kept, size }; }
    return { id: day.nextId++, tee: r.tee, size, checks: [], joined: false, finished: null };
  });
  for (const g of old.values()) if (g.checks.length) next.push(g);
  day.groups = next.sort((a, b) => a.tee - b.tee);
}

export function checkIn(day, id, hole, at, by = 'golfer') {
  const g = findGroup(day, id), last = lastCheck(g);
  if (!Number.isInteger(hole) || hole < 1 || hole > 19) fail('Choose a hole from 1 to 18.');
  if (g.finished && by !== 'staff') fail('This round is already finished.');
  if (by !== 'staff') {
    if (at < g.tee - 20 * MIN) fail('Check-in opens 20 minutes before your tee time.');
    if (last && hole === last.hole) return g;
    if (last && hole < last.hole) fail(`You are already checked in on hole ${last.hole}. Ask staff if that is wrong.`);
    if (last && hole > last.hole + 6) fail('That is a long way ahead of your last check-in. Ask staff to move you.');
  } else {
    g.checks = g.checks.filter(c => c.hole < hole);
    g.finished = null;
  }
  if (hole === 19) g.finished = at; else g.checks.push({ hole, at, by });
  return g;
}

// A phone with location on can say how far along the hole it is, to the nearest tenth, and how far to the side, to the nearest 20 metres. Never coordinates.
export function spot(day, id, hole, frac, at, side = 0) {
  const g = findGroup(day, id), last = lastCheck(g);
  if (!last || g.finished || hole !== last.hole || !(frac >= 0 && frac <= 1)) return;
  g.spot = { hole, frac: Math.round(frac * 10) / 10, side: Number.isFinite(side) ? Math.max(-80, Math.min(80, Math.round(side / 20) * 20)) : 0, at };
}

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
  if (!['new', 'ready', 'done'].includes(state)) fail('That did not work.');
  o.state = state;
}

export function setPin(settings, hole, depth, side) {
  if (!Number.isInteger(hole) || hole < 1 || hole > 18 || !['front', 'middle', 'back'].includes(depth) || !['left', 'center', 'right'].includes(side)) fail('Pick a spot on the green.');
  settings.pins[hole] = { depth, side };
}
export function setFood(settings, on, menu) {
  const clean = [...new Set((Array.isArray(menu) ? menu : []).map(x => String(x).trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
  if (on && !clean.length) fail('Add at least one thing to the menu.');
  settings.food = { on: !!on, menu: clean };
}
// A thank-you for good pace. The limit cannot be set so low that it rewards rushing.
export function setPerk(course, settings, on, text, minutes) {
  const clean = String(text || '').trim().slice(0, 60), limit = minutes === null ? null : Math.round(minutes);
  if (on && !clean) fail('Say what golfers get.');
  if (limit !== null && !(limit >= course.target * 0.9 && limit <= 360)) fail(`Choose a time between ${Math.ceil(course.target * 0.9)} and 360 minutes. Lower than that rewards rushing.`);
  settings.perk = { on: !!on, text: clean, minutes: limit };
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
export function usePerk(day, id) { const g = findGroup(day, id); if (!g.finished) fail('They have not finished yet.'); g.perkUsed = true; }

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

export function message(day, to, text, at, by) {
  const clean = String(text || '').trim().slice(0, 160);
  if (!clean) fail('Write a message first.');
  if (to !== 'all') findGroup(day, to);
  day.messages.push({ id: day.nextId++, to, text: clean, at, by, seen: [] });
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
// Golfers get a short note when something changes that they would want to know. Never more than one every 8 minutes, unless it is about them directly.
// Staff get a running feed. Both come from comparing the day now with the day a moment ago.
function ping(g, at, kind, title, text, urgent) {
  g.pings ||= []; const last = g.pings.find(p => !p.urgent);
  if (g.pings.some(p => p.kind === kind && at - p.at < 25 * MIN) || (!urgent && last && at - last.at < 8 * MIN)) return false;
  g.pings.unshift({ id: `${g.id}-${kind}-${at}`, at, kind, title, text, urgent: !!urgent }); if (g.pings.length > 30) g.pings.pop();
  return true;
}
function news(day, at, kind, text, hole, group) { day.feed ||= []; day.feed.unshift({ id: day.nextId++, at, kind, text, hole: hole || null, group: group || null }); if (day.feed.length > 150) day.feed.pop(); }

export function watch(course, day, now, settings = newSettings(), time = t => new Date(t).toISOString().slice(11, 16)) {
  const groups = analyse({ ...course, flagAfter: settings.flagAfter }, day, now), load = holeLoad(course, groups, now), was = day.was || null, is = { g: {}, h: {} };
  let changed = false;
  groups.forEach((g, i) => {
    const real = day.groups.find(x => x.id === g.id), old = was?.g[g.id], name = `${time(g.tee)} group`, upTo = Math.min(18, g.hole + 1);
    is.g[g.id] = { status: g.status, hole: g.hole, waiting: g.waitingNow >= 2, finished: g.finished };
    if (!old) return;
    const note = (...a) => { if (ping(real, now, ...a)) changed = true; }, tell = (...a) => { news(day, now, ...a); changed = true; };
    if (g.finished && !old.finished) {
      const took = Math.round((g.finish - g.arr[0]) / MIN); tell('in', `${name} finished in ${Math.floor(took / 60)}h ${took % 60}m`, 18, g.id);
      if (perkEarned(course, settings, g)) note('perk', 'Nice pace today', `You earned ${settings.perk.text}. Your code is in the app.`, true); else note('done', 'That is the round', 'See your card and tell the course how it went.', true);
      return;
    }
    if (!active(g)) return;
    if (g.status === 'slow' && old.status !== 'slow') tell('slow', `${name} has an open hole ahead`, g.hole, g.id);
    if (old.status === 'slow' && g.status !== 'slow') tell('good', `${name} closed the gap`, g.hole, g.id);
    if (g.status === 'unseen' && old.status !== 'unseen') tell('unseen', `No check-in from the ${name} for a while`, g.hole, g.id);
    if (!real.joined) return;
    if (old.waiting && g.waitingNow < 1) note('open', 'You are up', `The ${ord(g.hole)} tee looks open. Have a look before you hit.`, true);
    else if (g.status === 'slow' && old.status !== 'slow') note('ahead', 'It is open ahead', 'The next hole is clear. Play on when you are ready.');
    else if (g.hole < 18 && g.frac >= 0.5 && g.waits[g.hole] >= 5 && !g.finished) note('wait', `About ${Math.round(g.waits[g.hole])} minutes to wait on ${upTo}`, 'No need to hurry this one.');
    if (settings.food.on && ((g.hole === 8 && old.hole < 8) || (g.hole === 17 && old.hole < 17)) && !day.orders.some(o => o.group === g.id && o.after === (g.hole <= 9 ? 9 : 18))) note('food', g.hole === 8 ? 'Hungry at the turn?' : 'Food when you finish?', `Order now and it will be ready around ${time(roundTo(g.hole === 8 ? g.arrive[9] : g.finish, 5))}.`);
    if (g.hole === 10 && old.hole < 10) { const took = Math.round((g.arr[9] - g.arr[0]) / MIN); note('turn', `Front nine in ${Math.floor(took / 60)}h ${took % 60}m`, `You should finish around ${time(roundTo(g.finish, 5))}.`); }
  });
  for (const h of load) {
    is.h[h.hole] = h.waiting >= 2 || (h.waiting === 1 && h.wait >= 10); if (!was) continue;
    if (is.h[h.hole] && !was.h[h.hole]) { news(day, now, 'jam', `Hole ${h.hole} is backing up, about ${h.wait} min to wait`, h.hole); changed = true; }
    if (!is.h[h.hole] && was.h[h.hole] && !h.waiting) { news(day, now, 'good', `Hole ${h.hole} is moving again`, h.hole); changed = true; }
    else if (was.h[h.hole] && h.waiting) is.h[h.hole] = true; // not over until the tee is empty
  }
  for (const r of day.reports) if (!r.told) { r.told = true; const g = day.groups.find(g => g.id === r.group); news(day, now, r.kind === 'hand' ? 'hand' : 'report', `${g ? `${time(g.tee)} group: ` : ''}${REPORTS[r.kind]}`, r.hole, r.group); changed = true; }
  for (const o of day.orders) { const g = day.groups.find(g => g.id === o.group); if (!g) continue; if (!o.told) { o.told = true; news(day, now, 'food', `${time(g.tee)} group ordered for the ${o.after === 9 ? 'turn' : 'finish'}`, null, g.id); changed = true; } if (o.state === 'ready' && !o.rang) { o.rang = true; ping(g, now, `ready${o.after}`, 'Your food is ready', 'Pay when you pick it up.', true); changed = true; } }
  for (const m of day.messages) if (!m.rang) { m.rang = true; for (const g of day.groups) if ((m.to === 'all' || m.to === g.id) && g.joined && !g.finished) ping(g, now, `course${m.id}`, 'From the course', m.text, true); changed = true; }
  day.was = is;
  return changed;
}
const ord = n => `${n}${['th', 'st', 'nd', 'rd'][n % 10 < 4 && Math.floor(n / 10) !== 1 ? n % 10 : 0]}`;
// The day so far against the target, per hole played, with waiting included.
function average(course, groups) { const g = groups.filter(g => g.started && !g.phantom && g.checkins > 2); return g.length ? { round: Math.round(g.reduce((n, x) => n + (x.finish - x.arr[0]) / MIN, 0) / g.length), target: course.target } : null; }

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
function spread(course, rows, now) {
  const { holes } = course, N = holes.length;
  for (const g of rows) { g.ends = new Float64Array(DRAWS); g.waitSum = new Float64Array(N); g.arrSum = new Float64Array(N); }
  for (let s = 0; s < DRAWS; s++) {
    let pOff = null, pEnd = null;
    for (const g of rows) {
      const off = g.off.slice(), end = g.done.slice();
      const speed = Math.max(0.75, g.pace + noise(s, g.id, 99) * g.paceSd);
      if (!g.finished) {
        let t = g.arr[g.from];
        for (let h = g.from; h < N; h++) {
          const o = Math.max(t, pOff ? pOff[h] + (pEnd[h] - pOff[h]) * holes[h].clear : -Infinity);
          let e = o + holes[h].target * speed * Math.max(0.6, 1 + noise(s, g.id, h) * 0.13) * MIN;
          if (pEnd && e < pEnd[h] + 2 * MIN) e = pEnd[h] + 2 * MIN; // cannot putt out until the group ahead is off the green
          if (h === g.from && g.holding && e < now) e = now + MIN;
          if (g.cap[h + 1] < e) e = Math.max(g.cap[h + 1], t + 5 * MIN);
          g.waitSum[h] += o - t; g.arrSum[h] += t;
          off[h] = o; end[h] = e; t = e;
        }
        g.ends[s] = t;
      }
      pOff = off; pEnd = end;
    }
  }
  for (const g of rows) {
    if (g.finished) continue;
    const sorted = g.ends.slice().sort();
    g.finish = sorted[DRAWS >> 1];
    g.finishLow = Math.max(now, sorted[Math.floor(DRAWS * 0.1)] - 1 * MIN);
    g.finishHigh = sorted[Math.floor(DRAWS * 0.92)] + 1 * MIN;
    for (let h = g.hole; h < N; h++) { g.waits[h] = g.waitSum[h] / DRAWS / MIN; g.arrive[h] = g.arrSum[h] / DRAWS; }
  }
}

// Playing order. Normally tee order, but if a group clearly passed another, the faster one is now ahead.
export function playingOrder(groups) {
  const order = [...groups].sort((a, b) => a.tee - b.tee);
  const passed = (a, b) => {
    const at = new Map(a.checks.map(c => [c.hole, c.at]));
    for (let i = b.checks.length - 1; i >= 0; i--) { const t = at.get(b.checks[i].hole); if (t !== undefined) return b.checks[i].hole > 1 && t - b.checks[i].at > 2 * MIN; }
    return false;
  };
  for (let n = 0; n < order.length; n++) for (let i = 0; i + 1 < order.length; i++) if (passed(order[i], order[i + 1])) [order[i], order[i + 1]] = [order[i + 1], order[i]];
  return order;
}

export function analyse(course, day, now, extra = []) {
  const { holes } = course, N = holes.length, out = [], flag = course.flagAfter ?? FLAG;
  const order = playingOrder([...day.groups, ...extra]);
  const before = [0]; // target minutes to reach each tee
  for (const h of holes) before.push(before.at(-1) + h.target);

  // If a later group has reached a tee, everyone ahead of it got there earlier. Work out the latest
  // each group can have reached each tee, from the back of the field forward.
  const caps = order.map(() => Array(N + 1).fill(Infinity));
  for (let i = order.length - 2; i >= 0; i--) {
    const own = new Map(order[i + 1].checks.map(c => [c.hole - 1, c.at]));
    for (let h = N - 1; h >= 0; h--) caps[i][h] = Math.min(own.get(h) ?? Infinity, caps[i + 1][h]) - holes[h].target * holes[h].clear * 0.9 * MIN;
  }

  for (let i = 0; i < order.length; i++) {
    const g = order[i], ahead = out.at(-1) || null;
    // arr[h] reached the tee, off[h] teed off, done[h] holed out. Index 0 is hole 1.
    const arr = Array(N + 1).fill(null), off = Array(N).fill(null), done = Array(N).fill(null);
    const checks = [...g.checks];
    const cap = caps[i];
    for (const c of checks) arr[c.hole - 1] = c.at;
    if (g.finished) arr[N] = g.finished;
    const capped = cap.findLastIndex(Number.isFinite), started = checks.length > 0 || capped >= 0;
    if (started && arr[0] === null) arr[0] = Math.min(Math.max(g.tee, ahead ? ahead.off[0] + holes[0].target * holes[0].clear * MIN : g.tee), cap[0], checks.length ? checks[0].at - 5 * MIN * (checks[0].hole - 1) : Infinity);
    // Fill holes nobody checked in on, in proportion to how long each should take.
    const last = g.finished ? N : Math.max(0, ...checks.map(c => c.hole - 1));
    if (started) {
      let a = 0;
      for (let b = 1; b <= last; b++) {
        if (arr[b] === null) continue;
        for (let k = a + 1; k < b; k++) arr[k] = arr[a] + ((arr[b] - arr[a]) * (before[k] - before[a])) / (before[b] - before[a]);
        a = b;
      }
    }
    const clearAt = h => (ahead ? ahead.off[h] + (ahead.done[h] - ahead.off[h]) * holes[h].clear : -Infinity);

    // Their own speed, with time spent waiting on the group ahead taken out.
    let played = 0, expected = 0, waited = 0;
    const waits = Array(N).fill(0);
    if (started) for (let h = 0; h < last; h++) {
      const span = arr[h + 1] - arr[h];
      let wait = Math.max(0, Math.min(clearAt(h) - arr[h], span - holes[h].target * 0.6 * MIN));
      // Walking off the green right behind the group ahead means they were held up all the way down the hole.
      if (ahead && h + 1 <= ahead.hole && arr[h + 1] - ahead.done[h] < 5 * MIN) wait = Math.max(wait, span - holes[h].target * MIN);
      off[h] = arr[h] + wait; done[h] = arr[h + 1]; waits[h] = wait / MIN;
      waited += wait / MIN; played += (span - wait) / MIN; expected += holes[h].target;
    }
    const prior = 40; // minutes of "average golfer" mixed in, so one slow hole does not swing the forecast
    const pace = Math.max(0.8, Math.min(1.6, (prior + played) / (prior + expected)));

    const realChecks = g.checks.length, steady = realChecks >= 3 && realChecks >= 0.7 * (last + 1);
    let holding = false;
    const spotted = g.spot && !g.finished && checks.length && g.spot.hole === checks.at(-1).hole && now - g.spot.at < 4 * MIN ? g.spot : null;
    // From the last known tee, play the round forward behind the group ahead.
    const begin = started ? arr[last] : Math.max(g.tee, now > g.tee + 12 * MIN ? now : g.tee);
    if (!g.finished) {
      arr[last] = begin;
      for (let h = last; h < N; h++) {
        off[h] = Math.max(arr[h], clearAt(h));
        done[h] = Math.max(off[h] + holes[h].target * pace * MIN, ahead ? ahead.done[h] + 2 * MIN : 0);
        // Their phone told us where they are on this hole, so trust that over the clock.
        if (h === last && spotted && spotted.hole === h + 1) { if (spotted.frac >= 0.1) off[h] = Math.min(off[h], spotted.at); done[h] = Math.max(now + MIN, now + (1 - spotted.frac) * holes[h].target * pace * MIN); holding = true; }
        // A group that checks in on every hole and has gone quiet is most likely still on this hole.
        if (h === last && steady && now > done[h] && now - done[h] < 10 * MIN) { done[h] = now + MIN; holding = true; }
        if (cap[h + 1] < done[h]) { off[h] = Math.min(off[h], cap[h + 1] - 5 * MIN); done[h] = Math.max(cap[h + 1], arr[h] + 5 * MIN); }
        arr[h + 1] = done[h];
        waits[h] = Math.max(0, off[h] - arr[h]) / MIN;
      }
    }

    // Where they are right now.
    let at = 0;
    while (at < N - 1 && now >= arr[at + 1]) at++;
    const finished = !!g.finished;
    const waitingNow = !finished && started && now < off[at] ? (off[at] - now) / MIN : 0;
    const seen = spotted && at + 1 === spotted.hole;
    const frac = finished ? 1 : seen ? Math.min(0.99, spotted.frac) : now < off[at] ? 0 : Math.min(0.99, (now - off[at]) / Math.max(MIN, done[at] - off[at]));
    const lastReal = g.checks.at(-1) || null;
    const seenAge = lastReal ? (now - lastReal.at) / MIN : null;
    const start = started ? arr[0] : g.tee;
    const ref = finished ? N : at; // compare with target at the tee they last reached
    const behind = Math.max(-60, (arr[ref] - start) / MIN - before[ref]) + (finished || now < off[at] || !steady ? 0 : Math.max(0, (now - off[at]) / MIN - holes[at].target));
    const waitedHere = waits.slice(0, ref).reduce((a, b) => a + b, 0) + (finished || !started ? 0 : Math.min(waits[at], Math.max(0, (now - arr[at]) / MIN)));
    // How much further back from the group ahead than when they started.
    let gapOpen = 0;
    if (ahead && started && !finished) {
      const base = (arr[0] - ahead.arr[0]) / MIN;
      const next = Math.min(N, at + 1);
      const here = (arr[at] - ahead.arr[at]) / MIN - base, soon = (Math.max(arr[next], now) - ahead.arr[next]) / MIN - base;
      gapOpen = ahead.arr[next] <= now ? Math.max(here, soon) : here;
    }
    const own = behind - waitedHere;
    // Before sending staff, use only what was measured: their last check-in, next to a group ahead we can also see.
    let blame = 0;
    if (realChecks >= 3 && !finished && (!ahead || ahead.realChecks >= 3)) {
      const r = lastReal.hole - 1, lost = (arr[r] - arr[0]) / MIN - before[r] - waits.slice(0, r).reduce((a, b) => a + b, 0);
      const gap = !ahead ? lost : ahead.finished || ahead.lastHole >= lastReal.hole ? (arr[r] - ahead.arr[r] - arr[0] + ahead.arr[0]) / MIN : 0;
      blame = at - r <= 1 ? Math.min(lost, gap + 2) : 0;
    }
    const unseen = started && !finished && seenAge > UNSEEN && at + 1 - lastReal?.hole >= 2 || (started && !lastReal && !finished);
    const late = !started && now > g.tee + 12 * MIN;
    let status = 'moving';
    if (finished) status = 'finished';
    else if (late) status = 'late';
    else if (!started) status = 'scheduled';
    else if (unseen) status = 'unseen';
    else if (waitingNow < 2 && blame >= flag && blame > waitedHere) status = 'slow';
    else if (waitingNow >= 2) status = 'waiting';
    // Late because of waiting. They are only held up while the group ahead is still close. After that they are simply playing again.
    else if (behind >= BEHIND && waitedHere >= own) status = ahead && !ahead.finished && ahead.hole + ahead.frac - at - 1 - frac < 1.2 ? 'heldup' : 'again';
    else if (behind >= BEHIND) status = 'behind';

    const finish = finished ? g.finished : done[N - 1];
    out.push({
      id: g.id, tee: g.tee, size: g.size, joined: g.joined, started, finished, status,
      hole: at + 1, frac, waitingNow, seenAge, lastHole: lastReal?.hole || null, lastAt: lastReal?.at || null,
      behind, waited: waitedHere, gapOpen, pace, finish,
      finishLow: finish, finishHigh: finish, from: last, cap, holding, realChecks, checkins: realChecks, blame, paceSd: 0.07 * Math.sqrt(prior / (prior + expected)) + 0.015,
      spotAt: seen ? spotted.at : null, side: seen ? spotted.side || 0 : 0, here: started && !finished ? (now - arr[at]) / MIN : 0, perkUsed: !!g.perkUsed,
      arr, arrive: arr.slice(), off, done, waits, phantom: !!g.phantom,
    });
  }
  spread(course, out, now);
  return out;
}

export const roundTo = (ms, minutes, how = 'round') => Math[how](ms / (minutes * MIN)) * minutes * MIN;
const range = g => g.finished ? [g.finish, g.finish] : [roundTo(g.finishLow, 5, 'floor'), roundTo(g.finishHigh, 5, 'ceil')];
const phase = g => g.waitingNow > 0 ? 'tee' : g.frac < 0.2 ? 'tee' : g.frac > 0.75 ? 'green' : 'fairway';
// Other golfers are only ever shown as being in one of three places on a hole.
const ZONES = { tee: 0.06, fairway: 0.5, green: 0.92 };
const perkLimit = (course, settings) => settings.perk.minutes ?? course.target;
const perkEarned = (course, settings, g) => settings.perk.on && g.finished && g.checkins >= 12 && (g.finish - g.arr[0]) / MIN - g.waited <= perkLimit(course, settings);
const perkCode = g => `P${((g.id * 7919 + Math.floor(g.finish / MIN)) % 9000) + 1000}`;
const active = g => g.started && !g.finished && !g.phantom;

function holeLoad(course, groups, now) {
  return course.holes.map((h, i) => {
    const here = groups.filter(g => active(g) && g.hole === h.hole);
    // What a group arriving at this tee now would wait.
    const clear = Math.max(0, ...here.map(g => (g.off[i] + (g.done[i] - g.off[i]) * h.clear - now) / MIN));
    const through = groups.filter(g => g.started && !g.phantom && (g.finished || g.hole > h.hole) && g.checkins > 2).map(g => (g.done[i] - g.arr[i]) / MIN);
    return { hole: h.hole, par: h.par, target: Math.round(h.target), average: through.length ? Math.round(through.reduce((a, b) => a + b, 0) / through.length) : null, longest: here.length ? Math.round(Math.max(...here.map(g => g.here))) : null, groups: here.length, waiting: here.filter(g => g.waitingNow >= 1).length, wait: Math.round(clear) };
  });
}

// ---------- Views. Each audience only gets what it should see. ----------

// Anyone: how busy each hole is. No tee times, no group list, no positions.
export function publicView(course, day, now) {
  const lastTee = Math.max(now, ...day.groups.map(g => g.tee + course.interval * MIN));
  const groups = analyse(course, day, now, [{ id: 0, tee: lastTee, size: 4, checks: [], joined: false, finished: null, phantom: true }]);
  const next = groups.find(g => g.phantom), on = groups.filter(active);
  return {
    role: 'public', now, course: course.id, holes: holeLoad(course, groups, now).map(h => ({ hole: h.hole, busy: h.waiting ? 2 : h.groups ? 1 : 0, wait: h.waiting ? h.wait : 0 })),
    playing: on.length, nextTee: roundTo(lastTee, 5, 'ceil'), nextRound: day.groups.length ? Math.round((next.finish - next.off[0]) / MIN) : null, target: course.target,
  };
}

// A golfer in a group: their own round in full, other groups as unlabelled markers.
export function playerView(course, day, id, now, settings = newSettings()) {
  course = { ...course, flagAfter: settings.flagAfter };
  const groups = analyse(course, day, now), i = groups.findIndex(g => g.id === id);
  if (i < 0) fail('That tee time is no longer on the sheet.');
  const me = groups[i], ahead = groups[i - 1] && !groups[i - 1].finished ? groups[i - 1] : null;
  const upcoming = [], mine = day.groups.find(g => g.id === id);
  if (!me.finished) for (let h = me.hole; h < course.holes.length && upcoming.length < 4; h++) upcoming.push({ hole: h + 1, par: course.holes[h].par, at: me.arrive[h], wait: Math.round(me.waits[h]) });
  return {
    role: 'player', now, course: course.id, holes: holeLoad(course, groups, now).map(h => ({ hole: h.hole, busy: h.waiting ? 2 : h.groups ? 1 : 0, wait: h.waiting ? h.wait : 0 })),
    pins: settings.pins,
    me: {
      id: me.id, tee: me.tee, size: me.size, status: me.status, hole: me.hole, frac: me.frac, phase: phase(me), started: me.started, finished: me.finished,
      here: Math.round(me.here), holeTarget: Math.round(course.holes[Math.min(17, me.hole - 1)].target), waiting: Math.ceil(me.waitingNow), waited: Math.round(me.waited), behind: Math.round(me.behind), gapOpen: Math.round(me.gapOpen), finish: range(me), elapsed: me.started ? Math.round(((me.finished ? me.finish : now) - me.arr[0]) / MIN) : 0,
      by: mine.by ? { at: mine.by, chance: me.finishHigh <= mine.by ? 'likely' : me.finishLow > mine.by ? 'unlikely' : 'close' } : null, rated: !!mine.said,
      lastHole: me.lastHole, lastAt: me.lastAt, guess: me.status === 'unseen' || (me.lastHole && me.hole > me.lastHole), target: course.target,
    },
    ahead: ahead && active(ahead) ? { hole: ahead.hole, phase: phase(ahead), near: ahead.hole + ahead.frac - me.hole - me.frac < 1.2 } : null,
    // Who is on the hole you are about to play. `measured` means a phone reported it in the last few minutes.
    look: lookAhead(me, groups.slice(0, i), now),
    others: groups.filter(g => active(g) && g.id !== id).map(g => ({ hole: g.hole, frac: ZONES[phase(g)], ahead: g === ahead })),
    food: settings.food.on && !me.finished ? { menu: settings.food.menu, after: me.hole <= 9 ? 9 : 18, ask: me.started && ((me.hole >= 7 && me.hole <= 9) || me.hole >= 16), order: day.orders.filter(o => o.group === id).map(o => ({ after: o.after, items: o.items, state: o.state })).at(-1) || null } : null,
    perk: settings.perk.on ? { text: settings.perk.text, minutes: perkLimit(course, settings), earned: me.finished ? perkEarned(course, settings, me) : null, code: me.finished && perkEarned(course, settings, me) ? perkCode(me) : null, used: me.perkUsed, checkins: me.checkins, spare: me.started ? Math.round(perkLimit(course, settings) - course.target - (me.behind - me.waited)) : null } : null,
    pings: (mine.pings || []).slice(0, 20),
    upcoming,
    messages: day.messages.filter(m => (m.to === 'all' || m.to === id) && !m.seen.includes(id) && now - m.at < 120 * MIN).map(m => ({ id: m.id, text: m.text, at: m.at })),
    reports: day.reports.filter(r => r.group === id && now - r.at < 45 * MIN).map(r => ({ kind: r.kind, done: !!r.done })),
  };
}

function lookAhead(me, before, now) {
  if (!me.started || me.finished) return null;
  const hole = me.frac < 0.6 ? me.hole : Math.min(18, me.hole + 1);
  const g = before.filter(g => active(g) && g.hole === hole).at(-1);
  if (!g) return { hole, zone: null };
  return { hole, zone: phase(g), measured: !!g.spotAt, out: g.spotAt ? g.frac : null, age: g.spotAt ? Math.round((now - g.spotAt) / 1000) : null };
}

// When each hole will next be empty, and for how long. For mowing, pins, bunkers and sprinklers.
export function groundsView(course, groups, now) {
  return course.holes.map((h, i) => {
    const on = groups.filter(g => active(g) && g.hole === h.hole);
    const coming = groups.filter(g => !g.finished && !(g.started && g.hole >= h.hole)).map(g => g.arrive[i]).filter(t => t > now - 5 * MIN).sort((a, b) => a - b);
    const clearAt = on.length ? Math.max(...on.map(g => g.done[i])) : now;
    // Walk forward through arrivals to find the first gap worth using.
    let from = clearAt, until = null;
    for (const t of coming) { if (t - from >= 12 * MIN) { until = t; break; } from = Math.max(from, t + h.target * MIN); }
    return { hole: h.hole, busy: on.length, next: coming[0] ?? null, from, until, done: !coming.length };
  });
}

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function staffView(course, day, now, time = t => new Date(t).toISOString().slice(11, 16), settings = newSettings(), closesAt = null) {
  course = { ...course, flagAfter: settings.flagAfter };
  const groups = analyse(course, day, now), load = holeLoad(course, groups, now), todo = [];
  const name = g => `${time(g.tee)} group`;
  groups.forEach((g, i) => {
    if (g.status === 'slow') {
      let stuck = 0;
      for (const b of groups.slice(i + 1)) { if (active(b) && b.waited >= 3 && ['waiting', 'heldup', 'slow'].includes(b.status)) stuck++; else break; }
      todo.push({ key: `slow-${g.id}`, kind: 'slow', group: g.id, hole: g.hole, rank: 100 + stuck * 20 + g.gapOpen, title: `Go see the ${name(g)} on hole ${g.hole}`,
        why: `They are ${Math.round(g.behind)} minutes behind and ${Math.round(g.gapOpen)} minutes off the group ahead.${stuck ? ` ${plural(stuck, 'group')} behind them ${stuck === 1 ? 'is' : 'are'} stuck.` : ''}`,
        text: 'You have open holes ahead. Please pick up the pace when you can. Thank you!' });
    }
    if (g.status === 'unseen') todo.push({ key: `unseen-${g.id}`, kind: 'unseen', group: g.id, hole: g.hole, rank: 40 + Math.min(30, g.seenAge || 0), title: `Find the ${name(g)}`,
      why: g.lastAt ? `Last check-in was hole ${g.lastHole} at ${time(g.lastAt)}. They should be near hole ${g.hole}.` : `They never checked in. Groups behind them put them near hole ${g.hole}.`, text: 'Please check in at your next tee so we can keep everyone moving.' });
    if (g.status === 'late') todo.push({ key: `late-${g.id}`, kind: 'late', group: g.id, hole: 1, rank: 35, title: `Did the ${name(g)} tee off?`, why: 'No check-in since their tee time. Start them, or take them off the sheet.' });
  });
  for (const h of load) if (h.waiting >= 2 || (h.waiting === 1 && h.wait >= 10)) {
    const slow = todo.some(t => t.kind === 'slow' && Math.abs(t.hole - h.hole) <= 1);
    if (!slow) todo.push({ key: `jam-${h.hole}`, kind: 'jam', hole: h.hole, rank: 60 + h.waiting * 12, title: `Ease the backup on hole ${h.hole}`,
      why: `${plural(h.waiting, 'group')} waiting. The next group to arrive will wait about ${h.wait} minutes. ${h.par === 3 ? 'Ask the group on the green to wave the next group up.' : 'Help the group ahead clear the landing area.'}` });
  }
  const next = groups.find(g => g.status === 'scheduled' && g.tee - now < 25 * MIN);
  if (next) {
    const wait = Math.round(next.waits[0] + next.waits[1] + next.waits[2]);
    if (wait >= 6) todo.push({ key: `hold-${next.id}`, kind: 'hold', group: next.id, hole: 1, minutes: Math.min(15, wait), rank: 50 + wait, title: `Hold the ${time(next.tee)} start ${Math.min(15, wait)} minutes`, why: `If they go on time they will stand around for about ${wait} minutes on the first three holes.` });
  }
  if (closesAt) {
    const late = groups.filter(g => !g.finished && g.finishLow > closesAt);
    if (late.length && closesAt - now < 5 * 60 * MIN) todo.push({ key: `closing-${late[0].id}`, kind: 'closing', group: late[0].id, hole: late[0].hole, rank: 45, title: `${plural(late.length, 'group')} may not finish by ${time(closesAt)}`, why: `The first is the ${name(late[0])}, likely in around ${time(roundTo(late[0].finish, 5))}. Let them know early.`, text: `We close at ${time(closesAt)}. You may not finish all 18 today. Please check with the pro shop.` });
  }
  const orders = (day.orders || []).filter(o => o.state !== 'done').map(o => { const g = groups.find(g => g.id === o.group); return g && { ...o, tee: g.tee, hole: g.finished ? null : g.hole, due: g.finished ? g.finish : o.after === 9 ? (g.hole > 9 ? g.arr[9] : g.arrive[9]) : g.finish }; }).filter(Boolean).sort((a, b) => a.due - b.due);
  for (const r of day.reports) if (!r.done) {
    const g = groups.find(g => g.id === r.group);
    if (g) todo.push({ key: `report-${r.id}`, kind: 'report', report: r.id, group: g.id, hole: r.hole || g.hole, rank: r.kind === 'hand' ? 1000 : 70, title: r.kind === 'hand' ? `The ${name(g)} needs a hand` : `${REPORTS[r.kind]}, hole ${r.hole || g.hole}`, why: `Sent by the ${name(g)} at ${time(r.at)}.` });
  }
  const open = todo.filter(t => !(day.handled[t.key] && now - day.handled[t.key] < SNOOZE * MIN)).sort((a, b) => b.rank - a.rank);
  return {
    role: 'staff', now, course: course.id, date: day.date, key: day.key, holes: load, todo: open,
    groups: groups.map(g => ({ id: g.id, tee: g.tee, size: g.size, joined: g.joined, status: g.status, hole: g.hole, frac: g.frac, side: g.side, phase: phase(g), here: Math.round(g.here), seenAt: g.spotAt, times: g.started ? course.holes.slice(0, g.finished ? 18 : g.hole - 1).map((h, i) => ({ hole: h.hole, took: Math.round((g.done[i] - g.arr[i]) / MIN), waited: Math.round(g.waits[i]), target: Math.round(h.target) })) : [], behind: Math.round(g.behind), waited: Math.round(g.waited), gapOpen: Math.round(g.gapOpen), waiting: Math.ceil(g.waitingNow), finish: range(g), lastHole: g.lastHole, lastAt: g.lastAt, started: g.started, finished: g.finished })),
    grounds: groundsView(course, groups, now), orders, settings,
    checking: groups.filter(g => active(g) && g.status !== 'unseen').length, onCourse: groups.filter(active).length,
    perks: groups.filter(g => perkEarned(course, settings, g)).map(g => ({ id: g.id, tee: g.tee, code: perkCode(g), used: g.perkUsed })),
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
    const through = groups.filter(g => g.started && (g.finished || g.hole > h.hole));
    const wait = through.reduce((n, g) => n + g.waits[i], 0);
    const play = through.length ? through.reduce((n, g) => n + (g.done[i] - g.off[i]) / MIN, 0) / through.length : null;
    const held = through.filter(g => g.waits[i] >= 3);
    return { hole: h.hole, par: h.par, target: Math.round(h.target), play: play === null ? null : Math.round(play), wait: Math.round(wait), groups: through.length, from: held.length ? Math.min(...held.map(g => g.arr[i])) : null, to: held.length ? Math.max(...held.map(g => g.off[i])) : null, cycle: play === null ? null : play * h.clear };
  });
  const done = groups.filter(g => g.finished), started = groups.filter(g => g.started), total = holes.reduce((n, h) => n + h.wait, 0), advice = [];
  const worst = [...holes].sort((a, b) => b.wait - a.wait)[0];
  if (worst && worst.wait >= 15 && worst.groups >= 3) advice.push({ title: `Put someone on hole ${worst.hole}`, why: `It cost groups ${worst.wait} minutes of waiting, mostly between ${time(worst.from)} and ${time(worst.to)}. That is ${Math.round((worst.wait / Math.max(1, total)) * 100)}% of all waiting today.` });
  const tight = holes.filter(h => h.groups >= 4 && h.cycle).sort((a, b) => b.cycle - a.cycle)[0];
  const ordered = started.filter(g => g.tee).sort((a, b) => a.tee - b.tee), gaps = ordered.slice(1).map((g, i) => (g.tee - ordered[i].tee) / MIN).sort((a, b) => a - b), between = gaps[Math.floor(gaps.length / 2)];
  if (tight && between && tight.cycle > between + 0.5) advice.push({ title: `Space tee times ${Math.ceil(tight.cycle)} minutes apart`, why: `Groups start every ${Math.round(between)} minutes, but hole ${tight.hole} takes more than ${Math.floor(tight.cycle)} to clear. The line grows with every group.` });
  const seen = started.length ? started.filter(g => g.lastHole && g.lastAt).reduce((n, g) => n + Math.min(1, g.lastHole ? 1 : 0), 0) / started.length : 0;
  const quiet = started.filter(g => g.status === 'unseen').length;
  if (quiet >= 2) advice.push({ title: 'Ask for check-ins at the first tee', why: `${quiet} groups went quiet today. Finish times get wider when that happens.` });
  return { holes: holes.map(({ cycle, from, to, ...h }) => h), advice, finished: done.length, started: started.length, seen, averageRound: done.length ? Math.round(done.reduce((n, g) => n + (g.finish - g.arr[0]) / MIN, 0) / done.length) : null, totalWait: total, target: course.target };
}
