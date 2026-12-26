import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compose, PAGES } from '../site/compose.mjs';
import { TOOLS, WHO } from '../site/tools.mjs';

const script = fileURLToPath(new URL('../scripts/build-static.mjs', import.meta.url));
const build = env => { const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-site-')); execFileSync(process.execPath, [script], { env: { ...process.env, CONTACT_EMAIL: '', CONTACT_ENDPOINT: '', ...env, OUT: out }, stdio: 'pipe' }); return out; };
const links = html => [...[...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(m => m[1]),...[...html.matchAll(/srcset="([^"]+)"/g)].flatMap(m=>m[1].split(',').map(v=>v.trim().split(/\s+/)[0]))].filter(l => !/^(https?:|mailto:)/.test(l));

test('embedded product screens have responsive product stills before JavaScript starts',()=>{
  for(const route of Object.keys(PAGES)){
    const html=compose(route);
    for(const slot of html.matchAll(/<div\b[^>]*\bdata-live="[^"]+"[^>]*>/g)){
      const tail=html.slice(slot.index+slot[0].length),cover=tail.slice(0,tail.indexOf('</picture>')+10);
      assert.match(tail,/^<picture\b[^>]*class="preview-cover"/);
      assert.match(cover,/media="\(max-width:700px\)" srcset="\/previews\/[^" ]+-small\.webp\?v=/);
      const inline=cover.match(/data:image\/webp;base64,([A-Za-z0-9+/=]+)/)?.[1];
      assert.ok(inline,`${route} needs an immediate product image`);
      assert.equal(Buffer.from(inline,'base64').subarray(8,12).toString(),'WEBP');
    }
    if(html.includes('data-reel'))assert.match(html,/class="product-still-under"[^>]*data:image\/webp;base64,/);
    if(html.includes('data-tour-root'))assert.equal((html.match(/class="preview-cover"/g)||[]).length>=2,true);
  }
});

test('every page fills in, and every link on it goes somewhere', () => {
  const ids = Object.fromEntries(Object.keys(PAGES).map(p => [p, new Set([...compose(p).matchAll(/\sid="([^"]+)"/g)].map(m => m[1]))]));
  for (const page of Object.keys(PAGES)) for (const contact of [true, false]) {
    const html = compose(page, { contact });
    assert.ok(!html.includes('{{'), `${page} has a short code that was not filled in`);
    assert.equal((html.match(/<h1/g) || []).length, 1, `${page} needs one main headline`);
    for (const link of links(html)) {
      const [at, id] = link.split('#'), to = (at || page).split('?')[0];
      if (/\.(css|mjs|png|webp|mp4|vtt|woff2|webmanifest)$/.test(to)) { assert.ok(fs.existsSync(new URL(`../public${to}`, import.meta.url)), `${page} asks for ${to}`); continue; }
      assert.ok(PAGES[to] || ['/play', '/manage'].includes(to), `${page} links to ${link}`);
      if (id) assert.ok(ids[to].has(id), `${page} links to ${link}, which is not on that page`);
    }
  }
  for (const t of TOOLS) assert.ok(WHO[t.who], t.name);
});

test('the hosted copy works from a folder and only shows forms when they can be sent', () => {
  const out = build({ BASE: '/some-folder/' });
  const pages = fs.readdirSync(out, { recursive: true }).filter(f => f.endsWith('.html'));
  assert.equal(pages.length, Object.keys(PAGES).length + 3); // play, manage and the not found page
  for (const f of pages) {
    const html = fs.readFileSync(path.join(out, f), 'utf8');
    assert.ok(!html.includes('<form'), `${f} has a form with nowhere to go`);
    for (const link of links(html)) if (!link.startsWith('#')) {
      assert.ok(link.startsWith('/some-folder/'), `${f} has ${link}`);
      const file = path.join(out, link.slice('/some-folder/'.length).split(/[?#]/)[0]);
      assert.ok(fs.existsSync(/\/$/.test(file) || file === out ? path.join(file, 'index.html') : file), `${f} links to ${link}`);
    }
  }
  // Every script and style carries the same version, or browsers keep showing the old site after a change.
  const version = fs.readFileSync(path.join(out, 'index.html'), 'utf8').match(/site\.mjs\?v=(\w+)"/)[1];
  for (const f of pages) assert.ok(!/\.(css|mjs)"/.test(fs.readFileSync(path.join(out, f), 'utf8')), `${f} has a script or style with no version`);
  for (const f of fs.readdirSync(out, { recursive: true }).filter(f => f.endsWith('.mjs'))) for (const [, at] of fs.readFileSync(path.join(out, f), 'utf8').matchAll(/(?:from|import\()\s*'(\.[^']+)'/g)) {
    assert.ok(at.endsWith(`?v=${version}`), `${f} imports ${at}`);
    assert.ok(fs.existsSync(path.join(out, path.dirname(f), at.split('?')[0])), `${f} imports ${at}, which is missing`);
  }
  fs.rmSync(out, { recursive: true });
  const open = build({ CONTACT_EMAIL: 'hello@example.com', CONTACT_ENDPOINT: 'https://contact.example.com/api/contact', SITE_URL: 'https://example.com/' });
  assert.match(fs.readFileSync(path.join(open, 'about/index.html'), 'utf8'), /rel="canonical" href="https:\/\/example\.com\/about\/"/);
  assert.match(fs.readFileSync(path.join(open, 'sitemap.xml'), 'utf8'), /<loc>https:\/\/example\.com\/<\/loc>/);
  assert.match(fs.readFileSync(path.join(open, 'contact/index.html'), 'utf8'), /<form[\s\S]*Request a demo/);
  fs.rmSync(open, { recursive: true });
});

test('no real course is named anywhere a visitor can see', () => {
  const names = /Bandon|Pebble Beach|Pinehurst|Sawgrass|Pine Ridge/, maps = new URL('../public/maps/', import.meta.url);
  for (const page of Object.keys(PAGES)) assert.ok(!names.test(compose(page)), `${page} names a course`);
  // Pine Ridge's map is there for golfers who search for it.
  for (const f of fs.readdirSync(maps).filter(f => f !== 'pine-ridge.json')) { const { name, region } = JSON.parse(fs.readFileSync(new URL(f, maps), 'utf8')); assert.ok(!names.test(`${name} ${region}`), f); }
});
