import test from 'node:test'; import assert from 'node:assert/strict';
import { apns, muted } from '../backend/push.mjs';

test('Apple push requests are signed with the key and go to the right phone', async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))))}\n-----END PRIVATE KEY-----`;
  const calls = []; const send = apns({ keyP8: pem, keyId: 'KEY1234567', teamId: 'TEAM123456', post: async (url, headers, body) => { calls.push({ url, headers, body: JSON.parse(body) }); return { status: url.includes('dead') ? 410 : 200, json: async () => ({}) }; } });
  assert.equal(apns({ keyP8: '', keyId: 'x', teamId: 'y', post: () => {} }), null, 'off without a key');
  assert.equal(await send('ab'.repeat(32), { title: 'Weather and safety', text: 'Head in', urgent: true, id: 'g1-course' }), 'sent');
  assert.equal(await send('dead'.repeat(16), { title: 'x', text: 'y' }), 'gone'); assert.equal(await send('not-a-token', { title: 'x', text: 'y' }), 'gone');
  const [c] = calls; assert.equal(c.url, `https://api.push.apple.com/3/device/${'ab'.repeat(32)}`); assert.equal(c.headers['apns-topic'], 'com.fairwayflow.app'); assert.equal(c.headers['apns-push-type'], 'alert');
  assert.deepEqual(c.body.aps.alert, { title: 'Weather and safety', body: 'Head in' });
  const [head, claims, sig] = c.headers.authorization.replace('bearer ', '').split('.'), dec = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), x => x.charCodeAt(0));
  assert.deepEqual(JSON.parse(new TextDecoder().decode(dec(head))), { alg: 'ES256', kid: 'KEY1234567' }); assert.equal(JSON.parse(new TextDecoder().decode(dec(claims))).iss, 'TEAM123456');
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, dec(sig), new TextEncoder().encode(`${head}.${claims}`)), 'signature checks out');
  assert.equal(calls[1].headers.authorization, c.headers.authorization, 'one token reused, not one per push');
});

test('mutes never silence weather and safety', () => {
  assert.equal(muted('course-weather-4', ['course-note', 'course-pace', 'food', 'wait', 'clear', 'hidden', 'behind', 'slow', 'tee']), false);
  assert.equal(muted('course-note-5', ['course-note']), true); assert.equal(muted('course-food-6', ['food']), true); assert.equal(muted('course-pace-7', []), false);
});
