// A pretend morning that runs inside the page, with the same engine the server uses. Used by the demo and the public site.
import * as E from '../shared/engine.mjs';
import { demoDay, demoReact, demoSettings, demoSpots } from '../shared/demo.mjs';
import { clockText } from './ui.mjs';

const TZ = 'America/Los_Angeles', time = t => clockText(t, TZ);

export class Morning {
  constructor(map) { this.course = E.makeCourse(map); this.subs = new Set(); this.speed = 20; this.reset(); let last = Date.now(); setInterval(() => { const t = Date.now(), real = Math.min(2000, t - last); last = t; if (document.hidden || !this.speed) return; this.now += real * this.speed; this.sim.run(this.now); if (Math.floor(this.now / 60000) !== this.spotted) { this.spotted = Math.floor(this.now / 60000); demoSpots(this.sim, this.day, this.now); } E.tick(this.course, this.day, this.now); if ((this.n = (this.n || 0) + 1) % 3 === 0) this.push(); }, 500); }
  reset() { const { day, sim } = demoDay(this.course, Date.UTC(2026, 5, 13, 14, 30), '2026-06-13', 'DEMO'); this.settings = demoSettings(); this.day = day; this.sim = sim; demoSpots(sim, day, sim.now); this.now = sim.now; this.mine = day.groups[6].id; }
  skip(min) { for (let i = 0; i < min; i++) { this.now += 60000; this.sim.run(this.now); demoSpots(this.sim, this.day, this.now); E.tick(this.course, this.day, this.now); } }
  push() { this.cache = {}; for (const f of this.subs) f(); }
  view(as) { return (this.cache ||= {})[as] ||= this.work(as); }
  work(as) { const base = { tz: TZ, demo: true }; if (as === 'staff') return { ...base, ...E.staffView(this.course, this.day, this.now, time, this.settings, this.settings.closes === null ? null : Date.UTC(2026, 5, 13, 7) + this.settings.closes * E.MIN) }; return { ...base, ...(this.mine && this.day.groups.some(g => g.id === this.mine) ? E.playerView(this.course, this.day, this.mine, this.now, this.settings) : E.publicView(this.course, this.day, this.now)) }; }
  api(as) { return { subscribe: (onView, onLink) => { const f = () => { onLink(true); onView(this.view(as)); }; f(); this.subs.add(f); return () => this.subs.delete(f); }, post: async (action, b = {}) => { const out = this.run(action, b); this.push(); return out || {}; } }; }
  run(action, b) {
    const { day, sim, now, mine, settings, course } = this;
    switch (action) {
      case 'sheet': return { groups: day.groups.filter(g => !g.finished).map(g => ({ id: g.id, tee: g.tee, size: g.size, joined: g.joined })) };
      case 'join': this.mine = E.findGroup(day, b.group).id; return;
      case 'leave': this.mine = null; return;
      case 'check': E.checkIn(day, mine, b.hole, now); return demoReact(sim, { type: 'check', group: mine, hole: b.hole }, now);
      case 'report': return E.report(day, mine, b.kind, now, b.hole);
      case 'spot': return;
      case 'order': return E.order(day, settings, mine, b.items, now, b.after);
      case 'seen': return E.seenMessage(day, mine, b.id);
      case 'staff/handle': { this.cache = {}; const t = this.view('staff').todo.find(t => t.key === b.key); E.handle(course, day, b.key, b.did, now, 'You', time); if (t) demoReact(sim, { type: 'handle', group: t.group, kind: t.kind }, now); return; }
      case 'staff/message': E.message(day, b.to === 'all' ? 'all' : +b.to, b.text, now, 'You'); if (b.to !== 'all') demoReact(sim, { type: 'message', group: +b.to }, now); return;
      case 'staff/move': E.checkIn(day, b.group, b.hole, now, 'staff'); return demoReact(sim, { type: 'check', group: b.group, hole: b.hole }, now);
      case 'staff/undo': return E.undoCheckIn(day, b.group);
      case 'staff/hold': return E.holdStart(day, b.group, b.minutes);
      case 'staff/remove': return E.removeGroup(day, b.group);
      case 'staff/pin': return E.setPin(settings, b.hole, b.depth, b.side);
      case 'staff/food': return E.setFood(settings, b.on, b.menu);
      case 'staff/perk': return E.setPerk(course, settings, b.on, b.text, b.minutes);
      case 'finishby': return E.finishBy(day, mine, b.minutes === null ? null : Date.UTC(2026, 5, 13, 7) + b.minutes * E.MIN);
      case 'feedback': return E.feedback(day, mine, b.enjoy, b.rushed, b.note);
      case 'staff/rules': return E.setRules(settings, b.flagAfter, b.closes);
      case 'staff/redeem': return E.usePerk(day, b.group);
      case 'staff/orderstate': return E.orderState(day, b.id, b.state);
      case 'staff/newkey': day.key = Math.random().toString(36).slice(2, 8).toUpperCase(); return;
      case 'staff/teesheet': { const start = Date.UTC(2026, 5, 13, 7); return E.setTeeSheet(day, b.rows.map(r => ({ tee: start + r.minutes * E.MIN, size: r.size }))); }
    }
  }
}

