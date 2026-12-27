// Makes a copy of the public site that any static host can serve, such as GitHub Pages. Nothing here needs a server.
//   node app/scripts/build-static.mjs            for a site at the top of a domain
//   BASE=/fairwayflow/ node app/scripts/build-static.mjs     for a site in a folder
// SITE_URL=https://your-domain.com adds the real address to each page, plus a list of pages for search engines.
// LIVE=1 builds the copy that Cloudflare serves next to the live backend (see wrangler.jsonc). Log in, joining and forms then work.
// CONTACT_EMAIL shows a direct email address. CONTACT_ENDPOINT=https://your-worker/api/contact connects request forms.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { compose, PAGES } from '../site/compose.mjs';

const app = fileURLToPath(new URL('../', import.meta.url)), out = path.resolve(process.env.OUT || path.join(app, 'out'));
const base = `/${(process.env.BASE || '/').replace(/^\/|\/$/g, '')}/`.replace('//', '/'), contact = process.env.CONTACT_EMAIL || '';
const site = (process.env.SITE_URL || '').replace(/\/+$/, '').replace(/^http:/, 'https:');
if (contact && !/^[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+$/.test(contact)) { console.error('CONTACT_EMAIL does not look like an email address.'); process.exit(1); }
const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true }); fs.writeFileSync(path.join(out, file), text); };
const contactEndpoint = process.env.CONTACT_ENDPOINT || '';
if(contactEndpoint && !/^https:\/\/[^\s"'<>]+\/api\/contact$/.test(contactEndpoint)){ console.error('CONTACT_ENDPOINT must be an HTTPS /api/contact URL.');process.exit(1);}
const live = process.env.LIVE === '1', flags = `<script>globalThis.FF_STATIC=${JSON.stringify({ base, contact, contactEndpoint, ...(live ? { live } : {}) })}</script>`;
// Page addresses end in a slash here, because each page is a folder with an index file.
const pagePaths = new Set([...Object.keys(PAGES), '/play', '/manage']);
const address = link => { const [, p, rest] = link.match(/^([^?#]*)(.*)$/); return base + p.slice(1) + (pagePaths.has(p) && p !== '/' ? '/' : '') + rest; };
const at = p => site + (p === '/' ? '/' : `${p}/`);
const tagged = (html, p) => (site ? html.replace('</title>', () => `</title>\n<link rel="canonical" href="${at(p)}">\n<meta property="og:url" content="${at(p)}">\n<meta property="og:image" content="${site}/icon-512.png">`) : html);
const fix = html => html.replace(/(href|src|poster|data-qr)="(\/[^"]*)"/g, (_, a, link) => `${a}="${address(link)}"`).replace(/srcset="([^"]+)"/g,(_,list)=>`srcset="${list.split(',').map(part=>part.trim().replace(/^(\/\S+)/,link=>address(link))).join(', ')}"`).replace('</head>', () => `${flags}\n</head>`);

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(app, 'public'), out, { recursive: true, filter: f => !/(play|manage|review)\.html$|\/_[a-z]\./.test(f) });
// The review page (reports and our posts) only makes sense with the live server behind it.
if (live) fs.copyFileSync(path.join(app, 'public', 'review.html'), path.join(out, 'review.html'));
fs.cpSync(path.join(app, 'shared'), path.join(out, 'shared'), { recursive: true });
for (const p of Object.keys(PAGES)) put(path.join(p, 'index.html'), tagged(fix(compose(p, { contact: !!contactEndpoint || live, mail: contact })), p));
for (const p of ['play', 'manage']) put(`${p}/index.html`, fix(fs.readFileSync(path.join(app, 'public', `${p}.html`), 'utf8')).replace('<head>', `<head>\n<base href="${base}">`));
put('404.html', fix(compose('/', { contact: !!contactEndpoint || live, mail: contact })).replace(/<main id="main">[\s\S]*<\/main>/, `<main id="main"><section class="end" style="border:0"><div class="wrap"><h1 class="d2">That page is not here</h1><p class="big">It may have moved when we rebuilt the site.</p><p class="acts"><a class="btn" href="${base}">Go to the home page</a></p></div></section></main>`));


// In a folder, the engine sits next to the page scripts instead of above them, and file addresses need the folder name.
const swap = (file, a, b) => { const f = path.join(out, file), s = fs.readFileSync(f, 'utf8'); if (!s.includes(a)) throw new Error(`${file} changed shape. Update build-static.mjs.`); fs.writeFileSync(f, s.replaceAll(a, b)); };
for (const f of fs.readdirSync(out).filter(f => f.endsWith('.mjs'))) if (fs.readFileSync(path.join(out, f), 'utf8').includes('../shared/')) swap(f, '../shared/', './shared/'); swap('app.css', 'url(/fonts/', 'url(fonts/');
for (const a of ['"/play"', '"/icon-']) swap('manifest.webmanifest', a, a.replace('"/', `"${base}`)); swap('manifest.webmanifest', '"scope": "/"', `"scope": "${base}"`);
for (const a of ['"/logo.png"', '"/demo"', '"/courses"', '"/play"']) swap('manage.mjs', a, a.replace('"/', `"${base}`)); swap('manage.mjs', '<a href="/">', `<a href="${base}">`);
// Hosts tell browsers to keep scripts and styles for a while. Adding a version to each address, worked out from the files themselves, means a refresh always gets the newest ones.
const code = fs.readdirSync(out, { recursive: true }).map(f => f.replaceAll(path.sep, '/')).filter(f => /\.(mjs|js|css|html)$/.test(f)).sort(), hash = createHash('sha256');
for (const f of code) hash.update(f).update(fs.readFileSync(path.join(out, f)));
// The product-film loader shares this version with its media URL.
// Films are loaded by site.mjs and the product-film loader, which share this version, so a new film changes it too.
for (const f of fs.existsSync(path.join(out, 'film')) ? fs.readdirSync(path.join(out, 'film')).sort().map(f => `film/${f}`) : []) hash.update(f).update(fs.readFileSync(path.join(out, f)));
const version = hash.digest('hex').slice(0, 10);
for (const f of code) {
  const file = path.join(out, f), text = fs.readFileSync(file, 'utf8');
  if (f.endsWith('.html')) fs.writeFileSync(file, text.replace(/((?:href|src)="[^"]+\.(?:css|mjs))"/g, `$1?v=${version}"`).replace(/(poster="[^"]*\/film\/course-to-golfer\.webp)"/g, `$1?v=${version}"`));
  else if (!f.endsWith('.css')) fs.writeFileSync(file, text.replace(/(\bfrom\s*|\bimport\s*\(?\s*)'(\.{1,2}\/[^'?]+\.m?js)'/g, `$1'$2?v=${version}'`));
}
// Films and photos are kept by browsers and Cloudflare for a week, so each link carries a tag worked out from that file. A new film or photo is seen at once.
const tags = new Map(), tag = f => { if (!tags.has(f)) { const file = path.join(out, f); tags.set(f, fs.existsSync(file) ? createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 10) : ''); } return tags.get(f); };
for (const f of code.filter(f => f.endsWith('.html'))) { const file = path.join(out, f), text = fs.readFileSync(file, 'utf8'); fs.writeFileSync(file, text.replace(/(["\s,])\/((?:film|photos)\/[^"?\s,]+\.(?:webp|mp4|jpg|jpeg|png|avif))(?=["\s,])/g, (m, lead, f) => tag(f) ? `${lead}/${f}?v=${tag(f)}` : m)); }
put('.nojekyll', '');
if (live) { // what server.mjs sends with every page
  const { CSP } = await import('../server.mjs'), script = createHash('sha256').update(flags.slice(8, -9)).digest('base64');
  put('_headers', `/*\n  Content-Security-Policy: ${CSP.replace("script-src 'self'", `script-src 'self' 'sha256-${script}'`).replace("base-uri 'none'", "base-uri 'self'")}\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: geolocation=(self), camera=(), microphone=()\n/photos/*\n  Cache-Control: public, max-age=604800\n/film/*\n  Cache-Control: public, max-age=604800\n/fonts/*\n  Cache-Control: public, max-age=2592000\n`);
  put('.assetsignore', '.nojekyll\n.assetsignore\n');
  fs.writeFileSync(path.join(app, 'backend', 'inside.json'), `${JSON.stringify(fs.readdirSync(path.join(app, 'public', 'maps')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)))}\n`);
}
if (site) {
  put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.keys(PAGES).map(p => `<url><loc>${at(p)}</loc></url>`).join('\n')}\n</urlset>\n`);
  put('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);
}
console.log(`Site is in ${path.relative(process.cwd(), out) || out}, for ${base}. Request forms are ${contactEndpoint || live ? 'connected to the configured API' : 'off until CONTACT_ENDPOINT is configured'}.`);
