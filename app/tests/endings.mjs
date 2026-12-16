// Runs pretend days twice, once with a message to the slow group and once without, and follows the group right behind it.
// Run: node tests/endings.mjs 80      The middle result goes on the home page.
import fs from 'node:fs';
globalThis.document ||= { hidden: false };
const { Day } = await import('../public/day.mjs'), map = JSON.parse(fs.readFileSync(new URL('../public/maps/pine-ridge.json', import.meta.url))), MIN = 60000;
export function endings(days, from = 1) {
  const out = [], mid = a => [...a].sort((x, y) => x - y)[a.length >> 1];
  for (let seed = from; seed < from + days; seed++) {
    const run = told => { const d = new Day(map, { scene: 'slow', seed, run: false }), v = d.view('staff'), s = v.todo.find(x => x.kind === 'slow'); if (!s) return null; const i = v.groups.findIndex(g => g.id === s.group), next = v.groups.slice(i + 1).find(g => g.started && !g.finished && g.plan === map.holes.length); if (!next) return null; const was = next.waited; if (told) d.run('staff/message', { to: s.group, text: s.text }); d.coarse = 5; d.go(d.now + 330 * MIN, 0.5); d.push(); const g = d.view('staff').groups.find(g => g.id === next.id); return g.finished ? { waited: g.waited - was, round: (g.finish[0] - g.tee) / MIN } : null; };
    const a = run(true), b = run(false); if (a && b) out.push({ seed, a, b });
  }
  return { days: out.length, told: { waited: mid(out.map(x => x.a.waited)), round: Math.round(mid(out.map(x => x.a.round))) }, not: { waited: mid(out.map(x => x.b.waited)), round: Math.round(mid(out.map(x => x.b.round))) }, better: out.filter(x => x.a.round < x.b.round - 1).length, worse: out.filter(x => x.a.round > x.b.round + 1).length };
}
if (process.argv[1]?.endsWith('endings.mjs')) console.log(endings(+process.argv[2] || 80));
