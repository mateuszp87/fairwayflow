// Sets up a morning that is already under way, with one group about to cause a problem.
import { newDay, newSettings, setTeeSheet, order, spot, MIN } from './engine.mjs';
import { Sim } from './sim.mjs';

export const DEMO = { groups: 16, interval: 10, startAfter: 152 };

export function demoDay(course, firstTee, date, key) {
  const day = newDay(date, key);
  setTeeSheet(day, Array.from({ length: DEMO.groups }, (_, i) => ({ tee: firstTee + i * DEMO.interval * MIN, size: [4, 4, 3, 4, 2, 4][i % 6] })));
  const sim = new Sim(course, day, { seed: 21, checkRate: 0.97, slow: { index: 5, from: 4, to: 13, times: 1.55 } });
  sim.players.forEach(p => { p.quiet = false; });
  sim.players[2].quiet = true; // one group that never checks in again after the first tee
  sim.run(firstTee + DEMO.startAfter * MIN);
  const settings = demoSettings(), onHole = h => day.groups.find(g => g.checks.at(-1)?.hole === h);
  const hungry = onHole(9) || onHole(8);
  if (hungry) order(day, settings, hungry.id, [{ name: 'Hot dog', n: 2 }, { name: 'Sports drink', n: 4 }], sim.now - 6 * MIN, 9);
  const next = onHole(7), early = day.groups[0];
  if (next) order(day, settings, next.id, [{ name: 'Turkey sandwich', n: 3 }, { name: 'Water', n: 4 }], sim.now - 3 * MIN, 9);
  order(day, settings, early.id, [{ name: 'Breakfast burrito', n: 1 }, { name: 'Sports drink', n: 2 }], sim.now - 2 * MIN, 18);
  return { day, sim };
}

export function demoSettings() {
  const s = newSettings();
  s.food.on = true; s.phones = { shop: '(503) 555-0142', kitchen: '(503) 555-0143' };
  s.pins = { 6: { depth: 'back', side: 'left' }, 7: { depth: 'front', side: 'center' }, 8: { depth: 'middle', side: 'right' } };
  s.rules = ['Cart path only on holes 3 and 7 today', 'Fix your ball mark and one more', 'Rake the bunker after you play out'];
  s.spots = [{ k: 'restroom', at: [300, 1050] }, { k: 'water', at: [225, 1390] }, { k: 'restroom', at: [380, 125] }, { k: 'water', at: [380, 125] }];
  return s;
}

// In the demo, pretend phones with location on report where they are on the hole.
export function demoSpots(sim, day, now) {
  for (const p of sim.players) {
    if (p.quiet || p.state !== 'play') continue;
    const g = day.groups.find(g => g.id === p.id); if (!g) continue;
    spot(day, p.id, p.hole + 1, Math.max(0, Math.min(1, (now - p.off[p.hole]) / (p.end[p.hole] - p.off[p.hole]))), now);
  }
}

// Staff or golfer actions that should change what the pretend groups do.
export function demoReact(sim, { type, group, hole, kind }, now) {
  if (type === 'check') sim.jump(group, hole, now);
  if (type === 'message' || (type === 'handle' && kind === 'slow')) sim.encourage(group);
}
