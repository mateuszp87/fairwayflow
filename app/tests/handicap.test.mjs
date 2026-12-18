// The handicap against the USGA's own numbers and rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { differential, build, story, courseHandicap, strokesOn, expected9, show } from '../shared/handicap.mjs';

const PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]; // 72
const SI = [7, 3, 15, 1, 11, 5, 17, 9, 13, 8, 4, 16, 2, 12, 6, 18, 10, 14];
const card = (scores, rate = { cr: 72, slope: 113, par: 72 }, when = 1, id = when) => ({ id, when, rate, holes: scores.map((s, i) => [i + 1, PARS[i], s, SI[i]]).filter(h => h[2] !== null) });
const even = over => PARS.map((p, i) => p + (i < over ? 1 : 0)); // bogeys on the first `over` holes

test('the USGA 9-hole example: 14.0 handicap, 9-hole differential 7.2, gives 15.7', () => {
  assert.equal(Math.round(expected9(14) * 10) / 10, 8.5);
  const front = PARS.slice(0, 9), rate = { cr: 67.6, slope: 113, par: 72 }, nine = front.map(p => p); nine[0] += 3; nine[1] += 1; nine[2] += 1; // 41 on a par 36 front
  const r = { rate, holes: nine.map((s, i) => [i + 1, PARS[i], s, SI[i]]) };
  const d = differential(r, 14); assert.equal(d.kind, '9'); assert.equal(d.nine, 7.2); assert.equal(d.d, 15.7);
});
test('a differential is 113 over slope times score minus rating', () => {
  assert.equal(differential(card(even(18), { cr: 71.2, slope: 128, par: 72 }), null).d, 16.6); // a 90: (90 - 71.2) x 113 / 128
});
test('holes are capped at par plus five before a handicap, and net double bogey after', () => {
  const blow = even(0); blow[3] = 12; // a 12 on a par 5, stroke index 1
  assert.equal(differential(card(blow), null).d, 5); // 72 + (10 - 5)... capped at par + 5 = 10, so 77 - 72
  // With a 18.0 handicap on these tees the course handicap is 18, one stroke a hole: net double bogey on a par 5 is 8.
  assert.equal(courseHandicap(18, { cr: 72, slope: 113, par: 72 }), 18);
  assert.equal(differential(card(blow), 18).d, 3);
});
test('course handicap uses slope and rating, and plus golfers give strokes back from the easiest holes', () => {
  assert.equal(courseHandicap(10.4, { cr: 70.1, slope: 131, par: 72 }), 10); // 10.4*131/113 = 12.06, minus 1.9 = 10.16
  assert.equal(strokesOn(20, 1, 18), 2); assert.equal(strokesOn(20, 3, 18), 1); assert.equal(strokesOn(-2, 18, 18), -1); assert.equal(strokesOn(-2, 16, 18), 0);
});
test('fourteen holes count as eighteen once there is a handicap, fewer do not', () => {
  const s = even(14).map((x, i) => (i < 15 ? x : null)); assert.equal(differential(card(s), null), null); const d = differential(card(s), 10); assert.equal(d.kind, '18'); assert.equal(d.holes, 15);
  assert.equal(differential(card(even(5).map((x, i) => (i < 12 ? x : null))), 10).kind, '9');
});
test('a first handicap needs 54 holes, then best of the few with the USGA table', () => {
  const rs = [10, 14, 12].map((over, i) => card(even(over), undefined, i + 1));
  assert.equal(build(rs.slice(0, 2)).hi, null); assert.equal(build(rs.slice(0, 2)).need, 1);
  assert.equal(build(rs).hi, 8); // lowest of three (10), minus 2.0
  // Two nines before a handicap are joined into one eighteen.
  const nine = when => ({ id: when, when, rate: { cr: 72, slope: 113, par: 72 }, holes: PARS.slice(0, 9).map((p, i) => [i + 1, p, p + 1, SI[i]]) });
  const b = build([nine(1), nine(2), ...rs.slice(0, 2).map((r, i) => ({ ...r, when: 3 + i, id: 3 + i }))]); assert.equal(b.diffs[0].kind, 'two nines'); assert.equal(b.diffs[0].d, 18); assert.equal(b.hi, 8);
});
test('best 8 of 20, an exceptional round, and the caps', () => {
  const rounds = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, when: (i + 1) * 864e5, d: 10 + (i % 5) }));
  assert.equal(build(rounds).hi, 10.5); // eight best of 10,10,10,10,11,11,11,11 = 10.5
  const great = build([...rounds, { id: 21, when: 21 * 864e5, d: 2 }]); assert.ok(great.events.some(e => e.kind === 'exceptional' && e.by === 1)); assert.ok(great.hi < 9.5);
  // Twenty bad rounds after a low year: the rise is slowed past 3.0 and stopped at 5.0.
  const worse = [...rounds, ...Array.from({ length: 20 }, (_, i) => ({ id: 30 + i, when: (25 + i) * 864e5, d: 25 }))], w = build(worse);
  assert.ok(w.hi <= 10.5 + 5 + 1e-9, `hard cap held it at ${w.hi}`); assert.ok(w.events.some(e => /cap/.test(e.kind)));
});
test('the story says what it would take to lower it', () => {
  const rounds = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, when: (i + 1) * 864e5, d: 10 + (i % 5), type: 'casual' }));
  const s = story(rounds, { rate: { cr: 71, slope: 125, par: 72 } }); assert.equal(s.hi, 10.5); assert.ok(s.beat.d < 10.5 && s.beat.d > 9); assert.equal(s.beat.score, Math.floor((s.beat.d * 125) / 113 + 71));
  assert.equal(s.drops.id, 1); assert.equal(s.form, 12); assert.equal(show(-1.4), '+1.4'); assert.equal(show(12), '12.0');
});
