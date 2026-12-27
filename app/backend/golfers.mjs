// Golfer accounts, and only if a golfer wants one. Signing in with Apple, Google or an emailed code backs up their rounds and lets them add friends.
// What we keep: a random id, a scrambled copy of the id Apple or Google gives us or of the email address (never the address itself), the name the golfer picks,
// their rounds, a short summary their friends can see (each part can be turned off), and who their friends are.
// Deleting the account deletes all of it, and takes the golfer off every friend's list.
//
// store: get(key), put(key, value), del(key). One copy of this runs at a time (one Durable Object, or the one Node server).

import { postOf, playedLike, toughness, weekOf, rude, cleanText } from '../shared/act.mjs';

const enc = new TextEncoder(), b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
export const hash = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(String(s))));
const rand = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => ALPHA[b % ALPHA.length]).join('');
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const DAY = 864e5, CODE_MINUTES = 10, SESSION_DAYS = 180, MAX_FRIENDS = 500, MAX_WAITING = 50, ADDS_A_DAY = 30;

// ---------- Checking a sign-in from Apple or Google ----------
// Both hand the app a signed token (a JWT). We check the signature against their published keys, who it is from, who it is for, and that it is fresh.
const PROVIDERS = {
  google: { jwks: 'https://www.googleapis.com/oauth2/v3/certs', iss: ['https://accounts.google.com', 'accounts.google.com'] },
  apple: { jwks: 'https://appleid.apple.com/auth/keys', iss: ['https://appleid.apple.com'] },
};
export function keyring(get = u => fetch(u).then(r => { if (!r.ok) throw new Error(`keys ${r.status}`); return r.json(); })) {
  const kept = new Map();
  return async (url, kid) => {
    let k = kept.get(url); if (!k || Date.now() - k.at > 6 * 3600e3 || !k.keys.some(x => x.kid === kid)) { k = { at: Date.now(), keys: (await get(url)).keys || [] }; kept.set(url, k); }
    return k.keys.find(x => x.kid === kid) || null;
  };
}
export async function checkToken(token, { provider, audiences, keyFor, now = Date.now() }) {
  const p = PROVIDERS[provider], parts = String(token || '').split('.'); if (!p || parts.length !== 3) return null;
  let head, body; try { head = JSON.parse(new TextDecoder().decode(b64u(parts[0]))); body = JSON.parse(new TextDecoder().decode(b64u(parts[1]))); } catch { return null; }
  if (head.alg !== 'RS256' || !head.kid) return null;
  const jwk = await keyFor(p.jwks, head.kid); if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`)))) return null;
  const aud = Array.isArray(body.aud) ? body.aud : [body.aud];
  if (!p.iss.includes(body.iss) || !aud.some(a => audiences.includes(a)) || !body.sub || !(body.exp * 1000 > now - 60e3) || body.iat * 1000 > now + 300e3) return null;
  return { sub: String(body.sub), name: typeof body.given_name === 'string' ? body.given_name : '' };
}

// ---------- What a friend sees ----------
const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '');
const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v * 10) / 10 : null);
export function cleanSummary(s = {}) {
  const r = s.last || {}, last = num(r.strokes, 20, 200) ? { name: str(r.name, 80), when: num(r.when, 0, 9e15), strokes: num(r.strokes, 20, 200), par: num(r.par, 27, 80), holes: num(r.holes, 9, 18) } : null;
  return { hi: num(s.hi, -10, 54), last, scores: (Array.isArray(s.scores) ? s.scores : []).slice(0, 12).map(x => ({ when: num(x?.when, 0, 9e15), strokes: num(x?.strokes, 20, 200) })).filter(x => x.strokes && x.when), rounds: num(s.rounds, 0, 1e5) ?? 0 };
}
const nameOk = s => str(s, 40);
const userOk = s => (/^[a-z0-9_.]{3,20}$/.test(String(s || '')) ? String(s) : '');

export const GOLFER_PATHS = /^\/api\/(auth\/[a-z]+|me|me\/(code|rounds)|friends|friends\/(add|answer|remove|invite|round)|friends\/invite\/clear|act\/(feed|post|live|nice|comment|uncomment|hide|report|block|unblock|watch|seen|week|news|join)|admin\/(reports|decide|news)|group\/(new|peek|join|score|get|leave))$/;
export function createGolfers({ store, google = '', apple = '', dev = false, adminCode = '', mail = null, sendCode = null, origins = ['capacitor://localhost', 'https://localhost'], keyFor = keyring(), now = () => Date.now() }) {
  const aud = { google: String(google).split(',').map(s => s.trim()).filter(Boolean), apple: String(apple).split(',').map(s => s.trim()).filter(Boolean) };
  const tries = new Map(), stop = (status, error) => { const e = new Error(error); e.status = status; throw e; };
  const slow = (ip, max = 20) => { const t = tries.get(ip) || { n: 0, at: now() }; if (now() - t.at > 60e3) { t.n = 0; t.at = now(); } tries.set(ip, t); if (++t.n > max) stop(429, 'Too many tries. Wait a minute and try again.'); if (tries.size > 5000) tries.clear(); };
  const get = k => store.get(k), put = (k, v) => store.put(k, v), del = k => store.del(k);

  // ---------- Accounts and sessions ----------
  async function freshCode(uid) { for (;;) { const c = newCode(); if (!(await get(`code:${c}`))) { await put(`code:${c}`, uid); return c; } } }
  async function signIn(provider, sub, name) {
    const who = `who:${provider}:${await hash(sub)}`; let uid = await get(who), u = uid && (await get(`u:${uid}`));
    if (!u) { uid = rand(12); u = { id: uid, who, name: nameOk(name), user: '', code: '', share: { hc: true, rounds: true }, friends: [], in: [], out: [], sess: [], at: now(), summary: cleanSummary() }; u.code = await freshCode(uid); await put(who, uid); }
    const token = rand(32), h = await hash(token); u.sess = [...(u.sess || []).filter(s => s.until > now()), { h, until: now() + SESSION_DAYS * DAY }].slice(-10);
    await put(`s:${h}`, { uid, until: now() + SESSION_DAYS * DAY }); await put(`u:${uid}`, u);
    return { session: token, me: mine(u) };
  }
  async function whoIs(req) {
    const t = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('authorization') || '')?.[1]; if (!t) stop(401, 'Sign in first.');
    const h = await hash(t), s = await get(`s:${h}`); if (!s || s.until < now()) { if (s) await del(`s:${h}`); stop(401, 'Your sign-in ran out. Sign in again.'); }
    const u = await get(`u:${s.uid}`); if (!u) stop(401, 'Sign in first.'); return { u, h };
  }
  const mine = u => ({ id: u.id, name: u.name, user: u.user, code: u.code, share: { live: true, ...u.share }, notify: { friends: true, ...u.notify }, blocked: (u.blocked || []).length, backedUp: u.backedUp || null });
  const face = u => ({ id: u.id, name: u.name || 'A golfer', user: u.user || '' });
  const seen = u => ({ ...face(u), hi: u.share?.hc ? u.summary?.hi ?? null : null, last: u.share?.rounds ? u.summary?.last || null : null, scores: u.share?.rounds ? u.summary?.scores || [] : [], rounds: u.share?.rounds ? u.summary?.rounds || 0 : null });
  const drop = (list, id) => (list || []).filter(x => x !== id);
  async function unlink(a, b) { const other = await get(`u:${b}`); a.friends = drop(a.friends, b); a.in = drop(a.in, b); a.out = drop(a.out, b); if (other) { other.friends = drop(other.friends, a.id); other.in = drop(other.in, a.id); other.out = drop(other.out, a.id); await put(`u:${b}`, other); } }
  async function remove(u) {
    for (const id of new Set([...(u.friends || []), ...(u.in || []), ...(u.out || [])])) await unlink(u, id);
    for (const s of u.sess || []) await del(`s:${s.h}`);
    await del(`code:${u.code}`); await del(u.who); await del(`r:${u.id}`); await del(`act:${u.id}`); await del(`u:${u.id}`);
  }


  // ---------- Activity ----------
  // Each golfer's rounds as friends see them, the round they are playing now, and what friends said about them, in act:<id>.
  // Only friends see any of it, only while the golfer shares rounds, and never anyone either of them has blocked.
  const POSTS = 40, LIVE_FOR = 2 * 3600e3, DAY_COMMENTS = 40, DAY_REPORTS = 20;
  const actOf = async id => (await get(`act:${id}`)) || { posts: [], live: null };
  async function repost(uid, rounds) {
    const a = await actOf(uid), was = new Map(a.posts.map(x => [x.id, x])), recent = rounds.filter(r => r && r.when > now() - 120 * DAY).slice(0, POSTS), out = [];
    for (const r of recent) { const p = postOf(r, rounds); if (!p) continue; const old = was.get(p.id); out.push({ ...p, nice: old?.nice || [], comments: old?.comments || [], hidden: !!old?.hidden }); }
    a.posts = out.sort((x, y) => y.when - x.when).slice(0, POSTS); await put(`act:${uid}`, a);
  }
  const blockedPair = (a, b) => (a.blocked || []).includes(b.id) || (b.blocked || []).includes(a.id);
  const shares = x => x.share?.rounds !== false;
  // Who may see whose activity: yourself, and friends who share, minus blocks.
  async function circle(u) { const list = [u]; for (const id of u.friends || []) { const f = await get(`u:${id}`); if (f && shares(f) && !blockedPair(u, f)) list.push(f); } return list; }
  async function postFor(u, owner, id) {
    const o = owner === u.id ? u : await get(`u:${owner}`); if (!o || (o.id !== u.id && (!u.friends.includes(o.id) || !shares(o) || blockedPair(u, o)))) stop(404, 'That round is not there any more.');
    const a = await actOf(o.id), p = a.posts.find(x => x.id === id); if (!p || (p.hidden && o.id !== u.id)) stop(404, 'That round is not there any more.'); return { o, a, p };
  }
  const seenComments = (u, p, owner) => (p.comments || []).filter(c => !c.gone && (!c.held || c.by === u.id) && !(owner.blocked || []).includes(c.by) && !(u.blocked || []).includes(c.by));
  const showPost = (u, owner, p, full = false) => { const cs = seenComments(u, p, owner); return { ...p, nice: undefined, comments: undefined, who: face(owner), mine: owner.id === u.id, niceCount: (p.nice || []).length, iNice: (p.nice || []).includes(u.id), niceBy: (p.nice || []).slice(-3), commentCount: cs.length, played: playedLike(p, p.hi), tough: toughness(p.rate || p.est), ...(full ? { comments: cs.map(c => ({ id: c.id, by: c.by, name: c.name, text: c.text, at: c.at, ...(c.held ? { held: true } : {}), mine: c.by === u.id })) } : {}) }; };
  const liveView = (owner, l, u) => ({ who: face(owner), ...l, watch: undefined, watching: (l.watch || []).includes(u.id), quiet: Math.round((now() - l.at) / 60e3) });
  const daily = (u, k, max, msg) => { const today = Math.floor(now() / DAY); u[k] = u[k]?.day === today ? u[k] : { day: today, n: 0 }; if (++u[k].n > max) stop(429, msg); };
  async function note(id, n) { const t = await get(`u:${id}`); if (!t) return; if (n.kind === 'finished' && t.notify?.friends === false) return; t.notes = [{ id: rand(6), at: now(), ...n }, ...(t.notes || [])].slice(0, 40); await put(`u:${id}`, t); }
  // Our own posts: challenges, what is new in the app, tips. Two to start with, until we write more on the review page.
  const NEWS = [
    { id: 'last-nine-2026', kind: 'challenge', title: 'Last nine of the year', body: 'Play 9 holes before New Year\'s Day. Finish and it goes on your profile.', holes: 9, from: Date.UTC(2026, 11, 20), ends: Date.UTC(2027, 0, 2, 8), photo: 'photos/real/golden.webp', at: Date.UTC(2026, 11, 20) },
    { id: 'dark-mode', kind: 'feature', title: 'Dark mode is here', body: 'Pick Light, Dark or Match phone in Settings, under Look.', at: Date.UTC(2026, 11, 24, 18) },
    { id: 'course-map', kind: 'feature', title: 'Every course in the US, on one map', body: 'Tap Map on the home screen to find a round anywhere.', at: Date.UTC(2026, 11, 23, 18) },
  ];
  const newsList = async () => (await get('news')) || NEWS;
  const adminOk = (req, ip) => { slow(ip, 10); const c = req.headers.get('x-admin-code') || ''; if (!adminCode || adminCode.length < 12 || c !== adminCode) stop(401, 'Wrong review code.'); };

  // ---------- Requests ----------
  async function route(req, ip) {
    const p = new URL(req.url).pathname, m = req.method, text = m === 'GET' || m === 'DELETE' ? '' : await req.text(), raw = text ? (() => { try { return JSON.parse(text); } catch { return stop(400, 'That was not readable.'); } })() : {}, body = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    // ---------- The review page: reports and our own posts. Needs the ADMIN_CODE secret, not a golfer's sign-in. ----------
    if (p.startsWith('/api/admin/')) {
      adminOk(req, ip); const reports = (await get('reports')) || [];
      if (p === '/api/admin/reports' && m === 'GET') return { reports: reports.slice(0, 200) };
      if (p === '/api/admin/decide' && m === 'POST') {
        const r = reports.find(x => x.id === String(body.id || '')); if (!r) stop(404, 'That report is gone.'); r.open = false; r.done = body.remove ? 'removed' : 'kept'; r.doneAt = now();
        const a = await actOf(r.owner), post = a.posts.find(x => x.id === r.post), c = post?.comments?.find(x => x.id === r.cid);
        if (c) { if (body.remove) { c.gone = true; c.text = ''; } else { c.held = false; c.cleared = true; } await put(`act:${r.owner}`, a); }
        for (const x of reports) if (x.open && x.owner === r.owner && x.post === r.post && x.cid === r.cid) { x.open = false; x.done = r.done; x.doneAt = now(); }
        await put('reports', reports); return { ok: true };
      }
      if (p === '/api/admin/news') {
        let list = await newsList();
        if (m === 'GET') return { news: list };
        if (m === 'POST') { const n = body.item || {}, kind = ['challenge', 'feature', 'tip', 'course'].includes(n.kind) ? n.kind : 'feature', item = { id: String(n.id || rand(5)).replace(/[^\w-]/g, '').slice(0, 40) || rand(5), kind, title: cleanText(n.title, 80), body: cleanText(n.body, 300), at: now(), ...(kind === 'challenge' ? { holes: num(n.holes, 9, 72) || 9, from: num(n.from, 0, 9e15) || now(), ends: num(n.ends, 0, 9e15) || now() + 7 * DAY } : {}) }; if (!item.title) stop(400, 'Give it a title.'); list = [item, ...list.filter(x => x.id !== item.id)].slice(0, 60); await put('news', list); return { news: list }; }
        if (m === 'DELETE') { list = list.filter(x => x.id !== new URL(req.url).searchParams.get('id')); await put('news', list); return { news: list }; }
      }
      stop(404, 'Not found.');
    }
    if (p === '/api/auth/config' && m === 'GET') return { google: aud.google[0] || null, apple: aud.apple[0] || null, email: !!(sendCode || dev), dev: !!dev };
    // ---------- Sign in with an emailed code. The address is used to send the code, then only a scrambled copy is kept. ----------
    if (p === '/api/auth/email' || p === '/api/auth/code') {
      if (m !== 'POST') stop(405, 'Not allowed.'); if (!sendCode && !dev) stop(404, 'Email sign-in is not set up.');
      const email = String(body.email || '').trim().toLowerCase(); if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) stop(400, 'Check the email address.');
      const k = `ecode:${await hash(email)}`, rec = await get(k);
      if (p === '/api/auth/email') {
        slow(ip, 10); const sent = (rec?.sent || []).filter(t => t > now() - 3600e3);
        if (sent.length && now() - sent.at(-1) < 30e3) stop(429, 'We just sent a code. Wait a few seconds before asking for another.');
        if (sent.length >= 5) stop(429, 'That is a lot of codes. Wait an hour, or use the last code we sent.');
        const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
        await put(k, { h: await hash(code), until: now() + CODE_MINUTES * 60e3, tries: 0, sent: [...sent, now()] });
        if (!sendCode) return { sent: true, code }; // test server only: no email goes out, the code comes back
        try { await sendCode(email, code); } catch (e) { await put(k, { ...(await get(k)), until: 0 }); stop(e.off ? 503 : 502, e.off ? 'Email sign-in is not switched on yet. Try Apple or Google.' : 'We could not send the email. Check the address and try again.'); }
        return { sent: true };
      }
      slow(ip); const code = String(body.code || '').replace(/\D/g, '');
      if (!rec || !rec.until || rec.until < now()) stop(400, 'That code ran out. Ask for a new one.');
      if (code.length !== 6 || (await hash(code)) !== rec.h) {
        if (++rec.tries >= 5) { await put(k, { ...rec, until: 0 }); stop(429, 'Too many wrong codes. Ask for a new one.'); }
        await put(k, rec); stop(400, 'That code is not right. Check the email and try again.');
      }
      await put(k, { sent: rec.sent || [] }); return signIn('email', email, body.name);
    }
    if (p === '/api/auth/google' || p === '/api/auth/apple') {
      if (m !== 'POST') stop(405, 'Not allowed.'); slow(ip); const provider = p.slice(10); if (!aud[provider].length) stop(404, 'That sign-in is not set up.');
      const got = await checkToken(body.token, { provider, audiences: aud[provider], keyFor, now: now() }); if (!got) stop(401, 'That sign-in did not work. Try again.');
      return signIn(provider, got.sub, body.name || got.name);
    }
    if (p === '/api/auth/dev' && m === 'POST' && dev) { slow(ip); return signIn('dev', str(body.who, 40) || rand(4), body.name); } // test accounts, never switched on for real golfers
    if (p === '/api/auth/out' && m === 'POST') { const { u, h } = await whoIs(req); await del(`s:${h}`); u.sess = (u.sess || []).filter(s => s.h !== h); await put(`u:${u.id}`, u); return { ok: true }; }

    // ---------- Playing together: one group's live card, at any course. No account needed; each phone gets its own key. ----------
    if (p.startsWith('/api/group/')) {
      if (m !== 'POST') stop(405, 'Not allowed.'); slow(ip, 120);
      const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code6 = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => CODE[b % CODE.length]).join(''), HOURS = 14 * 3600e3;
      const person = x => ({ name: cleanText(x?.name, 24) || 'Golfer', tee: cleanText(x?.tee, 24), hi: Number.isFinite(+x?.hi) && x?.hi !== null && x?.hi !== '' ? Math.max(-10, Math.min(54, Math.round(+x.hi * 10) / 10)) : null });
      const shown = g => ({ id: g.id, code: g.code, course: g.course, name: g.name, holes: g.holes, start: g.start, members: g.members.map(({ m: mm, name, tee, hi, owner, at }) => ({ m: mm, name, tee, hi, owner: !!owner, at })), cards: g.cards });
      const load = async id => { const g = await get(`grp:${String(id || '').slice(0, 40)}`); if (!g || now() > g.until) stop(404, 'That round has ended.'); return g; };
      const mine = async (g, b) => { const x = g.members.find(z => z.m === String(b.m || '')); if (!x || x.key !== (await hash(String(b.key || '')))) stop(403, 'This phone is not in that round.'); return x; };
      const enter = async (g, b) => { if (g.members.length >= 8) stop(409, 'That round is full.'); const m2 = rand(6), key = rand(16); g.members.push({ m: m2, key: await hash(key), ...person(b.me), owner: !g.members.length, at: now() }); g.cards[m2] = {}; await put(`grp:${g.id}`, g); return { m: m2, key, group: shown(g) }; };
      if (p === '/api/group/new') { const c = cleanText(body.course, 60); if (!c) stop(400, 'Which course?'); let code = code6(); for (let i = 0; i < 5 && (await get(`gcode:${code}`)); i++) code = code6(); const g = { id: rand(8), code, course: c, name: cleanText(body.name, 80), holes: [9, 18].includes(+body.holes) ? +body.holes : 18, start: Math.max(1, Math.min(18, Math.round(+body.start || 1))), created: now(), until: now() + HOURS, members: [], cards: {} }; await put(`gcode:${code}`, { id: g.id, until: g.until }); return enter(g, body); }
      const byCode = async () => { const c = await get(`gcode:${String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)}`); if (!c || now() > c.until) stop(404, 'That code has run out. Ask for a new one.'); return load(c.id); };
      if (p === '/api/group/peek') { const g = await byCode(); return { group: { ...shown(g), cards: undefined } }; }
      if (p === '/api/group/join') { const g = await byCode(); return enter(g, body); }
      const g = await load(body.id), me = await mine(g, body);
      if (p === '/api/group/score') { const sc = {}; for (const [h, n] of Object.entries(body.scores || {}).slice(0, 36)) { const hh = Math.round(+h), nn = Math.round(+n); if (hh >= 1 && hh <= 36 && nn >= 1 && nn <= 20) sc[hh] = nn; } g.cards[me.m] = sc; if (body.me) Object.assign(me, person({ ...me, ...body.me })); await put(`grp:${g.id}`, g); return { group: shown(g) }; }
      if (p === '/api/group/get') return { group: shown(g) };
      if (p === '/api/group/leave') { g.members = g.members.filter(z => z.m !== me.m); delete g.cards[me.m]; await put(`grp:${g.id}`, g); return { ok: true }; }
      stop(404, 'Not found.');
    }

    const { u } = await whoIs(req), save = () => put(`u:${u.id}`, u);
    if (p === '/api/me') {
      if (m === 'GET') return mine(u);
      if (m === 'DELETE') { await remove(u); return { ok: true, deleted: true }; }
      if (m === 'PUT') { if ('name' in body) u.name = nameOk(body.name); if ('user' in body) u.user = userOk(body.user); if (body.share) u.share = { hc: body.share.hc !== false, rounds: body.share.rounds !== false, live: body.share.live !== false }; if (body.notify) u.notify = { friends: body.notify.friends !== false }; await save(); return mine(u); }
    }
    if (p === '/api/me/code' && m === 'POST') { await del(`code:${u.code}`); u.code = await freshCode(u.id); await save(); return mine(u); }
    if (p === '/api/me/rounds') {
      if (m === 'GET') return { rounds: (await get(`r:${u.id}`))?.rounds || [], inbox: u.inbox || [] }; // inbox: rounds a friend scored for you
      if (m === 'PUT') {
        const rounds = Array.isArray(body.rounds) ? body.rounds.filter(r => r && typeof r === 'object' && typeof r.id === 'string' && r.id.length <= 80).slice(0, 2000) : stop(400, 'Which rounds?');
        if (JSON.stringify(rounds).length > 1_200_000) stop(413, 'That is too much at once.');
        await put(`r:${u.id}`, { rounds, at: now() }); await repost(u.id, rounds); u.summary = cleanSummary(body.summary); u.backedUp = now(); if (Array.isArray(body.took) && u.inbox?.length) u.inbox = u.inbox.filter(x => !body.took.includes(x.round.id)); await save(); return { ok: true, backedUp: u.backedUp, count: rounds.length };
      }
    }
    if (p === '/api/friends' && m === 'GET') {
      const load = async ids => (await Promise.all((ids || []).map(id => get(`u:${id}`)))).filter(Boolean);
      const invites = (u.invites || []).filter(x => x.until > now() && u.friends.includes(x.from.id));
      return { friends: (await load(u.friends)).map(seen), incoming: (await load(u.in)).map(face), outgoing: (await load(u.out)).map(face), invites };
    }
    if (p === '/api/friends/add' && m === 'POST') {
      const today = Math.floor(now() / DAY); u.adds = u.adds?.day === today ? u.adds : { day: today, n: 0 }; if (++u.adds.n > ADDS_A_DAY) stop(429, 'That is a lot of friends for one day. Try again tomorrow.'); await save();
      const code = cleanCode(body.code); if (code.length !== 8) stop(400, 'Friend codes are 8 letters and numbers.');
      const id = await get(`code:${code}`), them = id && (await get(`u:${id}`)); if (!them) stop(404, 'No golfer has that code. Check it with them.');
      if (them.id === u.id) stop(400, 'That is your own code.');
      if (u.friends.includes(them.id)) return { state: 'friends', friend: face(them) };
      if ((u.in || []).includes(them.id)) { u.in = drop(u.in, them.id); them.out = drop(them.out, u.id); u.friends.push(them.id); them.friends.push(u.id); await save(); await put(`u:${them.id}`, them); return { state: 'friends', friend: face(them) }; }
      if (u.friends.length >= MAX_FRIENDS || (u.out || []).length >= MAX_WAITING || (them.in || []).length >= MAX_WAITING) stop(400, 'There are too many people waiting to be added. Clear some first.');
      if (!(u.out || []).includes(them.id)) { u.out = [...(u.out || []), them.id]; them.in = [...(them.in || []), u.id]; await save(); await put(`u:${them.id}`, them); }
      return { state: 'asked', friend: face(them) };
    }
    if (p === '/api/friends/answer' && m === 'POST') {
      const id = String(body.id || ''); if (!(u.in || []).includes(id)) stop(404, 'That request is not there any more.');
      const them = await get(`u:${id}`); u.in = drop(u.in, id);
      if (them) { them.out = drop(them.out, u.id); if (body.yes) { u.friends.push(id); them.friends.push(u.id); } await put(`u:${id}`, them); }
      await save(); return { ok: true };
    }
    // Asking friends to join your round. They see it the next time they open the app, for six hours.
    if (p === '/api/friends/invite' && m === 'POST') {
      const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter(id => u.friends.includes(id)).slice(0, 7), link = str(body.link, 300), name = str(body.name, 80);
      if (!ids.length) stop(400, 'Pick at least one friend.'); if (!/^(https:\/\/[\w.-]+|http:\/\/localhost)(:\d+)?\/[\w/?=&%.~-]*$/.test(link) && !/^capacitor:/.test(link)) stop(400, 'That round link does not look right.');
      for (const id of ids) { const them = await get(`u:${id}`); if (!them) continue; them.invites = [{ from: face(u), name, link, at: now(), until: now() + 6 * 3600e3 }, ...(them.invites || []).filter(x => x.from.id !== u.id && x.until > now())].slice(0, 10); await put(`u:${id}`, them); }
      return { sent: ids.length };
    }
    if (p === '/api/friends/invite/clear' && m === 'POST') { u.invites = (u.invites || []).filter(x => x.from.id !== String(body.from || '')); await save(); return { ok: true }; }
    // A round you scored for a friend (on your phone) goes into their history too.
    if (p === '/api/friends/round' && m === 'POST') {
      const to = String(body.to || ''), r = body.round; if (!u.friends.includes(to)) stop(404, 'Only friends can get a round from you.');
      if (!r || typeof r !== 'object' || typeof r.id !== 'string' || JSON.stringify(r).length > 60_000) stop(400, 'That round is not readable.');
      const them = await get(`u:${to}`); if (!them) stop(404, 'That golfer is gone.');
      them.inbox = [{ from: face(u), round: { ...r, id: `${r.id.slice(0, 60)}-from-${u.id}`, by: u.name || 'A friend' }, at: now() }, ...(them.inbox || []).filter(x => x.round.id !== `${r.id.slice(0, 60)}-from-${u.id}`)].slice(0, 30); await put(`u:${to}`, them);
      return { ok: true };
    }
    if (p === '/api/friends/remove' && m === 'POST') { await unlink(u, String(body.id || '')); await save(); return { ok: true }; }
    // ---------- Activity ----------
    const q = new URL(req.url).searchParams;
    if (p === '/api/act/feed' && m === 'GET') {
      const before = num(+q.get('before'), 1, 9e15) || Infinity, people = await circle(u), posts = [], playing = [];
      for (const o of people) { const a = await actOf(o.id); for (const x of a.posts) if (!x.hidden && x.when < before) posts.push(showPost(u, o, x)); const l = a.live; if (l && o.id !== u.id && o.share?.live !== false && !l.done && !l.left && now() - l.at < LIVE_FOR) playing.push(liveView(o, l, u)); }
      posts.sort((x, y) => y.when - x.when); const page = posts.slice(0, 15);
      const invites = (u.invites || []).filter(x => x.until > now() && u.friends.includes(x.from.id)), notes = (u.notes || []).filter(n => !n.seen);
      return { posts: page, more: posts.length > page.length ? page.at(-1).when : null, playing: playing.sort((x, y) => y.at - x.at), friends: (u.friends || []).length, asks: (u.in || []).length, invites: invites.length, notes };
    }
    if (p === '/api/act/post' && m === 'GET') { const { o, p: x } = await postFor(u, String(q.get('owner') || ''), String(q.get('id') || '')); return { post: showPost(u, o, x, true) }; }
    if (p === '/api/act/live') {
      const a = await actOf(u.id);
      if (m === 'GET') { const o = await get(`u:${String(q.get('owner') || '')}`); if (!o || !u.friends.includes(o.id) || !shares(o) || o.share?.live === false || blockedPair(u, o)) stop(404, 'That round is not there any more.'); const l = (await actOf(o.id)).live; if (!l || now() - l.at > LIVE_FOR) stop(404, 'That round is over.'); return { live: liveView(o, l, u) }; }
      if (m === 'PUT') {
        const v = body.live; if (v === null) { a.live = null; await put(`act:${u.id}`, a); return { ok: true }; }
        if (!v || typeof v !== 'object' || typeof v.id !== 'string') stop(400, 'Which round?');
        const line = (Array.isArray(v.line) ? v.line : []).slice(0, 18).map(x => [num(x?.[0], 1, 18), num(x?.[1], 3, 6), num(x?.[2], 1, 15)]).filter(x => x[0] && x[1] && x[2]);
        const same = a.live?.id === v.id.slice(0, 80), l = { id: v.id.slice(0, 80), course: str(String(v.course ?? ''), 40), name: str(v.name, 80) || 'A golf course', tee: str(v.tee, 30), size: num(v.size, 9, 18) || 18, plan: num(v.plan, 1, 18) || 18, began: num(v.began, 0, 9e15) || now(), line, hole: num(v.hole, 1, 18), strokes: line.reduce((n, x) => n + x[2], 0), par: line.reduce((n, x) => n + x[1], 0), finish: num(v.finish, 0, 9e15), pace: num(v.pace, -120, 240), done: !!v.done, left: !!v.left, at: now(), watch: same ? a.live.watch || [] : [], cheers: same ? a.live.cheers || [] : [] };
        if (l.done && !(same && a.live.done)) for (const id of l.watch) await note(id, { kind: 'finished', from: face(u), text: `${l.strokes} at ${l.name}`, post: l.id });
        a.live = l; await put(`act:${u.id}`, a); return { ok: true };
      }
    }
    if (p === '/api/act/watch' && m === 'POST') {
      const o = await get(`u:${String(body.owner || '')}`); if (!o || !u.friends.includes(o.id) || blockedPair(u, o)) stop(404, 'That round is not there any more.'); const a = await actOf(o.id); if (!a.live) stop(404, 'That round is over.');
      if (body.cheer) { if (!(a.live.cheers || []).some(c => c.by === u.id && c.hole === (num(body.hole, 0, 18) || 0))) a.live.cheers = [...(a.live.cheers || []), { by: u.id, name: u.name || 'A friend', hole: num(body.hole, 0, 18) || 0, at: now() }].slice(-60); }
      else a.live.watch = body.on ? [...new Set([...(a.live.watch || []), u.id])] : (a.live.watch || []).filter(x => x !== u.id);
      await put(`act:${o.id}`, a); return { watching: a.live.watch.includes(u.id) };
    }
    if (p === '/api/act/nice' && m === 'POST') { const { o, a, p: x } = await postFor(u, String(body.owner || ''), String(body.id || '')); x.nice = (x.nice || []).includes(u.id) ? x.nice.filter(i => i !== u.id) : [...(x.nice || []), u.id].slice(-500); await put(`act:${o.id}`, a); return { niceCount: x.nice.length, iNice: x.nice.includes(u.id) }; }
    if (p === '/api/act/comment' && m === 'POST') {
      const text = cleanText(body.text, 280); if (!text) stop(400, 'Write something first.'); daily(u, 'saidToday', DAY_COMMENTS, 'That is a lot of comments for one day. Try again tomorrow.'); await save();
      const { o, a, p: x } = await postFor(u, String(body.owner || ''), String(body.id || '')), c = { id: rand(6), by: u.id, name: u.name || 'A friend', text, at: now(), ...(rude(text) ? { held: true, filter: true } : {}) };
      x.comments = [...(x.comments || []), c].slice(-200); await put(`act:${o.id}`, a);
      if (c.held) { const reports = (await get('reports')) || []; reports.unshift({ id: rand(6), at: now(), by: { id: 'filter', name: 'Word filter' }, owner: o.id, post: x.id, cid: c.id, text, writer: face(u), why: 'Word filter', open: true }); await put('reports', reports.slice(0, 1000)); }
      if (o.id !== u.id && !c.held) await note(o.id, { kind: 'comment', from: face(u), text: text.slice(0, 80), post: x.id });
      return { comment: { ...c, mine: true, filter: undefined } };
    }
    if (p === '/api/act/uncomment' && m === 'POST') { const { o, a, p: x } = await postFor(u, String(body.owner || ''), String(body.id || '')), c = (x.comments || []).find(y => y.id === String(body.cid || '')); if (!c || (c.by !== u.id && o.id !== u.id)) stop(404, 'That comment is gone.'); c.gone = true; c.text = ''; await put(`act:${o.id}`, a); return { ok: true }; }
    if (p === '/api/act/hide' && m === 'POST') { const a = await actOf(u.id), x = a.posts.find(y => y.id === String(body.id || '')); if (!x) stop(404, 'That round is not there.'); x.hidden = body.hidden !== false; await put(`act:${u.id}`, a); return { hidden: x.hidden }; }
    if (p === '/api/act/report' && m === 'POST') {
      daily(u, 'reportsToday', DAY_REPORTS, 'Thanks. We have plenty from you today and will look at them.'); await save();
      const { o, a, p: x } = await postFor(u, String(body.owner || ''), String(body.id || '')), cid = body.cid ? String(body.cid) : null, c = cid ? (x.comments || []).find(y => y.id === cid && !y.gone) : null; if (cid && !c) stop(404, 'That comment is gone.');
      const why = cleanText(body.why, 120) || 'Not given', writer = c ? face((await get(`u:${c.by}`)) || { id: c.by, name: c.name }) : face(o), r = { id: rand(6), at: now(), by: face(u), owner: o.id, post: x.id, cid, text: c ? c.text : `${x.name}: ${x.strokes} (${o.name || 'golfer'})`, writer, why, open: true };
      if (c) { c.held = true; await put(`act:${o.id}`, a); } // hidden from everyone but its writer until we have looked
      const reports = (await get('reports')) || []; reports.unshift(r); await put('reports', reports.slice(0, 1000));
      try { await mail?.({ kind: 'report', name: u.name || 'A golfer', note: `${c ? 'Comment' : 'Round'} by ${writer.name}: "${r.text}"\nReason: ${why}\nReview it on the review page: /review.html`, at: new Date(now()).toISOString() }); } catch { /* the review page still has it */ }
      return { ok: true };
    }
    if (p === '/api/act/block' && m === 'POST') { const id = String(body.id || ''); if (!id || id === u.id) stop(400, 'Who?'); await unlink(u, id); u.blocked = [...new Set([...(u.blocked || []), id])].slice(-500); await save(); return { ok: true }; }
    if (p === '/api/act/unblock' && m === 'POST') { u.blocked = (u.blocked || []).filter(x => x !== String(body.id || '')); await save(); return { ok: true }; }
    if (p === '/api/act/seen' && m === 'POST') { u.notes = (u.notes || []).map(n => ({ ...n, seen: true })); await save(); return { ok: true }; }
    if (p === '/api/act/week' && m === 'GET') {
      const tz = num(+q.get('tz'), -900, 900) ?? 0, w = weekOf(now(), tz), people = await circle(u), rows = [];
      for (const o of people) { const a = await actOf(o.id), mineWeek = a.posts.filter(x => !x.hidden && x.when >= w.start && x.when < w.end); if (!mineWeek.length) continue;
        const scored = mineWeek.map(x => ({ x, pl: playedLike(x, x.hi) })).filter(y => y.pl).sort((y, z) => y.pl.value - z.pl.value), best = scored[0];
        rows.push({ who: face(o), me: o.id === u.id, rounds: mineWeek.length, holes: mineWeek.reduce((n, x) => n + x.holes, 0), birdies: mineWeek.reduce((n, x) => n + (x.spread?.birdie || 0), 0), best: best ? { id: best.x.id, strokes: best.x.strokes, holes: best.x.holes, name: best.x.name, played: best.pl, tough: toughness(best.x.rate || best.x.est) } : null, hi: o.share?.hc !== false ? o.summary?.hi ?? null : null }); }
      rows.sort((x, y) => (x.best ? x.best.played.value : 999) - (y.best ? y.best.played.value : 999));
      const others = rows.filter(r => r.best), improved = others.filter(r => Number.isFinite(r.hi)).map(r => ({ r, by: Math.round(72 + r.hi - r.best.played.value) })).filter(x => x.by > 0).sort((x, y) => y.by - x.by)[0];
      const most = k => [...rows].sort((x, y) => y[k] - x[k])[0], me = rows.find(r => r.me), my = (await actOf(u.id)).posts.filter(x => !x.hidden && x.when >= w.start && x.when < w.end), full = my.filter(x => x.holes === 18);
      return { from: w.start, to: w.end, board: rows, friends: (u.friends || []).length,
        you: { rounds: my.length, holes: my.reduce((n, x) => n + x.holes, 0), best: full.length ? Math.min(...full.map(x => x.strokes)) : null, average: full.length ? Math.round(full.reduce((n, x) => n + x.strokes, 0) / full.length) : null, birdies: my.reduce((n, x) => n + (x.spread?.birdie || 0), 0) },
        awards: [improved && { kind: 'improved', who: improved.r.who, by: improved.by }, most('holes')?.holes && rows.length > 1 && { kind: 'holes', who: most('holes').who, n: most('holes').holes }, most('birdies')?.birdies && rows.length > 1 && { kind: 'birdies', who: most('birdies').who, n: most('birdies').birdies }].filter(Boolean), mine: !!me };
    }
    if (p === '/api/act/news' && m === 'GET') {
      const list = await newsList(), out = [];
      for (const n of list) { if (n.kind !== 'challenge') { out.push(n); continue; } const c = (await get(`chal:${n.id}`)) || { in: {} }, joined = !!c.in[u.id], since = Math.max(n.from || 0, c.in[u.id] || 0), a = joined ? await actOf(u.id) : null, holes = a ? a.posts.filter(x => x.when >= since && x.when < n.ends).reduce((k, x) => k + x.holes, 0) : 0, friendsIn = (u.friends || []).filter(id => c.in[id]); out.push({ ...n, joined, done: Math.min(holes, n.holes), friendsIn: friendsIn.length, open: now() < n.ends }); }
      return { news: out.sort((x, y) => y.at - x.at) };
    }
    if (p === '/api/act/join' && m === 'POST') { const n = (await newsList()).find(x => x.id === String(body.id || '') && x.kind === 'challenge'); if (!n || now() > n.ends) stop(404, 'That challenge is over.'); const c = (await get(`chal:${n.id}`)) || { in: {} }; if (body.out) delete c.in[u.id]; else c.in[u.id] ||= now(); await put(`chal:${n.id}`, c); return { joined: !!c.in[u.id] }; }
    stop(404, 'Not found.');
  }

  return {
    paths: GOLFER_PATHS,
    async handle(req, ip = 'x') {
      const from = req.headers.get('origin'), host = new URL(req.url).host, cors = from && origins.includes(from) ? { 'Access-Control-Allow-Origin': from, Vary: 'Origin' } : {}, headers = { 'Cache-Control': 'no-store', ...cors };
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE', 'Access-Control-Max-Age': '86400' } });
      if (from && !cors['Access-Control-Allow-Origin'] && new URL(from).host !== (req.headers.get('x-forwarded-host') || host)) return Response.json({ error: 'That came from another website.' }, { status: 403, headers });
      if (+(req.headers.get('content-length') || 0) > 1_500_000) return Response.json({ error: 'That is too much at once.' }, { status: 413, headers });
      try { return Response.json(await route(req, ip), { headers }); } catch (e) { const status = e.status || 500; if (status === 500) console.error(e); return Response.json({ error: status === 500 ? 'Something went wrong on our side. Try again.' : e.message }, { status, headers }); }
    },
  };
}
