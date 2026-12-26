import test from 'node:test';
import assert from 'node:assert/strict';
import { companionLink } from '../public/watch-link.mjs';
test('watch preview preserves its last snapshot while disconnected and refreshes on reconnect', () => {
 const link = companionLink(); link.publish({ hole: 6, middle: 180 }); const old = link.snapshot;
 link.connect(false); link.publish({ hole: 7, middle: 250 }); assert.equal(link.snapshot, old); assert.equal(link.command({type:'score'}), false);
 link.connect(true); assert.equal(link.snapshot.hole, 7); assert.equal(link.snapshot.middle, 250);
});
test('companion command listener is removed and cannot call an unmounted phone', () => {
 const link = companionLink(); let called = 0; const stop = link.listen(a => { called++; return a.hole===6; });
 assert.equal(link.command({hole:6}), true); link.connect(false); assert.equal(link.command({hole:6}), false); link.connect(true);stop();assert.equal(link.command({hole:6}), false); assert.equal(called,1);
});
test('multiple watch listeners receive snapshots without mutating the phone payload', () => {
 const link = companionLink(), payload={hole:6}; let a=0,b=0;const stop=link.subscribe(()=>a++);link.subscribe(()=>b++);
 link.publish(payload);stop();link.publish(payload);assert.equal(a,1);assert.equal(b,2);assert.equal(payload.updatedAt,undefined);assert.ok(link.snapshot.updatedAt>0);
});
