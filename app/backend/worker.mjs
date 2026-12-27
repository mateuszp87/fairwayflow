// The same backend on Cloudflare. Pages and files are served straight from Cloudflare's network, and each course gets one small room of its own
// (a Durable Object) that remembers its day. Rooms sleep when nobody is looking, which is what keeps this inside the free plan.
import { DurableObject } from 'cloudflare:workers';
import { EmailMessage } from 'cloudflare:email';
import { createBackend } from './backend.mjs';
import { apns } from './push.mjs';
import { findAnywhere } from './find-map.mjs';
import inside from './inside.json' with { type: 'json' };
import popular from './popular.json' with { type: 'json' };
import { nightly, keyOf, words, stateOf, feedQueue, mend } from '../shared/ratings.mjs';
import { unpack } from '../shared/courses.mjs';
import { createGolfers, GOLFER_PATHS } from './golfers.mjs';
import { inParts } from './ranges.mjs';

const roomStore = db => ({
  get: key => db.get(key).then(v => v ?? null), put: (key, value) => db.put(key, value), list: prefix => db.list({ prefix }).then(m => [...m.keys()]),
  all: key => db.list({ prefix: `${key}/`, reverse: true, limit: 200 }).then(m => [...m.values()]),
  append: (key, value) => db.put(`${key}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}`, value),
});
const file = async (env, name) => { const r = await env.ASSETS.fetch(new Request(`https://files/${name}`)); if (!r.ok) throw new Error(`Missing ${name}`); return r.json(); };

export class Room extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.env = env; this.anywhere = findAnywhere(() => file(env, 'courses-us.json')); }
  // The front desk makes the key that signs logins, once, and every other room asks for it.
  async secret() { let s = await this.ctx.storage.get('secret'); if (!s) { s = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join(''); await this.ctx.storage.put('secret', s); } return s; }
  make(secret) { const { env } = this; return createBackend({ store: roomStore(this.ctx.storage), inside, staffCode: (env.STAFF_CODE || '').length >= 8 ? env.STAFF_CODE : null, staffCodes: env.STAFF_CODES || '', staffAuthUrl: env.STAFF_AUTH_URL, staffAuthKey: env.STAFF_AUTH_SERVICE_KEY, teeSyncConnections: env.TEE_SYNC_CONNECTIONS || '', secret, pushSend: apns({ keyP8: env.APNS_KEY_P8, keyId: env.APNS_KEY_ID, teamId: env.APPLE_TEAM_ID, topic: env.APNS_TOPIC || undefined, sandbox: env.APNS_SANDBOX === '1', post: (url, headers, body) => fetch(url, { method: 'POST', headers, body }), log: console.log }), notify: lead => { const delivery = mail(env, lead); this.ctx.waitUntil(delivery); return delivery; }, contactOrigins: ['https://playfairwayflow.com', 'https://www.playfairwayflow.com'], findMap: (id, hint) => (inside.includes(id) ? file(env, `maps/${id}.json`) : this.anywhere(id, hint)) }); }
  // The day after a round, wake up once to clear names and positions.
  async alarm() { if (await (this.back || this.make('nobody signs in here')).tidy()) await this.ctx.storage.setAlarm(Date.now() + 6 * 3600e3); }
  async fetch(req) {
    this.back ||= this.make(req.headers.get('x-ff-key'));
    if (req.method === 'POST' && !(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 20 * 3600e3);
    return this.back.handle(req, req.headers.get('x-ff-ip') || 'x');
  }
}

// Course Rating and Slope Rating, kept privately in one room of their own. GolfCourseAPI's terms let us store what it
// returns and use it in our app, but not pass it on, so the app asks for one course at a time and nothing lists the lot.
export class Ratings extends DurableObject {
  store() { const db = this.ctx.storage; return { get: k => db.get(k), put: (k, v) => db.put(k, v) }; }
  cell(lat, lon) { return `g:${Math.floor(lat)},${Math.floor(lon)}`; }
  async keep(key, c) { if (c.lat == null) return; const k = this.cell(c.lat, c.lon), list = (await this.ctx.storage.get(k)) || []; if (!list.includes(key)) await this.ctx.storage.put(k, [...list, key]); }
  async seed() { const v = `v2:${popular.length}:${popular.map(c => c.want || 2).join('')}`; if ((await this.ctx.storage.get('seeded')) === v) return; const queue = (await this.ctx.storage.get('queue')) || {}; for (const c of popular) { const k = keyOf(c), was = queue[k] || {}; queue[k] = { ...c, ...was, want: Math.max(was.want || 0, c.want || 2) }; } await this.ctx.storage.put('queue', queue); await this.ctx.storage.put('seeded', v); } // reloads whenever the starter list changes
  // Every few minutes: a small batch, inside the plan's daily limit. Their free plan is 35 requests a day, Pro 10,000.
  // GCA_DAILY is ours for the day (UTC), GCA_RUN for one batch (under 50, Cloudflare's limit on calls out from one run).
  async run() {
    const key = this.env.GOLFCOURSEAPI_KEY; if (!key) return { skipped: 'no GOLFCOURSEAPI_KEY secret' }; await this.seed();
    const db = this.ctx.storage, day = `spent:${new Date().toISOString().slice(0, 10)}`, spent = (await db.get(day)) || 0, daily = Math.max(2, Math.min(100000, +this.env.GCA_DAILY || 30)), per = Math.max(2, Math.min(45, +this.env.GCA_RUN || 30)), budget = Math.min(per, daily - spent);
    if (budget < 2) return { skipped: 'used up for today', spent };
    let fed = null; try { this.all ||= unpack(await (await this.env.ASSETS.fetch(new Request('https://assets.local/courses-us.json'))).json()); fed = await feedQueue({ store: this.store(), list: this.all, take: Math.floor(budget / 2) }); } catch (e) { console.log('course list', e.message); }
    const ask = async u => { const r = await fetch(`https://api.golfcourseapi.com${u}`, { headers: { Authorization: `Bearer ${key}` } }); if (!r.ok) { const e = new Error(`GolfCourseAPI ${r.status}`); e.status = r.status; e.after = (+r.headers.get('retry-after') || 0) * 1000; throw e; } return r.json(); };
    let rated = (await db.get('rated')) || 0; // saved after every course: a run cut short keeps its count of requests and courses
    const step = async (used, last) => { await db.put(day, spent + used); if (last && /rated tees/.test(last[1])) { await this.keep(last[0], await db.get(`c:${last[0]}`)); if (/checked again/.test(last[1])) await db.put('refreshed', ((await db.get('refreshed')) || 0) + 1); else await db.put('rated', ++rated); } if (last?.[1] === 'not found') await db.put('missed', ((await db.get('missed')) || 0) + 1); };
    const done = await nightly({ store: this.store(), ask, budget, wait: ms => new Promise(r => setTimeout(r, ms)), until: Date.now() + 240000, step }); // pause on 429s, finish inside the 5 minutes await db.put(day, spent + done.used);
    console.log('ratings run', JSON.stringify({ used: done.used, paused: done.paused, fed, spent: spent + done.used, rated, done: done.done.slice(0, 5) })); return { ...done, spent: spent + done.used, rated };
  }
  // How far along: courses stored, how many were asked for today. No course data, only counts.
  // Courses their list didn't turn up, to see which ones they truly lack and which our matching missed. Only public course names.
  async missed() { const q = (await this.ctx.storage.get('queue')) || {}; const list = Object.entries(q).filter(([, v]) => v.tries > 0).map(([k, v]) => ({ key: k, name: v.name, region: v.region || '', tries: v.tries })); return { count: list.length, courses: list.slice(0, 400) }; }
  async progress() { const db = this.ctx.storage; return { rated: (await db.get('rated')) || 0, missed: (await db.get('missed')) || 0, refreshed: (await db.get('refreshed')) || 0, waiting: Object.keys((await db.get('queue')) || {}).length, today: (await db.get(`spent:${new Date().toISOString().slice(0, 10)}`)) || 0, cursor: (await db.get('cursor')) || 0, list: this.all?.length || null, key: !!this.env.GOLFCOURSEAPI_KEY }; }
  // One course for the app: by its id, or a stored course with the same name within 4 km. Unknown courses join the queue.
  async fetch(req) {
    const u = new URL(req.url); if (u.pathname.endsWith('/run')) return Response.json(await this.run()); if (u.pathname.endsWith('/progress')) return Response.json(await this.progress()); if (u.pathname.endsWith('/missed')) return Response.json(await this.missed());
    await this.seed(); const id = u.searchParams.get('c'), name = (u.searchParams.get('name') || '').slice(0, 120), region = (u.searchParams.get('region') || '').slice(0, 80), lat = +u.searchParams.get('lat'), lon = +u.searchParams.get('lon');
    let hit = await this.ctx.storage.get(`c:${id}`);
    if (!hit && Number.isFinite(lat) && Number.isFinite(lon) && name) { const w = words(name); for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) for (const k of (await this.ctx.storage.get(this.cell(lat + dy, lon + dx))) || []) { const c = await this.ctx.storage.get(`c:${k}`), cw = words(c?.name); if (c && w.filter(x => cw.includes(x)).length >= Math.min(2, w.length) && Math.hypot((c.lat - lat) * 111, (c.lon - lon) * 111 * Math.cos((lat * Math.PI) / 180)) < 4) hit = c; } }
    const cache = { 'Cache-Control': 'private, max-age=86400' };
    if (hit && (hit.v || 0) < 3 && hit.id) { const queue = (await this.ctx.storage.get('queue')) || {}; const key = Object.keys(queue).includes(id) ? id : (await this.ctx.storage.get(`c:${id}`)) ? id : null; if (key && !queue[key]) { queue[key] = { id: key, name: hit.name, region, state: stateOf(region), lat: hit.lat, lon: hit.lon, want: 5, at: Date.now(), gca: hit.id }; await this.ctx.storage.put('queue', queue); } }
    if (hit) return Response.json({ tees: mend(hit.tees, hit.v), at: hit.at, from: 'GolfCourseAPI', ...(hit.city ? { place: { address: hit.address, city: hit.city, state: hit.state } } : {}) }, { headers: cache });
    if (name && Number.isFinite(lat)) { const queue = (await this.ctx.storage.get('queue')) || {}, q = queue[id] || { id, name, region, state: stateOf(region), lat, lon, want: 0, at: Date.now() }; q.want = (q.want || 0) + 1; if (!q.retry || q.want % 10 === 0) delete q.retry; queue[id] = q; await this.ctx.storage.put('queue', queue); }
    return Response.json({ tees: [], queued: true }, { headers: { 'Cache-Control': 'private, max-age=3600' } });
  }
}

// Golfer accounts, backups and friends: one room for everyone, so a friend request can reach the other golfer straight away.
export class Golfers extends DurableObject {
  async fetch(req) {
    const db = this.ctx.storage, { env } = this;
    this.g ||= createGolfers({ store: { get: k => db.get(k).then(v => v ?? null), put: (k, v) => db.put(k, v), del: k => db.delete(k) }, google: env.GOOGLE_CLIENT_ID || '', apple: env.APPLE_SERVICE_ID || '', adminCode: env.ADMIN_CODE || '', mail: lead => mail(env, lead), sendCode: env.MAIL && env.EMAIL_SIGNIN === 'on' ? (to, code) => sendCode(env, to, code) : null });
    return this.g.handle(req, req.headers.get('x-ff-ip') || 'x');
  }
}

let secret; // kept while this copy of the worker is warm
const room = (env, name) => env.ROOM.get(env.ROOM.idFromName(name)), problem = (status, error) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
export default {
  // Once a night: fetch the next courses' ratings.
  async scheduled(event, env) { if (env.RATINGS) await env.RATINGS.get(env.RATINGS.idFromName('ratings')).run(); }, // awaited, not waitUntil: a cron run may take minutes, waitUntil only 30 s
  async fetch(req, env) {
    const url = new URL(req.url); if (url.pathname.startsWith('/film/')) return inParts(req, () => { const h = new Headers(req.headers); h.delete('range'); return env.ASSETS.fetch(new Request(req.url, { method: req.method, headers: h })); }); if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (GOLFER_PATHS.test(url.pathname)) { if (!env.GOLFERS) return problem(404, 'Not found.'); const headers = new Headers(req.headers); headers.set('x-ff-ip', req.headers.get('cf-connecting-ip') || 'x'); return env.GOLFERS.get(env.GOLFERS.idFromName('golfers')).fetch(new Request(url, { method: req.method, headers, body: ['GET', 'HEAD', 'DELETE'].includes(req.method) ? null : await req.text() })); }
    if (url.pathname === '/api/ratings/progress' || url.pathname === '/api/ratings/missed') return env.RATINGS.get(env.RATINGS.idFromName('ratings')).fetch(new Request(url));
    if (url.pathname === '/api/ratings') { const c = url.searchParams.get('c') || ''; if (req.method !== 'GET' || !/^[\w-]{1,40}$/.test(c)) return problem(400, 'Which course?'); return env.RATINGS.get(env.RATINGS.idFromName('ratings')).fetch(new Request(url)); }
    try {
      // Which course is this about? Logins and the contact form belong to the front desk.
      let name = url.searchParams.get('c'), body = null, tag = null;
      if (req.method === 'POST') { if (+(req.headers.get('content-length') || 0) > 1_500_000) return problem(413, 'That is too much at once.'); body = await req.text(); if (!/^\/api\/(contact|problem|staff\/(login|logout))$/.test(url.pathname)) { try { const b = JSON.parse(body); name = b?.c; if (url.pathname === '/api/open' && b?.map?.mine) tag = await handName(b.map); } catch { /* the room explains what is wrong */ } } }
      if (url.pathname.startsWith('/api/staff/') && ['auth','email','verify','team','me','login','logout'].includes(url.pathname.split('/').at(-1))) name = 'desk';
      if (typeof name !== 'string' || !/^[\w-]{1,40}$/.test(name)) name = 'desk';
      const headers = new Headers(req.headers); for (const k of [...headers.keys()]) if (k.startsWith('x-ff-')) headers.delete(k);
      secret ||= await room(env, 'desk').secret(); headers.set('x-ff-key', secret); headers.set('x-ff-ip', req.headers.get('cf-connecting-ip') || 'x');
      return await room(env, tag || name).fetch(new Request(url, { method: req.method, headers, body }));
    } catch (e) { console.error(e); return problem(503, 'Something went wrong on our side. Try again.'); }
  },
};
// A course marked by hand lives in a room named after its marks. backend.mjs works out the same name.
async function handName(map) { const { cleanMap } = await import('./clean-map.mjs'), { handId } = await import('./backend.mjs'), m = cleanMap(map); return m && handId(m); }

// A golfer's sign-in code. Sending to any address needs Cloudflare's Workers Paid plan and the domain set up for Email Sending;
// until then EMAIL_SIGNIN stays off and the app does not offer email.
async function sendCode(env, to, code) {
  try {
    await env.MAIL.send({ from: { email: env.MAIL_FROM || 'app@playfairwayflow.com', name: 'Fairway Flow' }, to, subject: `${code} is your Fairway Flow code`,
      text: `Your Fairway Flow sign-in code is ${code}\n\nType it in the app to sign in. It works for 10 minutes.\n\nIf you did not ask for this, you can ignore this email. Nobody can sign in without the code.\n\nFairway Flow\nhttps://playfairwayflow.com`,
      html: `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#13211a;max-width:440px"><p style="font-size:16px;margin:0 0 16px">Your Fairway Flow sign-in code is</p><p style="font-size:34px;font-weight:700;letter-spacing:6px;margin:0 0 16px">${code}</p><p style="font-size:15px;line-height:1.5;margin:0 0 16px">Type it in the app to sign in. It works for 10 minutes.</p><p style="font-size:13px;line-height:1.5;color:#5b6660;margin:0">If you did not ask for this, you can ignore this email. Nobody can sign in without the code.</p></div>` });
  } catch (e) { console.log('sign-in code', e.code || e.message); const err = new Error('not sent'); err.off = /PLAN_RESTRICTED|RECIPIENT_NOT_ALLOWED|DOMAIN_NOT|NOT_READY|NOT_VERIFIED/.test(e.code || ''); throw err; }
}

// Each message from the site or the app is also emailed, to the addresses in the MAIL_TO secret (comma separated).
// Cloudflare only sends to addresses verified in Email Routing, and from an address on the domain.
const SAYS = { course: 'A course wrote in', golfer: 'A golfer wrote in', app: 'Someone wants the app', map: 'A golfer reported a map problem', problem: 'A golfer reported a problem', report: 'A comment or round was reported in Activity' };
async function mail(env, lead) {
  const to = String(env.MAIL_TO || '').split(',').map(s => s.trim()).filter(Boolean), from = env.MAIL_FROM || 'app@playfairwayflow.com'; if (!env.MAIL || !to.length) return;
  const clean = v => String(v || '').replace(/[\r\n]+/g, ' ').trim(), body = [['From', [clean(lead.name), clean(lead.email)].filter(Boolean).join(', ')], ['Course', clean(lead.course)], ['Message', String(lead.note || '').trim()], ['Sent', lead.at]].filter(x => x[1]).map(([k, v]) => `${k}: ${v}`).join('\n\n');
  for (const one of to) {
    const raw = [`From: Fairway Flow <${from}>`, `To: ${one}`, ...(lead.email ? [`Reply-To: ${clean(lead.email)}`] : []), `Subject: ${SAYS[lead.kind] || 'A message'}${lead.course ? `: ${clean(lead.course)}` : ''}`, `Message-ID: <${crypto.randomUUID()}@playfairwayflow.com>`, `Date: ${new Date().toUTCString()}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', '', `${body}\n\nRead them all from the course log in, Messages.`].join('\r\n');
    await env.MAIL.send(new EmailMessage(from, one, raw));
  }
}
