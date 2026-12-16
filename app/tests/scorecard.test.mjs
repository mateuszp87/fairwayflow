import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fits, readCard, withCard, findCard } from '../shared/scorecard.mjs';
import { lengthOf, YARDS } from '../shared/osm.mjs';
import * as R from '../public/round.mjs';

const map = JSON.parse(fs.readFileSync(new URL('../public/maps/pine-ridge.json', import.meta.url))), long = map.holes.map(h => Math.round(lengthOf(h.path) * YARDS));
const rows = (yards, par = i => map.holes[i].par) => ({ holes: map.holes.map((h, i) => ({ number: i + 1, par: par(i), handicap_index: ((i * 7) % 18) + 1, yardages: yards(i) })) });
const tees = [{ tee_key: 'blue-male', tee_name: 'Blue', tee_color: 'blue', gender: 'Male', course_rating: 71.2, slope: 124, yardage: 6300 }, { tee_key: 'gold-male', tee_name: 'Gold', tee_color: 'gold', gender: 'Male', course_rating: 66, slope: 110, yardage: 5200 }];
const good = rows(i => ({ blue: long[i] - 8, red: Math.round(long[i] * 0.8) }));

test('the right card is used: its tees, yards, handicaps and ratings', () => {
  const card = readCard(good, { tees }, 18); assert.ok(fits(map, card) > 1); const m = withCard(map, card);
  assert.equal(m.tees[0].name, 'Blue'); assert.deepEqual(m.tees.map(t => t.name).sort(), ['Blue', 'Gold', 'Red']); assert.deepEqual(m.tees[0].men, [71.2, 124]); assert.equal(m.tees[0].yards[4], long[4] - 8); assert.equal(m.holes[1].hcp, 8);
  const gold = m.tees.find(t => t.name === 'Gold'); assert.ok(gold.about, 'a tee with only a total says its yards are worked out'); assert.ok(Math.abs(gold.yards.reduce((a, b) => a + b, 0) - 5200) < 18);
});
test('a rating that cannot be right is left out', () => {
  const list = [['Navy', 7000, 74.7], ['Blue', 6600, 65.3], ['Sand', 6200, 71.7], ['White', 5800, 69.5]].map(([name, total, r]) => ({ name, total, yards: long.map(y => Math.round((y * total) / long.reduce((a, b) => a + b, 0))), men: [r, 120] }));
  assert.deepEqual(withCard(map, { holes: map.holes.map(h => ({ par: h.par })), tees: list }).tees.map(t => !!t.men), [true, false, true, true]);
});
test('a card from another course with the same name is turned away', () => {
  const other = [4, 3, 5, 4, 3, 4, 4, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5, 4], yards = [400, 193, 492, 371, 163, 361, 348, 486, 333, 364, 146, 395, 473, 339, 153, 342, 495, 413];
  assert.equal(fits(map, readCard(rows(i => ({ blue: yards[i] }), i => other[i]), { tees }, 18), true), 0);
  assert.equal(fits(map, readCard(rows(i => ({ blue: long[(i + 5) % 18] })), { tees }, 18)), 0, 'the same pars with the wrong lengths');
});
test('broken cards are never used', () => {
  assert.equal(readCard({ holes: good.holes.filter(h => h.number !== 13) }, { tees }, 18), null); assert.equal(readCard(null, null, 18), null); assert.equal(readCard({ holes: [] }, { tees: [] }, 9), null);
});
test('it looks near the course, checks each card, and copes with the service being down', async () => {
  const reply = d => ({ ok: true, json: async () => d }), seen = [], get = async u => { seen.push(u); return u.includes('/search') ? reply({ courses: [{ id: 'bad', name: 'Pine Ridge Golf Club', latitude: 44.12, longitude: -122.916 }, { id: 'right', name: 'Pine Ridge', latitude: 44.121, longitude: -122.915 }] }) : reply(u.endsWith('/tees') ? { tees } : u.includes('bad') ? rows(() => ({ blue: 300 }), () => 4) : good); };
  const found = await findCard(map, { get }); assert.equal(found.id, 'right'); assert.ok(seen.length <= 6);
  await assert.rejects(findCard(map, { get: async () => ({ ok: false, status: 429 }) }));
});
test('stats know where shots went', () => {
  const r = R.newRound(map, { players: ['You'] }); r.scores = { 1: { strokes: [4], putts: 2, fairway: 'left', green: 'hit' }, 2: { strokes: [5], putts: 1, green: 'short', chips: 1 }, 3: { strokes: [6], putts: 3, green: 'left', sand: 1, pen: 1 }, 4: { strokes: [3] } };
  const s = R.stats(map, r); assert.deepEqual([s.greens, s.saves, s.sandSaves, s.fairMiss.left, s.greenMiss.short, s.greenMiss.left, s.chips, s.pen, s.threePutts], [[1, 3], [1, 2], [0, 1], 1, 1, 1, 1, 1, 1]);
  assert.equal(R.girOf({ strokes: [3] }, 3), null, 'nothing is guessed without putts or a tap'); assert.equal(R.girOf({ strokes: [1], putts: 0 }, 3), true);
});
