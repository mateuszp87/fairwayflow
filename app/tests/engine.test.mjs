import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../shared/engine.mjs';
import { Sim } from '../shared/sim.mjs';
import { demoDay, demoReact, demoSettings, demoSpots } from '../shared/demo.mjs';
import { backtest } from './backtest.mjs';

const { MIN } = E, T0 = Date.UTC(2026, 5, 1, 15);
const course = E.makeCourse(JSON.parse(fs.readFileSync(new URL('../public/maps/bandon.json', import.meta.url))));
const sheet = (n, every = 10) => { const d = E.newDay('2026-06-01', 'KEY'); E.setTeeSheet(d, Array.from({ length: n }, (_, i) => ({ tee: T0 + i * every * MIN, size: 4 }))); return d; };

test('hole targets add up to the course target', () => assert.equal(Math.round(course.holes.reduce((n, h) => n + h.target, 0)), course.target));

test('groups never jump backwards, never pass each other, and always finish', () => {
  const day = sheet(12), sim = new Sim(course, day, { seed: 5, checkRate: 1 }), last = new Map();
  for (let t = T0; t < T0 + 620 * MIN; t += 2 * MIN) {
    sim.run(t);
    const on = E.analyse(course, day, t);
    on.forEach((g, i) => {
      const spot = g.finished ? 19 : g.started ? g.hole + g.frac : 0;
      assert.ok(spot >= (last.get(g.id) ?? 0) - 0.35, `group ${g.id} went from ${last.get(g.id)} to ${spot}`);
      last.set(g.id, spot);
      if (i && g.started && !on[i - 1].finished) assert.ok(g.hole <= on[i - 1].hole, 'passed the group ahead');
    });
  }
  assert.ok(day.groups.every(g => g.finished));
  assert.equal(E.staffView(course, day, T0 + 620 * MIN).groups.filter(g => g.started && !g.finished).length, 0);
});

test('the finish time moves later when the group ahead is slow', () => {
  const run = slow => { const day = sheet(6), sim = new Sim(course, day, { seed: 2, checkRate: 1, slow }); sim.run(T0 + 150 * MIN); return E.analyse(course, day, T0 + 150 * MIN)[4].finish; };
  assert.ok(run({ index: 3, from: 3, to: 15, times: 1.5 }) - run(null) > 15 * MIN);
});

test('a group stuck behind a slow one is held up, not blamed', () => {
  const day = sheet(10), sim = new Sim(course, day, { seed: 4, checkRate: 1, slow: { index: 3, from: 4, to: 14, times: 1.6 } });
  let caught = false;
  for (let t = T0 + 90 * MIN; t < T0 + 240 * MIN; t += 3 * MIN) {
    sim.run(t);
    const g = E.analyse(course, day, t), todo = E.staffView(course, day, t).todo.filter(x => x.kind === 'slow');
    if (todo.some(x => x.group === day.groups[3].id)) caught = true;
    assert.notEqual(g[4].status, 'slow');
  }
  assert.ok(caught, 'the slow group reached the to-do list');
});

test('a group that goes quiet is estimated, and shows up for staff to find', () => {
  const day = sheet(3);
  for (const g of day.groups) E.checkIn(day, g.id, 1, g.tee);
  const now = T0 + 80 * MIN, g = E.analyse(course, day, now)[0];
  assert.ok(g.hole >= 5 && g.hole <= 8);
  assert.equal(g.status, 'unseen');
  assert.ok(E.staffView(course, day, now).todo.some(t => t.key === `unseen-${g.id}`));
});

test('a later group checking in further on pulls a quiet group forward', () => {
  const day = sheet(2), [a, b] = day.groups;
  E.checkIn(day, a.id, 1, a.tee); E.checkIn(day, b.id, 1, b.tee);
  for (let h = 2; h <= 6; h++) E.checkIn(day, b.id, h, b.tee + (h - 1) * 9 * MIN);
  assert.ok(E.analyse(course, day, b.tee + 46 * MIN)[0].hole >= 6);
});

test('when a group is let through, the order swaps', () => {
  const day = sheet(2), [a, b] = day.groups;
  for (let h = 1; h <= 4; h++) { E.checkIn(day, a.id, h, a.tee + (h - 1) * 20 * MIN); E.checkIn(day, b.id, h, b.tee + (h - 1) * 12 * MIN); }
  assert.deepEqual(E.playingOrder(day.groups).map(g => g.id), [b.id, a.id]);
});

test('check-ins are guarded', () => {
  const day = sheet(1), g = day.groups[0];
  assert.throws(() => E.checkIn(day, g.id, 1, g.tee - 40 * MIN), /20 minutes/);
  E.checkIn(day, g.id, 3, g.tee + 30 * MIN);
  assert.throws(() => E.checkIn(day, g.id, 2, g.tee + 31 * MIN), /already checked in/);
  assert.throws(() => E.checkIn(day, g.id, 19, g.tee + 32 * MIN), /long way ahead/);
  assert.throws(() => E.checkIn(day, g.id, 2.5, g.tee), /hole from 1 to 18/);
  assert.throws(() => E.checkIn(day, 999, 2, g.tee), /no longer/);
  E.checkIn(day, g.id, 3, g.tee + 33 * MIN);
  assert.equal(g.checks.length, 1, 'a double tap counts once');
  E.checkIn(day, g.id, 2, g.tee + 34 * MIN, 'staff');
  assert.equal(g.checks.at(-1).hole, 2, 'staff can correct it');
});

test('saving the tee sheet again keeps groups that already started', () => {
  const day = sheet(3), g = day.groups[0];
  E.checkIn(day, g.id, 1, g.tee);
  E.setTeeSheet(day, [{ tee: T0 + 60 * MIN, size: 2 }]);
  assert.deepEqual(day.groups.map(x => x.tee), [T0, T0 + 60 * MIN]);
  assert.throws(() => E.setTeeSheet(day, [{ tee: T0, size: 4 }, { tee: T0, size: 4 }]), /same tee time/);
  assert.throws(() => E.setTeeSheet(day, [{ tee: NaN }]), /could not be read/);
});

test('holding a start moves later groups only if they would collide', () => {
  const day = sheet(3);
  E.holdStart(day, day.groups[0].id, 8);
  assert.deepEqual(day.groups.map(g => (g.tee - T0) / MIN), [8, 14, 20]);
});

test('each audience sees only what it should', () => {
  const { day, sim } = demoDay(course, T0, '2026-06-01', 'SECRET'), now = sim.now;
  const open = JSON.stringify(E.publicView(course, day, now)), mine = E.playerView(course, day, day.groups[6].id, now), text = JSON.stringify(mine);
  assert.ok(!open.includes('SECRET') && !open.includes('"tee"') && !open.includes('frac'));
  assert.ok(!text.includes('SECRET'));
  assert.ok(mine.others.every(o => Object.keys(o).sort().join() === 'ahead,frac,hole'));
});

test('handling a to-do logs it, hides it, and later says if the gap closed', () => {
  const { day, sim } = demoDay(course, T0, '2026-06-01', 'K');
  const todo = E.staffView(course, day, sim.now).todo.find(t => t.kind === 'slow');
  E.handle(course, day, todo.key, 'Went to see them', sim.now, 'Sam', () => '8:20');
  assert.match(day.log[0].title, /8:20/);
  assert.ok(!E.staffView(course, day, sim.now).todo.some(t => t.key === todo.key));
  assert.throws(() => E.handle(course, day, todo.key, 'Again', sim.now, 'Ana'), /already took care/);
  sim.encourage(todo.group); sim.run(sim.now + 25 * MIN);
  assert.ok(E.tick(course, day, sim.now));
  assert.ok(day.log[0].after < day.log[0].before);
});

test('forecasts stay accurate on simulated days', () => {
  const r = backtest({ days: 30, checkRate: 0.9 });
  assert.ok(r.turn.averageMiss < 8, `average miss at the turn: ${r.turn.averageMiss}`);
  assert.ok(r.turn.insideRange > 80, `inside the range: ${r.turn.insideRange}%`);
  assert.ok(r.fairFlags >= 75, `fair flags: ${r.fairFlags}%`);
});

const open = () => { const s = E.newSettings(); s.food.on = true; return s; };
const started = (n = 2) => { const day = sheet(n); for (const g of day.groups) E.checkIn(day, g.id, 1, g.tee); return day; };

test('food orders check the menu, can be changed, and arrive when the group does', () => {
  const day = started(), g = day.groups[0].id, s = open(), now = T0 + 5 * MIN;
  assert.throws(() => E.order(day, E.newSettings(), g, [{ name: 'Hot dog', n: 1 }], now, 9), /not taking food/);
  assert.throws(() => E.order(day, s, g, [{ name: 'Lobster', n: 1 }, { name: 'Water', n: -2 }], now, 9), /at least one/);
  E.order(day, s, g, [{ name: 'Hot dog', n: 1 }], now, 9); E.order(day, s, g, [{ name: 'Hot dog', n: 3 }], now, 9);
  const [o] = E.staffView(course, day, now, undefined, s).orders;
  assert.equal(day.orders.length, 1); assert.equal(o.items[0].n, 3);
  assert.ok(o.due > T0 + 90 * MIN && o.due < T0 + 170 * MIN, 'due around the end of hole 9');
  E.orderState(day, o.id, 'ready');
  assert.throws(() => E.order(day, s, g, [{ name: 'Hot dog', n: 1 }], now, 9), /already started/);
});

test('other golfers are only placed at the tee, in the fairway or by the green', () => {
  const { day, sim } = demoDay(course, T0, '2026-06-01', 'K'), v = E.playerView(course, day, day.groups[6].id, sim.now);
  assert.ok(v.others.length > 5);
  assert.ok(v.others.every(o => [0.06, 0.5, 0.92].includes(o.frac)));
  assert.ok(!JSON.stringify(v).includes('"slow"'), 'golfers are never told which group is slow');
});

test('a phone report places a group on its hole, then goes stale', () => {
  const day = started(), [a, b] = day.groups;
  E.checkIn(day, b.id, 2, b.tee + 15 * MIN); E.checkIn(day, a.id, 2, a.tee + 13 * MIN); E.checkIn(day, a.id, 3, a.tee + 26 * MIN); E.checkIn(day, b.id, 3, b.tee + 30 * MIN);
  const now = b.tee + 31 * MIN;
  E.spot(day, a.id, 3, 0.72, now);
  assert.equal(a.spot.frac, 0.7, 'rounded to the nearest tenth');
  const look = E.playerView(course, day, b.id, now + 30_000).look;
  assert.deepEqual([look.hole, look.measured, look.out], [3, true, 0.7]);
  E.spot(day, a.id, 9, 0.5, now); assert.equal(a.spot.hole, 3, 'ignores a hole they are not on');
  assert.equal(E.analyse(course, day, now + 10 * MIN)[0].spotAt, null);
});

test('a good pace thank-you leaves out waiting, needs real check-ins, and cannot reward rushing', () => {
  const s = E.newSettings();
  assert.throws(() => E.setPerk(course, s, true, 'range balls', 150), /rushing/);
  assert.throws(() => E.setPerk(course, s, true, ' ', null), /what golfers get/);
  E.setPerk(course, s, true, 'range balls', null);
  const day = sheet(1), g = day.groups[0];
  E.checkIn(day, g.id, 1, g.tee); for (let h = 4; h <= 16; h += 4) E.checkIn(day, g.id, h, g.tee + h * 10 * MIN);
  E.checkIn(day, g.id, 19, g.tee + 200 * MIN);
  assert.equal(E.playerView(course, day, g.id, g.tee + 201 * MIN, s).perk.earned, false, 'five check-ins are not enough');
  const day2 = sheet(1), k = day2.groups[0];
  for (let h = 1; h <= 18; h++) E.checkIn(day2, k.id, h, k.tee + (h - 1) * 13 * MIN);
  E.checkIn(day2, k.id, 19, k.tee + 235 * MIN);
  const perk = E.playerView(course, day2, k.id, k.tee + 236 * MIN, s).perk;
  assert.equal(perk.earned, true); assert.equal(E.staffView(course, day2, k.tee + 236 * MIN, undefined, s).perks[0].code, perk.code);
});

test('the grounds crew sees which holes are clear and for how long', () => {
  const day = started(2), now = T0 + 12 * MIN, g = E.staffView(course, day, now).grounds;
  assert.ok(g[0].busy >= 1);
  assert.ok(g[17].busy === 0 && g[17].next > now + 150 * MIN, 'hole 18 is clear for hours');
  for (const h of g) if (h.until) assert.ok(h.until - h.from >= 12 * MIN);
});

test('a finish-by time is judged against the range, and stays private', () => {
  const day = started(), g = day.groups[0], now = T0 + 10 * MIN, chance = at => { E.finishBy(day, g.id, at); return E.playerView(course, day, g.id, now).me.by?.chance; };
  assert.equal(chance(T0 + 400 * MIN), 'likely'); assert.equal(chance(T0 + 60 * MIN), 'unlikely');
  const mid = E.analyse(course, day, now)[0].finish; assert.equal(chance(mid), 'close');
  assert.ok(!JSON.stringify(E.staffView(course, day, now).groups).includes('"by"'));
  assert.equal(chance(null), undefined); assert.throws(() => E.finishBy(day, g.id, NaN), /Pick a time/);
});

test('round ratings reach staff without the tee time', () => {
  const day = started(1), g = day.groups[0];
  assert.throws(() => E.feedback(day, g.id, 4, false, ''), /when you finish/);
  E.checkIn(day, g.id, 19, g.tee + 240 * MIN, 'staff'); assert.throws(() => E.feedback(day, g.id, 9), /1 to 5/);
  E.feedback(day, g.id, 4, true, 'Hole 6 was slow');
  assert.deepEqual(E.staffView(course, day, g.tee + 241 * MIN).learned.said, { count: 1, enjoy: 4, rushed: 1, notes: ['Hole 6 was slow'] });
});

test('staff choose when to be told, and hear early about closing time', () => {
  const s = E.newSettings(); assert.throws(() => E.setRules(s, 3, null), /8 and 30/); assert.throws(() => E.setRules(s, 12, 60), /closing time/);
  const { day, sim } = demoDay(course, T0, '2026-06-01', 'K'), has = (kind, set, closes) => E.staffView(course, day, sim.now, undefined, set, closes).todo.some(t => t.kind === kind);
  assert.ok(has('slow', s)); E.setRules(s, 30, 1080); assert.ok(!has('slow', s));
  assert.ok(!has('closing', s, T0 + 900 * MIN)); assert.ok(has('closing', s, T0 + 300 * MIN));
});

// The practice morning on the public site, played to the end with or without one message to the slow group.
function morning(help) {
  const { day, sim } = demoDay(course, Date.UTC(2026, 5, 13, 14, 30), '2026-06-13', 'DEMO'), settings = demoSettings(), clock = t => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' }).format(t).replace(/\s?[AP]M/, '');
  let now = sim.now; demoSpots(sim, day, now);
  const go = min => { for (let i = 0; i < min; i++) { now += MIN; sim.run(now); demoSpots(sim, day, now); E.tick(course, day, now); } }, staff = () => E.staffView(course, day, now, clock, settings), me = () => E.playerView(course, day, day.groups[6].id, now, settings).me;
  go(1); const top = staff().todo.find(t => t.kind === 'slow');
  if (help) { E.handle(course, day, top.key, 'Sent a message', now, 'You', clock); demoReact(sim, { type: 'message', group: top.group }, now); }
  return { go, staff, me, clock };
}

test('the two endings on the home page are what the engine really gives', () => {
  const home = fs.readFileSync(new URL('../site/pages/home.html', import.meta.url), 'utf8'), end = [true, false].map(help => { const m = morning(help); m.go(273); return { at: m.clock(m.me().finish[0]), waited: Math.round(m.me().waited) }; });
  assert.ok(home.includes(`<td>${end[0].at}</td><td>${end[1].at}</td>`), JSON.stringify(end));
  assert.ok(home.includes(`<td>${end[0].waited} min</td><td>${end[1].waited} min</td>`), JSON.stringify(end));
});

test('a group that was stuck stops being held up once the way is clear', () => {
  const m = morning(true); assert.equal(m.me().status, 'heldup');
  m.go(62); assert.equal(m.me().status, 'again'); assert.equal(m.staff().holes.filter(h => h.waiting).length, 0);
});
