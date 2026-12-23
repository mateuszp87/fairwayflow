import test from 'node:test';
import assert from 'node:assert/strict';
import { staffAuth } from '../backend/staff-auth.mjs';
import { createBackend } from '../backend/backend.mjs';
function fixture() {
  const member = { user_id: '11111111-1111-4111-8111-111111111111', email: 'cook@example.com', course_id: 'pine-ridge', role: 'kitchen', active: true };
  const calls = [];
  const fetcher = async (url, init) => { calls.push({ url: String(url), ...init }); const p = new URL(url).pathname;
    if (p.endsWith('/verify')) return Response.json(JSON.parse(init.body).token === '123456' ? { user: { id: member.user_id } } : {}, { status: JSON.parse(init.body).token === '123456' ? 200 : 401 });
    if (p.endsWith('/otp')) return Response.json({});
    if (p.endsWith('/course_staff')) { if (init.method === 'PATCH') Object.assign(member, JSON.parse(init.body)); const u = new URL(url); return Response.json(u.searchParams.get('email') && u.searchParams.get('email') !== 'eq.' + member.email ? [] : [member]); }
    return Response.json({}, { status: 500 });
  };
  return { member, calls, fetcher, auth: staffAuth({ url: 'https://auth.example', key: 'server-only', fetcher }) };
}
test('email requests hide membership and never create public accounts', async () => {
  const f = fixture(); assert.deepEqual(await f.auth.request('stranger@example.com'), await f.auth.request('COOK@example.com'));
  assert.equal(f.calls.filter(c => c.url.endsWith('/otp')).length, 1); assert.equal(JSON.parse(f.calls.at(-1).body).create_user, false);
});
test('codes are verified by provider and revoked members cannot authenticate', async () => {
  const f = fixture(); await assert.rejects(f.auth.verify(f.member.email, '000000'), e => e.status === 401); assert.equal((await f.auth.verify(f.member.email, '123456')).role, 'kitchen');
  f.member.active = false; await assert.rejects(f.auth.verify(f.member.email, '123456'), e => e.status === 403);
});
test('managers cannot revoke themselves or staff belonging to another course', async () => {
  const f = fixture(); await assert.rejects(f.auth.revoke('other-course', f.member.user_id, 'manager'), e => e.status === 404); await assert.rejects(f.auth.revoke('pine-ridge', f.member.user_id, f.member.user_id), e => e.status === 400);
  await f.auth.revoke('pine-ridge', f.member.user_id, 'manager'); assert.equal(await f.auth.member(f.member.user_id), null);
});
test('email cookie resolves role on the server, denies team management and stops working after removal', async () => {
  const f = fixture(), back = createBackend({ store: {}, secret: 'test-secret', staffAuthUrl: 'https://auth.example', staffAuthKey: 'server-key', staffAuthFetch: f.fetcher, log: () => {} });
  const post = (path, body, cookie = '') => back.handle(new Request('https://app.example/api/staff/' + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) }));
  try { const r = await post('verify', { email: f.member.email, code: '123456' }); assert.equal(r.status, 200); assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/); const cookie = r.headers.get('set-cookie').split(';')[0];
    const me = () => back.handle(new Request('https://app.example/api/staff/me', { headers: { cookie } })).then(r => r.json());
    assert.equal((await me()).role, 'kitchen'); assert.equal((await post('team', { email: 'other@example.com', role: 'manager' }, cookie)).status, 403); f.member.active = false; assert.equal((await me()).staff, false);
  } finally { await back.close(); }
});
