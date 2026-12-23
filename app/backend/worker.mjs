// The same backend on Cloudflare. Pages and files are served straight from Cloudflare's network, and each course gets one small room of its own
// (a Durable Object) that remembers its day. Rooms sleep when nobody is looking, which is what keeps this inside the free plan.
import { DurableObject } from 'cloudflare:workers';
import { EmailMessage } from 'cloudflare:email';
import { createBackend } from './backend.mjs';
import { findAnywhere } from './find-map.mjs';
import inside from './inside.json' with { type: 'json' };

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
  make(secret) { const { env } = this; return createBackend({ store: roomStore(this.ctx.storage), inside, staffCode: (env.STAFF_CODE || '').length >= 8 ? env.STAFF_CODE : null, staffCodes: env.STAFF_CODES || '', staffAuthUrl: env.STAFF_AUTH_URL, staffAuthKey: env.STAFF_AUTH_SERVICE_KEY, teeSyncConnections: env.TEE_SYNC_CONNECTIONS || '', secret, notify: lead => { const delivery = mail(env, lead); this.ctx.waitUntil(delivery); return delivery; }, contactOrigins: ['https://playfairwayflow.com', 'https://www.playfairwayflow.com'], findMap: (id, hint) => (inside.includes(id) ? file(env, `maps/${id}.json`) : this.anywhere(id, hint)) }); }
  // The day after a round, wake up once to clear names and positions.
  async alarm() { if (await (this.back || this.make('nobody signs in here')).tidy()) await this.ctx.storage.setAlarm(Date.now() + 6 * 3600e3); }
  async fetch(req) {
    this.back ||= this.make(req.headers.get('x-ff-key'));
    if (req.method === 'POST' && !(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 20 * 3600e3);
    return this.back.handle(req, req.headers.get('x-ff-ip') || 'x');
  }
}

let secret; // kept while this copy of the worker is warm
const room = (env, name) => env.ROOM.get(env.ROOM.idFromName(name)), problem = (status, error) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
export default {
  async fetch(req, env) {
    const url = new URL(req.url); if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      // Which course is this about? Logins and the contact form belong to the front desk.
      let name = url.searchParams.get('c'), body = null, tag = null;
      if (req.method === 'POST') { if (+(req.headers.get('content-length') || 0) > 1_500_000) return problem(413, 'That is too much at once.'); body = await req.text(); if (!/^\/api\/(contact|staff\/(login|logout))$/.test(url.pathname)) { try { const b = JSON.parse(body); name = b?.c; if (url.pathname === '/api/open' && b?.map?.mine) tag = await handName(b.map); } catch { /* the room explains what is wrong */ } } }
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

// Each message from the site or the app is also emailed, to the addresses in the MAIL_TO secret (comma separated).
// Cloudflare only sends to addresses verified in Email Routing, and from an address on the domain.
const SAYS = { course: 'A course wrote in', golfer: 'A golfer wrote in', app: 'Someone wants the app', map: 'A golfer reported a map problem' };
async function mail(env, lead) {
  const to = String(env.MAIL_TO || '').split(',').map(s => s.trim()).filter(Boolean), from = env.MAIL_FROM || 'app@playfairwayflow.com'; if (!env.MAIL || !to.length) return;
  const clean = v => String(v || '').replace(/[\r\n]+/g, ' ').trim(), body = [['From', [clean(lead.name), clean(lead.email)].filter(Boolean).join(', ')], ['Course', clean(lead.course)], ['Message', String(lead.note || '').trim()], ['Sent', lead.at]].filter(x => x[1]).map(([k, v]) => `${k}: ${v}`).join('\n\n');
  for (const one of to) {
    const raw = [`From: Fairway Flow <${from}>`, `To: ${one}`, ...(lead.email ? [`Reply-To: ${clean(lead.email)}`] : []), `Subject: ${SAYS[lead.kind] || 'A message'}${lead.course ? `: ${clean(lead.course)}` : ''}`, `Message-ID: <${crypto.randomUUID()}@playfairwayflow.com>`, `Date: ${new Date().toUTCString()}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', '', `${body}\n\nRead them all from the course log in, Messages.`].join('\r\n');
    await env.MAIL.send(new EmailMessage(from, one, raw));
  }
}
