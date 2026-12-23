// Golfer accounts, and only if a golfer wants one. Signing in with Apple or Google backs up their rounds and lets them add friends.
// What we keep: a random id, a scrambled copy of the id Apple or Google gives us (never an email), the name the golfer picks,
// their rounds, a short summary their friends can see (each part can be turned off), and who their friends are.
// Deleting the account deletes all of it, and takes the golfer off every friend's list.
//
// store: get(key), put(key, value), del(key). One copy of this runs at a time (one Durable Object, or the one Node server).

const enc = new TextEncoder(), b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
export const hash = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(String(s))));
const rand = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => ALPHA[b % ALPHA.length]).join('');
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const DAY = 864e5, SESSION_DAYS = 180, MAX_FRIENDS = 500, MAX_WAITING = 50, ADDS_A_DAY = 30;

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

export const GOLFER_PATHS = /^\/api\/(auth\/[a-z]+|me|me\/(code|rounds)|friends|friends\/(add|answer|remove|invite|round)|friends\/invite\/clear)$/;
export function createGolfers({ store, google = '', apple = '', dev = false, origins = ['capacitor://localhost', 'https://localhost'], keyFor = keyring(), now = () => Date.now() }) {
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
  const mine = u => ({ id: u.id, name: u.name, user: u.user, code: u.code, share: u.share, backedUp: u.backedUp || null });
  const face = u => ({ id: u.id, name: u.name || 'A golfer', user: u.user || '' });
  const seen = u => ({ ...face(u), hi: u.share?.hc ? u.summary?.hi ?? null : null, last: u.share?.rounds ? u.summary?.last || null : null, scores: u.share?.rounds ? u.summary?.scores || [] : [], rounds: u.share?.rounds ? u.summary?.rounds || 0 : null });
  const drop = (list, id) => (list || []).filter(x => x !== id);
  async function unlink(a, b) { const other = await get(`u:${b}`); a.friends = drop(a.friends, b); a.in = drop(a.in, b); a.out = drop(a.out, b); if (other) { other.friends = drop(other.friends, a.id); other.in = drop(other.in, a.id); other.out = drop(other.out, a.id); await put(`u:${b}`, other); } }
  async function remove(u) {
    for (const id of new Set([...(u.friends || []), ...(u.in || []), ...(u.out || [])])) await unlink(u, id);
    for (const s of u.sess || []) await del(`s:${s.h}`);
    await del(`code:${u.code}`); await del(u.who); await del(`r:${u.id}`); await del(`u:${u.id}`);
  }

  // ---------- Requests ----------
  async function route(req, ip) {
    const p = new URL(req.url).pathname, m = req.method, text = m === 'GET' || m === 'DELETE' ? '' : await req.text(), raw = text ? (() => { try { return JSON.parse(text); } catch { return stop(400, 'That was not readable.'); } })() : {}, body = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    if (p === '/api/auth/config' && m === 'GET') return { google: aud.google[0] || null, apple: aud.apple[0] || null, dev: !!dev };
    if (p === '/api/auth/google' || p === '/api/auth/apple') {
      if (m !== 'POST') stop(405, 'Not allowed.'); slow(ip); const provider = p.slice(10); if (!aud[provider].length) stop(404, 'That sign-in is not set up.');
      const got = await checkToken(body.token, { provider, audiences: aud[provider], keyFor, now: now() }); if (!got) stop(401, 'That sign-in did not work. Try again.');
      return signIn(provider, got.sub, body.name || got.name);
    }
    if (p === '/api/auth/dev' && m === 'POST' && dev) { slow(ip); return signIn('dev', str(body.who, 40) || rand(4), body.name); } // test accounts, never switched on for real golfers
    if (p === '/api/auth/out' && m === 'POST') { const { u, h } = await whoIs(req); await del(`s:${h}`); u.sess = (u.sess || []).filter(s => s.h !== h); await put(`u:${u.id}`, u); return { ok: true }; }

    const { u } = await whoIs(req), save = () => put(`u:${u.id}`, u);
    if (p === '/api/me') {
      if (m === 'GET') return mine(u);
      if (m === 'DELETE') { await remove(u); return { ok: true, deleted: true }; }
      if (m === 'PUT') { if ('name' in body) u.name = nameOk(body.name); if ('user' in body) u.user = userOk(body.user); if (body.share) u.share = { hc: body.share.hc !== false, rounds: body.share.rounds !== false }; await save(); return mine(u); }
    }
    if (p === '/api/me/code' && m === 'POST') { await del(`code:${u.code}`); u.code = await freshCode(u.id); await save(); return mine(u); }
    if (p === '/api/me/rounds') {
      if (m === 'GET') return { rounds: (await get(`r:${u.id}`))?.rounds || [], inbox: u.inbox || [] }; // inbox: rounds a friend scored for you
      if (m === 'PUT') {
        const rounds = Array.isArray(body.rounds) ? body.rounds.filter(r => r && typeof r === 'object' && typeof r.id === 'string' && r.id.length <= 80).slice(0, 2000) : stop(400, 'Which rounds?');
        if (JSON.stringify(rounds).length > 1_200_000) stop(413, 'That is too much at once.');
        await put(`r:${u.id}`, { rounds, at: now() }); u.summary = cleanSummary(body.summary); u.backedUp = now(); if (Array.isArray(body.took) && u.inbox?.length) u.inbox = u.inbox.filter(x => !body.took.includes(x.round.id)); await save(); return { ok: true, backedUp: u.backedUp, count: rounds.length };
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
