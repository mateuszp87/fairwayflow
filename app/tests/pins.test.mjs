import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../shared/engine.mjs';

test('the course sets a pin by zone, by numbered spot or by an exact spot, with the day', () => {
  const s = E.newSettings();
  E.setPin(s, 3, 'back', 'left', { on: '2026-12-18' });
  assert.deepEqual(s.pins[3], { depth: 'back', side: 'left', on: '2026-12-18' });
  E.setPinAreas(s, 3, [{ n: 1, at: [10, 20] }, { n: 2, at: [14.04, 22] }]);
  E.setPin(s, 3, null, null, { area: 2, on: '2026-12-18' });
  assert.deepEqual(s.pins[3], { area: 2, at: [14, 22], on: '2026-12-18' });
  E.setPin(s, 4, null, null, { at: [5.55, 6] });
  assert.deepEqual(s.pins[4], { at: [5.6, 6], on: null });
  assert.throws(() => E.setPin(s, 3, null, null, { area: 9 }), /no pin spot 9/);
  assert.throws(() => E.setPinAreas(s, 3, [{ n: 1, at: [1, 1] }, { n: 1, at: [2, 2] }]), /own number/);
  assert.throws(() => E.setPin(s, 3, 'deep', 'left'), /Pick a spot/);
});

test('golfers confirm a pin once two groups agree, and one stray tap does not count', () => {
  const day = E.newDay('2026-12-18', 'K');
  E.reportPin(day, 1, 7, [100, 100], 1000);
  assert.deepEqual(E.crowdPins(day), {});
  E.reportPin(day, 2, 7, [102, 101], 2000);
  E.reportPin(day, 3, 7, [140, 80], 3000);
  assert.deepEqual(E.crowdPins(day)[7], { at: [101, 100.5], n: 2, t: 2000 });
  E.reportPin(day, 1, 7, [139, 81], 4000); // the first group changes its mind
  const c = E.crowdPins(day)[7];
  assert.equal(c.n, 2); assert.deepEqual(c.at, [139.5, 80.5]);
  assert.equal(day.pinReports[7].length, 3);
  assert.throws(() => E.reportPin(day, 1, 7, ['a', 1], 5000), /Pick a spot/);
});
