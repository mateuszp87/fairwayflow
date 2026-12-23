import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createApp } from '../server.mjs';
import { compose } from '../site/compose.mjs';

test('problem reports and crash reports are stored, cleaned, and only the owner can read them', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-')), app = createApp({ staffCode: 'owner-code', staffCodes: 'pine-ridge:manager:shopcode', dataDir: dir, secure: false, log() {} }); await new Promise(r => app.server.listen(0, r)); const base = `http://localhost:${app.server.address().port}`;
  const post = (p, b, cookie) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(b) }), login = async code => (await post('/api/staff/login', { code })).headers.get('set-cookie').split(';')[0];
  try {
    assert.equal((await post('/api/problem', { kind: 'report', note: '  ' })).status, 400);
    const ok = await post('/api/problem', { kind: 'report', topic: 'Yardages', note: 'Hole 7 jumped', email: 'not an email', info: { app: 'Fairway Flow 1.0', hole: 7, lat: 44.1, errors: ['a', 'b'] } }); assert.equal(ok.status, 200); assert.ok((await ok.json()).receipt);
    assert.equal((await post('/api/problem', { kind: 'crash', message: 'x is undefined', stack: 'at y', from: 'you', info: { hole: 'lots' } })).status, 200);
    assert.equal((await fetch(`${base}/api/staff/problems`)).status, 401); assert.equal((await fetch(`${base}/api/staff/problems`, { headers: { cookie: await login('shopcode') } })).status, 403);
    const { list } = await (await fetch(`${base}/api/staff/problems`, { headers: { cookie: await login('owner-code') } })).json();
    const report = list.find(x => x.kind === 'report'), crash = list.find(x => x.kind === 'crash');
    assert.equal(report.email, ''); assert.equal(report.info.hole, 7); assert.equal(report.info.lat, undefined, 'no location is kept'); assert.deepEqual(report.info.errors, ['a', 'b']);
    assert.equal(crash.message, 'x is undefined'); assert.equal(crash.info.hole, null);
  } finally { app.server.close(); }
});

test('terms and help pages exist, are linked from every page, and never promise a safe shot', () => {
  for (const p of ['/terms', '/help']) { const page = compose(p); assert.match(page, /<h1/); assert.doesNotMatch(page.replace(/never tells you that it is safe|when it is safe to hit\?<\/summary><p>No/g, ''), /safe to hit|it is safe/i); }
  assert.match(compose('/'), /href="\/terms"/); assert.match(compose('/'), /href="\/help"/);
});
