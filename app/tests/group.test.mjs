import test from 'node:test';
import assert from 'node:assert/strict';
import { createGolfers } from '../backend/golfers.mjs';

function memory() { const m = new Map(); return { get: async k => (m.has(k) ? structuredClone(m.get(k)) : null), put: async (k, v) => void m.set(k, structuredClone(v)), del: async k => void m.delete(k) }; }
function world(t0 = Date.UTC(2026, 11, 26, 18)) {
  let clock = t0; const g = createGolfers({ store: memory(), dev: true, now: () => clock });
  const call = async (path, body) => { const r = await g.handle(new Request(`http://x${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })); const j = await r.json(); return r.ok ? j : { status: r.status, ...j }; };
  return { call, tick: ms => (clock += ms) };
}

test('a group round at any course: start it, a friend joins with their own tees, scores show for both, no account needed', async () => {
  const w = world(), a = await w.call('/api/group/new', { course: 'w1568094616', name: 'Pine Ridge Golf Club', holes: 18, start: 1, me: { name: 'Mateusz', tee: 'Blue', hi: 9.1 } });
  assert.match(a.group.code, /^[A-Z2-9]{6}$/); assert.equal(a.group.members.length, 1); assert.equal(a.group.members[0].owner, true); assert.ok(a.key && a.m);
  const peek = await w.call('/api/group/peek', { code: a.group.code.toLowerCase() }); assert.equal(peek.group.name, 'Pine Ridge Golf Club'); assert.equal(peek.group.cards, undefined, 'a peek shows no scores');
  const b = await w.call('/api/group/join', { code: a.group.code, me: { name: 'Jake', tee: 'White', hi: 14.2 } }); assert.equal(b.group.members.length, 2); assert.equal(b.group.members[1].tee, 'White'); assert.equal(b.group.members[1].owner, false);
  await w.call('/api/group/score', { id: a.group.id, m: a.m, key: a.key, scores: { 1: 4, 2: 5, 3: 99, x: 3 } });
  const seen = await w.call('/api/group/get', { id: b.group.id, m: b.m, key: b.key }); assert.deepEqual(seen.group.cards[a.m], { 1: 4, 2: 5 }, 'only real scores are kept');
  assert.equal(JSON.stringify(seen).includes(a.key), false, 'keys never go back out');
  assert.equal((await w.call('/api/group/score', { id: a.group.id, m: a.m, key: 'wrong', scores: { 1: 3 } })).status, 403);
  await w.call('/api/group/leave', { id: b.group.id, m: b.m, key: b.key }); assert.equal((await w.call('/api/group/get', { id: a.group.id, m: a.m, key: a.key })).group.members.length, 1);
  w.tick(15 * 3600e3); assert.equal((await w.call('/api/group/join', { code: a.group.code, me: { name: 'Late' } })).status, 404, 'codes run out the same day');
});

test('a group holds eight phones at most', async () => {
  const w = world(), a = await w.call('/api/group/new', { course: 'w1', name: 'X', me: { name: 'A' } });
  for (let i = 0; i < 7; i++) assert.ok((await w.call('/api/group/join', { code: a.group.code, me: { name: `P${i}` } })).m);
  assert.equal((await w.call('/api/group/join', { code: a.group.code, me: { name: 'Nine' } })).status, 409);
});
