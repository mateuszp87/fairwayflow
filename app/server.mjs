// Fairway Flow server. Node 20 or newer, no packages to install.
//   npm start        real clock, data saved in app/data
//   npm run demo     pretend morning, sped up, nothing saved
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as E from './shared/engine.mjs';
import { demoDay, demoReact, demoSettings, demoSpots } from './shared/demo.mjs';
import { compose, PAGES } from './site/compose.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const COURSES = fs.readdirSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'public', 'maps')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)); // one file each in public/maps
const APP_ORIGINS = (process.env.APP_ORIGINS || 'capacitor://localhost,https://localhost').split(','); // the iPhone and Android apps
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const KEY_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// ---------- Course local time ----------
const parts = (ms, tz) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(ms).map(p => [p.type, p.value]));
export const localDate = (ms, tz) => { const p = parts(ms, tz); return `${p.year}-${p.month}-${p.day}`; };
export const localTime = (ms, tz) => { const p = parts(ms, tz); return `${Number(p.hour) % 12 || 12}:${p.minute}`; };
export function atLocal(date, minutes, tz) {
  const [y, m, d] = date.split('-').map(Number);
  let guess = Date.UTC(y, m - 1, d, 0, minutes);
  for (let i = 0; i < 2; i++) { const p = parts(guess, tz); guess += Date.UTC(y, m - 1, d, 0, minutes) - Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute); }
  return guess;
}

export function createApp({ demo = false, staffCode = process.env.STAFF_CODE, staffCodes = process.env.STAFF_CODES || '', dataDir = process.env.DATA_DIR || path.join(here, 'data'), speed = Number(process.env.DEMO_SPEED) || 20, secure = process.env.INSECURE_COOKIES !== '1' && !demo, log = console.log } = {}) {
  if (demo) staffCode ||= 'demo';
  if (!staffCode) { staffCode = randomBytes(5).toString('hex'); log(`No STAFF_CODE set. Staff code for this run: ${staffCode}`); }
  const courses = {};
  for (const id of COURSES) { const map = JSON.parse(fs.readFileSync(path.join(here, 'public', 'maps', `${id}.json`))); courses[id] = { course: E.makeCourse(map, { tz: map.tz }), day: null, settings: E.newSettings(), players: {}, sim: null, live: new Set() }; }
  const staff = new Map(); // token hash -> { until, course, role }
  // One code opens everything. STAFF_CODES can give each course and job its own, like "pine-ridge:manager:CODE,pine-ridge:kitchen:CODE".
  const logins = [{ code: staffCode, course: null, role: null }, ...staffCodes.split(',').map(x => x.trim().split(':')).filter(x => x.length === 3 && x[2].length >= 4).map(([course, role, code]) => ({ course: course === '*' ? null : course, role, code }))];
  const boot = Date.now();
  const key = () => Array.from(randomBytes(6), b => KEY_LETTERS[b % KEY_LETTERS.length]).join('');
  const hash = t => createHash('sha256').update(t).digest('hex');

  // In the demo the clock runs fast, starting mid-morning.
  const demoStart = {};
  const clock = id => (demo ? demoStart[id] + (Date.now() - boot) * speed : Date.now());

  const file = id => path.join(dataDir, `${id}.json`);
  const saves = new Map();
  function save(id) {
    if (demo || saves.has(id)) return;
    saves.set(id, setTimeout(() => {
      saves.delete(id); fs.mkdirSync(dataDir, { recursive: true });
      const { day, players, settings } = courses[id];
      fs.writeFileSync(`${file(id)}.tmp`, JSON.stringify({ day, players, settings })); fs.renameSync(`${file(id)}.tmp`, file(id));
    }, 200));
  }
  for (const [id, c] of Object.entries(courses)) {
    if (demo) {
      const date = localDate(Date.now(), c.course.tz), first = atLocal(date, 7 * 60 + 30, c.course.tz);
      const made = demoDay(c.course, first, date, 'DEMO'); c.day = made.day; c.sim = made.sim; c.settings = demoSettings(); demoStart[id] = made.sim.now;
    } else if (fs.existsSync(file(id))) { const saved = JSON.parse(fs.readFileSync(file(id))); c.day = { orders: [], ...saved.day }; c.players = saved.players; c.settings = { ...E.newSettings(), ...saved.settings }; }
  }
  // A new date starts a clean sheet. Yesterday is kept next to it for reports.
  function today(id) {
    const c = courses[id], date = localDate(clock(id), c.course.tz);
    if (!c.day || (!demo && c.day.date !== date && clock(id) > atLocal(date, 180, c.course.tz))) {
      if (c.day?.groups.length) { fs.mkdirSync(dataDir, { recursive: true }); for (const g of c.day.groups) { delete g.spot; delete g.spots; } fs.writeFileSync(path.join(dataDir, `${id}-${c.day.date}.json`), JSON.stringify(c.day)); }
      c.day = E.newDay(date, key(), c.course.holes.length); c.players = {}; save(id);
    }
    return c.day;
  }

  // ---------- Live updates ----------
  const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(x => x.trim().split('=')).filter(x => x[1]));
  const staffOf = req => { const t = cookies(req).ff_staff, who = t && staff.get(hash(t)); return who && who.until > Date.now() ? who : null; };
  // What each job may change. Managers and the pro shop can do everything.
  const MAY = { ranger: ['handle', 'message', 'move', 'undo', 'course'], grounds: ['pin', 'move', 'undo'], kitchen: ['orderstate', 'food'] };
  const isStaff = (req, course, action) => { const who = staffOf(req); return !!who && (!course || !who.course || who.course === course) && (!action || !MAY[who.role] || MAY[who.role].includes(action) || action === 'history'); };
  // Browsers use a cookie. The iPhone and Android apps send the same token in a header.
  const golferToken = (req, id) => (req.headers.authorization || '').match(/^Bearer ([\w-]{20,60})$/)?.[1] || cookies(req)[`ff_${id}`];
  const playerOf = (req, id) => { const t = golferToken(req, id), g = t && courses[id].players[hash(t)]; return g && today(id).groups.some(x => x.id === g) ? g : null; };
  function viewFor(id, role, group) {
    const { course } = courses[id], day = today(id), now = clock(id), time = t => localTime(t, course.tz);
    const base = { tz: course.tz, demo, speed: demo ? speed : 1 };
    if (role === 'staff') return { ...base, ...E.staffView(course, day, now, time, courses[id].settings, courses[id].settings.closes === null ? null : atLocal(day.date, courses[id].settings.closes, course.tz)) };
    if (role === 'player' && day.groups.some(g => g.id === group)) return { ...base, ...E.playerView(course, day, group, now, courses[id].settings) };
    return { ...base, ...E.publicView(course, day, now) };
  }
  const send = (s) => { try { s.res.write(`data: ${JSON.stringify(viewFor(s.id, s.role, s.group))}\n\n`); } catch { s.close(); } };
  const push = id => { for (const s of courses[id].live) send(s); };
  const changed = id => { const c = courses[id]; if (c.day) E.watch(c.course, c.day, clock(id), c.settings, t => localTime(t, c.course.tz)); save(id); push(id); };
  const beat = setInterval(() => {
    for (const [id, c] of Object.entries(courses)) {
      if (!c.live.size && !(c.day?.groups.some(g => g.checks.length && !g.finished))) continue;
      if (c.sim) { c.sim.run(clock(id)); demoSpots(c.sim, c.day, clock(id)); }
      const now = clock(id), news = E.watch(c.course, today(id), now, c.settings, t => localTime(t, c.course.tz)); if (E.tick(c.course, today(id), now) || news) save(id);
      push(id);
    }
  }, demo ? 1500 : 10_000);
  beat.unref?.();

  // ---------- Requests ----------
  const tries = new Map();
  function limit(req, what, max, windowMs) {
    const who = `${what}:${req.socket.remoteAddress}`, now = Date.now(), t = tries.get(who);
    if (!t || now > t.until) { tries.set(who, { n: 1, until: now + windowMs }); if (tries.size > 5000) for (const [k, v] of tries) if (now > v.until) tries.delete(k); return; }
    if (++t.n > max) throw Object.assign(new Error('Too many tries. Wait a minute and try again.'), { status: 429 });
  }
  const stop = (status, text) => { throw Object.assign(new Error(text), { status }); };
  const body = req => new Promise((ok, no) => {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return no(Object.assign(new Error('Send JSON.'), { status: 415 }));
    let s = ''; req.on('data', d => { s += d; if (s.length > 20_000) { no(Object.assign(new Error('That is too much at once.'), { status: 413 })); req.destroy(); } });
    req.on('end', () => { try { const v = JSON.parse(s || '{}'); ok(v && typeof v === 'object' ? v : {}); } catch { no(Object.assign(new Error('That could not be read.'), { status: 400 })); } });
  });
  const cookie = (name, value, age) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;

  const actions = {
    // Golfers
    async sheet(c, b) { // tee times to pick from, only with today's code from the QR sign
      if (String(b.key || '').toUpperCase() !== today(c).key) stop(403, 'That code is not for today. Scan the sign at the first tee again.');
      return { groups: today(c).groups.filter(g => !g.finished).map(g => ({ id: g.id, tee: g.tee, size: g.size, joined: g.joined, start: g.start || 1 })) };
    },
    async join(c, b, req, res) {
      const day = today(c);
      if (String(b.key || '').toUpperCase() !== day.key) stop(403, 'That code is not for today. Scan the sign at the first tee again.');
      const g = E.findGroup(day, b.group), token = randomBytes(18).toString('base64url');
      courses[c].players[hash(token)] = g.id; g.joined = true;
      if (req.headers['x-fairway-app']) return { token };
      res.setHeader('Set-Cookie', cookie(`ff_${c}`, token, 60 * 60 * 14));
      return {};
    },
    async leave(c, b, req, res) { const t = golferToken(req, c); if (t) delete courses[c].players[hash(t)]; res.setHeader('Set-Cookie', cookie(`ff_${c}`, '', 0)); return {}; },
    async check(c, b, req) {
      const g = playerOf(req, c) || stop(401, 'Join your tee time first.'), late = Math.max(0, Math.min(3600, Number(b.ago) || 0)); // saved on the phone while it had no signal
      const last = E.findGroup(today(c), g).checks.at(-1), now = Math.max(clock(c) - late * 1000 * (demo ? speed : 1), last ? last.at + 1000 : 0);
      E.checkIn(today(c), g, b.hole, now, b.by === 'gps' ? 'gps' : 'golfer');
      if (courses[c].sim) demoReact(courses[c].sim, { type: 'check', group: g, hole: b.hole }, now);
      return {};
    },
    async plan(c, b, req) { const g = playerOf(req, c) || stop(401, 'Join your tee time first.'); E.setPlan(today(c), g, b.holes, b.start); return {}; },
    async stop(c, b, req) { const g = playerOf(req, c) || stop(401, 'Join your tee time first.'); E.stopRound(today(c), g, clock(c)); return {}; },
    async report(c, b, req) { const g = playerOf(req, c) || stop(401, 'Join your tee time first.'); E.report(today(c), g, b.kind, clock(c), Number.isInteger(b.hole) && b.hole >= 1 && b.hole <= 18 ? b.hole : null); return {}; },
    async spot(c, b, req) { const g = playerOf(req, c) || stop(401, 'Join your tee time first.'); E.spot(today(c), g, b.hole, b.frac, clock(c), Number(b.side), hash(golferToken(req, c)).slice(0, 8)); return {}; },
    async order(c, b, req) { const g = playerOf(req, c) || stop(401, 'Join your tee time first.'); E.order(today(c), courses[c].settings, g, b.items, clock(c), b.after === 9 ? 9 : 18); return {}; },
    async finishby(c, b, req) { const g = playerOf(req, c) || stop(401, 'Join your tee time first.'), day = today(c); E.finishBy(day, g, b.minutes === null ? null : Number.isInteger(b.minutes) && b.minutes >= 0 && b.minutes < 1440 ? atLocal(day.date, b.minutes, courses[c].course.tz) : NaN); return {}; },
    async feedback(c, b, req) { const g = playerOf(req, c) || stop(401, 'Join your tee time first.'); E.feedback(today(c), g, b.enjoy, b.rushed, b.note); return {}; },
    async seen(c, b, req) { const g = playerOf(req, c) || stop(401, 'Join your tee time first.'); E.seenMessage(today(c), g, b.id); return {}; },
  };
  const byName = b => String(b.name || 'Staff').trim().slice(0, 24) || 'Staff';
  const staffActions = {
    async handle(c, b) { const t = E.staffView(courses[c].course, today(c), clock(c)).todo.find(t => t.key === b.key); E.handle(courses[c].course, today(c), b.key, b.did, clock(c), byName(b), t => localTime(t, courses[c].course.tz)); if (courses[c].sim && t) demoReact(courses[c].sim, { type: 'handle', group: t.group, kind: t.kind }, clock(c)); return {}; },
    async message(c, b) { E.message(today(c), b.to === 'all' ? 'all' : Number(b.to), b.text, clock(c), byName(b)); if (courses[c].sim && b.to !== 'all') demoReact(courses[c].sim, { type: 'message', group: Number(b.to) }, clock(c)); return {}; },
    async move(c, b) { E.checkIn(today(c), b.group, b.hole, clock(c), 'staff'); if (courses[c].sim) demoReact(courses[c].sim, { type: 'check', group: b.group, hole: b.hole }, clock(c)); return {}; },
    async undo(c, b) { E.undoCheckIn(today(c), b.group); return {}; },
    async course(c, b) { E.holdCourse(today(c), !!b.on, clock(c), b.why); return {}; },
    async plan(c, b) { E.setPlan(today(c), b.group, b.holes, b.start, 'staff'); return {}; },
    async hold(c, b) { E.holdStart(today(c), b.group, b.minutes); return {}; },
    async remove(c, b) { E.removeGroup(today(c), b.group); return {}; },
    async teesheet(c, b) {
      const { tz } = courses[c].course, day = today(c);
      if (!Array.isArray(b.rows)) stop(400, 'Add at least one tee time.');
      E.setTeeSheet(day, b.rows.map(r => ({ tee: Number.isInteger(r?.minutes) && r.minutes >= 0 && r.minutes < 1440 ? atLocal(day.date, r.minutes, tz) : NaN, size: r?.size, start: r?.start, holes: r?.holes })));
      return {};
    },
    async pin(c, b) { E.setPin(courses[c].settings, b.hole, b.depth, b.side); return {}; },
    async food(c, b) { E.setFood(courses[c].settings, b.on, b.menu); return {}; },
    async perk(c, b) { E.setPerk(courses[c].course, courses[c].settings, b.on, b.text, b.minutes ?? null); return {}; },
    async rules(c, b) { E.setRules(courses[c].settings, b.flagAfter, b.closes ?? null); return {}; },
    async redeem(c, b) { E.usePerk(today(c), b.group); return {}; },
    async orderstate(c, b) { E.orderState(today(c), b.id, b.state); return {}; },
    async history(c) { // the last two weeks, from the day files
      const made = fs.existsSync(dataDir) ? fs.readdirSync(dataDir).filter(f => f.startsWith(`${c}-2`) && f.endsWith('.json')).sort().slice(-14) : [], days = [];
      for (const f of made) try { const day = { orders: [], holds: [], ...JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')) }, end = Math.max(...day.groups.flatMap(g => [g.tee, g.finished || 0, ...g.checks.map(k => k.at)])); days.push(E.summary(courses[c].course, day, end + 60 * E.MIN)); } catch (e) { log(e); }
      return { days };
    },
    async newkey(c) { today(c).key = key(); return {}; },
  };

  const statics = { '/play': 'public/play.html', '/manage': 'public/manage.html' };
  const pages = Object.fromEntries(Object.keys(PAGES).map(p => [p, compose(p)]));
  async function route(req, res) {
    const url = new URL(req.url, 'http://x'), p = url.pathname;
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin'); res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob: https://planetarycomputer.microsoft.com https://basemap.nationalmap.gov; connect-src 'self' https://photon.komoot.io https://nominatim.openstreetmap.org https://api.openstreetmap.org https://overpass-api.de https://planetarycomputer.microsoft.com https://basemap.nationalmap.gov; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
    if (p.startsWith('/api/') && !p.startsWith('/api/staff/') && APP_ORIGINS.includes(req.headers.origin)) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin); res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Headers': 'authorization, content-type, x-fairway-app', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Max-Age': '86400' }); return res.end(); }
    }
    const json = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };

    if (p === '/api/live') {
      const id = url.searchParams.get('c'); if (!Object.hasOwn(courses, id)) return json(404, { error: 'We do not have that course yet.' });
      const wantsStaff = url.searchParams.get('as') === 'staff';
      if (wantsStaff && !isStaff(req, id)) return json(401, { error: 'Sign in first.' });
      if (courses[id].live.size > 2000) return json(503, { error: 'Very busy right now. Try again shortly.' });
      const group = wantsStaff ? null : playerOf(req, id);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      const s = { id, res, role: wantsStaff ? 'staff' : group ? 'player' : 'public', group, close() { courses[id].live.delete(s); } };
      courses[id].live.add(s); req.on('close', s.close); if (courses[id].sim) courses[id].sim.run(clock(id)); send(s); return;
    }
    if (p === '/api/courses') return json(200, { demo, courses: Object.values(courses).map(({ course }) => ({ id: course.id, name: course.name, region: course.region })) });
    if (p === '/api/staff/me') { const who = staffOf(req); return json(200, { staff: !!who, demo, course: who?.course || null, role: who?.role || null }); }
    if (p === '/api/staff/login' && req.method === 'POST') {
      limit(req, 'login', 10, 60_000);
      const b = await body(req), a = Buffer.from(hash(String(b.code || ''))); let who = null;
      for (const l of logins) if (timingSafeEqual(a, Buffer.from(hash(l.code)))) who ||= l; // check every one, so the time taken gives nothing away
      if (!who) stop(401, 'That staff code is not right.');
      const token = randomBytes(24).toString('base64url'); staff.set(hash(token), { until: Date.now() + 14 * 3600e3, course: who.course, role: who.role });
      res.setHeader('Set-Cookie', cookie('ff_staff', token, 14 * 3600)); return json(200, { course: who.course, role: who.role });
    }
    if (p === '/api/staff/logout' && req.method === 'POST') { await body(req); const t = cookies(req).ff_staff; if (t) staff.delete(hash(t)); res.setHeader('Set-Cookie', cookie('ff_staff', '', 0)); return json(200, {}); }
    if (p === '/api/contact' && req.method === 'POST') {
      limit(req, 'contact', 5, 10 * 60_000);
      const b = await body(req), text = (v, n) => String(v || '').trim().slice(0, n);
      const lead = { at: new Date().toISOString(), kind: b.kind === 'app' ? 'app' : 'course', email: text(b.email, 120), name: text(b.name, 80), course: text(b.course, 120), note: text(b.note, 1000) };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) stop(400, 'Check the email address.');
      if (b.website) return json(200, {}); // hidden field only bots fill in
      if (!demo) { fs.mkdirSync(dataDir, { recursive: true }); fs.appendFileSync(path.join(dataDir, 'contacts.jsonl'), JSON.stringify(lead) + '\n'); }
      return json(200, {});
    }
    const m = p.match(/^\/api\/(staff\/)?([a-z]+)$/);
    if (m) {
      const table = m[1] ? staffActions : actions;
      if (!Object.hasOwn(table, m[2])) return json(404, { error: 'Not found.' });
      if (req.method !== 'POST') return json(405, { error: 'Use POST.' });
      if (m[1] && !staffOf(req)) stop(401, 'Sign in first.');
      const joining = m[2] === 'join' || m[2] === 'sheet';
      limit(req, joining ? 'join' : 'act', joining ? 60 : 600, 60_000); // a whole clubhouse can share one address
      const b = await body(req);
      if (!Object.hasOwn(courses, b.c)) stop(404, 'We do not have that course yet.');
      if (m[1] && !isStaff(req, b.c, m[2])) stop(403, 'Your log in does not cover that. Ask a manager.');
      const result = await table[m[2]](b.c, b, req, res);
      if (m[2] !== 'sheet' && m[2] !== 'history') changed(b.c);
      return json(200, result);
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { error: 'Not allowed.' });
    if (Object.hasOwn(pages, p)) { res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' }); return res.end(demo || process.env.NODE_ENV === 'development' ? compose(p) : pages[p]); }
    const rel = statics[p] || (p.startsWith('/shared/') ? p.slice(1) : `public${p}`), full = path.normalize(path.join(here, decodeURIComponent(rel)));
    const allowed = ['public', 'shared'].some(d => full.startsWith(path.join(here, d) + path.sep));
    if (!allowed || !TYPES[path.extname(full)] || !fs.existsSync(full)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Page not found'); }
    const type = { 'Content-Type': TYPES[path.extname(full)], 'Cache-Control': /\.(woff2|png|webp|mp4)$/.test(full) ? 'public, max-age=604800' : 'no-cache' };
    // Safari only plays film from a server that can send it in parts.
    const part = path.extname(full) === '.mp4' && /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), size = part && fs.statSync(full).size;
    if (part && +part[1] < size) { const from = +part[1], to = Math.min(part[2] ? +part[2] : size - 1, size - 1); if (to >= from) { res.writeHead(206, { ...type, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${from}-${to}/${size}`, 'Content-Length': to - from + 1 }); return fs.createReadStream(full, { start: from, end: to }).pipe(res); } }
    res.writeHead(200, type);
    fs.createReadStream(full).pipe(res);
  }
  const server = http.createServer((req, res) => route(req, res).catch(e => {
    const status = e.status || (e.expected ? 400 : 500); if (status === 500) log(e);
    if (!res.headersSent) { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); }
    res.end(JSON.stringify({ error: status === 500 ? 'Something went wrong on our side. Try again.' : e.message }));
  }));
  return { server, courses, today, clock, stop: () => { clearInterval(beat); for (const c of Object.values(courses)) for (const s of c.live) s.res.end(); server.close(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const demo = process.argv.includes('--demo'), port = Number(process.env.PORT) || 8080, app = createApp({ demo });
  app.server.listen(port, () => {
    console.log(`Site:    http://localhost:${port}/`);
    console.log(`Golfers: http://localhost:${port}/play?c=bandon${demo ? '&k=DEMO' : ''}`);
    console.log(`Course:  http://localhost:${port}/manage?c=bandon${demo ? '   (staff code: demo)' : ''}`);
  });
}
