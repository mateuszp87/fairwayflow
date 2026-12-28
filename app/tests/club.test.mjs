// The Clubhouse only says what it can read for sure: listed hours, the turn, sunset.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHours, hoursAt, turnFor, sunset, clockOf } from '../shared/club.mjs';

const TZ = 'America/Los_Angeles', at = (iso) => new Date(iso).getTime(); // a Tuesday in Pacific time below
test('plain weekly hours are read, later rules win, and anything unusual is not guessed at', () => {
  assert.deepEqual(parseHours('Mo-Su 07:00-18:00')[2], [[420, 1080]]);
  const w = parseHours('Mo-Fr 08:00-17:00; Sa,Su 07:00-19:00'); assert.deepEqual(w[1], [[480, 1020]]); assert.deepEqual(w[0], [[420, 1140]]);
  assert.deepEqual(parseHours('Mo-Su 07:00-19:00; Mo off')[1], []);
  assert.deepEqual(parseHours('Fr-Mo 06:30-20:00')[0], [[390, 1200]]); assert.deepEqual(parseHours('Fr-Mo 06:30-20:00')[3], []);
  assert.deepEqual(parseHours('24/7')[4], [[0, 1440]]);
  assert.deepEqual(parseHours('Mo-Su 07:00-11:00, 12:00-18:00')[3], [[420, 660], [720, 1080]]);
  for (const s of ['', null, 'Apr-Oct: Mo-Su 07:00-19:00', 'Mo-Su sunrise-sunset', 'Mo-Su 07:00-18:00; PH off', 'Mo-Su 18:00-02:00', 'Mo-Su 07:00-18:00 "call ahead"', 'dawn to dusk', 'Mo-Su 7am-6pm', 'Mo-Su 07:00-11:00, 10:00-18:00', 'Mx 07:00-18:00'])
    assert.equal(parseHours(s), null, String(s));
});
test('open, closing soon, opening later or ended, in the course time zone', () => {
  const h = 'Mo-Su 07:00-18:00';
  assert.deepEqual([hoursAt(h, at('2026-06-02T19:00:00Z'), TZ).said, hoursAt(h, at('2026-06-02T19:00:00Z'), TZ).open], ['Open until 6 PM', true]); // noon
  const soon = hoursAt(h, at('2026-06-03T00:40:00Z'), TZ); assert.equal(soon.said, 'Closes at 6 PM'); assert.equal(soon.left, 20); assert.equal(soon.soon, true); // 5:40 PM
  assert.equal(hoursAt(h, at('2026-06-02T13:30:00Z'), TZ).said, 'Opens at 7 AM'); // 6:30 AM
  const ended = hoursAt(h, at('2026-06-03T02:00:00Z'), TZ); assert.equal(ended.said, 'Listed hours ended at 6 PM'); assert.equal(ended.ended, 1080); // 7 PM
  assert.equal(hoursAt('Mo-Sa 07:00-18:00; Su off', at('2026-06-07T19:00:00Z'), TZ).said, 'Closed today, by its listed hours'); // Sunday
  assert.equal(hoursAt('Mo-Su 06:30-19:30', at('2026-06-02T19:00:00Z'), TZ).said, 'Open until 7:30 PM');
  assert.equal(hoursAt('Mo-Su 07:00-18:00; PH off', at('2026-06-02T19:00:00Z'), TZ), null);
  assert.equal(hoursAt(undefined, Date.now(), TZ), null);
  assert.equal(clockOf(720), 'noon'); assert.equal(clockOf(1440), 'midnight'); assert.equal(clockOf(390), '6:30 AM');
});
test('the turn shows on the three holes before it, only on 18-hole rounds, and only with a real estimate', () => {
  const front = Array.from({ length: 18 }, (_, i) => i + 1), now = 1e12, rest = new Map([[10, { at: now + 25 * 60_000 }], [1, { at: now + 30 * 60_000 }]]);
  for (const hole of [1, 6, 10, 14]) assert.equal(turnFor({ order: front, hole, rest, now }), null, `hole ${hole}`);
  for (const hole of [7, 8, 9]) assert.deepEqual(turnFor({ order: front, hole, rest, now }), { hole: 10, at: now + 25 * 60_000 });
  const back = [...front.slice(9), ...front.slice(0, 9)]; assert.equal(turnFor({ order: back, hole: 17, rest, now }).hole, 1); assert.equal(turnFor({ order: back, hole: 8, rest, now }), null);
  assert.equal(turnFor({ order: front.slice(0, 9), hole: 8, rest, now }), null); // a nine-hole round has no turn
  assert.equal(turnFor({ order: front, hole: 8, rest: new Map(), now }), null); // no estimate, nothing said
  assert.equal(turnFor({ order: front, hole: 8, rest: new Map([[10, { at: now - 1 }]]), now }), null);
});
test('sunset is right to a few minutes at a known place and date', () => {
  // Springfield, Oregon on 27 December 2026: the sun sets at about 4:40 PM Pacific (00:40 UTC).
  const s = sunset(44.128, -122.92, new Date(2026, 11, 27, 12)), m = s.getUTCHours() * 60 + s.getUTCMinutes();
  assert.ok(Math.abs(m - 40) <= 6, `got ${s.toISOString()}`);
});
