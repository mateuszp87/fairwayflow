// How good are the finish times? Plays many pretend days and compares each forecast with what happened.
// Run: npm run backtest. These are simulated days, so treat the numbers as a best case until a real course test.
import fs from 'node:fs';
import { makeCourse, newDay, setTeeSheet, analyse, staffView, roundTo, MIN } from '../shared/engine.mjs';
import { Sim, rng } from '../shared/sim.mjs';

export function backtest({ days = 60, checkRate = 0.9, interval = 10, courseId = 'bandon' } = {}) {
  const course = makeCourse(JSON.parse(fs.readFileSync(new URL(`../public/maps/${courseId}.json`, import.meta.url))));
  const miss = { start: [], turn: [], late: [] }, inside = { start: 0, turn: 0, late: 0 }, width = { start: 0, turn: 0, late: 0 };
  let people = 0, correct = 0, slowDays = 0, caught = 0;
  for (let d = 0; d < days; d++) {
    const rand = rng(1000 + d), day = newDay('2026-01-01', 'K'), t0 = Date.UTC(2026, 0, 1, 15);
    setTeeSheet(day, Array.from({ length: 16 }, (_, i) => ({ tee: t0 + i * interval * MIN, size: 4 })));
    const slow = d % 2 ? { index: 3 + Math.floor(rand() * 6), from: 4 + Math.floor(rand() * 5), to: 14, times: 1.45 } : null;
    const sim = new Sim(course, day, { seed: d + 1, checkRate, slow });
    const shots = [], told = new Set();
    let found = false;
    for (let t = t0; t < t0 + 11 * 60 * MIN; t += 4 * MIN) {
      sim.run(t);
      for (const g of analyse(course, day, t)) {
        const p = sim.players.find(p => p.id === g.id);
        if (p.state === 'in' || p.off[0] === undefined) continue;
        const when = p.hole === 1 ? 'start' : p.hole === 9 ? 'turn' : p.hole === 14 ? 'late' : null;
        if (when && !shots.some(s => s.p === p && s.when === when)) shots.push({ p, when, finish: g.finish, lo: roundTo(g.finishLow, 5, 'floor'), hi: roundTo(g.finishHigh, 5, 'ceil') });
        if (g.status === 'slow') {
          // Fair means the group really lost more time to its own play than to waiting.
          const n = p.hole, waited = p.arr.slice(0, n).reduce((a, x, h) => a + p.off[h] - x, 0) / MIN;
          const lost = (p.arr[n] - p.off[0]) / MIN - course.holes.slice(0, n).reduce((a, h) => a + h.target, 0) - waited + (p.off[0] - p.arr[0]) / MIN;
          if (!told.has(p)) { told.add(p); people++; if (lost > waited) correct++; }
          if (p.slow) found = true;
          continue;
        }
      }
    }
    if (slow) { slowDays++; if (found) caught++; }
    for (const s of shots) { if (!s.p.finish) continue; miss[s.when].push(Math.abs(s.finish - s.p.finish) / MIN); if (s.p.finish >= s.lo && s.p.finish <= s.hi) inside[s.when]++; width[s.when] += (s.hi - s.lo) / MIN; }
  }
  const sum = k => { const m = miss[k].sort((a, b) => a - b); return { n: m.length, averageMiss: +(m.reduce((a, b) => a + b, 0) / m.length).toFixed(1), within10: Math.round((m.filter(x => x <= 10).length / m.length) * 100), insideRange: Math.round((inside[k] / m.length) * 100), rangeWidth: Math.round(width[k] / m.length) }; };
  return { start: sum('start'), turn: sum('turn'), late: sum('late'), fairFlags: people ? Math.round((correct / people) * 100) : null, groupsFlaggedPerDay: +(people / days).toFixed(1), slowGroupsCaught: `${caught}/${slowDays}` };
}

if (import.meta.url === `file://${process.argv[1]}`) for (const checkRate of [1, 0.9, 0.6, 0.3]) { console.log(`\nGroups check in on ${checkRate * 100}% of holes`); console.log(backtest({ checkRate })); }
