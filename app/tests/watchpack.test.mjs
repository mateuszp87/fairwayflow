import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as R from '../public/round.mjs';
import { cupOf } from '../public/map.mjs';
import { teeSpots } from '../shared/teebox.mjs';
import { toLonLat } from '../shared/aerial.mjs';
import { coursePack, takeQueued, thin, watchRound } from '../public/watch-pack.mjs';

const map = JSON.parse(fs.readFileSync(new URL('../public/maps/pine-ridge.json', import.meta.url)));
const tee = map.tees[2];
const pack = coursePack(map, { tee, phone: '(541) 747-9811', teeSpots: h => teeSpots(map, h), cup: h => cupOf(map.holes[h - 1]), hazards: (h, from) => R.hazards(map, map.holes[h - 1], from), rate: t => t.name === tee.name ? [68.7, 119] : null });

test('watch pack: every hole with a green, a pin, the tees and the trouble, small enough to send', () => {
  assert.equal(pack.holes.length, map.holes.length);
  assert.equal(pack.tee, tee.name);
  for (const h of pack.holes) {
    assert.ok(h.green.length >= 3 && h.green.length <= 24, `hole ${h.hole} green`);
    assert.equal(h.boxes.length, map.tees.length);
    assert.ok(h.hazards.every(z => z.p.length >= 3 && z.p.length <= 12));
    assert.ok([3, 4, 5, 6].includes(h.par));
  }
  assert.ok(JSON.stringify(pack).length < 40000, `pack is ${JSON.stringify(pack).length} bytes`);
  assert.ok(pack.holes.some(h => h.hazards.length), 'Pine Ridge has bunkers or water somewhere');
});

test('watch pack: a GPS fix turns back into the same course point the phone uses', () => {
  const c = pack.holes[0].cup, [lon, lat] = toLonLat(map, c), o = pack.origin;
  const back = [(lon - o.lon) * o.mx + o.pad, (o.lat - lat) * o.my + o.pad];
  assert.ok(Math.hypot(back[0] - c[0], back[1] - c[1]) < 0.01);
});

test('thin keeps outlines short and evenly spread', () => {
  const ring = Array.from({ length: 100 }, (_, i) => [Math.cos(i / 16), Math.sin(i / 16)]);
  assert.equal(thin(ring, 24).length, 24);
  assert.deepEqual(thin([[0, 0], [1, 0]], 24), []);
});

test('queued watch scores: newest edit of a hole wins, from either device', () => {
  const r = { id: 1735400000000, scores: { 1: { strokes: [5], putts: 2, at: 2000 }, 2: { strokes: [4], at: 9000 } } };
  const items = [
    { id: 'a', kind: 'score', roundId: String(r.id), hole: 1, strokes: 4, putts: 1, skipped: ['fairway', 'green', 'chips'], at: 3000 }, // newer than the phone: wins
    { id: 'b', kind: 'score', roundId: String(r.id), hole: 2, strokes: 6, skipped: [], at: 5000 }, // older than the phone's edit: ignored
    { id: 'c', kind: 'score', roundId: 'other', hole: 1, strokes: 3, at: Date.now() }, // another round: kept for later
  ];
  const out = takeQueued(r, map, items);
  assert.equal(out.scores[1].strokes[0], 4); assert.equal(out.scores[1].putts, 1); assert.equal(out.scores[1].at, 3000);
  assert.equal(out.scores[2], undefined);
  assert.deepEqual(out.done.sort(), ['a', 'b']);
});

test('queued watch scores that make no sense are dropped, not saved', () => {
  const r = { id: 7, scores: {} };
  const out = takeQueued(r, map, [{ id: 'x', kind: 'score', roundId: '7', hole: 1, strokes: 3, putts: 5, at: 10 }]);
  assert.deepEqual(out.scores, {}); assert.deepEqual(out.done, ['x']);
});

test('queued shots and hole moves from the watch', () => {
  const r = { id: 9, scores: {}, shots: {} }, from = teeSpots(map, 1)[0].at;
  const out = takeQueued(r, map, [
    { id: 's1', kind: 'shot', roundId: '9', hole: 1, to: [from[0] + 100, from[1]], at: 1 },
    { id: 's1b', kind: 'shot', roundId: '9', hole: 1, to: [from[0] + 100, from[1]], at: 2 }, // same spot twice: once
    { id: 'h', kind: 'hole', roundId: '9', hole: 2, at: 3 },
  ], { startOf: () => from, addBall: (l, f, to) => [...l, { at: l.length ? l.at(-1).to : f, to }] });
  assert.equal(out.shots[1].length, 1);
  assert.equal(out.hole, 2);
  assert.equal(out.done.length, 3);
});

test('a round started on the watch keeps the watch id and tee', () => {
  const round = watchRound(R.newRound, map, { roundId: '1735400000123', tee: tee.name, at: 1735400000123 });
  assert.equal(round.id, 1735400000123); assert.equal(round.tee, tee.name); assert.equal(round.began, 1735400000123); assert.equal(round.hole, 1);
  assert.equal(watchRound(R.newRound, map, { roundId: 'nope' }), null);
});

test('watch pack carries the rating and slope for tees that have one', () => {
  const t = pack.tees.find(x => x.name === tee.name);
  assert.equal(t.cr, 68.7); assert.equal(t.slope, 119);
  assert.equal(pack.tees.find(x => x.name !== tee.name).cr, undefined);
});

test('watch scores can carry sand saves and penalties, never more than the strokes', () => {
  const r = { id: 3, scores: {} };
  const ok = takeQueued(r, map, [{ id: 'k', kind: 'score', roundId: '3', hole: 1, strokes: 6, putts: 2, chips: 1, sand: 1, pen: 1, skipped: ['fairway', 'green'], at: 5 }]);
  assert.equal(ok.scores[1].sand, 1); assert.equal(ok.scores[1].pen, 1);
  const bad = takeQueued(r, map, [{ id: 'z', kind: 'score', roundId: '3', hole: 1, strokes: 3, putts: 2, sand: 1, pen: 1, at: 5 }]);
  assert.deepEqual(bad.scores, {});
});

test('undo on the watch takes the last marked shot back off the hole', () => {
  const from = teeSpots(map, 1)[0].at, a = [from[0] + 100, from[1]], b = [from[0] + 180, from[1]];
  const r = { id: 4, scores: {}, shots: { 1: [{ at: from, to: a }, { at: a, to: b }] } };
  const out = takeQueued(r, map, [{ id: 'u', kind: 'unshot', roundId: '4', hole: 1, to: b, at: 9 }], { startOf: () => from });
  assert.equal(out.shots[1].length, 1); assert.deepEqual(out.shots[1][0].to, a);
});
