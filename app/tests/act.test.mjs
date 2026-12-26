import test from 'node:test';
import assert from 'node:assert/strict';
import { estRate, playedLike, netScore, toughness, weekOf, rude, postOf } from '../shared/act.mjs';

const PAR = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5], lineOf = sc => sc.map((s, i) => [i + 1, PAR[i], s]);

test('a rating worked out from the yards is in the right range and says it is estimated', () => {
  const r = estRate(6412, 72); assert.ok(r.cr > 69.5 && r.cr < 71, `cr ${r.cr}`); assert.ok(r.slope >= 115 && r.slope <= 130, `slope ${r.slope}`); assert.equal(r.est, true);
  const long = estRate(7100, 72); assert.ok(long.cr > r.cr && long.slope >= r.slope, 'longer tees rate harder');
  assert.equal(estRate(3200, 36, 9).par, 72, 'nine holes become eighteen'); assert.equal(estRate(null, 72), null);
});

test('played like: the same score is better at a harder course', () => {
  const sc = [5, 5, 4, 5, 5, 5, 4, 5, 5, 5, 5, 4, 5, 5, 5, 4, 5, 5];
  const hard = playedLike({ line: lineOf(sc), rate: { cr: 74.6, slope: 141, par: 72 } }), easy = playedLike({ line: lineOf(sc), rate: { cr: 68.2, slope: 112, par: 72 } });
  assert.ok(hard.value < easy.value, `${hard.value} vs ${easy.value}`);
  assert.equal(playedLike({ line: lineOf(sc).map(([h, p]) => [h, p, p]), rate: { cr: 72, slope: 113, par: 72 } }).value, 72, 'par on an average course plays like 72');
  const blow = sc.map((s, i) => (i === 0 ? 12 : s)), capped = playedLike({ line: lineOf(blow), rate: { cr: 72, slope: 113, par: 72 } }), normal = playedLike({ line: lineOf(sc.map((s, i) => (i === 0 ? 9 : s))), rate: { cr: 72, slope: 113, par: 72 } });
  assert.equal(capped.value, normal.value, 'one blow-up hole counts as par plus five');
  const nine = playedLike({ line: lineOf(sc).slice(0, 9), rate: { cr: 72, slope: 113, par: 72 } }, 12); assert.ok(nine.nine && nine.value > 60 && nine.value < 110);
  assert.equal(playedLike({ line: lineOf(sc).slice(0, 5) }), null, 'fewer than nine holes is not a round');
  assert.ok(playedLike({ line: lineOf(sc) }).unrated, 'no rating: score against par, marked');
});

test('net takes the strokes for these tees off the score', () => {
  const n = netScore({ strokes: 84, holes: 18, hi: 10.2, rate: { cr: 70.1, slope: 124, par: 72 } }); assert.equal(n.strokes, 9); assert.equal(n.net, 75);
  assert.equal(netScore({ strokes: 84, holes: 18, hi: null, rate: { cr: 70, slope: 120, par: 72 } }), null, 'no handicap, no net');
  assert.equal(netScore({ strokes: 84, holes: 18, hi: 10, rate: estRate(6400, 72) }).est, true);
});

test('hard and easy tags, and the week starts on Monday where the golfer lives', () => {
  assert.equal(toughness({ cr: 74.6, slope: 141, par: 72 }), 'hard'); assert.equal(toughness({ cr: 68.2, slope: 112, par: 72 }), 'easy'); assert.equal(toughness({ cr: 71.5, slope: 126, par: 72 }), null);
  const thu = Date.UTC(2026, 11, 24, 20), pacific = 480, w = weekOf(thu, pacific); // Thursday Dec 24, noon in California
  assert.equal(new Date(w.start - pacific * 60e3).toISOString(), '2026-12-21T00:00:00.000Z', 'Monday midnight, local');
  const sunNight = Date.UTC(2026, 11, 28, 6, 30); assert.equal(weekOf(sunNight, pacific).start, w.start, 'Sunday 10:30 pm in California is still this week');
});

test('the filter holds back rude comments and lets golf talk through', () => {
  for (const bad of ['what a sh1t round', 'F U C K', 'you b!tch', 'kys']) assert.ok(rude(bad), bad);
  for (const ok of ['That birdie on 10 though', 'Scunthorpe golf club', 'Dickens would be proud', 'Bad luck on 7', 'Rematch Saturday?', 'Shot 84, not bad']) assert.ok(!rude(ok), ok);
});

test('a backed-up round becomes a post, with bests from earlier rounds', () => {
  const r = { id: 'r9', when: 9e5, course: 'w1', name: 'Laurelwood', tee: 'Blue', type: 'casual', line: lineOf([5, 4, 2, 6, 4, 5, 3, 5, 5, 4, 5, 3, 4, 5, 5, 3, 5, 6]), putts: 28, puttHoles: 18, fairways: [10, 14], greens: [9, 18], spread: { birdie: 2, par: 7, bogey: 9, double: 0 }, rate: { cr: 70.1, slope: 124, par: 72 }, group: [{ name: 'Sam', strokes: 79, par: 72, holes: 18, mine: true }, { name: 'Ana', strokes: 84, par: 72, holes: 18, mine: false }] };
  const old = [82, 85, 88].map((s, i) => ({ id: `o${i}`, when: i, holes: 18, strokes: s })), p = postOf(r, old);
  assert.equal(p.strokes, 79); assert.equal(p.par, 72); assert.deepEqual(p.best, { kind: 'broke', mark: 80, old: 82 }); assert.deepEqual(p.signed, ['Ana']);
  assert.equal(postOf(r, old.slice(0, 2)).best, undefined, 'too few rounds to call it a best');
  assert.equal(postOf({ ...r, type: 'practice' }, old), null); assert.equal(postOf({ ...r, line: r.line.slice(0, 6) }), null);
  assert.equal(postOf({ ...r, line: r.line.slice(0, 9) }).holes, 9, 'nine holes still post');
  assert.equal(postOf({ ...r, name: 'x'.repeat(500), rate: { cr: 'bad' } }).name.length, 80);
});
