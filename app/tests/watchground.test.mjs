import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { groundPack, groundUnpack } from '../public/watch-pack.mjs';
import { unpack, soften, isClose, putt, puttWords, heightAt } from '../shared/ground.mjs';
import { cupOf } from '../public/map.mjs';

const map = JSON.parse(fs.readFileSync(new URL('../public/maps/pine-ridge.json', import.meta.url)));
const buf = fs.readFileSync(new URL('../public/ground/pine-ridge.bin', import.meta.url));
const greens = unpack(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), map.ground).greens.map(g => (isClose(g) ? soften(g, 1.1) : null));

test('the watch gets the same green heights the phone reads putts from', () => {
  const p = groundPack(map.id, greens), back = groundUnpack(p);
  assert.equal(back.length, map.holes.length);
  greens.forEach((g, i) => {
    if (!g) return assert.equal(back[i], null);
    for (const q of [[g.x0 + 10, g.y0 + 12], [g.x0 + 27, g.y0 + 27], [g.x0 + 40, g.y0 + 33]]) assert.ok(Math.abs(heightAt(g, q) - heightAt(back[i], q)) < 0.001);
  });
  assert.ok(p.data.length < 300_000, 'small enough to send as one file');
});

test('a putt read on the watch heights matches the phone', () => {
  const back = groundUnpack(groundPack(map.id, greens)), H = map.holes[0], cup = cupOf(H), g = greens[0];
  if (!g) return;
  const ball = [cup[0] + 4, cup[1] + 3.5];
  const a = puttWords(putt(g, ball, cup)), b = puttWords(putt(back[0], ball, cup));
  assert.deepEqual(a, b);
});
