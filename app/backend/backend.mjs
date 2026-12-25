// The live part of Fairway Flow: who is on the course, where, and what staff see.
// It speaks plain web requests and knows nothing about where it runs. server.mjs runs it on any computer, and worker.mjs runs it on Cloudflare.
// Each course is a "club" with its own day. Clubs are opened the first time somebody needs them, so every course works, not only customers.
import { muted } from './push.mjs';
import * as E from '../shared/engine.mjs';
import { staffAuth } from './staff-auth.mjs';
import { demoDay, demoReact, demoSettings, demoSpots } from '../shared/demo.mjs';
import { cleanMap } from './clean-map.mjs';
import { syncConnections, validateSync, mergeSync, projectSync, syncSummary } from './tee-sync.mjs';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', text = new TextEncoder();
const random = n => crypto.getRandomValues(new Uint8Array(n)), word = n => Array.from(random(n), b => LETTERS[b % LETTERS.length]).join('');
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1)); return d === 0; };
const stop = (status, message) => { throw Object.assign(new Error(message), { status }); };

// A course marked by hand is named after its marks, so the same marks always give the same name.
export const handId = async map => `x${hex(new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(JSON.stringify([map.origin, map.holes.map(h => [h.par, h.path])]))))).slice(0, 12)}`;

// ---------- Course local time ----------
const makers = new Map(), maker = tz => { let f = makers.get(tz); if (!f) makers.set(tz, (f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }))); return f; };
const parts = (ms, tz) => Object.fromEntries(maker(tz).formatToParts(ms).map(p => [p.type, p.value]));
export const localDate = (ms, tz) => { const p = parts(ms, tz); return `${p.year}-${p.month}-${p.day}`; };
export const localTime = (ms, tz) => { const p = parts(ms, tz); return `${Number(p.hour) % 12 || 12}:${p.minute}`; };
export function atLocal(date, minutes, tz) {
  const [y, m, d] = date.split('-').map(Number);
  let guess = Date.UTC(y, m - 1, d, 0, minutes);
  for (let i = 0; i < 2; i++) { const p = parts(guess, tz); guess += Date.UTC(y, m - 1, d, 0, minutes) - Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute); }
  return guess;
}
const goodZone = tz => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return typeof tz === 'string' && tz.length < 60 ? tz : null; } catch { return null; } };

// `store` keeps things: get(key), put(key, value), list(prefix), append(key, value), all(key) for what was appended. All may be async.
// `inside` lists the courses that come with the app, and `findMap(id, hint)` fetches any other one.
export function createBackend({ store, inside = [], findMap, staffCode, staffCodes = '', staffAuthUrl, staffAuthKey, staffAuthFetch, secret, notify = null, demo = false, speed = 20, secure = true, origins = ['capacitor://localhost', 'https://localhost'], contactOrigins = [], teeSyncConnections = '', pushSend = null, log = console.log }) {
  // One code opens everything. `staffCodes` can give each course and job its own, like "pine-ridge:manager:CODE,pine-ridge:kitchen:CODE".
  const logins = [...(staffCode ? [{ code: staffCode, course: null, role: null }] : []), ...staffCodes.split(',').map(x => x.trim().split(':')).filter(x => x.length === 3 && x[2].length >= 4).map(([course, role, code]) => ({ course: course === '*' ? null : course, role, code }))];
  const emailAuth = staffAuth({ url: staffAuthUrl, key: staffAuthKey, fetcher: staffAuthFetch });
  const boot = Date.now(), clubs = new Map(), syncQueues = new Map();
  let connections=[], connectionError=null;try{connections=syncConnections(teeSyncConnections);}catch(e){connectionError=e;}
  const connectionFor=id=>connections.find(x=>x.course===id);
  const syncSerial=(id,work)=>{const pending=(syncQueues.get(id)||Promise.resolve()).catch(()=>{}).then(work);syncQueues.set(id,pending);pending.finally(()=>{if(syncQueues.get(id)===pending)syncQueues.delete(id);}).catch(()=>{});return pending;};

  // ---------- Signed passes. Nothing about who is logged in has to be stored, so a restart signs nobody out. ----------
  let signer; const key = () => (signer ||= Promise.resolve(secret).then(s => crypto.subtle.importKey('raw', text.encode(s), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])));
  const sign = async body => b64(new Uint8Array(await crypto.subtle.sign('HMAC', await key(), text.encode(body)))).slice(0, 32);
  const pass = async (...fields) => { const body = fields.join('~'); return `${body}.${await sign(body)}`; };
  const read = async (token, kind) => { const m = /^([\w~-]{4,160})\.([\w-]{32})$/.exec(token || ''); if (!m || !same(m[2], await sign(m[1]))) return null; const f = m[1].split('~'); return f[0] === kind ? f.slice(1) : null; };
  const cookies = req => Object.fromEntries((req.headers.get('cookie') || '').split(';').map(x => { const i = x.indexOf('='); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; }).filter(x => x[0] && x[1]));
  const staffOf = async req => { const token = cookies(req).ff_staff, e = await read(token, 'e'); if (e && +e[1] > Date.now() && emailAuth) { const m = await emailAuth.member(e[0]); return m ? { course: m.course_id, role: m.role, id: m.user_id, email: m.email } : null; } const f = await read(token, 's'); return f && +f[2] > Date.now() && (!emailAuth || (!f[0] && !f[1])) ? { course: f[0] || null, role: f[1] || null } : null; };
  // What each job may change. Managers and the pro shop can do everything.
  const MAY = { ranger: ['handle', 'message', 'move', 'undo', 'unjoin', 'course'], grounds: ['pin', 'pinareas', 'move', 'undo'], kitchen: ['orderstate', 'food', 'phones'] };
  const allowed = (who, course, action) => !!who && (!who.course || who.course === course) && (!action || !MAY[who.role] || MAY[who.role].includes(action) || action === 'history');
  // Browsers use a cookie. The iPhone and Android apps send the same pass in a header.
  const golferPass = (req, id) => (req.headers.get('authorization') || '').match(/^Bearer ([\w.~-]{20,200})$/)?.[1] || cookies(req)[`ff_${id}`];
  const golferOf = async (req, club) => { const f = await read(golferPass(req, club.id), 'g'); if (!f || f[0] !== club.id || f[2] !== club.today().date) return null; const group = +f[1]; return club.day.groups.some(g => g.id === group) ? { group, phone: f[3] } : null; };

  // ---------- One course and its day ----------
  class Club {
    constructor(id, map, kept) {
      this.id = id; this.map = map; this.live = new Set(); this.course = E.makeCourse(map, { tz: goodZone(kept?.tz || map.tz) || 'America/Los_Angeles' }); this.settings = { ...E.newSettings(), ...kept?.settings }; delete this.settings.perk; this.day = kept?.day ? { orders: [], holds: [], ...kept.day } : null;
      if (demo) { const date = localDate(Date.now(), this.course.tz), made = demoDay(this.course, atLocal(date, 450, this.course.tz), date, 'DEMO'); this.day = made.day; this.sim = made.sim; this.settings = demoSettings(); this.began = made.sim.now; }
    }
    // In the demo the clock runs fast, starting mid-morning.
    now() { return demo ? this.began + (Date.now() - boot) * speed : Date.now(); }
    time = t => localTime(t, this.course.tz);
    // A new date starts a clean sheet. Yesterday is kept next to it for reports, without names or where anybody stood.
    today() {
      const now = this.now(), date = localDate(now, this.course.tz);
      if (!this.day || (!demo && this.day.date !== date && now > atLocal(date, 180, this.course.tz))) {
        if (this.day?.groups.some(g => g.checks.length)) { for (const g of this.day.groups) { delete g.spot; delete g.spots; delete g.cards; delete g.code; delete g.pings; delete g.badge; delete g.push; } this.keepDay(this.day); }
        this.day = E.newDay(date, word(6), this.course.holes.length); this.save();
      }
      return this.day;
    }
    // A group that opened a round but has not teed off is always "about to start", so nobody is sent to look for it. After an hour it is dropped.
    waitingToStart() { const now = this.now(); let gone = 0, moved = false; for (const g of [...this.day.groups]) if (g.walk && !g.checks.length) { if (!(now - g.made < 60 * E.MIN)) { E.removeGroup(this.day, g.id); gone++; } else { g.tee = (Math.floor(now / E.MIN) + 1) * E.MIN; moved = true; } } if (moved) this.day.groups.sort((a, b) => a.tee - b.tee || a.id - b.id); return gone; }
    keepDay(day) { Promise.resolve(store.put(`${this.id}-${day.date}`, day)).catch(log); }
    save() { if (demo || this.saving) return; this.saving = setTimeout(() => this.flush(), 150); }
    flush() { if (!this.saving) return; clearTimeout(this.saving); this.saving = null; return Promise.resolve(store.put(this.id, { day: this.day, settings: this.settings, tz: this.course.tz })).catch(log); }
    view(role, group = null, phone = null) {
      if (!this.seen) { this.today(); this.waitingToStart(); this.seen = new Map(); this.moment = this.now(); this.known = null; }
      const { course } = this, day = this.today(), now = this.moment, name = `${role}-${group}`, base = { tz: course.tz, demo, speed: demo ? speed : 1, phones: this.settings.phones || null };
      let v = this.seen.get(name);
      if (!v) {
        v = role === 'staff' ? E.staffView(course, day, now, this.time, this.settings, this.settings.closes === null ? null : atLocal(day.date, this.settings.closes, course.tz)) : role === 'player' && day.groups.some(g => g.id === group) ? E.playerView(course, day, group, now, this.settings, (this.known ||= E.analyse({ ...course, flagAfter: this.settings.flagAfter }, day, now))) : E.publicView(course, day, now);
        v = { ...base, ...v }; this.seen.set(name, v); // everyone looking at the same thing shares the work
      }
      if (v.role === 'staff' && connectionFor(this.id)) return {...v, teeSync:{configured:true, status:syncSummary(this.syncState?.date===day.date?this.syncState:null), reviews:day.groups.filter(g=>g.bookingReview).map(g=>({group:g.id,tee:g.tee,note:g.bookingReview,version:g.bookingReviewVersion}))}};
      if (v.role === 'public') return { ...v, posted: day.groups.some(g => !g.walk) }; // with tee times posted, golfers join one with the day's code
      if (v.role !== 'player') return v;
      const g = day.groups.find(g => g.id === group); return { ...v, invite: (g.code ||= word(6)), cards: cardsOf(g.cards, phone) };
    }
    async send(s) { try { if (s.authorize && !(await s.authorize())) { s.close(); return; } s.write(`data: ${JSON.stringify(this.view(s.role, s.group, s.phone))}\n\n`); } catch (e) { if (!e.closed) log(e); s.close(); } }
    push() { this.seen = null; for (const s of this.live) this.send(s); }
    // New alerts for a group go to the phones in it that asked for them, once each, and never what that golfer muted.
    notifyPhones() {
      if (!pushSend || demo) return; let dirty = false;
      for (const g of this.today().groups) for (const [phone, reg] of Object.entries(g.push || {})) {
        const fresh = (g.pings || []).filter(p => p.at > reg.last && !muted(p.kind, reg.off)).reverse(); if (!fresh.length) continue;
        reg.last = Math.max(...fresh.map(p => p.at)); dirty = true;
        for (const p of fresh) pushSend(reg.token, { title: p.title, text: p.text, urgent: p.urgent, id: p.id }).then(r => { if (r === 'gone' && g.push?.[phone]?.token === reg.token) { delete g.push[phone]; this.save(); } }, log);
      }
      if (dirty) this.save();
    }
    // After a tap, whoever made it sees the result at once. Everyone else gets one update soon after, however many taps came in between.
    changed(group, wait = 1200) {
      E.watch(this.course, this.today(), this.now(), this.settings, this.time); this.save(); this.seen = null;
      for (const s of this.live) if (group === 'staff' ? s.role === 'staff' : s.group === group) this.send(s);
      this.notifyPhones();
      const due = Date.now() + wait; if (this.due && this.due <= due) return; clearTimeout(this.later); this.due = due; this.later = setTimeout(() => { this.due = null; this.push(); }, wait);
    }
    // While somebody is looking, work the day out again every few seconds. With nobody looking, it sleeps.
    beat() {
      if (this.sim) { this.sim.run(this.now()); demoSpots(this.sim, this.day, this.now()); }
      const day = this.today(), now = this.now(), idle = this.waitingToStart();
      const news = E.watch(this.course, day, now, this.settings, this.time); if (E.tick(this.course, day, now) || news || idle) this.save(); this.push(); this.notifyPhones();
    }
    join(s) { this.live.add(s); if (this.sim) this.sim.run(this.now()); this.timer ||= setInterval(() => { try { this.beat(); } catch (e) { log(e); } }, demo ? 1500 : 8000); this.seen = null; this.send(s); }
    quit(s) { this.live.delete(s); if (!this.live.size) { clearInterval(this.timer); this.timer = null; } }
    findWalk(code) { return this.today().groups.find(g => g.code && g.code === code); }
  }

  // Courses that come with the app are always here. Any other one is here once somebody has opened it.
  const COURSE = /^([wrn]\d{1,12}(?:_\d)?|x[0-9a-f]{12})$/;
  function club(id) {
    if (typeof id !== 'string' || !(inside.includes(id) || COURSE.test(id))) return null;
    if (!clubs.has(id)) { const made = (async () => { const map = inside.includes(id) ? await findMap(id) : await store.get(`map-${id}`); if (!map) return null; const c=new Club(id,map,demo?null:await store.get(id));if(!demo){c.syncState=await store.get(`tee-sync-${id}`);if(connectionFor(id))c.day=projectSync(c.today(),c.syncState);}return c; })(); clubs.set(id, made); made.then(c => { if (!c) clubs.delete(id); }, () => clubs.delete(id)); }
    return clubs.get(id);
  }
  // Open a course for the first time. The map comes from OpenStreetMap when it can, so nobody can swap a real course for a made-up one.
  // A course marked by hand on somebody's phone gets a name of its own, worked out from the marks, so it can be shared without replacing anything.
  async function openCourse(id, b) {
    const there = await club(id); if (there) return there; if (demo && !COURSE.test(id)) return null;
    let map = null, soft = false;
    if (b.map?.mine) { map = cleanMap(b.map); if (!map) stop(400, 'That course map could not be read.'); id = await handId(map); map.id = id; map.mine = true; const had = await club(id); if (had) return had; }
    else { if (!/^[wrn]\d{1,12}(_\d)?$/.test(id)) return null; try { map = cleanMap(await findMap(id, b)); } catch (e) { if (e.message === 'none' || !b.map) stop(e.message === 'none' ? 404 : 503, e.message === 'none' ? 'Nobody has mapped the holes here yet.' : 'The map service did not answer. Try again in a moment.'); map = cleanMap(b.map); soft = true; if (!map) stop(400, 'That course map could not be read.'); } map.id = id; }
    map.tz = goodZone(b.tz) || map.tz; if (!soft) await store.put(`map-${id}`, map);
    const made = new Club(id, map, demo ? null : await store.get(id)); clubs.set(id, Promise.resolve(made)); return made;
  }

  // A phone's place, if it is on this course or right beside it. Anything less sure than 100 metres does not count.
  function whereOn(map, w) {
    if (!w || !map?.origin || !(Number.isFinite(+w.lat) && Number.isFinite(+w.lon)) || !(+w.acc <= 100)) return null;
    const o = map.origin, x = (+w.lon - o.lon) * o.mx + o.pad, y = (o.lat - +w.lat) * o.my + o.pad, edge = 150;
    return x > -edge && y > -edge && x < map.w + edge && y < map.h + edge ? { lat: Math.round(+w.lat * 1e4) / 1e4, lon: Math.round(+w.lon * 1e4) / 1e4 } : null;
  }
  const meters = (a, b) => Math.hypot((a.lat - b.lat) * 111_320, (a.lon - b.lon) * 111_320 * Math.cos((a.lat * Math.PI) / 180));

  // ---------- Requests ----------
  const tries = new Map();
  function limit(ip, what, max, windowMs) {
    const who = `${what}:${ip}`, now = Date.now(), t = tries.get(who);
    if (!t || now > t.until) { tries.set(who, { n: 1, until: now + windowMs }); if (tries.size > 5000) for (const [k, v] of tries) if (now > v.until) tries.delete(k); return; }
    if (++t.n > max) stop(429, 'Too many tries. Wait a minute and try again.');
  }
  async function body(req, most = 20_000) {
    if (!/^application\/json/.test(req.headers.get('content-type') || '')) stop(415, 'Send JSON.');
    if (+(req.headers.get('content-length') || 0) > most) stop(413, 'That is too much at once.');
    let s = ''; if (req.body) { const r = req.body.getReader(), d = new TextDecoder(); for (;;) { const { done, value } = await r.read(); if (done) break; s += d.decode(value, { stream: true }); if (s.length > most) { r.cancel().catch(() => {}); stop(413, 'That is too much at once.'); } } }
    try { const v = JSON.parse(s || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { stop(400, 'That could not be read.'); }
  }
  const cookie = (name, value, age) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;
  // Every card in a group, each phone's own golfer first and then the friends it scores for. When a friend scored on someone
  // else's phone later joins with a phone of their own, their own card wins and the copy is left out.
  const cardsOf = (cards = {}, phone) => { const all = Object.entries(cards), own = new Set(all.map(([, c]) => c.name.toLowerCase())), out = [];
    for (const [k, c] of all) { out.push({ name: c.name, scores: c.scores, hi: c.hi ?? null, mine: k === phone }); for (const x of c.extras || []) if (k === phone || !own.has(x.name.toLowerCase())) out.push({ name: x.name, scores: x.scores, hi: x.hi ?? null, mine: k === phone, by: c.name }); }
    return out; };
  const name12 = v => String(v || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14);

  const needGroup = who => who || stop(401, 'Join your tee time first.');
  // Let a phone into a group. It gets a pass that only opens that group, for that day.
  async function letIn(c, g, req, out, extra = {}) {
    const token = await pass('g', c.id, g.id, c.day.date, hex(random(4))); g.joined = true; g.code ||= word(6); g.joinedAt ||= c.now();
    if (req.headers.get('x-fairway-app')) return { token, ...extra };
    out.cookies.push(cookie(`ff_${c.id}`, token, 60 * 60 * 18)); return extra;
  }
  const rightCode = (c, b) => { if (String(b.key || '').toUpperCase() !== c.today().key) stop(403, 'That code is not for today. Scan the sign at the first tee again.'); };
  const actions = {
    // Golfers
    async sheet(c, b) { // tee times to pick from, only with today's code from the QR sign
      rightCode(c, b); return { groups: c.day.groups.filter(g => !g.finished && !g.walk).map(g => ({ id: g.id, tee: g.tee, size: g.size, joined: g.joined, start: g.start || 1 })) };
    },
    async join(c, b, who, req, out) { rightCode(c, b); return letIn(c, E.findGroup(c.day, b.group), req, out); },
    // No tee sheet today, so a group just says it is here and starts playing.
    async start(c, b, who, req, out) {
      const day = c.today(); if (day.groups.some(g => !g.walk)) stop(403, 'This course posts tee times. Use today’s code from the sign at the first tee.');
      if (day.groups.filter(g => !g.finished).length >= 120) stop(503, 'This course is full right now.');
      // Where the phone is. On the course, the group counts for everyone at once. Anywhere else it counts once a phone finds it out there.
      const at = whereOn(c.map, b.where), now = c.now(), from = Math.round(b.start) || 1;
      // Two phones from the same group often both press Start. If another group started here in the last few minutes, ask before making a second one.
      const near = at ? day.groups.filter(g => g.walk && !g.finished && g.where && now - g.made < 20 * E.MIN && (g.start || 1) === from && meters(g.where, at) < 80 && g.size < 6) : [];
      if (b.with !== undefined) { const g = near.find(g => g.id === b.with); if (!g) stop(409, 'That group has moved on. Start your own instead.'); g.size = Math.min(6, g.size + Math.max(1, Math.min(4, Math.round(b.size) || 1))); return letIn(c, g, req, out, { joined: true }); }
      if (near.length && !b.alone) return { near: near.map(g => ({ id: g.id, tee: g.tee, size: g.size })) };
      const g = E.walkOn(day, { tee: now, size: b.size, start: from, holes: b.holes }); if (at) { g.where = at; E.here(day, g.id, now); } else if (c.settings.anywhere) E.here(day, g.id, now);
      return letIn(c, g, req, out, { seen: !!g.seen });
    },
    // A friend's phone joins the same group from the link.
    async mate(c, b, who, req, out) { const g = c.findWalk(String(b.code || '').toUpperCase()); if (!g) stop(403, 'That link is not for a round today. Ask your friend for a new one.'); return letIn(c, g, req, out); },
    async leave(c, b, who, req, out) { if (who) { const g = c.day.groups.find(g => g.id === who.group); if (g?.cards) delete g.cards[who.phone]; if (g?.push) delete g.push[who.phone]; } out.cookies.push(cookie(`ff_${c.id}`, '', 0)); return {}; },
    // Everyone's own card, so friends in the group see each other's scores as they go.
    async card(c, b, who) {
      // A phone can also score friends who have no phone with them ("extras"); the whole group sees those too.
      const g = E.findGroup(c.day, needGroup(who).group), clean = o => { const scores = {}; for (const [h, n] of Object.entries(o?.scores && typeof o.scores === 'object' ? o.scores : {}).slice(0, 18)) if (+h >= 1 && +h <= c.course.holes.length && Number.isInteger(n) && n > 0 && n < 100) scores[+h] = n; const hi = o?.hi == null || o.hi === '' ? NaN : Number(o.hi); return { name: name12(o?.name) || 'Golfer', scores, ...(Number.isFinite(hi) && hi >= -10 && hi <= 54 ? { hi: Math.round(hi * 10) / 10 } : {}) }; };
      g.cards ||= {}; if (!g.cards[who.phone] && Object.keys(g.cards).length >= 6) stop(409, 'This group already has six cards.');
      const others = Object.entries(g.cards).filter(([k]) => k !== who.phone).reduce((n, [, x]) => n + 1 + (x.extras?.length || 0), 0), room = Math.max(0, 7 - others);
      g.cards[who.phone] = { ...clean(b), ...(g.cards[who.phone]?.done ? { done: true } : {}), extras: (Array.isArray(b.extras) ? b.extras : []).slice(0, Math.min(3, room)).map(clean) }; return {};
    },
    async check(c, b, who) {
      const g = needGroup(who).group, late = Math.max(0, Math.min(3600, Number(b.ago) || 0)); // saved on the phone while it had no signal
      const last = E.findGroup(c.today(), g).checks.at(-1), now = Math.max(c.now() - late * 1000 * (demo ? speed : 1), last ? last.at + 1000 : 0);
      E.checkIn(c.day, g, b.hole, now, b.by === 'gps' ? 'gps' : 'golfer'); if (c.sim) demoReact(c.sim, { type: 'check', group: g, hole: b.hole }, now); return {};
    },
    async plan(c, b, who) { E.setPlan(c.today(), needGroup(who).group, b.holes, b.start); return {}; },
    // One golfer heading in early only ends their own card. The group's round ends when the last phone in it stops.
    async stop(c, b, who) { const g = E.findGroup(c.day, needGroup(who).group), others = Object.keys(g?.cards || {}).filter(k => k !== who.phone && !g.cards[k].done); if (others.length) { g.cards[who.phone] = { ...(g.cards[who.phone] || { name: 'Golfer', scores: {} }), done: true }; return { left: true }; } E.stopRound(c.today(), who.group, c.now()); return {}; },
    async report(c, b, who) { E.report(c.today(), needGroup(who).group, b.kind, c.now(), Number.isInteger(b.hole) && b.hole >= 1 && b.hole <= 18 ? b.hole : null); return {}; },
    async pin(c, b, who) { E.reportPin(c.today(), needGroup(who).group, b.hole, b.at, c.now()); return {}; },
    // The phone app hands over its Apple push address after check-in, with the alerts this golfer turned off. Gone at the end of the day.
    async push(c, b, who) {
      const g = E.findGroup(c.today(), needGroup(who).group), token = String(b.token || '');
      if (!/^[0-9a-f]{32,200}$/i.test(token) || b.platform !== 'ios') stop(400, 'That push address is not one we can use.');
      g.push ||= {}; g.push[who.phone] = { token, platform: 'ios', off: Array.isArray(b.off) ? b.off.filter(x => typeof x === 'string').slice(0, 20) : [], last: g.push[who.phone]?.last ?? c.now() }; return {};
    },
    async spot(c, b, who) { E.spot(c.today(), needGroup(who).group, b.hole, b.frac, c.now(), Number(b.side), who.phone); return {}; },
    async badge(c, b, who) { E.badge(c.today(), needGroup(who).group, b.t, b.hue); return {}; },
    // Joined up with another group by mistake: undo it, and the two are not joined again today.
    async unjoin(c, b, who) { E.unjoin(c.today(), needGroup(who).group); return {}; },
    async order(c, b, who) { E.order(c.today(), c.settings, needGroup(who).group, b.items, c.now(), b.after === 9 ? 9 : 18); return {}; },
    async finishby(c, b, who) { const g = needGroup(who).group, day = c.today(); let at = b.minutes === null ? null : Number.isInteger(b.minutes) && b.minutes >= 0 && b.minutes < 1440 ? atLocal(day.date, b.minutes, c.course.tz) : NaN; if (at && at < c.now() - 6 * 3600e3) at += 24 * 3600e3; /* past midnight is tomorrow */ E.finishBy(day, g, at); return {}; },
    async feedback(c, b, who) { E.feedback(c.today(), needGroup(who).group, b.enjoy, b.rushed, b.note); return {}; },
    async seen(c, b, who) { E.seenMessage(c.today(), needGroup(who).group, b.id); return {}; },
  };
  const by = b => String(b.name || 'Staff').trim().slice(0, 24) || 'Staff';
  const staffActions = {
    async handle(c, b) { const t = E.staffView(c.course, c.today(), c.now()).todo.find(t => t.key === b.key); E.handle(c.course, c.day, b.key, b.did, c.now(), by(b), c.time); if (c.sim && t) demoReact(c.sim, { type: 'handle', group: t.group, kind: t.kind }, c.now()); return {}; },
    async message(c, b) { E.message(c.today(), b.to === 'all' ? 'all' : Number(b.to), b.text, c.now(), by(b), b.kind || 'note'); if (c.sim && b.to !== 'all') demoReact(c.sim, { type: 'message', group: Number(b.to) }, c.now()); return {}; },
    async move(c, b) { E.checkIn(c.today(), b.group, b.hole, c.now(), 'staff'); if (c.sim) demoReact(c.sim, { type: 'check', group: b.group, hole: b.hole }, c.now()); return {}; },
    async undo(c, b) { E.undoCheckIn(c.today(), b.group); return {}; },
    async unjoin(c, b) { E.unjoin(c.today(), b.group); return {}; },
    async course(c, b) { E.holdCourse(c.today(), !!b.on, c.now(), b.why); return {}; },
    async plan(c, b) { E.setPlan(c.today(), b.group, b.holes, b.start, 'staff'); return {}; },
    async hold(c, b) { E.holdStart(c.today(), b.group, b.minutes); return {}; },
    async remove(c, b) { E.removeGroup(c.today(), b.group); return {}; },
    async teesheet(c, b) { if(connectionFor(c.id))stop(409,'This tee sheet is managed by its booking connection.');const day = c.today(); if (!Array.isArray(b.rows)) stop(400, 'Add at least one tee time.'); E.setTeeSheet(day, b.rows.map(r => ({ tee: Number.isInteger(r?.minutes) && r.minutes >= 0 && r.minutes < 1440 ? atLocal(day.date, r.minutes, c.course.tz) : NaN, size: r?.size, start: r?.start, holes: r?.holes }))); return {}; },
    async bookingreview(c,b) {const g=E.findGroup(c.today(),b.group);if(!g.bookingReview||g.bookingReviewVersion!==b.version)stop(409,'The booking changed again. Review the latest update.');g.bookingReviewedVersion=b.version;delete g.bookingReview;return {};},
    async bookingstatus(c) { return {configured:!!connectionFor(c.id),status:syncSummary(c.syncState?.date===c.today().date?c.syncState:null),reviews:c.today().groups.filter(g=>g.bookingReview).map(g=>({group:g.id,tee:g.tee,note:g.bookingReview,version:g.bookingReviewVersion}))}; },
    async pin(c, b) { E.setPin(c.settings, b.hole, b.depth, b.side, { area: b.area, at: b.at, on: c.today().date }); return {}; },
    async pinareas(c, b) { E.setPinAreas(c.settings, b.hole, b.areas); return {}; },
    async food(c, b) { E.setFood(c.settings, b.on, b.menu); return {}; },
    async phones(c, b) { E.setPhones(c.settings, b.shop, b.kitchen); return {}; },
    async anywhere(c, b) { c.settings.anywhere = !!b.on; return {}; },
    async rules(c, b) { E.setRules(c.settings, b.flagAfter, b.closes ?? null); return {}; },
    async orderstate(c, b) { E.orderState(c.today(), b.id, b.state); return {}; },
    async history(c) { // the last two weeks
      const days = []; for (const k of (await store.list(`${c.id}-2`)).sort().slice(-14)) try { const day = { orders: [], holds: [], ...(await store.get(k)) }, end = Math.max(...day.groups.flatMap(g => [g.tee, g.finished || 0, ...g.checks.map(x => x.at)])); days.push(E.summary(c.course, day, end + 60 * E.MIN)); } catch (e) { log(e); }
      return { days };
    },
    async newkey(c) { c.today().key = word(6); return {}; },
  };

  async function route(req, ip, out) {
    const url = new URL(req.url), p = url.pathname, from = req.headers.get('origin');
    const contactOrigin = p === '/api/contact' && contactOrigins.includes(from);
    if ((!p.startsWith('/api/staff/') && origins.includes(from)) || contactOrigin) {
      Object.assign(out.headers, { 'Access-Control-Allow-Origin': from, Vary: 'Origin' });
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...out.headers, 'Access-Control-Allow-Headers': 'authorization, content-type, x-fairway-app', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Max-Age': '86400' } });
    }
    const json = (status, value) => { const h = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...out.headers }); for (const c of out.cookies) h.append('Set-Cookie', c); return new Response(JSON.stringify(value), { status, headers: h }); };
    // Another website must not be able to press buttons for somebody who is logged in here.
    if (req.method === 'POST' && from && !contactOrigin && !origins.includes(from) && new URL(from).host !== (req.headers.get('x-forwarded-host') || url.host)) stop(403, 'That came from another website.');

    if (p === '/api/integrations/teesheet') {
      if(req.method!=='POST')stop(405,'Use POST.');
      limit(ip,'tee-sync',120,60000);if(demo)stop(503,'Booking connections are disabled in the demo.');if(connectionError)throw connectionError;
      const b=await body(req,64000),configured=connectionFor(b.c);
      const token=(req.headers.get('authorization')||'').match(/^Bearer ([\w-]{32,128})$/)?.[1]||'';
      if(!configured || !same(await sign(token),await sign(configured.token)) || b.provider!==configured.provider)stop(401,'Booking connection not authorized.');
      const c=await club(b.c);if(!c)stop(404,'We do not have that course yet.');
      return syncSerial(c.id,async()=>{
        const event=validateSync(b,c.today().date,t=>localDate(t,c.course.tz),c.course.holes.length),result=mergeSync(c.syncState,event,Date.now());
        if(!result.duplicate){
          projectSync(c.today(),result.state); // validate projection before durable acceptance
          await store.put(`tee-sync-${c.id}`,result.state);
          c.syncState=result.state;c.day=projectSync(c.today(),result.state);c.changed('staff');
        }
        return json(200,{accepted:true,eventId:event.eventId,duplicate:result.duplicate,applied:result.applied,ignored:result.ignored});
      });
    }
    if (p === '/api/live') {
      const c = await club(url.searchParams.get('c')); if (!c) stop(404, 'We do not have that course yet.');
      const staff = url.searchParams.get('as') === 'staff'; if (staff && !allowed(await staffOf(req), c.id)) stop(401, 'Sign in first.');
      if (c.live.size > 2000) stop(503, 'Very busy right now. Try again shortly.');
      const who = staff ? null : await golferOf(req, c); let s;
      const stream = new ReadableStream({ start(ctl) { s = { authorize: staff && emailAuth ? async () => allowed(await staffOf(req), c.id) : null, role: staff ? 'staff' : who ? 'player' : 'public', group: who?.group, phone: who?.phone, write: t => { try { ctl.enqueue(text.encode(t)); } catch { throw Object.assign(new Error('gone'), { closed: true }); } if (ctl.desiredSize < -200) throw Object.assign(new Error('stuck'), { closed: true }); }, close() { c.quit(s); try { ctl.close(); } catch { /* already */ } } }; c.join(s); }, cancel() { c.quit(s); } });
      return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', ...out.headers } });
    }
    if (p === '/api/health') return json(200, { ok: true, demo });
    if (p === '/api/map') { const c = await club(url.searchParams.get('c')); if (!c) stop(404, 'We do not have that course yet.'); return new Response(JSON.stringify(c.map), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600', ...out.headers } }); }
    if (p === '/api/now') { const c = await club(url.searchParams.get('c')); return json(200, c ? E.outNow(c.course, c.today(), c.now()) : { groups: 0, players: 0, others: [] }); }
    if (p === '/api/courses') { const list = await Promise.all(inside.map(club)); return json(200, { demo, any: !demo, courses: list.filter(Boolean).map(({ map }) => ({ id: map.id, name: map.name, region: map.region })) }); }
    if (p === '/api/staff/auth') return json(200, { available: !!emailAuth, demo });
    if (['/api/staff/email', '/api/staff/verify'].includes(p) && req.method === 'POST') {
      limit(ip, 'email-login', 8, 600000); limit('all', 'email-login', 120, 600000);
      if (!emailAuth) stop(503, 'Email sign-in is being set up. Contact Fairway Flow for course onboarding.');
      const b = await body(req);
      if (p.endsWith('/email')) return json(200, await emailAuth.request(b.email));
      const m = await emailAuth.verify(b.email, b.code);
      out.cookies.push(cookie('ff_staff', await pass('e', m.user_id, Date.now() + 12 * 3600e3), 12 * 3600));
      return json(200, { course: m.course_id, role: m.role, email: m.email, name: m.email.split('@')[0] });
    }
    if (p === '/api/staff/team') {
      const who = await staffOf(req); if (!who || who.role !== 'manager' || !who.course || !who.id) stop(403, 'Only an invited course manager can manage their team.');
      if (!emailAuth) stop(503, 'Email access is not configured.');
      if (req.method === 'GET') return json(200, { team: await emailAuth.list(who.course) });
      if (req.method !== 'POST') stop(405, 'Use GET or POST.');
      limit(ip, 'team', 20, 600000); const b = await body(req);
      return json(200, b.action === 'remove' ? await emailAuth.revoke(who.course, b.id, who.id) : await emailAuth.invite(who.course, b.email, b.role, who.id));
    }
    if (p === '/api/staff/me') { const who = await staffOf(req); return json(200, { staff: !!who, demo, course: who?.course || null, role: who?.role || null, email: who?.email || null }); }
    if (p === '/api/staff/login' && req.method === 'POST') {
      limit(ip, 'login', 10, 60_000); limit('all', 'login', 100, 60_000);
      if (!logins.length) stop(503, 'No staff code has been set on the server yet.');
      const b = await body(req), tried = await sign(`code~${String(b.code || '')}`); let who = null;
      for (const l of logins.filter(l => !emailAuth || (!l.course && !l.role))) if (same(tried, await sign(`code~${l.code}`))) who ||= l; // check every one, so the time taken gives nothing away
      if (!who) stop(401, 'That staff code is not right.');
      out.cookies.push(cookie('ff_staff', await pass('s', who.course || '', who.role || '', Date.now() + 14 * 3600e3), 14 * 3600)); return json(200, { course: who.course, role: who.role });
    }
    if (p === '/api/staff/logout' && req.method === 'POST') { out.cookies.push(cookie('ff_staff', '', 0)); return json(200, {}); }
    if (p === '/api/contact' && req.method === 'POST') {
      limit(ip, 'contact', 5, 10 * 60_000);
      const b = await body(req), cut = (v, n) => String(v || '').trim().slice(0, n), map = b.kind === 'map', lead = { at: new Date().toISOString(), kind: map || b.kind === 'app' || b.kind === 'golfer' ? b.kind : 'course', email: cut(b.email, 120), name: cut(b.name, 80), course: cut(b.course, 120), note: cut(b.note, 1000) };
      if (map ? !lead.course || !lead.note : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) stop(400, map ? 'Say what is wrong.' : 'Check the email address.');
      if (b.website) return json(200, { saved: true, receipt: 'received' }); // honeypot: no lead is stored
      if (demo) return json(503, { error: 'Contact capture is disabled on the demo server.' });
      const receipt = crypto.randomUUID();
      await store.append('contacts', { ...lead, receipt });
      Promise.resolve().then(() => notify?.(lead)).catch(log);
      return json(200, { saved: true, receipt });
    }
    // A golfer's problem report, or a crash the app noticed by itself. No location or scores come with either.
    if (p === '/api/problem' && req.method === 'POST') {
      const b = await body(req, 8000), crash = b.kind === 'crash', cut = (v, n) => String(v ?? '').trim().slice(0, n);
      limit(ip, crash ? 'crash' : 'problem', crash ? 20 : 5, crash ? 60 * 60_000 : 10 * 60_000);
      const i = b.info && typeof b.info === 'object' ? b.info : null, info = i && { app: cut(i.app, 40), phone: cut(i.phone, 40), screen: cut(i.screen, 20), course: cut(i.course, 60) || null, hole: Number.isInteger(i.hole) && i.hole > 0 && i.hole < 40 ? i.hole : null, online: !!i.online, store: !!i.store, errors: Array.isArray(i.errors) ? i.errors.slice(-5).map(e => cut(e, 300)) : [] };
      const row = crash ? { at: new Date().toISOString(), kind: 'crash', from: cut(b.from, 20), message: cut(b.message, 300), stack: cut(b.stack, 1200), info } : { at: new Date().toISOString(), kind: 'report', topic: cut(b.topic, 40), note: cut(b.note, 1000), email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cut(b.email, 120)) ? cut(b.email, 120) : '', error: cut(b.error, 300) || null, info };
      if (!crash && !row.note) stop(400, 'Say what happened, even in a few words.');
      if (demo) return json(503, { error: 'Reports are off on the demo server.' });
      const receipt = crypto.randomUUID(); await store.append('problems', { ...row, receipt });
      if (!crash) Promise.resolve().then(() => notify?.({ kind: 'problem', at: row.at, email: row.email, course: row.topic, note: [row.note, row.error && `Screen broke: ${row.error}`, info && Object.entries(info).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join('; ') || 'none' : v ?? '-'}`).join('\n')].filter(Boolean).join('\n\n') })).catch(log);
      return json(200, { saved: true, receipt });
    }
    // The pilot's numbers for a course today. The owner, or that course's manager.
    if (p === '/api/staff/pilot') { const who = await staffOf(req), id = url.searchParams.get('c'); if (!who || (who.course && (who.course !== id || who.role !== 'manager')) || (!who.course && who.role)) stop(who ? 403 : 401, who ? 'Only the owner or this course’s manager can see these.' : 'Sign in first.'); const c = await club(id); if (!c) stop(404, 'We do not have that course yet.'); return json(200, E.pilotReport(c.today(), c.now())); }
    if (p === '/api/staff/problems') { const who = await staffOf(req); if (!who || who.course || who.role) stop(who ? 403 : 401, who ? 'Only the owner can read these.' : 'Sign in first.'); return json(200, { list: ((await store.all?.('problems')) || []).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 300) }); }
    // What people sent through the site and the app. Only for whoever holds the code that opens everything.
    if (p === '/api/staff/inbox') { const who = await staffOf(req); if (!who || who.course || who.role) stop(who ? 403 : 401, who ? 'Only the owner can read these.' : 'Sign in first.'); return json(200, { list: ((await store.all?.('contacts')) || []).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 200) }); }
    if (p === '/api/open' && req.method === 'POST') { limit(ip, 'open', 30, 60_000); const b = await body(req, 1_500_000), c = await openCourse(String(b.c || ''), b); if (!c) stop(404, 'We do not have that course yet.'); return json(200, { c: c.id, name: c.map.name }); }
    const m = p.match(/^\/api\/(staff\/)?([a-z]+)$/), table = m && (m[1] ? staffActions : actions);
    if (!m || !Object.hasOwn(table, m[2])) stop(404, 'Not found.');
    if (req.method !== 'POST') stop(405, 'Use POST.');
    const staff = m[1] ? (await staffOf(req)) || stop(401, 'Sign in first.') : null, joining = ['join', 'sheet', 'mate', 'start'].includes(m[2]);
    limit(ip, joining ? 'join' : 'act', joining ? 60 : 900, 60_000); // a whole clubhouse can share one address
    const b = await body(req); if (staff?.email) b.name = staff.email; const c = await club(b.c); if (!c) stop(404, 'We do not have that course yet.');
    if (m[1] && !allowed(staff, c.id, m[2])) stop(403, 'Your log in does not cover that. Ask a manager.');
    const result = await syncSerial(c.id, async()=>m[1] ? table[m[2]](c,b) : table[m[2]](c,b,await golferOf(req,c),req,out));
    if (m[2] !== 'sheet' && m[2] !== 'history' && m[2] !== 'bookingstatus') c.changed(m[1] ? 'staff' : (await golferOf(req, c))?.group, m[2] === 'spot' ? 5000 : 1200);
    return json(200, result);
  }
  async function handle(req, ip = 'local') {
    const out = { headers: {}, cookies: [] };
    try { return await route(req, ip, out); } catch (e) {
      const status = e.status || (e.expected ? 400 : 500); if (status === 500) log(e);
      return new Response(JSON.stringify({ error: status === 500 ? 'Something went wrong on our side. Try again.' : e.message }), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...out.headers } });
    }
  }
  // Starts a new day for every course that still holds an old one, so names and positions are gone even if nobody opens that course again.
  async function tidy() { let busy = false; for (const k of await store.list('')) if (inside.includes(k) || COURSE.test(k)) { const c = await club(k); if (c && c.today().groups.length) busy = true; if (c) await c.flush(); } return busy; }
  // Called before the computer shuts down, so the last few taps are not lost.
  const each = async f => { for (const c of await Promise.all(clubs.values())) if (c) await f(c); };
  return { handle, club, tidy, flush: () => each(c => c.flush()), close: () => each(c => { clearInterval(c.timer); clearTimeout(c.later); for (const s of [...c.live]) s.close(); return c.flush(); }) };
}
