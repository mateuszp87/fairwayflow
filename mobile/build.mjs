// Puts the golfer app from ../app/public into www, set up for the phone apps.
// FAIRWAY_SERVER is the address of your live server, for example: FAIRWAY_SERVER=https://your-site.com npm run sync
import fs from 'node:fs';
import { build } from 'esbuild';

const server = process.env.FAIRWAY_SERVER?.replace(/\/$/, '');
if (!server || !/^(https:\/\/[^/]+|http:\/\/(localhost|10\.0\.2\.2)(:\d+)?)$/.test(server)) { console.error('Set FAIRWAY_SERVER to your live https address first, like this:\n  FAIRWAY_SERVER=https://your-site.com npm run sync'); process.exit(1); }

const from = new URL('../app/public/', import.meta.url), to = new URL('./www/', import.meta.url);
fs.rmSync(to, { recursive: true, force: true });
fs.mkdirSync(to);
for (const f of ['maps', 'ground', 'fonts', 'photos/air', 'vendor/maplibre', 'courses-us.json', 'logo.png', 'icon-192.png']) fs.cpSync(new URL(f, from), new URL(f, to), { recursive: true });
for (const d of ['small/']) for (const f of fs.readdirSync(new URL(`photos/${d}`, from))) if (f.endsWith('.webp') && f !== 'coast.webp') fs.cpSync(new URL(`photos/${d}${f}`, from), new URL(`photos/${d}${f}`, to));
fs.mkdirSync(new URL('photos/real/', to), { recursive: true }); fs.cpSync(new URL('photos/real/tee-small.webp', from), new URL('photos/real/tee-small.webp', to));
fs.writeFileSync(new URL('app.css', to), fs.readFileSync(new URL('app.css', from), 'utf8').replaceAll('url(/fonts/', 'url(fonts/'));
fs.cpSync(new URL('photos/real/golden.webp', from), new URL('photos/real/golden.webp', to));
fs.writeFileSync(new URL('book.css', to), fs.readFileSync(new URL('book.css', from), 'utf8').replaceAll('url(/fonts/', 'url(fonts/'));
const page = fs.readFileSync(new URL('play.html', from), 'utf8')
  .replace('<link rel="manifest" href="/manifest.webmanifest">\n', '').replaceAll('href="/', 'href="')
  .replace('<script type="module" src="/play-main.mjs"></script>', '<script src="app.js"></script>');
if (!page.includes('app.js')) throw new Error('play.html changed shape. Update build.mjs.');
fs.writeFileSync(new URL('index.html', to), page);
await build({
  stdin: { contents: `globalThis.FF_SERVER = ${JSON.stringify(server)};\nawait import('./src/native.mjs');\nawait import('../app/public/play-main.mjs');`, resolveDir: new URL('.', import.meta.url).pathname, loader: 'js' },
  bundle: true, minify: true, format: 'esm', target: ['safari16', 'chrome111'], outfile: new URL('app.js', to).pathname,
});
fs.writeFileSync(new URL('index.html', to), page.replace('<script src="app.js">', '<script type="module" src="app.js">'));
console.log(`www is ready, talking to ${server}`);
