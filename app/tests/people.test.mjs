import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import * as E from '../shared/engine.mjs';
const map = JSON.parse(fs.readFileSync(new URL('../public/maps/pine-ridge.json', import.meta.url))), course = E.makeCourse(map), T = Date.UTC(2026, 5, 1, 16), MIN = 60000;
const setUp = () => { const day = E.newDay('2026-06-01', 'KEY', 18), a = E.walkOn(day, { tee: T, size: 2 }), b = E.walkOn(day, { tee: T + 12 * MIN, size: 4 }); E.here(day, a.id, T); E.here(day, b.id, T + 12 * MIN); E.checkIn(day, a.id, 1, T); E.checkIn(day, a.id, 2, T + 14 * MIN); E.checkIn(day, b.id, 1, T + 15 * MIN); return { day, a, b, at: T + 20 * MIN }; };
test('groups out on the same day see each other, with their letters and how far away they are', () => {
  const { day, a, b, at } = setUp(); E.badge(day, a.id, 'm.p!', 3); E.spot(day, a.id, 2, 0.5, at);
  const see = E.playerView(course, day, b.id, at).others; assert.equal(see.length, 1); assert.deepEqual(see[0].badge, { t: 'MP', c: 3 }); assert.equal(see[0].fresh, true); assert.ok(see[0].gap > 0, 'they are ahead');
  const back = E.playerView(course, day, a.id, at).others[0]; assert.equal(back.badge, undefined, 'nobody gets letters they did not ask for'); assert.ok(back.gap < 0);
});
test('letters are only ever letters, and switch off', () => { const { day, a } = setUp(); E.badge(day, a.id, '<b>hello', 99); assert.deepEqual(day.groups.find(g => g.id === a.id).badge, { t: 'BHE', c: 0 }); E.badge(day, a.id, ''); assert.equal(day.groups.find(g => g.id === a.id).badge, undefined); });
test('someone looking before they play sees rough places and nothing that says who', () => { const { day, a, at } = setUp(); E.spot(day, a.id, 2, 0.53, at); const now = E.outNow(course, day, at); assert.deepEqual([now.groups, now.players], [2, 6]); for (const g of now.others) { assert.ok(!('tee' in g) && !('name' in g) && !('id' in g)); assert.equal(Math.round(g.frac * 10) / 10, g.frac); } assert.deepEqual(E.outNow(course, E.newDay('2026-06-01', 'K', 18), at), { groups: 0, players: 0, others: [] }); });
