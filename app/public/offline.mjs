// Getting a course ready for no signal. When a round starts, the photos of every hole, the slopes of every green and the
// hills (for "plays like") are saved on the phone in the background. GPS needs no signal, so with these the round works anywhere.
import { useState, useEffect } from './vendor/preact.js';
import { skyOver, inReach } from './sky.mjs';
import { cupOf } from './map.mjs';
import { saved } from './ui.mjs';

const jobs = new WeakMap();
const stamp = id => `ff-ready-${id}`;

export function saveCourse(map, ground) {
  if (jobs.has(map)) return jobs.get(map);
  const job = { watch: new Set(), heights: { done: 0, total: 0, missed: 0 } }, tell = () => { for (const f of job.watch) f(); finish(); };
  const finish = () => { const s = stateOf(map); if (s.ready && !s.missed) saved.set(stamp(map.id), String(Date.now())); };
  jobs.set(map, job);
  if (inReach(map)) { const sky = skyOver(map); sky.watch.add(tell); sky.keep(); }
  if (ground?.on && !map.ground) { // courses that come with the app carry their own heights
    const holes = map.holes.filter(h => h.green || h.path?.length), h = job.heights; h.total = holes.length + 1;
    const one = p => Promise.resolve(p?.ready).then(v => { if (!v) h.missed++; }).catch(() => { h.missed++; }).finally(() => { h.done++; tell(); });
    setTimeout(async () => { await one(ground.course()); for (const x of holes) await one(ground.green(x.hole, cupOf(x))); }, 1500);
  }
  return job;
}

// How far along it is: a share from 0 to 1, whether it's all there, and whether something couldn't be fetched.
export function stateOf(map) {
  const job = jobs.get(map), sky = inReach(map) ? skyOver(map).saved : null, h = job?.heights || { done: 0, total: 0, missed: 0 };
  const parts = [sky, h.total ? h : null].filter(Boolean), was = saved.get(stamp(map.id));
  if (!job) return { started: false, share: was ? 1 : 0, ready: !!was, missed: 0, before: !!was };
  if (!parts.length) return { started: true, share: sky === null && !inReach(map) ? 1 : 0, ready: !inReach(map), missed: 0 };
  const done = parts.reduce((n, p) => n + p.done / Math.max(1, p.total), 0) / parts.length, missed = parts.reduce((n, p) => n + p.missed, 0);
  return { started: true, share: done, ready: done >= 1 && (!inReach(map) || !!sky), missed };
}

export function useSaved(map) {
  const [, again] = useState(0);
  useEffect(() => { const job = jobs.get(map), f = () => again(x => x + 1); job?.watch.add(f); const t = setInterval(f, 3000); return () => { job?.watch.delete(f); clearInterval(t); }; }, [map]);
  return stateOf(map);
}

// Signal comes and goes on a course. This follows it.
export function useOnline() {
  const [on, set] = useState(() => navigator.onLine !== false);
  useEffect(() => { const up = () => set(true), down = () => set(false); addEventListener('online', up); addEventListener('offline', down); return () => { removeEventListener('online', up); removeEventListener('offline', down); }; }, []);
  return on;
}
