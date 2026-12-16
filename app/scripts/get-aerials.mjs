// Saves a course's photos from above into the app, so it opens at once and works with no signal. Needs ImageMagick.
// Run: node scripts/get-aerials.mjs pine-ridge
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { courseBox, holeBox, toLonLat } from '../shared/aerial.mjs';
const id = process.argv[2], at = f => new URL(`../public/${f}`, import.meta.url), map = JSON.parse(fs.readFileSync(at(`maps/${id}.json`))), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'air-'));
// Oregon publishes one-foot photos of the whole state (Oregon Statewide Imagery Program).
const SOURCE = 'https://imagery.oregonexplorer.info/arcgis/rest/services/OSIP_2022/OSIP_2022_WM/ImageServer/exportImage';
fs.mkdirSync(at(`photos/air/${id}/`), { recursive: true });
// The state's server quietly widens the picture if its shape does not match, so ask in web map metres, where shapes are true.
const merc = ([lon, lat]) => [(lon * 20037508.34) / 180, (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / Math.PI) * 20037508.34];
async function save(name, box, sharp, quality, small = 1) { // small: the state only serves sharp pictures, so a wide one is fetched big and shrunk
  const [w, n] = merc(toLonLat(map, box)), [e, s] = merc(toLonLat(map, [box[2], box[3]])), W = Math.round((box[2] - box[0]) / sharp), H = Math.round((box[3] - box[1]) / sharp), file = path.join(tmp, `${name}.png`);
  for (let tries = 0; ; tries++) { const r = await fetch(`${SOURCE}?bbox=${w},${s},${e},${n}&bboxSR=3857&imageSR=3857&size=${W},${H}&format=png24&interpolation=RSP_CubicConvolution&f=image`).catch(() => null); if (r?.ok && /image/.test(r.headers.get('content-type'))) { fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); break; } if (tries > 4) throw new Error(`Could not get ${name}`); await new Promise(x => setTimeout(x, 1500)); }
  execFileSync('convert', [file, '-resize', `${100 * small}%`, '-unsharp', '0x0.7+0.5+0.01', '-quality', String(quality), '-define', 'webp:method=6', at(`photos/air/${id}/${name}.webp`).pathname]); console.log(name, `${Math.round(fs.statSync(at(`photos/air/${id}/${name}.webp`)).size / 1024)} KB`); return { name, b: box.map(Math.round) };
}
const list = [await save('wide', [-900, -450, map.w + 900, map.h + 450].map(Math.round), 0.8, 50, 0.42), await save('course', courseBox(map, 90).map(Math.round), 0.75, 60)];
for (const h of map.holes) list.push(await save(`h${h.hole}`, holeBox(map, h.hole).map(Math.round), 0.36, 62));
map.air = { files: Object.fromEntries(list.map(x => [x.name, x.b])), by: 'Oregon Statewide Imagery Program' }; fs.writeFileSync(at(`maps/${id}.json`), JSON.stringify(map)); fs.rmSync(tmp, { recursive: true });
