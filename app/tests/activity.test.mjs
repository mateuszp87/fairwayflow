import test from 'node:test';
import assert from 'node:assert/strict';
import { createGolfers } from '../backend/golfers.mjs';

const PAR = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5], lineOf = sc => sc.map((s, i) => [i + 1, PAR[i], s]);
function memory() { const m = new Map(); return { m, get: async k => (m.has(k) ? structuredClone(m.get(k)) : null), put: async (k, v) => void m.set(k, structuredClone(v)), del: async k => void m.delete(k) }; }
function world(t0 = Date.UTC(2026, 11, 24, 20)) {
  let clock = t0; const mails = [], g = createGolfers({ store: memory(), dev: true, adminCode: 'review-code-123', mail: async x => void mails.push(x), now: () => clock });
  const call = async (method, path, body, session, extra = {}) => { const r = await g.handle(new Request(`http://x${path}`, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: `Bearer ${session}` } : {}), ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) })); return { status: r.status, ...(await r.json()) }; };
  const join = async name => { const s = (await call('POST', '/api/auth/dev', { who: name, name })).session, me = await call('GET', '/api/me', null, s); return { s, id: me.id, code: me.code, name }; };
  const friends = async (a, b) => { await call('POST', '/api/friends/add', { code: b.code }, a.s); await call('POST', '/api/friends/answer', { id: a.id, yes: true }, b.s); };
  const round = (id, sc, extra = {}) => ({ id, when: clock - 3600e3, course: 'w1', name: 'Laurelwood Golf Course', tee: 'Blue', type: 'casual', holes: sc.length, strokes: sc.reduce((a, b) => a + b, 0), line: lineOf(sc), putts: 30, puttHoles: sc.length, rate: { cr: 70.1, slope: 124, par: 72 }, spread: { birdie: 1, par: 6, bogey: 11, double: 0 }, ...extra });
  const backUp = (who, rounds) => call('PUT', '/api/me/rounds', { rounds, summary: { hi: 12.1, rounds: rounds.length } }, who.s);
  return { call, join, friends, round, backUp, mails, tick: ms => (clock += ms), at: () => clock };
}
const SC = [5, 5, 4, 6, 5, 5, 3, 5, 6, 4, 5, 4, 6, 5, 5, 4, 5, 6];

test('friends see each other\'s rounds; strangers and blocked golfers do not', async () => {
  const w = world(), sam = await w.join('Sam'), ana = await w.join('Ana'), zed = await w.join('Zed'); await w.friends(sam, ana);
  await w.backUp(sam, [w.round('s1', SC)]);
  const feed = await w.call('GET', '/api/act/feed', null, ana.s); assert.equal(feed.posts.length, 1); const p = feed.posts[0];
  assert.equal(p.who.name, 'Sam'); assert.equal(p.strokes, 88); assert.equal(p.mine, false); assert.ok(p.played.value > 70 && p.played.value < 100);
  assert.equal((await w.call('GET', '/api/act/feed', null, zed.s)).posts.length, 0, 'not a friend');
  assert.equal((await w.call('GET', `/api/act/post?owner=${sam.id}&id=s1`, null, zed.s)).status, 404);
  await w.call('PUT', '/api/me', { share: { rounds: false } }, sam.s); assert.equal((await w.call('GET', '/api/act/feed', null, ana.s)).posts.length, 0, 'sharing switched off');
  await w.call('PUT', '/api/me', { share: { rounds: true } }, sam.s);
  await w.call('POST', '/api/act/hide', { id: 's1' }, sam.s); assert.equal((await w.call('GET', '/api/act/feed', null, ana.s)).posts.length, 0, 'one round hidden');
  assert.equal((await w.call('GET', '/api/act/feed', null, sam.s)).posts.length, 0, 'hidden from the feed for its owner too');
  await w.call('POST', '/api/act/hide', { id: 's1', hidden: false }, sam.s);
  await w.call('POST', '/api/act/block', { id: sam.id }, ana.s); assert.equal((await w.call('GET', '/api/act/feed', null, ana.s)).posts.length, 0, 'blocked');
  assert.equal((await w.call('GET', '/api/friends', null, sam.s)).friends.length, 0, 'blocking also ends the friendship');
});

test('nice rounds, comments, the word filter, reports and the review page', async () => {
  const w = world(), sam = await w.join('Sam'), ana = await w.join('Ana'), dev = await w.join('Dev'); await w.friends(sam, ana); await w.friends(sam, dev);
  await w.backUp(sam, [w.round('s1', SC)]);
  assert.equal((await w.call('POST', '/api/act/nice', { owner: sam.id, id: 's1' }, ana.s)).niceCount, 1);
  assert.equal((await w.call('POST', '/api/act/nice', { owner: sam.id, id: 's1' }, ana.s)).niceCount, 0, 'tap again to take it back');
  await w.call('POST', '/api/act/nice', { owner: sam.id, id: 's1' }, ana.s);
  const c = (await w.call('POST', '/api/act/comment', { owner: sam.id, id: 's1', text: 'That birdie on 10 though' }, ana.s)).comment; assert.ok(c.id && !c.held);
  const bad = (await w.call('POST', '/api/act/comment', { owner: sam.id, id: 's1', text: 'what a sh1t round' }, dev.s)).comment; assert.equal(bad.held, true, 'kept back by the filter');
  const seenBySam = (await w.call('GET', `/api/act/post?owner=${sam.id}&id=s1`, null, sam.s)).post; assert.deepEqual(seenBySam.comments.map(x => x.text), ['That birdie on 10 though'], 'others do not see it');
  assert.equal((await w.call('GET', `/api/act/post?owner=${sam.id}&id=s1`, null, dev.s)).post.comments.length, 2, 'its writer does');
  assert.equal((await w.call('GET', '/api/act/feed', null, sam.s)).notes[0].kind, 'comment', 'Sam hears about the kind one');
  await w.call('POST', '/api/act/report', { owner: sam.id, id: 's1', cid: c.id, why: 'Spam' }, dev.s);
  assert.equal((await w.call('GET', `/api/act/post?owner=${sam.id}&id=s1`, null, sam.s)).post.comments.length, 0, 'a reported comment is hidden until reviewed');
  assert.equal(w.mails.length, 1, 'and emailed to us'); assert.match(w.mails[0].note, /That birdie/);
  assert.equal((await w.call('GET', '/api/admin/reports', null, null, { 'x-admin-code': 'wrong' })).status, 401);
  const reports = (await w.call('GET', '/api/admin/reports', null, null, { 'x-admin-code': 'review-code-123' })).reports; assert.equal(reports.length, 2, 'the filter and the report');
  await w.call('POST', '/api/admin/decide', { id: reports.find(r => r.cid === c.id).id, remove: false }, null, { 'x-admin-code': 'review-code-123' });
  assert.equal((await w.call('GET', `/api/act/post?owner=${sam.id}&id=s1`, null, sam.s)).post.comments.length, 1, 'kept: back for everyone');
  await w.call('POST', '/api/admin/decide', { id: reports.find(r => r.cid === bad.id).id, remove: true }, null, { 'x-admin-code': 'review-code-123' });
  assert.equal((await w.call('GET', `/api/act/post?owner=${sam.id}&id=s1`, null, dev.s)).post.comments.length, 1, 'removed: gone for its writer too');
  assert.equal((await w.call('POST', '/api/act/uncomment', { owner: sam.id, id: 's1', cid: c.id }, dev.s)).status, 404, 'only the writer or the round\'s owner can delete');
  await w.call('POST', '/api/act/uncomment', { owner: sam.id, id: 's1', cid: c.id }, sam.s); assert.equal((await w.call('GET', `/api/act/post?owner=${sam.id}&id=s1`, null, ana.s)).post.comments.length, 0);
});

test('live rounds: shown while playing, quiet after, gone when they leave; watchers hear at 18', async () => {
  const w = world(), sam = await w.join('Sam'), ana = await w.join('Ana'); await w.friends(sam, ana);
  const live = { id: 'L1', course: 'w1', name: 'Oakway Golf Course', size: 18, plan: 18, began: w.at(), line: lineOf([5, 4, 4, 5, 3, 5]), hole: 7, finish: w.at() + 3 * 3600e3 };
  await w.call('PUT', '/api/act/live', { live }, sam.s);
  let feed = await w.call('GET', '/api/act/feed', null, ana.s); assert.equal(feed.playing.length, 1); assert.equal(feed.playing[0].strokes, 26); assert.equal(feed.playing[0].hole, 7);
  assert.equal((await w.call('GET', '/api/act/feed', null, sam.s)).playing.length, 0, 'not your own');
  assert.equal((await w.call('POST', '/api/act/watch', { owner: sam.id, on: true }, ana.s)).watching, true);
  await w.call('POST', '/api/act/watch', { owner: sam.id, cheer: true, hole: 5 }, ana.s);
  w.tick(40 * 60e3); feed = await w.call('GET', '/api/act/feed', null, ana.s); assert.equal(feed.playing[0].quiet, 40, 'quiet for 40 minutes');
  await w.call('PUT', '/api/act/live', { live: { ...live, line: lineOf(SC), hole: 18, done: true } }, sam.s);
  feed = await w.call('GET', '/api/act/feed', null, ana.s); assert.equal(feed.playing.length, 0, 'done'); assert.equal(feed.notes[0].kind, 'finished'); assert.match(feed.notes[0].text, /88 at Oakway/);
  await w.call('PUT', '/api/act/live', { live: { ...live, id: 'L2', left: true } }, sam.s); assert.equal((await w.call('GET', '/api/act/feed', null, ana.s)).playing.length, 0, 'left the course');
  await w.call('PUT', '/api/act/live', { live: { ...live, id: 'L3' } }, sam.s); w.tick(2.1 * 3600e3); assert.equal((await w.call('GET', '/api/act/feed', null, ana.s)).playing.length, 0, 'hours without a score');
  await w.call('PUT', '/api/me', { share: { live: false } }, sam.s); await w.call('PUT', '/api/act/live', { live: { ...live, id: 'L4' } }, sam.s); assert.equal((await w.call('GET', '/api/act/feed', null, ana.s)).playing.length, 0, 'live sharing off');
});

test('the week ranks by what a round played like, and challenges count holes', async () => {
  const w = world(), sam = await w.join('Sam'), ana = await w.join('Ana'), jake = await w.join('Jake'); await w.friends(sam, ana); await w.friends(sam, jake);
  await w.backUp(ana, [w.round('a1', [4, 4, 3, 5, 5, 4, 3, 4, 5, 5, 4, 3, 5, 4, 5, 3, 4, 6], { name: 'Riverside', rate: { cr: 68.2, slope: 112, par: 72 } })]); // 76 at an easy course
  await w.backUp(jake, [w.round('j1', [5, 5, 3, 5, 5, 4, 4, 5, 5, 4, 5, 3, 5, 5, 4, 4, 4, 5], { name: 'Tetherow', rate: { cr: 74.6, slope: 141, par: 72 } })]); // 80 at a hard one
  await w.backUp(sam, [w.round('s1', [5, 4, 4, 5, 5, 5, 4, 5, 5, 4, 5, 3, 5, 5, 5, 4, 5, 6], { when: w.at() - 10 * 86400e3 })]); // last week
  const wk = await w.call('GET', '/api/act/week?tz=480', null, sam.s);
  assert.deepEqual(wk.board.map(r => r.who.name), ['Jake', 'Ana'], 'the 80 at the hard course beats the 76 at the easy one; last week does not count');
  assert.equal(wk.board[0].best.tough, 'hard'); assert.equal(wk.board[1].best.tough, 'easy'); assert.equal(wk.you.rounds, 0);
  const news = (await w.call('GET', '/api/act/news', null, ana.s)).news, ch = news.find(n => n.kind === 'challenge'); assert.ok(ch && !ch.joined);
  await w.call('POST', '/api/act/join', { id: ch.id }, ana.s); w.tick(60e3); await w.backUp(ana, [w.round('a2', SC.slice(0, 9), { when: w.at() })]);
  const after = (await w.call('GET', '/api/act/news', null, ana.s)).news.find(n => n.id === ch.id); assert.equal(after.joined, true); assert.equal(after.done, 9, 'nine holes done');
  assert.equal((await w.call('GET', '/api/act/news', null, sam.s)).news.find(n => n.id === ch.id).friendsIn, 1);
});
