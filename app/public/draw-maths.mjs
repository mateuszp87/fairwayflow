// The sums behind marking a course by hand (draw.mjs).
import { toLonLat } from '../shared/aerial.mjs';
import { courseFromOsm } from '../shared/osm.mjs';

// The ground to draw on, before there are any holes.
export function blank(c) {
  const b = c.bounds, lat = (b.n + b.s) / 2, my = 111_320, mx = Math.round(my * Math.cos((lat * Math.PI) / 180)), high = Math.max(900, (b.n - b.s) * my), wide = Math.max(900, (b.e - b.w) * mx);
  return { id: c.id, name: c.name, making: true, w: Math.round(wide), h: Math.round(high), origin: { lat: lat + high / 2 / my, lon: (b.w + b.e) / 2 - wide / 2 / mx, mx, my, pad: 0 }, holes: [], areas: [], trees: [], paths: [] };
}
// The marks become the same kind of map data every other course comes from, so greens and bunkers that are on the map still count.
export function finish(c, base, holes, elements) {
  let id = -1; const extra = []; for (const h of holes) { const nodes = h.path.map(p => { const [lon, lat] = toLonLat(base, p); extra.push({ type: 'node', id: --id, lat, lon }); return id; }); extra.push({ type: 'way', id: --id, nodes, tags: { golf: 'hole', ref: String(h.hole), par: String(h.par) } }); }
  const map = courseFromOsm([...elements.filter(e => e.tags?.golf !== 'hole'), ...extra], { id: c.id, name: c.name, region: c.region }); return map && { ...map, mine: true };
}
