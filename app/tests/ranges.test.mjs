import test from 'node:test';
import assert from 'node:assert/strict';
import { inParts } from '../backend/ranges.mjs';

const film = new Uint8Array(1000).map((_, i) => i % 256);
const whole = () => Promise.resolve(new Response(film, { status: 200, headers: { 'Content-Type': 'video/mp4', 'Cache-Control': 'public, max-age=604800' } }));
const ask = range => new Request('https://x/film/app.mp4', range ? { headers: { range } } : {});

test('a film is sent whole when no part is asked for, and says parts are possible', async () => {
  const r = await inParts(ask(), whole);
  assert.equal(r.status, 200); assert.equal(r.headers.get('accept-ranges'), 'bytes'); assert.equal((await r.arrayBuffer()).byteLength, 1000);
});

test('a film sends just the part asked for', async () => {
  for (const [range, from, to] of [['bytes=0-1', 0, 1], ['bytes=100-199', 100, 199], ['bytes=900-', 900, 999], ['bytes=-10', 990, 999], ['bytes=990-5000', 990, 999]]) {
    const r = await inParts(ask(range), whole), got = new Uint8Array(await r.arrayBuffer());
    assert.equal(r.status, 206, range); assert.equal(r.headers.get('content-range'), `bytes ${from}-${to}/1000`, range);
    assert.equal(r.headers.get('content-type'), 'video/mp4'); assert.equal(r.headers.get('cache-control'), 'public, max-age=604800');
    assert.equal(got.length, to - from + 1, range); assert.equal(got[0], from % 256, range);
  }
});

test('a part past the end of the film is refused', async () => {
  const r = await inParts(ask('bytes=1000-1010'), whole);
  assert.equal(r.status, 416); assert.equal(r.headers.get('content-range'), 'bytes */1000');
});

test('a not-modified answer or a missing file passes through', async () => {
  assert.equal((await inParts(ask('bytes=0-1'), () => Promise.resolve(new Response(null, { status: 304 })))).status, 304);
  assert.equal((await inParts(ask('bytes=0-1'), () => Promise.resolve(new Response('no', { status: 404 })))).status, 404);
});
