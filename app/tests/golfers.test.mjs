import test from 'node:test';
import assert from 'node:assert/strict';
import { createGolfers, checkToken, cleanSummary, cleanCode } from '../backend/golfers.mjs';

// A pretend Google: its own key pair, signing tokens the way Google does.
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' }, keyFor = async (url, kid) => (kid === 'k1' ? jwk : null);
const b64 = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
async function token(body, head = { alg: 'RS256', kid: 'k1' }) { const top = `${b64(head)}.${b64(body)}`, sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(top)); return `${top}.${Buffer.from(sig).toString('base64url')}`; }
const now = Date.now(), good = (sub, extra = {}) => token({ iss: 'https://accounts.google.com', aud: 'web-id', sub, given_name: 'Sam', iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 3600, ...extra });

function memory() { const m = new Map(); return { m, get: async k => (m.has(k) ? structuredClone(m.get(k)) : null), put: async (k, v) => void m.set(k, structuredClone(v)), del: async k => void m.delete(k) }; }
function app() {
  const store = memory(), g = createGolfers({ store, google: 'web-id', keyFor });
  const call = async (method, path, body, session) => { const r = await g.handle(new Request(`http://x${path}`, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: `Bearer ${session}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })); return { status: r.status, ...(await r.json()) }; };
  return { store, call, signIn: async sub => (await call('POST', '/api/auth/google', { token: await good(sub) })).session };
}

test('a Google sign-in is only accepted when it is really from Google, for us, and fresh', async () => {
  const ok = { provider: 'google', audiences: ['web-id'], keyFor, now };
  assert.equal((await checkToken(await good('a1'), ok)).sub, 'a1');
  assert.equal(await checkToken(await good('a1', { aud: 'someone-else' }), ok), null, 'made for another app');
  assert.equal(await checkToken(await good('a1', { iss: 'https://evil.example' }), ok), null, 'not from Google');
  assert.equal(await checkToken(await good('a1', { exp: Math.floor(now / 1000) - 600 }), ok), null, 'ran out');
  const t = await good('a1'), [h, b, s] = t.split('.'), changed = `${h}.${b64({ ...JSON.parse(Buffer.from(b, 'base64url')), sub: 'someone' })}.${s}`;
  assert.equal(await checkToken(changed, ok), null, 'changed after signing');
  assert.equal(await checkToken(await good('a1').then(x => x.replace(/^[^.]+/, b64({ alg: 'none', kid: 'k1' }))), ok), null, 'unsigned');
  assert.equal(await checkToken('nonsense', ok), null);
});

test('signing in twice is the same account, and no email is kept', async () => {
  const { call, signIn, store } = app(), s1 = await signIn('g-1'), s2 = await signIn('g-1');
  const a = await call('GET', '/api/me', null, s1), b = await call('GET', '/api/me', null, s2);
  assert.equal(a.id, b.id); assert.equal(a.name, 'Sam'); assert.match(a.code, /^[A-HJ-NP-Z2-9]{8}$/);
  assert.ok(![...store.m.keys()].some(k => k.includes('g-1')), 'the Google id is stored scrambled');
  assert.equal((await call('GET', '/api/me')).status, 401);
  assert.equal((await call('GET', '/api/me', null, 'f'.repeat(64))).status, 401);
});

test('rounds back up and come back on another phone', async () => {
  const { call, signIn } = app(), s = await signIn('g-1');
  const r = [{ id: 'r1', strokes: 84, line: [[1, 4, 5]] }, { id: 'r2', strokes: 80 }];
  assert.equal((await call('PUT', '/api/me/rounds', { rounds: r, summary: { hi: 12.3, last: { name: 'Pine Ridge', when: now, strokes: 80, par: 72, holes: 18 } } }, s)).count, 2);
  assert.deepEqual((await call('GET', '/api/me/rounds', null, await signIn('g-1'))).rounds, r);
  assert.equal((await call('PUT', '/api/me/rounds', { rounds: 'x' }, s)).status, 400);
});

test('friends: a code asks, they say yes, each sees only what the other shares', async () => {
  const { call, signIn } = app(), a = await signIn('a'), b = await signIn('b'), me = s => call('GET', '/api/me', null, s);
  await call('PUT', '/api/me', { name: 'Alex' }, a); await call('PUT', '/api/me', { name: 'Bo' }, b);
  await call('PUT', '/api/me/rounds', { rounds: [{ id: 'x' }], summary: { hi: 9.4, last: { name: 'Pine Ridge', when: now, strokes: 78, par: 72, holes: 18 }, scores: [{ when: now, strokes: 78 }] } }, b);
  const bCode = (await me(b)).code;
  assert.equal((await call('POST', '/api/friends/add', { code: bCode.toLowerCase().replace(/(....)/, '$1-') }, a)).status, 200, 'typed lower case with a dash');
  assert.equal((await call('GET', '/api/friends', null, a)).outgoing[0].name, 'Bo');
  const waiting = await call('GET', '/api/friends', null, b); assert.equal(waiting.incoming[0].name, 'Alex'); assert.equal(waiting.friends.length, 0);
  await call('POST', '/api/friends/answer', { id: waiting.incoming[0].id, yes: true }, b);
  let seen = (await call('GET', '/api/friends', null, a)).friends[0]; assert.equal(seen.name, 'Bo'); assert.equal(seen.hi, 9.4); assert.equal(seen.last.strokes, 78);
  await call('PUT', '/api/me', { share: { hc: false, rounds: false } }, b);
  seen = (await call('GET', '/api/friends', null, a)).friends[0]; assert.equal(seen.hi, null); assert.equal(seen.last, null); assert.deepEqual(seen.scores, []);
  assert.equal((await call('POST', '/api/friends/add', { code: (await me(a)).code }, a)).status, 400, 'own code');
  assert.equal((await call('POST', '/api/friends/add', { code: 'ZZZZZZZZ' }, a)).status, 404);
  await call('POST', '/api/friends/remove', { id: seen.id }, a);
  assert.equal((await call('GET', '/api/friends', null, b)).friends.length, 0, 'removed on both sides');
});

test('a new code stops the old one working; deleting an account deletes everything', async () => {
  const { call, signIn, store } = app(), a = await signIn('a'), b = await signIn('b'), old = (await call('GET', '/api/me', null, b)).code;
  const fresh = (await call('POST', '/api/me/code', null, b)).code; assert.notEqual(fresh, old);
  assert.equal((await call('POST', '/api/friends/add', { code: old }, a)).status, 404);
  await call('POST', '/api/friends/add', { code: fresh }, a); const id = (await call('GET', '/api/friends', null, b)).incoming[0].id; await call('POST', '/api/friends/answer', { id, yes: true }, b);
  await call('PUT', '/api/me/rounds', { rounds: [{ id: 'r' }] }, b);
  assert.equal((await call('DELETE', '/api/me', null, b)).deleted, true);
  assert.equal((await call('GET', '/api/me', null, b)).status, 401);
  assert.equal((await call('GET', '/api/friends', null, a)).friends.length, 0);
  assert.deepEqual([...store.m.keys()].filter(k => !k.startsWith('s:')).length, 3, 'only the other golfer is left: account, code, sign-in');
});

test('the summary a friend sees is cleaned, and codes are read kindly', () => {
  const s = cleanSummary({ hi: 'x', last: { name: 'A\u0000B'.repeat(50), strokes: 81, when: 1, par: 72, holes: 18 }, scores: [{ when: 1, strokes: 999 }, { when: 2, strokes: 80 }] });
  assert.equal(s.hi, null); assert.equal(s.last.name.length, 80); assert.deepEqual(s.scores, [{ when: 2, strokes: 80 }]);
  assert.equal(cleanCode(' abcd-efgh '), 'ABCDEFGH');
});

test('another website cannot use the account', async () => {
  const g = createGolfers({ store: memory(), google: 'web-id', keyFor });
  assert.equal((await g.handle(new Request('http://x/api/auth/config', { headers: { origin: 'https://evil.example' } }))).status, 403);
  const ok = await g.handle(new Request('http://x/api/auth/config', { headers: { origin: 'capacitor://localhost' } }));
  assert.equal(ok.headers.get('access-control-allow-origin'), 'capacitor://localhost'); assert.deepEqual(await ok.json(), { google: 'web-id', apple: null, email: false, dev: false });
});

test('invites reach friends only, and a round scored for a friend lands in their history', async () => {
  const { call, signIn } = app(), a = await signIn('a'), b = await signIn('b'), c = await signIn('c'), me = s => call('GET', '/api/me', null, s);
  await call('PUT', '/api/me', { name: 'Alex' }, a);
  await call('POST', '/api/friends/add', { code: (await me(b)).code }, a); const id = (await call('GET', '/api/friends', null, b)).incoming[0].id; await call('POST', '/api/friends/answer', { id, yes: true }, b);
  const bId = (await me(b)).id, cId = (await me(c)).id;
  const sent = await call('POST', '/api/friends/invite', { ids: [bId, cId], name: 'Pine Ridge Golf Club', link: 'https://playfairwayflow.com/play/?c=pine-ridge&j=ABCDEF' }, a);
  assert.equal(sent.sent, 1, 'only the friend');
  const got = (await call('GET', '/api/friends', null, b)).invites; assert.equal(got.length, 1); assert.equal(got[0].from.name, 'Alex'); assert.match(got[0].link, /j=ABCDEF/);
  assert.equal((await call('GET', '/api/friends', null, c)).invites.length, 0);
  assert.equal((await call('POST', '/api/friends/invite', { ids: [bId], name: 'X', link: 'javascript:alert(1)' }, a)).status, 400, 'no odd links');
  await call('POST', '/api/friends/invite/clear', { from: (await me(a)).id }, b); assert.equal((await call('GET', '/api/friends', null, b)).invites.length, 0);
  assert.equal((await call('POST', '/api/friends/round', { to: cId, round: { id: 'r1' } }, a)).status, 404, 'not a friend');
  await call('POST', '/api/friends/round', { to: bId, round: { id: 'r1', strokes: 80, course: 'pine-ridge' } }, a);
  const inbox = (await call('GET', '/api/me/rounds', null, b)).inbox; assert.equal(inbox.length, 1); assert.equal(inbox[0].round.by, 'Alex'); assert.equal(inbox[0].round.strokes, 80);
  await call('PUT', '/api/me/rounds', { rounds: [inbox[0].round], took: [inbox[0].round.id] }, b);
  assert.equal((await call('GET', '/api/me/rounds', null, b)).inbox.length, 0, 'taken once it is backed up');
});

// ---------- Sign in with an emailed code ----------
function emailApp({ fail = null } = {}) {
  const store = memory(), sent = [];
  let t = Date.now();
  const g = createGolfers({ store, sendCode: async (to, code) => { if (fail) { const e = new Error('no'); e.off = fail === 'off'; throw e; } sent.push({ to, code }); }, now: () => t });
  const call = async (path, body) => { const r = await g.handle(new Request(`http://x${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '1.2.3.4' }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
  return { store, sent, call, later: ms => { t += ms; } };
}

test('an emailed code signs a golfer in, and the same email comes back to the same account', async () => {
  const a = emailApp();
  assert.equal((await a.call('/api/auth/email', { email: ' Sam@Example.com ' })).status, 200);
  assert.equal(a.sent.length, 1); assert.equal(a.sent[0].to, 'sam@example.com'); assert.match(a.sent[0].code, /^\d{6}$/);
  const first = await a.call('/api/auth/code', { email: 'sam@example.com', code: a.sent[0].code, name: 'Sam' });
  assert.equal(first.status, 200); assert.ok(first.body.session); assert.equal(first.body.me.name, 'Sam');
  assert.equal((await a.call('/api/auth/code', { email: 'sam@example.com', code: a.sent[0].code })).status, 400, 'a code works once');
  a.later(60e3); await a.call('/api/auth/email', { email: 'SAM@example.com' });
  const again = await a.call('/api/auth/code', { email: 'sam@example.com', code: a.sent[1].code });
  assert.equal(again.body.me.id, first.body.me.id, 'same account');
  assert.ok(![...a.store.m.keys(), ...[...a.store.m.values()].map(v => JSON.stringify(v))].some(x => String(x).includes('sam@example.com')), 'the address itself is never kept');
});

test('wrong, late and too many codes are turned away', async () => {
  const a = emailApp();
  assert.equal((await a.call('/api/auth/email', { email: 'not an email' })).status, 400);
  await a.call('/api/auth/email', { email: 'lee@example.com' }); const right = a.sent[0].code, wrong = right === '000000' ? '111111' : '000000';
  for (let i = 0; i < 4; i++) assert.equal((await a.call('/api/auth/code', { email: 'lee@example.com', code: wrong })).status, 400);
  assert.equal((await a.call('/api/auth/code', { email: 'lee@example.com', code: wrong })).status, 429, 'fifth wrong try ends the code');
  assert.equal((await a.call('/api/auth/code', { email: 'lee@example.com', code: right })).status, 400, 'even the right code is done now');
  a.later(60e3); await a.call('/api/auth/email', { email: 'lee@example.com' }); a.later(11 * 60e3);
  assert.equal((await a.call('/api/auth/code', { email: 'lee@example.com', code: a.sent[1].code })).status, 400, 'codes run out after 10 minutes');
});

test('codes cannot be asked for again and again', async () => {
  const a = emailApp();
  assert.equal((await a.call('/api/auth/email', { email: 'kim@example.com' })).status, 200);
  assert.equal((await a.call('/api/auth/email', { email: 'kim@example.com' })).status, 429, 'not twice in 30 seconds');
  for (let i = 0; i < 4; i++) { a.later(31e3); assert.equal((await a.call('/api/auth/email', { email: 'kim@example.com' })).status, 200); }
  a.later(31e3); assert.equal((await a.call('/api/auth/email', { email: 'kim@example.com' })).status, 429, 'five an hour');
  a.later(3600e3); assert.equal((await a.call('/api/auth/email', { email: 'kim@example.com' })).status, 200);
});

test('when email cannot go out yet, golfers are told plainly', async () => {
  assert.equal((await emailApp({ fail: 'off' }).call('/api/auth/email', { email: 'jo@example.com' })).status, 503);
  assert.equal((await emailApp({ fail: 'bounce' }).call('/api/auth/email', { email: 'jo@example.com' })).status, 502);
  const g = createGolfers({ store: memory() });
  assert.equal((await g.handle(new Request('http://x/api/auth/email', { method: 'POST', body: '{"email":"a@b.co"}' }))).status, 404, 'off unless set up');
  assert.equal((await (await g.handle(new Request('http://x/api/auth/config'))).json()).email, false);
});
