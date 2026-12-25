// Groups that join up on the course become one for pace, and split off again the same way.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeCourse, newDay, setTeeSheet, checkIn, watch, playerView, staffView, unjoin, joinUp, MIN } from '../shared/engine.mjs';

const course = makeCourse(JSON.parse(fs.readFileSync(new URL('../public/maps/bandon.json', import.meta.url))));
const t0 = Date.UTC(2026, 3, 4, 16);
function morning() {
  const day = newDay('2026-04-04', 'K');
  setTeeSheet(day, [{ tee: t0, size: 2 }, { tee: t0 + 10 * MIN, size: 2 }, { tee: t0 + 20 * MIN, size: 4 }]);
  const [a, b, c] = day.groups;
  return { day, a, b, c };
}
const at = m => t0 + m * MIN;

test('two groups on the same holes within a few minutes, two holes in a row, join up', () => {
  const { day, a, b } = morning();
  checkIn(day, a.id, 1, at(0), 'gps'); checkIn(day, b.id, 1, at(10), 'gps');
  checkIn(day, a.id, 2, at(24), 'gps'); checkIn(day, b.id, 2, at(25), 'gps');
  assert.equal(joinUp(day, at(26)).length, 0, 'one hole together is not enough');
  checkIn(day, a.id, 3, at(38), 'gps'); checkIn(day, b.id, 3, at(39), 'gps');
  const out = joinUp(day, at(40));
  assert.equal(out.length, 1); assert.equal(out[0].kind, 'join');
  assert.equal(b.joinedTo, a.id); assert.deepEqual(a.joinedBy, [b.id]);
});

test('groups waiting on a backed-up tee do not join', () => {
  const { day, a, b } = morning();
  checkIn(day, a.id, 1, at(0), 'gps'); checkIn(day, b.id, 1, at(10), 'gps');
  checkIn(day, a.id, 2, at(20), 'gps'); checkIn(day, b.id, 2, at(22), 'gps'); // b caught up while a waited
  checkIn(day, a.id, 3, at(34), 'gps'); checkIn(day, b.id, 3, at(46), 'gps'); // a teed off and left first
  assert.equal(joinUp(day, at(47)).length, 0);
});

test('joined groups count as one: the follower drops off the list and the lead carries both', () => {
  const { day, a, b } = morning();
  for (const [h, m] of [[1, 0], [2, 24], [3, 38]]) { checkIn(day, a.id, h, at(m), 'gps'); checkIn(day, b.id, h, at(h === 1 ? 10 : m + 1), 'gps'); }
  watch(course, day, at(40)); watch(course, day, at(41));
  const staff = staffView(course, day, at(41));
  assert.ok(!staff.groups.some(g => g.id === b.id), 'the follower is not a separate group');
  assert.equal(staff.groups.find(g => g.id === a.id).size, 4);
  assert.deepEqual(staff.together, [{ lead: a.id, with: [b.id] }]);
  const mine = playerView(course, day, b.id, at(41));
  assert.equal(mine.me.id, a.id, 'the follower sees the shared round');
  assert.deepEqual(Object.keys(mine.together[0]).sort(), ['size', 'tee'], 'only a tee time and a size, never a name');
  assert.ok(mine.pings.some(p => p.kind === 'join'), 'the follower is told');
  assert.ok(day.feed.some(f => f.kind === 'join'), 'the course is told');
});

test('undo splits them and they are not joined again that day', () => {
  const { day, a, b } = morning();
  for (const [h, m] of [[1, 0], [2, 24], [3, 38]]) { checkIn(day, a.id, h, at(m), 'gps'); checkIn(day, b.id, h, at(h === 1 ? 10 : m + 1), 'gps'); }
  joinUp(day, at(40));
  unjoin(day, b.id);
  assert.equal(b.joinedTo, undefined); assert.equal(a.joinedBy, undefined);
  checkIn(day, a.id, 4, at(52), 'gps'); checkIn(day, b.id, 4, at(53), 'gps');
  assert.equal(joinUp(day, at(54)).length, 0);
  assert.throws(() => unjoin(day, b.id), /not playing with another/);
});

test('splitting off works the same way: two holes apart and they are separate again', () => {
  const { day, a, b } = morning();
  for (const [h, m] of [[1, 0], [2, 24], [3, 38]]) { checkIn(day, a.id, h, at(m), 'gps'); checkIn(day, b.id, h, at(h === 1 ? 10 : m + 1), 'gps'); }
  joinUp(day, at(40));
  checkIn(day, a.id, 4, at(50), 'gps'); checkIn(day, a.id, 5, at(62), 'gps');
  checkIn(day, b.id, 4, at(58), 'gps'); // b stopped for food, a played on
  assert.equal(joinUp(day, at(63)).length, 0, 'one hole apart is not a split');
  checkIn(day, a.id, 6, at(75), 'gps');
  const out = joinUp(day, at(76));
  assert.equal(out[0]?.kind, 'split'); assert.equal(b.joinedTo, undefined);
});

test('only two groups join at a time, and never more than eight players', () => {
  const day = newDay('2026-04-04', 'K');
  setTeeSheet(day, [{ tee: t0, size: 4 }, { tee: t0 + 10 * MIN, size: 2 }, { tee: t0 + 20 * MIN, size: 2 }, { tee: t0 + 30 * MIN, size: 4 }]);
  const [a, b, c, d] = day.groups;
  for (const g of [a, b, c, d]) { checkIn(day, g.id, 1, at(30), 'gps'); checkIn(day, g.id, 2, at(42), 'gps'); checkIn(day, g.id, 3, at(55), 'gps'); }
  joinUp(day, at(56));
  assert.equal(b.joinedTo, a.id); assert.deepEqual(a.joinedBy, [b.id]);
  assert.equal(d.joinedTo, c.id, 'the next two pair up with each other instead');
});
