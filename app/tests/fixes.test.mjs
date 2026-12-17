// Bugs from the December 2026 check of the golfer app. Each of these once lost a score or showed a wrong number.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const box = new Map(); globalThis.localStorage = { getItem: k => (box.has(k) ? box.get(k) : null), setItem: (k, v) => { box.set(k, String(v)); }, removeItem: k => { box.delete(k); } };
const R = await import('../public/round.mjs'), { minuteOfDay } = await import('../public/ui.mjs'), { groundOf } = await import('../shared/ground.mjs'), map = JSON.parse(fs.readFileSync(new URL('../public/maps/pine-ridge.json', import.meta.url)));
const par = h => map.holes[h - 1].par;

test('a round left open at another course goes to Rounds, and is only mentioned when it has scores', () => {
  const r = { ...R.newRound(map, {}), id: 5, scores: { 1: { strokes: [4] }, 2: { strokes: [6] } } }; R.write('ff-round', r);
  assert.equal(R.unfinished('pine-ridge'), null); assert.equal(R.unfinished('w1').id, 5); R.shelve(map, r); assert.equal(R.pastRounds()[0].strokes, 10); assert.equal(R.pastRounds()[0].holes, 2);
  R.write('ff-round', { ...r, scores: {} }); assert.equal(R.unfinished('w1'), null);
  R.write('ff-rounds', null); R.write('ff-round', null);
});
test('a plus handicap gives strokes instead of getting them', () => {
  assert.deepEqual(['+2', '2', '+1.4', '−3', '', 'x'].map(R.hcpNum), [-2, 2, -1.4, -3, 0, 0]); assert.equal(R.hcpText(-2), '+2');
  const r = { ...R.newRound(map, {}), net: true, hcps: [R.hcpNum('+2')] }; assert.equal(map.holes.reduce((n, h) => n + R.given(map, r, 0, h.hole), 0), -2);
});
test('a finished round keeps the same numbers in Rounds as on its card', () => {
  const r = { ...R.newRound(map, {}), id: 9, began: 1, done: 60_001, scores: Object.fromEntries(map.holes.map(h => [h.hole, { strokes: [par(h.hole)] }])) }; assert.equal(R.entry(map, r).strokes, 72);
  assert.equal(R.entry(map, { ...r, scores: { ...r.scores, 18: { strokes: [9] } } }).strokes, 72 - par(18) + 9);
});
test('evening finish times stay in the evening', () => {
  const at = s => minuteOfDay(new Date(s).getTime(), 'America/Los_Angeles');
  assert.equal(at('2026-07-04T19:30:00-07:00'), 1170); assert.equal(at('2026-07-04T06:45:00-07:00'), 405); assert.equal(at('2026-07-04T00:10:00-07:00'), 10);
});
test('when the weather cannot be reached again, the last reading stays', async t => {
  let up = true; const now = t.mock.method(Date, 'now'), start = 1_800_000 * 900_000; now.mock.mockImplementation(() => start);
  const get = async u => { if (!up) throw new Error('no signal'); return { ok: true, json: async () => (/points/.test(u) ? { properties: { forecastHourly: 'x' } } : { properties: { periods: [{ windSpeed: '9 mph', windDirection: 'S', temperature: 50, temperatureUnit: 'F' }] } }) }; };
  const g = groundOf({ ...map, ground: null }, { get }); await g.air().ready; assert.equal(g.air().value.mph, 9);
  up = false; now.mock.mockImplementation(() => start + 31 * 60_000); await g.air().ready; assert.equal(g.air().value.mph, 9, 'half an hour later, with no signal');
  now.mock.mockImplementation(() => start + 5 * 3600_000); assert.ok(!g.air().value, 'but not for ever');
});
