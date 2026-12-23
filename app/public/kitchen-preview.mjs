// Sample orders for the public site's kitchen preview, never a real course's queue.
import { order } from '../shared/engine.mjs';

const stocked = new WeakSet();
const baskets = [
  [['Turkey club sandwich', 2], ['Diet Coke', 2], ['Kettle chips', 2]],
  [['Hot dog', 2], ['Michelob Ultra 16oz', 2], ['Salted pretzel', 1]],
  [['Chicken Caesar wrap', 1], ['Gatorade Lemon-Lime 20oz', 2], ['Trail mix', 1]],
  [['Cheeseburger', 2], ['Diet Coke', 2], ['Kettle chips', 1]],
  [['Turkey club sandwich', 1], ['Bottled water', 2], ['Peanut butter crackers', 2]],
];

export function stockKitchenPreview(day) {
  if (stocked.has(day)) return;
  stocked.add(day);
  day.settings.food.menu = [...new Set([...day.settings.food.menu, ...baskets.flatMap(b => b.map(([name]) => name))])];
  const view = day.view('staff'), current = view.orders;
  // Keep the existing order and add nearby groups arriving at the turn or finish.
  const groups = view.groups.filter(g => g.started && !g.finished && !current.some(o => o.group === g.id))
    .sort((a, b) => Math.min(Math.abs(9 - a.place), Math.abs(18 - a.place)) - Math.min(Math.abs(9 - b.place), Math.abs(18 - b.place)));
  for (const g of groups) {
    if (day.day.orders.filter(o => o.state !== 'done').length >= baskets.length) break;
    const after = g.plan > 9 && g.place <= 9 ? 9 : 18;
    if (day.day.orders.some(o => o.group === g.id && o.after === after)) continue;
    order(day.day, day.settings, g.id, [{ name: 'Diet Coke', n: 2 }], day.now, after);
  }
  day.cache = {};
  day.view('staff').orders.slice(0, baskets.length).forEach((ticket, i) => {
    const sample = day.day.orders.find(o => o.id === ticket.id);
    sample.items = baskets[i].map(([name, n]) => ({ name, n }));
    sample.state = ['ready', 'seen', 'seen', 'new', 'new'][i];
  });
  day.push();
}
