// Photos of a course from above, as square tiles, the way every web map does it.
// Sharp ones: the US Department of Agriculture's survey flights (NAIP, public domain), served by Microsoft's Planetary Computer. Lower 48 states.
// Quick ones: the US Geological Survey's map, public domain. They show at once, a little soft, until the sharp ones arrive.
// For the rest of the world, put a paid map here (Google, Mapbox or Esri). It is then used everywhere, for example:
//   export const PAID = { url: 'https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}@2x.jpg90?access_token=...', size: 512, max: 19, by: 'Mapbox' };
export const PAID = null;
const SURVEY = 'https://planetarycomputer.microsoft.com/api/data/v1/mosaic', QUICK = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}';
export const HOSTS = ['https://planetarycomputer.microsoft.com', 'https://basemap.nationalmap.gov'];

export const toLonLat = (map, [x, y]) => [map.origin.lon + (x - map.origin.pad) / map.origin.mx, map.origin.lat - (y - map.origin.pad) / map.origin.my];
export const toPlace = (map, [lon, lat]) => [(lon - map.origin.lon) * map.origin.mx + map.origin.pad, (map.origin.lat - lat) * map.origin.my + map.origin.pad];
export const around = (p, edge) => { const x = p.map(q => q[0]), y = p.map(q => q[1]); return [Math.min(...x) - edge, Math.min(...y) - edge, Math.max(...x) + edge, Math.max(...y) + edge]; };
export const holeBox = (map, n, edge = 135) => around([...map.holes[n - 1].path, ...(map.holes[n - 1].green || [])], edge);
export const courseBox = (map, edge = 60) => (map.making ? [-edge, -edge, map.w + edge, map.h + edge] : around(map.holes.flatMap(h => [...h.path, ...(h.green || [])]), edge));
export const inReach = map => !!(map.air || PAID || (map.origin && map.origin.lat > 24.4 && map.origin.lat < 49.5 && map.origin.lon > -125 && map.origin.lon < -66.8));

// Tile numbers, and where a tile lies on the course.
export const tileAt = ([lon, lat], z) => { const n = 2 ** z; return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n]; };
const corner = (x, y, z) => { const n = 2 ** z; return [(x / n) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI]; };
export const tileBox = (map, z, x, y) => [...toPlace(map, corner(x, y, z)), ...toPlace(map, corner(x + 1, y + 1, z))];
export const metresPerPixel = (map, z, size) => (40075016.7 * Math.cos((map.origin.lat * Math.PI) / 180)) / 2 ** z / size;
export function tilesOver(map, box, z) { const [x0, y0] = tileAt(toLonLat(map, box), z).map(Math.floor), [x1, y1] = tileAt(toLonLat(map, [box[2], box[3]]), z).map(Math.floor), out = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([z, x, y]); return out; }
const fill = (url, [z, x, y]) => url.replace('{z}', z).replace('{x}', x).replace('{y}', y);
export const quick = { size: 256, max: 16, by: 'USGS', url: t => fill(QUICK, t) };

const flights = id => ({ id, size: 512, max: 18, by: 'USDA', url: ([z, x, y]) => `${SURVEY}/${id}/tiles/WebMercatorQuad/${z}/${x}/${y}@2x.jpg?collection=naip&assets=image&asset_bidx=image%7C1%2C2%2C3` });
// The survey has to be told which flights to use: the newest that cover this course. `known` is the answer from last time.
export async function survey(map, get = fetch, known = null) {
  if (PAID) return { ...PAID, url: t => fill(PAID.url, t) }; if (known) return flights(known);
  const b = courseBox(map, 2500), [w, n] = toLonLat(map, b), [e, s] = toLonLat(map, [b[2], b[3]]);
  const r = await get(`${SURVEY}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ collections: ['naip'], bbox: [w, s, e, n].map(v => +v.toFixed(3)), datetime: '2018-01-01/..', sortby: [{ field: 'datetime', direction: 'desc' }] }) });
  if (!r.ok) throw new Error('No photos right now'); return flights((await r.json()).searchid);
}
