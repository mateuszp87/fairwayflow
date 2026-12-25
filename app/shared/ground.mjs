// The real shape of the ground: heights measured by laser from survey planes (US Geological Survey, 3D Elevation Program, public domain).
// Most of the United States is covered at one metre, which is close enough to show which way a green leans.
// From it come the tilt of a green, the way a putt rolls, hills along a hole, and what a shot really plays like.
import { toLonLat, courseBox } from './aerial.mjs';

const SERVICE = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage', YD = 1.09361, G = 9.81;
export const HOST = 'https://elevation.nationalmap.gov', STEP = { course: 4, green: 0.75 }, REACH = 27; // a green is looked at 27 metres each way from its middle

// ---------- Grids ----------
// { x0, y0, step, w, h, z }: heights in metres, row by row, in the same metres the course map uses.
export const greenBox = c => { const n = Math.round((REACH * 2) / STEP.green), half = (n * STEP.green) / 2; return { x0: c[0] - half, y0: c[1] - half, step: STEP.green, w: n, h: n }; };
export const courseGrid = map => { const [a, b, c, d] = courseBox(map, 50), step = Math.max(STEP.course, Math.sqrt(((c - a) * (d - b)) / 260000)); return { x0: a, y0: b, step, w: Math.ceil((c - a) / step), h: Math.ceil((d - b) / step) }; };
// Asked for in web map metres, where a metre is as long up as it is across. In degrees the service stretches the picture to fit, and every slope lands in the wrong place.
const flat = ([lon, lat]) => [(lon * 20037508.342789) / 180, (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) * 6378137)];
export function address(map, g, n = 0) { const [w, north] = flat(toLonLat(map, [g.x0, g.y0])), [e, south] = flat(toLonLat(map, [g.x0 + g.w * g.step, g.y0 + g.h * g.step])); return `${SERVICE}?bbox=${[w, south, e, north].map(v => v.toFixed(3))}&bboxSR=3857&imageSR=3857&size=${g.w},${g.h}&adjustAspectRatio=false&format=bsq&pixelType=F32&interpolation=RSP_CubicConvolution&f=image${n ? `&n=${n}` : ''}`; }
// The answer is plain numbers. Anything missing or impossible means there is no survey here.
export function read(buffer, g) { const n = g.w * g.h; if (buffer.byteLength < n * 4) return null; const z = new Float32Array(buffer.slice(0, n * 4)); for (const v of z) if (!(v > -200 && v < 5000)) return null; return { ...g, z }; }

export function soften(g, metres) { // a gentle blur, so the fuzz of the survey does not look like a slope
  const s = metres / g.step, r = Math.ceil(s * 2.5), k = Array.from({ length: r * 2 + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s))), t = k.reduce((a, b) => a + b, 0), pass = (from, dx, dy) => { const to = new Float32Array(from.length); for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { let v = 0; for (let i = -r; i <= r; i++) v += k[i + r] * from[Math.max(0, Math.min(g.h - 1, y + i * dy)) * g.w + Math.max(0, Math.min(g.w - 1, x + i * dx))]; to[y * g.w + x] = v / t; } return to; };
  return { ...g, z: pass(pass(g.z, 1, 0), 0, 1) };
}
export function heightAt(g, [px, py]) {
  const fx = Math.max(0, Math.min(g.w - 1.001, (px - g.x0) / g.step - 0.5)), fy = Math.max(0, Math.min(g.h - 1.001, (py - g.y0) / g.step - 0.5)), x = Math.floor(fx), y = Math.floor(fy), u = fx - x, v = fy - y, i = y * g.w + x;
  return (g.z[i] * (1 - u) + g.z[i + 1] * u) * (1 - v) + (g.z[i + g.w] * (1 - u) + g.z[i + g.w + 1] * u) * v;
}
// Rise per metre across and down the map. It points uphill.
export function tiltAt(g, p) { const e = g.step; return [(heightAt(g, [p[0] + e, p[1]]) - heightAt(g, [p[0] - e, p[1]])) / (2 * e), (heightAt(g, [p[0], p[1] + e]) - heightAt(g, [p[0], p[1] - e])) / (2 * e)]; }
// Where the survey is old and coarse the ground comes back too smooth to say anything about a green.
export function isClose(g) { const s = soften(g, 2); let n = 0; for (let i = 0; i < g.z.length; i++) n += (g.z[i] - s.z[i]) ** 2; return Math.sqrt(n / g.z.length) > 0.006; }

// ---------- A putt ----------
// Roll a ball over the ground at an everyday green speed, then change the aim until it drops.
export function putt(g, ball, cup, stimp = 9.5) {
  const slow = (1.83 ** 2) / (2 * stimp * 0.3048), d = Math.hypot(cup[0] - ball[0], cup[1] - ball[1]), way = Math.atan2(cup[1] - ball[1], cup[0] - ball[0]), rise = heightAt(g, cup) - heightAt(g, ball); if (d < 0.3) return null;
  const pass = Math.sqrt(2 * slow * 0.4), u = [Math.cos(way), Math.sin(way)];
  const roll = (turn, speed) => { let [x, y] = ball, vx = Math.cos(way + turn) * speed, vy = Math.sin(way + turn) * speed, was = 0, side = 0; const line = [[x, y]], dt = 0.02; for (let i = 0; i < 900; i++) { const [tx, ty] = tiltAt(g, [x, y]), v = Math.hypot(vx, vy); if (v < 0.05 && i) break; vx -= (tx * G * 5) / 7 * dt + (vx / v) * slow * dt; vy -= (ty * G * 5) / 7 * dt + (vy / v) * slow * dt; x += vx * dt; y += vy * dt; const along = (x - ball[0]) * u[0] + (y - ball[1]) * u[1], off = (y - ball[1]) * u[0] - (x - ball[0]) * u[1]; if (i % 3 === 0) line.push([x, y]); if (along >= d) { const k = (d - was) / (along - was || 1); line.push(cup); return { there: true, off: side + (off - side) * k, v: Math.hypot(vx, vy), line }; } was = along; side = off; } return { there: false, short: d - was, off: side, line }; };
  // For each line, the softest hit that still gets there with a little left. A firmer one would look straighter than anyone should play it.
  const softest = turn => { let lo = 0, hi = Math.sqrt(2 * slow * d) + 0.5, r = roll(turn, hi); for (let i = 0; i < 7 && !(r.there && r.v >= pass); i++) { lo = hi; hi *= 1.3; r = roll(turn, hi); } if (!r.there) return null; for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2, t = roll(turn, mid); if (t.there && t.v >= pass) { hi = mid; r = t; } else lo = mid; } return { turn, speed: hi, off: r.off, miss: Math.abs(r.off), line: r.line }; };
  let best = null, turn = 0, last = null;
  for (let i = 0; i < 14; i++) { const r = softest(turn); if (!r) break; if (!best || r.miss < best.miss) best = r; if (r.miss < 0.03) break; const slope = last && Math.abs(r.turn - last.turn) > 1e-4 ? (r.off - last.off) / (r.turn - last.turn) : d; last = r; turn -= Math.max(-0.3, Math.min(0.3, r.off / (slope > d * 0.3 ? slope : d))); if (Math.abs(turn) > 1.2) break; }
  if (!best || best.miss > 0.4) return { feet: d * 3.28084, rise, steep: true, line: [ball, cup], aim: null, plays: null };
  return { feet: d * 3.28084, rise, plays: Math.max(1, (best.speed ** 2 / (2 * slow) - 0.4) * 3.28084), aim: Math.tan(best.turn) * d, line: best.line, steep: Math.abs(Math.tan(best.turn) * d) > 2.4 }; // aim is metres to the right of the hole, minus for left
}
// In words a person would use. Never more exact than the survey is.
export function puttWords(p) {
  const inch = Math.round(Math.abs(p.rise) * 39.37), hill = inch < 2 ? 'Flat' : `${p.rise > 0 ? 'Uphill' : 'Downhill'} ${inch < 12 ? `${inch} in` : `${(inch / 12).toFixed(1).replace(/\.0$/, '')} ft`}`; if (p.steep || p.aim === null) return { hill, line: 'A lot of break here' };
  const ft = Math.abs(p.aim) * 3.28084, way = p.aim > 0 ? 'right' : 'left'; return { hill, ...(ft < 0.35 ? {} : { brk: p.aim > 0 ? 'Breaks right to left' : 'Breaks left to right' }), line: ft < 0.35 ? 'Nearly straight' : `Aim ${ft < 0.75 ? 'half a foot' : ft < 1.25 ? 'a foot' : ft < 1.75 ? 'a foot and a half' : `${Math.round(ft)} feet`} ${way}` };
}

// ---------- What a shot plays like ----------
// Uphill adds a yard for each yard of climb. A wind in your face adds about one percent for each mile an hour, one behind you takes off half that. Ten degrees of cold costs a driver
// about 2 yards, and the ball flies about 1.2% further for each thousand feet of altitude above where your own distances come from (both from launch monitor tests).
export function plays(metres, climb, air, heading, higher = 0) {
  const yards = metres * YD, up = climb * YD, parts = { hill: Math.round(up), wind: 0, air: 0, thin: yards > 25 && Math.abs(higher) >= 500 ? -Math.round(yards * higher * 0.0000116) : 0 };
  if (air && yards > 25) { if (air.mph >= 3 && heading !== undefined) { const into = air.mph * Math.cos(((air.from - heading) * Math.PI) / 180); parts.wind = Math.round(yards * (into > 0 ? into * 0.01 : into * 0.005)); } if (air.f !== null && air.f !== undefined) parts.air = Math.round(yards * (70 - air.f) * 0.0009); }
  return { metres: metres + (parts.hill + parts.wind + parts.air + parts.thin) / YD, ...parts };
}
export const headingOf = (a, b) => ((Math.atan2(b[0] - a[0], a[1] - b[1]) * 180) / Math.PI + 360) % 360; // 0 is north, the way a compass counts

// The wind and temperature right now, from the National Weather Service. Asked for by the course's place, never the golfer's.
const SIDES = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const WEATHER = 'https://api.weather.gov';
export function readWeather(j) { const p = j?.properties?.periods?.[0]; if (!p) return null; const n = String(p.windSpeed || '').match(/\d+/g)?.map(Number) || [0]; return { mph: Math.round(n.reduce((a, b) => a + b, 0) / n.length), from: Math.max(0, SIDES.indexOf(p.windDirection)) * 22.5, side: p.windDirection || '', f: p.temperatureUnit === 'C' ? Math.round(p.temperature * 1.8 + 32) : p.temperature, rain: p.probabilityOfPrecipitation?.value ?? null, words: p.shortForecast || '' }; }
// Storm warnings in force where the course is, from the National Weather Service. Only the ones about storms, lightning, tornadoes or hail.
export function readAlerts(j, now = Date.now()) { return (j?.features || []).map(f => f.properties || {}).filter(a => /thunder|lightning|tornado|hail|severe/i.test(`${a.event} ${a.headline || ''}`) && !(Date.parse(a.ends || a.expires) < now)).map(a => ({ event: a.event, until: Date.parse(a.ends || a.expires) || null, words: a.headline || a.event })).slice(0, 3); }
// What the nearest station measured. Stations report about once an hour; anything over 90 minutes old is not "now" any more.
export function readObservation(j, now = Date.now()) { const p = j?.properties; if (!p || p.windSpeed?.value == null) return null; const at = Date.parse(p.timestamp); if (!(at > now - 90 * 60e3)) return null; const kmh = v => (v == null ? null : Math.round(v * 0.621371)), deg = p.windDirection?.value ?? 0, c = p.temperature?.value; return { mph: kmh(p.windSpeed.value), gust: kmh(p.windGust?.value), from: deg, side: SIDES[Math.round(deg / 22.5) % 16], f: c == null ? null : Math.round(c * 1.8 + 32), at, by: 'station' }; }
// The nearest station's last reading when it is recent, the hourly forecast when it is not. Either way it says which, and when.
export async function weather(map, get = fetch) { if (!map.origin) return null; const [lon, lat] = toLonLat(map, [map.w / 2, map.h / 2]); return weatherAt(lat, lon, get); }
// The same, for any spot: the home screen asks for the weather where the golfer is.
export async function weatherAt(lat, lon, get = fetch) { const ask = async u => { const r = await get(u, { headers: { Accept: 'application/geo+json' } }); if (!r.ok) throw new Error('No weather'); return r.json(); };
  const pt = (await ask(`${WEATHER}/points/${lat.toFixed(2)},${lon.toFixed(2)}`)).properties;
  const [cast, seen] = await Promise.all([ask(pt.forecastHourly).then(readWeather).catch(() => null), pt.observationStations ? ask(pt.observationStations).then(l => l?.features?.[0]?.id ? ask(`${l.features[0].id}/observations/latest`) : null).then(j => readObservation(j)).catch(() => null) : null]);
  const alerts = await ask(`${WEATHER}/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`).then(j => readAlerts(j)).catch(() => null), soon = cast ? { rain: cast.rain, words: cast.words } : {};
  if (seen) return { ...seen, ...soon, f: seen.f ?? cast?.f ?? null, alerts };
  return cast && { ...cast, at: Date.now(), by: 'forecast', alerts }; }

// ---------- Getting it ----------
const KEEP = 'ff-ground-1', pause = ms => new Promise(r => setTimeout(r, ms));
async function fetchGrid(map, g, get) {
  const key = address(map, g), box = await globalThis.caches?.open(KEEP).catch(() => null), had = await box?.match(key).catch(() => null); if (had) return read(await had.arrayBuffer(), g);
  for (let n = 0; n < 5; n++) { try { const r = await get(address(map, g, n)); if (r.ok) { const b = await r.arrayBuffer(), out = read(b, g); if (out) box?.put(key, new Response(b)).catch(() => {}); return out; } } catch { /* no signal, or it is busy */ } if (globalThis.navigator?.onLine === false) break; await pause(1500 * (n + 1) ** 1.6); } // the service is free, and sometimes slow or busy
  throw new Error('No heights right now');
}
// Courses that come with the app carry their heights in one small file, so they work at once and with no signal.
export function unpack(buffer, info) { const v = new Int16Array(buffer), n = info.course.w * info.course.h, m = info.green.w * info.green.h; return { course: { ...info.course, z: Float32Array.from(v.subarray(0, n), x => info.base + x / 100) }, greens: info.greens.map(([x0, y0, mid], i) => ({ ...info.green, x0, y0, z: Float32Array.from(v.subarray(n + i * m, n + (i + 1) * m), x => mid + x / 1000) })) }; }

const grounds = new WeakMap();
export function groundOf(map, { get = fetch, base = null } = {}) {
  if (grounds.has(map)) return grounds.get(map); const held = new Map(), watch = new Set(), has = !!(map.ground && base); let box = null, air = null; const packed = () => (box ||= get(new URL(`ground/${map.ground.file}`, base).href).then(r => r.arrayBuffer()).then(b => unpack(b, map.ground)).catch(e => { box = null; throw e; }));
  const once = (key, make) => { if (!held.has(key)) { const job = { value: undefined }; held.set(key, job); job.ready = make().then(v => { job.value = v; return v; }, () => { job.value = null; setTimeout(() => held.delete(key), 30_000); return null; }).finally(() => { for (const f of watch) f(); }); } return held.get(key); };
  const on = !!(map.origin && map.origin.lat > 18 && map.origin.lat < 72 && map.origin.lon < -66), no = { value: null, ready: Promise.resolve(null) };
  const self = {
    on, watch, course: () => (!on ? no : once('course', async () => (has ? (await packed()).course : fetchGrid(map, courseGrid(map), get)))),
    green: (hole, centre) => (!on ? no : once(`g${hole}`, async () => { const g = has ? (await packed()).greens[hole - 1] : await fetchGrid(map, greenBox(centre), get); return g && isClose(g) ? { raw: g, smooth: soften(g, 1.1) } : null; })),
    climb: (a, b) => { const g = self.course().value; return g ? heightAt(g, b) - heightAt(g, a) : null; },
    // Asked for again every ten minutes while the app is open. If that fails, the last answer is better than none for a couple of hours, and it says when it is from.
    air: () => { if (!on) return no; const job = once(`air${Math.floor(Date.now() / 600_000)}`, () => weather(map, get)); if (job.value && job.value !== air?.from) air = { from: job.value, value: { ...job.value, at: Date.now() } }; return { value: air && Date.now() - air.value.at < 3 * 3600e3 ? air.value : job.value, ready: job.ready }; },
  };
  grounds.set(map, self); return self;
}
