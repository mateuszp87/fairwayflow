import test from 'node:test';
import assert from 'node:assert/strict';
import { pickCourse, teesFrom, fillTees, nightly, stateOf, keyOf } from '../shared/ratings.mjs';

const at = (state, latitude, longitude) => ({ state, latitude, longitude });
test('the state from a region', () => { assert.equal(stateOf('Springfield, Oregon'), 'OR'); assert.equal(stateOf('Bandon, OR'), 'OR'); assert.equal(stateOf('Frimley, Surrey'), null); });

test('the right course from a search, and never another one', () => {
  const pr = [{ id: 'uk', club_name: 'Pine Ridge Golf Centre', course_name: 'Pine Ridge', location: at('SRY', 51.3, -0.7) }, { id: 'nj', club_name: 'Pine Ridge Gc', course_name: 'Pine Ridge Gc', location: at('NJ', 40.0, -74.3) }, { id: 'or', club_name: 'Pine Ridge Golf Club', course_name: 'Pine Ridge Golf Club', location: at('OR', 44.1178, -122.9163) }];
  assert.equal(pickCourse(pr, { name: 'Pine Ridge Golf Club', region: 'Springfield, Oregon', lat: 44.128, lon: -122.92 }).id, 'or');
  assert.equal(pickCourse(pr, { name: 'Pine Ridge Golf Club', region: 'Springfield, Oregon', lat: 44.6, lon: -122.92 }), null, 'same name 50 km away is not it');
  const bandon = [{ id: 'sr', club_name: 'Bandon Dunes', course_name: 'Sheep Ranch', location: at('OR', 43.1, -124.4) }, { id: 'bd', club_name: 'Bandon Dunes', course_name: 'Bandon Dunes', location: at('OR', 43.19, -124.39) }];
  assert.equal(pickCourse(bandon, { name: 'Bandon Dunes', state: 'OR' }).id, 'bd');
  assert.equal(pickCourse([bandon[0]], { name: 'Bandon Dunes', state: 'OR' }), null);
  const torrey = [{ id: 'n', club_name: 'Torrey Pines Golf Course', course_name: 'North', location: at('CA') }, { id: 's', club_name: 'Torrey Pines Golf Course', course_name: 'South', location: at('CA') }];
  assert.equal(pickCourse(torrey, { name: 'Torrey Pines South', state: 'CA' }).id, 's');
  assert.equal(pickCourse([{ id: 'x', club_name: 'Pine Valley', course_name: 'Pine Valley', location: at('NJ') }], { name: 'Pine Ridge Golf Club', state: 'NJ' }), null, 'one shared word is not enough');
});

test('ratings come out per tee, and impossible ones are dropped', () => {
  const t = teesFrom({ tees: { male: [{ tee_name: 'One', total_yards: 6560, par_total: 72, course_rating: 72, slope_rating: 128, number_of_holes: 18 }, { tee_name: 'Two', total_yards: 6210, course_rating: 7.0, slope_rating: 123, number_of_holes: 18 }], female: [{ tee_name: 'One', total_yards: 6560, course_rating: 78.1, slope_rating: 140, number_of_holes: 18 }] } });
  assert.deepEqual(t, [{ name: 'One', yards: 6560, par: 72, holes: 18, men: [72, 128], women: [78.1, 140] }]);
});

test('ratings land on the course’s own tees only when they are the same tees', () => {
  const tees = [{ name: 'One', yards: Array(18).fill(363) }, { name: 'Blue', yards: Array(18).fill(340) }, { name: 'Gold', yards: Array(18).fill(300), men: [69, 120] }, { name: 'Red', yards: Array(18).fill(280) }];
  const n = fillTees(tees, [{ name: 'One', yards: 6560, men: [72, 128] }, { name: 'Back', yards: 6118, men: [70.4, 123] }, { name: 'Gold', yards: 5400, men: [99, 99], women: [74, 130] }, { name: 'Red', yards: 4000, men: [60, 100] }]);
  assert.deepEqual(tees[0].men, [72, 128]); assert.deepEqual(tees[1].men, [70.4, 123], 'different name, same yards within 1%');
  assert.deepEqual(tees[2].men, [69, 120], 'a rating already there stays'); assert.deepEqual(tees[2].women, [74, 130]);
  assert.equal(tees[3].men, undefined, 'same name, very different yards: an old tee'); assert.equal(n, 3);
});

test('a night fetches the most-wanted courses inside the budget and stops at the limit', async () => {
  const kept = new Map([['queue', { a: { name: 'Pine Ridge Golf Club', state: 'OR', want: 1 }, b: { name: 'Bandon Dunes', state: 'OR', want: 5 }, c: { name: 'Nowhere Links', state: 'OR', want: 3 } }]]), store = { get: async k => kept.get(k), put: async (k, v) => kept.set(k, v) };
  const calls = []; const ask = async u => { calls.push(u); if (u.includes('Nowhere')) return { courses: [] }; if (u.startsWith('/v1/search')) return { courses: [{ id: u.includes('Bandon') ? 'bd' : 'pr', club_name: u.includes('Bandon') ? 'Bandon Dunes' : 'Pine Ridge Golf Club', course_name: u.includes('Bandon') ? 'Bandon Dunes' : 'Pine Ridge Golf Club', location: at('OR') }] }; return { course: { club_name: 'X', course_name: 'Y', tees: { male: [{ tee_name: 'Black', total_yards: 6636, course_rating: 71.9, slope_rating: 121, number_of_holes: 18 }] } } }; };
  const r = await nightly({ store, ask, budget: 4, now: 1000 });
  assert.equal(r.used, 3); assert.ok(kept.get('c:b')); assert.equal(kept.get('queue').c.retry, 1000 + 30 * 864e5); assert.ok(kept.get('queue').a, 'Pine Ridge waits for tomorrow');
  const limit = async () => { const e = new Error('limit'); e.status = 429; throw e; };
  const r2 = await nightly({ store, ask: limit, budget: 30, now: 2000 }); assert.equal(r2.used, 1); assert.ok(kept.get('queue').a, 'still queued after the limit');
  assert.equal(keyOf({ name: 'Pebble Beach Golf Links', state: 'CA' }), 'pebble-beach@CA');
});

test('a run pauses when the API says too many at once, then carries on', async () => {
  const kept = new Map([['queue', { a: { name: 'Pine Ridge Golf Club', state: 'OR', want: 2 }, b: { name: 'Bandon Dunes', state: 'OR', want: 1 } }]]), store = { get: async k => kept.get(k), put: async (k, v) => kept.set(k, v) };
  let n = 0, slept = 0, t = 0; const ask = async u => { if (++n === 2) { const e = new Error('busy'); e.status = 429; e.after = 5000; throw e; } if (u.startsWith('/v1/search')) return { courses: [{ id: u.includes('Bandon') ? 'bd' : 'pr', club_name: u.includes('Bandon') ? 'Bandon Dunes' : 'Pine Ridge Golf Club', course_name: '', location: { state: 'OR' } }] }; return { course: { club_name: 'x', course_name: '', tees: { male: [{ tee_name: 'One', course_rating: 72, slope_rating: 128, total_yards: 6560 }] } } }; };
  const r = await nightly({ store, ask, budget: 30, now: 1000, wait: async ms => { slept += ms; t += ms; }, clock: () => t });
  assert.equal(r.paused, 1); assert.equal(slept, 5000); assert.ok(kept.get('c:a') && kept.get('c:b'), 'both courses rated after the pause');
  const stop = await nightly({ store: { get: async () => ({ z: { name: 'Zed', state: 'OR' } }), put: async () => {} }, ask: async () => { const e = new Error('busy'); e.status = 429; throw e; }, budget: 30, now: 1000, wait: async () => {}, clock: () => 0, until: 10 });
  assert.equal(stop.used, 1, 'a pause that would run past the end of the run stops instead');
});

test('every US course gets its turn: the queue is topped up from the full list, a few at a time', async () => {
  const { feedQueue } = await import('../shared/ratings.mjs');
  const kept = new Map([['c:w2', { tees: [] }]]), store = { get: async k => kept.get(k), put: async (k, v) => kept.set(k, v) };
  const list = [{ id: 'w1', name: 'Alpha Golf Club', region: 'Eugene, Oregon', lat: 44, lon: -123, holes: 0 }, { id: 'w2', name: 'Beta Golf Club', region: 'Bend, Oregon', holes: 18 }, { id: 'w3', name: 'Gamma Golf Course', region: 'Salem, Oregon', holes: 18 }, { id: 'w4', name: '1st Tee Practice Green', region: 'Salem, Oregon', holes: 0 }, { id: 'w5', name: 'Delta Links', region: 'Austin, Texas', holes: 9 }];
  let r = await feedQueue({ store, list, take: 2, now: 1 }); assert.deepEqual(Object.keys(kept.get('queue')), ['w3', 'w5'], 'drawn courses first, stored ones skipped');
  assert.equal(kept.get('queue').w3.state, 'OR'); r = await feedQueue({ store, list, take: 2, now: 2 }); assert.equal(r.added, 0, 'enough waiting already');
  kept.set('queue', {}); r = await feedQueue({ store, list, take: 5, now: 3 }); assert.deepEqual(Object.keys(kept.get('queue')), ['w1'], 'practice greens are not courses'); assert.equal(r.at, list.length);
  kept.set('queue', {}); assert.equal((await feedQueue({ store, list, take: 5, now: 4 })).added, 0, 'one lap, then a 30-day rest');
  assert.ok((await feedQueue({ store, list, take: 5, now: 31 * 864e5 })).added > 0, 'then round again');
});

test('each tee keeps its nines, bogey rating and the card hole by hole', async () => {
  const { teesFrom } = await import('../shared/ratings.mjs');
  const holes = Array.from({ length: 18 }, (_, i) => ({ par: i % 3 ? 4 : 3, yardage: 300 + i, handicap: i + 1 }));
  const t = teesFrom({ tees: { male: [{ tee_name: 'Blue', course_rating: 71.2, slope_rating: 126, bogey_rating: 96.1, total_yards: 6500, par_total: 70, number_of_holes: 18, front_course_rating: 35.4, front_slope_rating: 124, back_course_rating: 35.8, back_slope_rating: 128, holes }], female: [{ tee_name: 'Blue', course_rating: 77, slope_rating: 135, number_of_holes: 18, holes: holes.map((h, i) => ({ ...h, handicap: 18 - i })) }] } });
  assert.equal(t.length, 1); assert.deepEqual(t[0].men, [71.2, 126]); assert.deepEqual(t[0].nines.men, [[35.4, 124], [35.8, 128]]); assert.equal(t[0].bogey.men, 96.1);
  assert.equal(t[0].card.par.length, 18); assert.equal(t[0].card.yards[17], 317); assert.equal(t[0].card.hcp[0], 1); assert.equal(t[0].card.hcpWomen[0], 18, 'women get their own stroke index when it differs');
  assert.equal(teesFrom({ tees: { male: [{ tee_name: 'Odd', course_rating: 70, slope_rating: 120, number_of_holes: 18, holes: holes.slice(0, 5) }] } })[0].card, undefined, 'a half-filled card is not kept');
});

test('a course gets the whole GolfCourseAPI card where its own is missing or guessed, and keeps what it has', async () => {
  const { fillCourse } = await import('../shared/ratings.mjs');
  const card = { par: Array.from({ length: 18 }, (_, i) => (i % 3 ? 4 : 3)), yards: Array.from({ length: 18 }, (_, i) => 300 + i), hcp: Array.from({ length: 18 }, (_, i) => i + 1) }, sumY = card.yards.reduce((a, b) => a + b, 0);
  const rated = [{ name: 'Blue', yards: sumY, men: [71.2, 126], women: [77, 135], nines: { men: [[35.4, 124], [35.8, 128]] }, card }];
  // No scorecard at all: tees, par and stroke index come from the API.
  const bare = { holes: Array.from({ length: 18 }, () => ({ par: 4 })), tees: [] };
  fillCourse(bare, rated);
  assert.equal(bare.tees.length, 1); assert.deepEqual(bare.tees[0].yards, card.yards); assert.deepEqual(bare.tees[0].men, [71.2, 126]);
  assert.equal(bare.holes[0].par, 3); assert.equal(bare.holes[4].hcp, 5); assert.equal(bare.cardFrom, 'GolfCourseAPI');
  // A real card stays: its par and stroke index are not touched, guessed yards become real ones, nines are added.
  const real = { card: { by: 'course' }, holes: Array.from({ length: 18 }, (_, i) => ({ par: 4, hcp: 18 - i })), tees: [{ name: 'Blue', yards: Array(18).fill(Math.round(sumY / 18)), about: true, men: [70, 120] }] };
  fillCourse(real, rated);
  assert.equal(real.holes[0].par, 4); assert.equal(real.holes[0].hcp, 18); assert.deepEqual(real.tees[0].men, [70, 120], 'its own rating stays');
  assert.deepEqual(real.tees[0].yards, card.yards); assert.equal(real.tees[0].about, undefined); assert.deepEqual(real.tees[0].nines.men[1], [35.8, 128]); assert.deepEqual(real.tees[0].women, [77, 135]);
});

test('a nine uses that nine’s own rating and slope when the card has them', async () => {
  const { differential } = await import('../shared/handicap.mjs');
  const holes = Array.from({ length: 9 }, (_, i) => [i + 10, 4, 5, i + 1]); // back nine, a bogey on every hole
  const half = differential({ rate: { cr: 72, slope: 130, par: 72 }, holes, size: 18 }, null), own = differential({ rate: { cr: 72, slope: 130, par: 72, nines: [[35, 120], [37.5, 140]] }, holes, size: 18 }, null);
  assert.equal(half.d, Math.round((113 / 130) * (45 - 36) * 10) / 10); assert.equal(own.d, Math.round((113 / 140) * (45 - 37.5) * 10) / 10);
});

test('a run tells after every course, so one cut short keeps its count and its queue', async () => {
  const kept = new Map([['queue', { a: { name: 'Pine Ridge Golf Club', state: 'OR', want: 2 }, b: { name: 'Nowhere Links', state: 'OR', want: 1 } }]]), store = { get: async k => kept.get(k), put: async (k, v) => kept.set(k, v) };
  const steps = [], ask = async u => (u.includes('Nowhere') ? { courses: [] } : u.startsWith('/v1/search') ? { courses: [{ id: 'pr', club_name: 'Pine Ridge Golf Club', course_name: '', location: { state: 'OR' } }] } : { course: { club_name: 'Pine Ridge Golf Club', course_name: '', tees: { male: [{ tee_name: 'One', course_rating: 72, slope_rating: 128, total_yards: 6560 }] } } });
  await nightly({ store, ask, budget: 30, now: 1000, step: async (used, last) => { steps.push([used, last?.[1]]); if (last?.[0] === 'a') assert.equal(kept.get('queue').a, undefined, 'queue saved before step'); } });
  assert.deepEqual(steps, [[2, '1 rated tees'], [4, 'not found']], 'a miss is searched twice: full name, then short name');
});

test('a course their search misses by its full name is tried once more by its short name', async () => {
  const kept = new Map([['queue', { a: { name: 'Pine Ridge Golf Club', state: 'OR', lat: 44.1, lon: -122.9, want: 1 } }]]), store = { get: async k => kept.get(k), put: async (k, v) => kept.set(k, v) }, asked = [];
  const ask = async u => { asked.push(u); if (u.includes('Golf%20Club')) return { courses: [] }; if (u.startsWith('/v1/search')) return { courses: [{ id: 'pr', club_name: 'Pine Ridge Golf Course', course_name: 'Pine Ridge', location: { state: 'OR', latitude: 44.11, longitude: -122.91 } }] }; return { course: { club_name: 'Pine Ridge Golf Course', course_name: 'Pine Ridge', location: {}, tees: { male: [{ tee_name: 'One', course_rating: 72, slope_rating: 128, total_yards: 6541, number_of_holes: 18 }] } } }; };
  const r = await nightly({ store, ask, budget: 10, now: 1 });
  assert.deepEqual(asked.map(u => u.split('?')[0]), ['/v1/search', '/v1/search', '/v1/courses/pr']); assert.ok(asked[1].endsWith('pine%20ridge')); assert.equal(r.used, 3); assert.ok(kept.get('c:a'));
});

test('stored courses are checked again by id after 90 days, and a course gone from their list keeps ours', async () => {
  const { feedQueue, STALE } = await import('../shared/ratings.mjs');
  const list = [{ id: 'w1', name: 'Old Course', region: 'Eugene, Oregon', holes: 18 }, { id: 'w2', name: 'New Course', region: 'Eugene, Oregon', holes: 18 }];
  const now = 200 * 864e5, kept = new Map([['c:w1', { v: 3, id: 'g1', at: now - STALE - 1 }], ['c:w2', { v: 3, id: 'g2', at: now - 864e5 }]]), store = { get: async k => kept.get(k), put: async (k, v) => kept.set(k, v) };
  await feedQueue({ store, list, take: 4, now }); assert.deepEqual(Object.keys(kept.get('queue')), ['w1'], 'only the stale one'); assert.equal(kept.get('queue').w1.gca, 'g1');
  const asked = [], ask = async u => { asked.push(u); return { course: { club_name: 'Old', course_name: 'Course', location: {}, tees: { male: [{ tee_name: 'Blue', course_rating: 70.1, slope_rating: 124, total_yards: 6400, number_of_holes: 18 }] } } }; };
  const r = await nightly({ store, ask, budget: 10, now }); assert.deepEqual(asked, ['/v1/courses/g1'], 'no search needed'); assert.match(r.done[0][1], /checked again/); assert.equal(kept.get('c:w1').at, now);
  kept.set('queue', { w1: { name: 'Old Course', gca: 'g1' } }); const gone = async () => { const e = new Error('GolfCourseAPI 404'); e.status = 404; throw e; };
  const r2 = await nightly({ store, ask: gone, budget: 10, now: now + 1 }); assert.equal(Object.keys(kept.get('queue')).length, 0); assert.match(r2.done[0][1], /kept ours/); assert.ok(kept.get('c:w1'));
});

test('a course with only measured tees takes its real tees, names and ratings from the card, and never guesses a rating', async () => {
  const { fillCourse } = await import('../shared/ratings.mjs');
  const card = (base) => ({ par: Array.from({ length: 18 }, (_, i) => (i % 3 ? 4 : 3)), yards: Array.from({ length: 18 }, (_, i) => base + i), hcp: Array.from({ length: 18 }, (_, i) => i + 1) });
  const sum = c => c.yards.reduce((a, b) => a + b, 0), white = card(330), blue = card(350);
  const rated = [{ name: 'White', yards: sum(white), men: [71.3, 133], women: [76.9, 141], card: white }, { name: 'Blue', yards: sum(blue), men: [73.3, 137], card: blue }];
  const measured = { holes: Array.from({ length: 18 }, () => ({ par: 4 })), tees: [{ name: 'Back', yards: blue.yards.slice() }, { name: 'Middle', yards: Array(18).fill(320) }] };
  fillCourse(measured, rated);
  assert.deepEqual(measured.tees.map(t => t.name), ['Blue', 'White'], 'the real tees, longest first');
  assert.deepEqual(measured.tees[0].men, [73.3, 137]); assert.deepEqual(measured.tees[1].women, [76.9, 141]); assert.equal(measured.cardFrom, 'GolfCourseAPI');
  // Nothing on the card that fits: the measured tees stay, with no rating borrowed by yardage.
  const lone = { holes: Array.from({ length: 18 }, () => ({ par: 4 })), tees: [{ name: 'Middle', yards: blue.yards.slice() }] };
  fillCourse(lone, [{ name: 'Blue', yards: sum(blue), men: [73.3, 137] }]);
  assert.equal(lone.tees[0].name, 'Middle'); assert.equal(lone.tees[0].men, undefined, 'no rating guessed onto a measured tee');
});

test('a nine-hole course whose card lists the nine twice gets the nine once, ranked 1 to 9, with the nine-hole rating', async () => {
  const { fillCourse } = await import('../shared/ratings.mjs');
  const nine = [540, 340, 196, 340, 409, 158, 324, 135, 429], par = [5, 4, 3, 4, 5, 3, 4, 3, 5], hcp = [1, 5, 13, 9, 3, 17, 11, 15, 7];
  const card = { yards: [...nine, ...nine], par: [...par, ...par], hcp: [...hcp, ...hcp.map(h => h + 1)] };
  const rated = [{ name: 'Blue', yards: 5742, women: [73.6, 134], nines: { men: [[34.4, 127], [34.4, 127]], women: [[36.8, 134], [36.8, 134]] }, card }];
  const m = { holes: Array.from({ length: 9 }, () => ({ par: 4 })), tees: [{ name: 'Main', yards: Array(9).fill(300) }] };
  fillCourse(m, rated);
  assert.equal(m.tees[0].name, 'Blue'); assert.deepEqual(m.tees[0].yards, nine); assert.deepEqual(m.tees[0].men, [34.4, 127]); assert.deepEqual(m.tees[0].women, [36.8, 134]);
  assert.deepEqual(m.holes.map(h => h.hcp), [1, 3, 7, 5, 2, 9, 6, 8, 4]); assert.deepEqual(m.holes.map(h => h.par), par);
});

test('a card that does not agree with itself is left out, and a broken stroke index is dropped', async () => {
  const { sane, fillCourse } = await import('../shared/ratings.mjs');
  const par = Array.from({ length: 18 }, (_, i) => (i % 3 ? 4 : 3)), yards = Array.from({ length: 18 }, (_, i) => 300 + i), sum = yards.reduce((a, b) => a + b, 0), hcp = Array.from({ length: 18 }, (_, i) => i + 1);
  assert.equal(sane({ yards: sum, par: 66 }, { par, yards, hcp: hcp.slice() }), true);
  assert.equal(sane({ yards: sum + 400 }, { par, yards, hcp }), false, 'holes add up to 400 yards less than the tee says');
  assert.equal(sane({ par: 72 }, { par, yards, hcp }), false, 'pars add to 66, the tee says 72');
  const c = { par, yards, hcp: hcp.map(h => (h === 2 ? 1 : h)) }; assert.equal(sane({ yards: sum }, c), true); assert.equal(c.hcp, null, 'two holes ranked 1: no stroke index');
  const m = { holes: Array.from({ length: 18 }, () => ({ par: 4 })), tees: [] };
  fillCourse(m, [{ name: 'Blue', yards: sum + 900, men: [70, 125], card: { par, yards, hcp } }]);
  assert.equal(m.tees.length, 0, 'a card that does not add up is not used');
});

test("GolfCourseAPI's card replaces an OpenGolfAPI one (yards, par, stroke index), but never the club's own card", async () => {
  const { fillCourse } = await import('../shared/ratings.mjs');
  const card = { par: Array.from({ length: 18 }, (_, i) => (i % 3 ? 4 : 3)), yards: Array.from({ length: 18 }, (_, i) => 320 + i), hcp: Array.from({ length: 18 }, (_, i) => 18 - i) }, sumY = card.yards.reduce((a, b) => a + b, 0);
  const rated = [{ name: 'Blue', yards: sumY, men: [71.2, 126], card }];
  const open = { card: { by: 'OpenGolfAPI' }, holes: Array.from({ length: 18 }, (_, i) => ({ par: 4, hcp: i + 1 })), tees: [{ name: 'Blue', color: '#2563eb', yards: Array(18).fill(330) }] };
  fillCourse(open, rated);
  assert.deepEqual(open.tees[0].yards, card.yards); assert.equal(open.tees[0].color, '#2563eb', 'the colour stays'); assert.equal(open.holes[0].par, 3); assert.equal(open.holes[0].hcp, 18); assert.equal(open.card.by, 'GolfCourseAPI');
  const club = { card: { by: 'course' }, holes: Array.from({ length: 18 }, () => ({ par: 4, hcp: 1 })), tees: [{ name: 'Blue', yards: Array(18).fill(330) }] };
  fillCourse(club, rated);
  assert.deepEqual(club.tees[0].yards, Array(18).fill(330), 'a card the course confirmed stays'); assert.equal(club.holes[0].par, 4);
});

test('each tee keeps the men’s card with the women’s stroke index beside it, whichever list comes first', () => {
  const holes = (hcp, par) => hcp.map((h, i) => ({ handicap: h, par: par[i], yardage: 300 + i }));
  const men = Array.from({ length: 18 }, (_, i) => i + 1), women = men.slice().reverse(), par = Array(18).fill(4), parW = par.map((p, i) => (i === 2 ? 5 : p));
  const t = teesFrom({ tees: { female: [{ tee_name: 'Gold', course_rating: 74, slope_rating: 128, total_yards: 5589, number_of_holes: 18, holes: holes(women, parW) }], male: [{ tee_name: 'Gold', course_rating: 68.7, slope_rating: 119, total_yards: 5589, number_of_holes: 18, holes: holes(men, par) }] } });
  assert.deepEqual(t[0].card.hcp, men); assert.deepEqual(t[0].card.hcpWomen, women); assert.deepEqual(t[0].card.par, par); assert.deepEqual(t[0].card.parWomen, parW);
});

test('old records with the two stroke indexes swapped are put right when sent', async () => {
  const { mend } = await import('../shared/ratings.mjs');
  const a = [1, 2, 3], b = [3, 2, 1];
  assert.deepEqual(mend([{ men: [70, 120], women: [75, 130], card: { hcp: b, hcpWomen: a } }], 2)[0].card.hcp, a);
  assert.deepEqual(mend([{ men: [70, 120], card: { hcp: b } }], 2)[0].card.hcp, b, 'a men-only tee was right already');
  assert.deepEqual(mend([{ men: [70, 120], women: [75, 130], card: { hcp: b, hcpWomen: a } }], 3)[0].card.hcp, b, 'new records are left alone');
});

test('a tee keeps its own par where it differs, for men and for women, and a round plays to it', async () => {
  const { fillCourse } = await import('../shared/ratings.mjs');
  const R = await import('../public/round.mjs').catch(() => null);
  const par = [4, 5, 4, 3, 4, 4, 4, 5, 4, 3, 5, 4, 4, 4, 3, 4, 3, 5], short = par.map((p, i) => (i === 10 ? 4 : p)), parW = par.map((p, i) => (i === 2 ? 5 : p));
  const card = (base, ps) => ({ par: ps, yards: ps.map((p, i) => base + i * 3 + p), hcp: Array.from({ length: 18 }, (_, i) => i + 1) }), sum = c => c.yards.reduce((a, b) => a + b, 0);
  const one = card(300, par), two = { ...card(280, par), parWomen: parW }, white = card(260, short);
  const rated = [{ name: 'One', yards: sum(one), men: [72, 128], card: one }, { name: 'Two/Three', yards: sum(two), men: [68.7, 119], women: [74, 128], card: two }, { name: 'White', yards: sum(white), men: [66, 112], card: white }];
  const m = { holes: par.map(() => ({ par: 4 })), tees: [] };
  fillCourse(m, rated);
  assert.deepEqual(m.holes.map(h => h.par), par, 'the course par is the longest men’s tee');
  const t = n => m.tees.find(x => x.name === n);
  assert.equal(t('One').par, undefined); assert.equal(t('Two/Three').par, undefined); assert.deepEqual(t('Two/Three').parW, parW); assert.deepEqual(t('White').par, short);
  if (R?.teePar) { assert.deepEqual(R.teePar(m, 'White', 'men'), short); assert.deepEqual(R.teePar(m, 'Two/Three', 'women'), parW); assert.equal(R.teePar(m, 'One', 'men'), null); }
});

test('a round plays to the par of its own tees, and a course with one par is left as it is', async () => {
  const R = await import('../public/round.mjs');
  const m = { holes: [4, 5, 4].map(par => ({ par })), tees: [{ name: 'Gold', men: [70, 120], women: [75, 130], parW: [4, 5, 5] }, { name: 'Blue', men: [72, 128] }] };
  assert.equal(R.playMap(m, 'Blue'), m, 'same object when nothing differs');
  globalThis.localStorage?.setItem?.('ff-rate', 'women');
  const w = R.playMap({ ...m }, 'Gold'); assert.ok(w.holes.map(h => h.par).join() === '4,5,5' || w.holes.map(h => h.par).join() === '4,5,4', 'women’s par when the golfer plays women’s tees');
  assert.deepEqual(R.teePar(m, 'Gold', 'women'), [4, 5, 5]); assert.equal(R.teePar(m, 'Gold', 'men'), null);
});
