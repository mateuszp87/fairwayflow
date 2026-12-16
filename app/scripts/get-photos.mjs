// Gets the aerial photos of each course from the US Geological Survey. They are public domain: https://www.usgs.gov/faqs/what-are-terms-uselicensing-map-services-and-data-national-map
// Each photo covers exactly the same ground as that course's map file, so anything drawn on the map lands in the right spot on the photo.
//   node app/scripts/get-photos.mjs [course]      needs ImageMagick installed (brew install imagemagick)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const at = f => new URL(`../public/${f}`, import.meta.url), EARTH = 6378137, rad = d => (d * Math.PI) / 180, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'photos-'));
const web = (lat, lon) => [rad(lon) * EARTH, Math.log(Math.tan(Math.PI / 4 + rad(lat) / 2)) * EARTH];
const SHARP = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?bandIds=0,1,2&interpolation=RSP_CubicConvolution&format=jpg&compressionQuality=95', WIDE = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export?format=png';

async function get(url, file) {
  for (let tries = 0; ; tries++) {
    const res = await fetch(url).catch(() => null);
    if (res?.ok && /image/.test(res.headers.get('content-type'))) return fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    if (tries > 5) throw new Error(`Could not get ${file}`);
    await new Promise(r => setTimeout(r, 2000 * (tries + 1)));
  }
}
// The server only makes small pictures, so ask for pieces and put them together.
async function stitch(map, [left, top, right, bottom], width, source) {
  const o = map.origin, place = (x, y) => web(o.lat - (y - o.pad) / o.my, o.lon + (x - o.pad) / o.mx), [x0, y1] = place(left, top), [x1, y0] = place(right, bottom);
  const height = Math.round((width * (y1 - y0)) / (x1 - x0)), px = (x1 - x0) / width, rows = [], PIECE = 1000;
  for (let y = 0; y < height; y += PIECE) {
    const row = [];
    for (let x = 0; x < width; x += PIECE) {
      const w = Math.min(PIECE, width - x), h = Math.min(PIECE, height - y), file = path.join(tmp, `${map.id}-${y}-${x}`);
      await get(`${source}&bbox=${x0 + x * px},${y1 - (y + h) * px},${x0 + (x + w) * px},${y1 - y * px}&bboxSR=3857&imageSR=3857&size=${w},${h}&f=image`, file); row.push(file);
    }
    const out = path.join(tmp, `${map.id}-row-${y}.png`); execFileSync('convert', [...row, '+append', out]); rows.push(out);
  }
  const whole = path.join(tmp, `${map.id}-${width}.png`); execFileSync('convert', [...rows, '-append', whole]); return whole;
}
const save = (from, name, width, quality, look = []) => { execFileSync('convert', [from, '-strip', '-resize', `${width}x`, ...look, '-quality', String(quality), '-define', 'webp:method=6', at(`photos/${name}.webp`).pathname]); console.log(name, `${Math.round(fs.statSync(at(`photos/${name}.webp`)).size / 1024)} KB`); };

const LOOK = { pebble: ['-modulate', '96,118', '-sigmoidal-contrast', '4,42%'], pinehurst: ['-modulate', '98,108', '-sigmoidal-contrast', '2,42%'] }; // these two come out hazy or too bright
const only = process.argv[2], maps = fs.readdirSync(at('maps/')).map(f => JSON.parse(fs.readFileSync(at(`maps/${f}`), 'utf8')));
const WIDER = [900, 450]; // same as in public/ui.mjs
for (const d of ['small', 'wide']) fs.mkdirSync(at(`photos/${d}/`), { recursive: true });
// Three sizes. `wide` has extra ground on every side and shows the whole course. The main one is sharp and loads when somebody looks at a single hole. `small` is for pictures on the public site.
for (const m of maps.filter(m => !only || m.id === only)) {
  const width = Math.min(3600, Math.round(m.w / 0.46)), whole = await stitch(m, [0, 0, m.w, m.h], width, SHARP), look = LOOK[m.id] || ['-modulate', '112,112', '-sigmoidal-contrast', '2.4,40%'];
  save(whole, m.id, width, 44, look); save(whole, `small/${m.id}`, 1000, 52, look);
  save(await stitch(m, [-WIDER[0], -WIDER[1], m.w + WIDER[0], m.h + WIDER[1]], Math.round((m.w + 2 * WIDER[0]) / 1.35), SHARP), `wide/${m.id}`, Math.round((m.w + 2 * WIDER[0]) / 2), 44, look);
}
if (!only || only === 'coast') save(await stitch(maps.find(m => m.id === 'bandon'), [-1500, -60, 1300, 1560], 2600, WIDE), 'coast', 2600, 60); // the wide one on the home page
fs.rmSync(tmp, { recursive: true });
