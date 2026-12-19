import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as G from '../shared/ground.mjs';

const hill = (f, w = 72, step = 0.75) => ({ x0: 0, y0: 0, step, w, h: w, z: Float32Array.from({ length: w * w }, (_, i) => f(((i % w) + 0.5) * step, (Math.floor(i / w) + 0.5) * step)) });
const map = JSON.parse(fs.readFileSync(new URL('../public/maps/pine-ridge.json', import.meta.url)));

test('a putt on flat ground is straight and plays its length', () => {
  const p = G.putt(hill(() => 10), [27, 33], [27, 27]); assert.ok(Math.abs(p.feet - 19.7) < 0.1); assert.ok(Math.abs(p.aim) < 0.03); assert.ok(Math.abs(p.plays - p.feet) < 1.5); assert.deepEqual(G.puttWords(p), { hill: 'Flat', line: 'Nearly straight' });
});
test('you aim uphill of the hole, on both sides', () => {
  const right = G.putt(hill(x => 10 - x * 0.02), [27, 33], [27, 27]), left = G.putt(hill(x => 10 + x * 0.02), [27, 33], [27, 27]); assert.ok(right.aim < -0.2); assert.ok(left.aim > 0.2); assert.ok(Math.abs(right.aim + left.aim) < 0.06); assert.match(G.puttWords(right).line, /left$/); assert.match(G.puttWords(left).line, /right$/);
});
test('uphill putts play longer and downhill ones shorter', () => {
  const up = G.putt(hill((x, y) => 10 - y * 0.03), [27, 33], [27, 27]), down = G.putt(hill((x, y) => 10 + y * 0.03), [27, 33], [27, 27]); assert.ok(up.plays > up.feet + 4); assert.ok(down.plays < down.feet - 4); assert.match(G.puttWords(up).hill, /^Uphill/); assert.match(G.puttWords(down).hill, /^Downhill/);
});
test('ground too steep to hold a ball never gets an exact answer', () => { const p = G.putt(hill(x => 10 - x * 0.16), [27, 33], [27, 27]); assert.equal(G.puttWords(p).line, 'A lot of break here'); });
test('hills, wind and cold change what a shot plays like', () => {
  assert.equal(Math.round(G.plays(150 / 1.09361, 0, null).metres * 1.09361), 150);
  assert.equal(G.plays(150 / 1.09361, 10 / 1.09361, null).hill, 10); const into = G.plays(137, 0, { mph: 10, from: 0, f: 70 }, 0), behind = G.plays(137, 0, { mph: 10, from: 180, f: 70 }, 0), across = G.plays(137, 0, { mph: 10, from: 90, f: 70 }, 0);
  assert.equal(into.wind, 15); assert.equal(behind.wind, -7); assert.equal(Math.abs(across.wind), 0); assert.ok(G.plays(137, 0, { mph: 0, from: 0, f: 40 }, 0).air > 0);
});
test('the compass points the right way on the map', () => { assert.equal(G.headingOf([0, 10], [0, 0]), 0); assert.equal(G.headingOf([0, 0], [10, 0]), 90); assert.equal(G.headingOf([0, 0], [0, 10]), 180); });
test('missing or broken heights are never drawn', () => { const g = { x0: 0, y0: 0, step: 1, w: 2, h: 2 }; assert.equal(G.read(new ArrayBuffer(4), g), null); assert.equal(G.read(Float32Array.from([1, 2, -3.4e38, 4]).buffer, g), null); assert.ok(G.read(Float32Array.from([1, 2, 3, 4]).buffer, g)); });
test('a coarse survey is not passed off as a green', () => { assert.equal(G.isClose(hill(x => x * 0.02)), false); assert.equal(G.isClose(hill((x, y) => Math.sin(x / 2) * 0.1 + Math.cos(y / 2) * 0.1)), true); });
test('the packed heights of Pine Ridge open and cover every green', () => {
  const b = fs.readFileSync(new URL(`../public/ground/${map.ground.file}`, import.meta.url)), g = G.unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), map.ground); assert.equal(g.greens.length, 18);
  map.holes.forEach((h, i) => { const c = h.green.reduce((a, p) => [a[0] + p[0] / h.green.length, a[1] + p[1] / h.green.length], [0, 0]), q = g.greens[i]; assert.ok(c[0] > q.x0 + 20 && c[0] < q.x0 + q.w * q.step - 20); assert.ok(Math.abs(G.heightAt(q, c) - G.heightAt(g.course, c)) < 1.2, `hole ${h.hole}`); });
  const six = map.holes[5]; assert.ok(G.heightAt(g.course, six.path[0]) - G.heightAt(g.course, six.path.at(-1)) > 24); // it drops about 90 feet
});
test('weather is read plainly', () => { assert.deepEqual(G.readWeather({ properties: { periods: [{ windSpeed: '5 to 9 mph', windDirection: 'SW', temperature: 61, temperatureUnit: 'F' }] } }), { mph: 7, from: 225, side: 'SW', f: 61, rain: null, words: '' }); assert.equal(G.readWeather({ properties: { periods: [{ windSpeed: '5 mph', windDirection: 'N', temperature: 61, temperatureUnit: 'F', probabilityOfPrecipitation: { value: 40 }, shortForecast: 'Chance Showers' }] } }).rain, 40); assert.equal(G.readWeather({}), null); });

test('altitude and cold move the number about as much as launch monitors say', () => { const yd = m => Math.round(m * 1.09361), d = 250 / 1.09361; assert.equal(yd(G.plays(d, 0, { mph: 0, from: 0, f: 60 }, 0).metres), 252); assert.equal(yd(G.plays(d, 0, null, 0, 5280).metres), 235); assert.equal(G.plays(d, 0, null, 0, 300).thin, 0); });
test('a station reading is used when it is recent, and says so', () => { const now = Date.parse('2026-12-18T18:00:00Z'), j = t => ({ properties: { timestamp: t, windSpeed: { value: 16 }, windDirection: { value: 225 }, windGust: { value: 32 }, temperature: { value: 10 } } }); assert.deepEqual(G.readObservation(j('2026-12-18T17:35:00Z'), now), { mph: 10, gust: 20, from: 225, side: 'SW', f: 50, at: Date.parse('2026-12-18T17:35:00Z'), by: 'station' }); assert.equal(G.readObservation(j('2026-12-18T15:00:00Z'), now), null); assert.equal(G.readObservation({ properties: { windSpeed: { value: null } } }, now), null); });

test('a breaking putt says which way it breaks, the opposite way to the aim', async () => {
  const { puttWords } = await import('../shared/ground.mjs');
  assert.equal(puttWords({ rise: 0.1, aim: -0.9, steep: false }).brk, 'Breaks left to right');
  assert.equal(puttWords({ rise: 0.1, aim: 0.9, steep: false }).brk, 'Breaks right to left');
  assert.equal(puttWords({ rise: 0, aim: 0.05, steep: false }).brk, undefined);
});

test('storm warnings: only storms, only current', () => {
  const now = Date.parse('2026-06-13T16:00:00Z'), f = (event, ends, headline = '') => ({ properties: { event, ends, headline } });
  const got = G.readAlerts({ features: [f('Severe Thunderstorm Warning', '2026-06-13T17:00:00Z', 'Severe Thunderstorm Warning until 10:00 AM PDT'), f('Heat Advisory', '2026-06-13T20:00:00Z'), f('Tornado Warning', '2026-06-13T15:00:00Z')] }, now);
  assert.equal(got.length, 1); assert.equal(got[0].event, 'Severe Thunderstorm Warning'); assert.equal(G.readAlerts(null).length, 0);
});
