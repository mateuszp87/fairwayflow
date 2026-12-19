// Takes the same phone screenshots of the golfer app every time, so a change can be checked screen by screen.
// Usage: node scripts/screens.cjs <out-folder> [static-site-url]
//   Run against `npm run site` output served locally (for example python3 -m http.server 8099 in app/out).
// The clock is fixed and outside services (weather, scorecards) are replayed from scripts/screens-fixtures,
// so two runs of unchanged code give the same pictures. Delete a fixture file to record it again.
const path = require('path'), fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const OUT = path.resolve(process.argv[2] || 'screens'), BASE = process.argv[3] || 'http://localhost:8099';
const FIX = path.join(__dirname, 'screens-fixtures');
const WHEN = new Date('2026-06-13T09:30:00-07:00'); // a Saturday morning round
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(FIX, { recursive: true });

async function phone(browser, { w = 393, h = 852, app = true, locate = false } = {}) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    geolocation: { latitude: 44.0606, longitude: -122.9505 }, permissions: locate ? ['geolocation'] : [] });
  if (app) await c.addInitScript(() => { globalThis.FF_NATIVE = {}; });
  await c.route(u => !/localhost|127\.0\.0\.1/.test(new URL(u).host), async route => {
    const u = route.request().url(), f = path.join(FIX, u.replace(/[^a-z0-9]+/gi, '_').slice(0, 180) + '.json');
    if (fs.existsSync(f)) { const s = JSON.parse(fs.readFileSync(f, 'utf8')); return route.fulfill({ status: s.status, contentType: s.type, body: Buffer.from(s.b64, 'base64') }); }
    try { const r = await route.fetch(); const body = await r.body(); fs.writeFileSync(f, JSON.stringify({ status: r.status(), type: r.headers()['content-type'] || 'application/json', b64: body.toString('base64') })); return route.fulfill({ status: r.status(), contentType: r.headers()['content-type'], body }); }
    catch { return route.abort(); }
  });
  const p = await c.newPage(); await p.clock.setFixedTime(WHEN);
  p.on('pageerror', e => errors.push(`${e.message}`));
  return p;
}
const errors = [], made = [], used = {};
// With RULES=1, also notes which style rules match something on each screen (to find dead styles).
const collect = () => { const out = []; const strip = s => s.replace(/::?(before|after|placeholder|selection|marker|-webkit-[a-z-]+|-moz-[a-z-]+)/g, '').replace(/:(hover|focus-visible|focus-within|focus|active|visited|checked|disabled|enabled|empty|first-child|last-child|first-of-type|last-of-type|nth-child\([^)]*\)|nth-of-type\([^)]*\)|placeholder-shown|target|invalid|valid)/g, '') || '*';
  const walk = (rules, key) => { [...rules].forEach((r, i) => { const k = key + '/' + i; if (r.cssRules && !r.selectorText) return walk(r.cssRules, k); if (!r.selectorText) return; const hit = r.selectorText.split(/,(?![^(]*\))/).some(x => { try { return !!document.querySelector(strip(x.trim())); } catch { return true; } }); if (hit) out.push(k); }); };
  for (const sh of document.styleSheets) { const n = (sh.href || '').split('/').pop().split('?')[0]; if (/^(app|book|site)\.css$/.test(n)) try { walk(sh.cssRules, n); } catch {} } return out; };
const settle = p => p.waitForTimeout(900);
async function shot(p, name) { await settle(p); if (process.env.RULES) for (const k of await p.evaluate(collect)) used[k] = 1; await p.screenshot({ path: path.join(OUT, name + '.png'), animations: 'disabled', caret: 'hide' }); made.push(name); }
const tab = (p, k) => p.locator(`.g-tabs [data-k=${k}]`).click();
const tap = (p, role, name) => p.getByRole(role, { name }).first().click();
const maybe = async (p, role, name) => { const l = p.getByRole(role, { name }); if (await l.count()) await l.first().click(); };

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let p = await phone(b);
  await p.goto(BASE + '/play/'); await p.waitForTimeout(1500); await shot(p, 'a01-first-open');
  await p.getByRole('searchbox').or(p.locator('input[type=search], input')).first().fill('pine ridge'); await p.waitForTimeout(1500); await shot(p, 'a02-search');
  await p.goto(BASE + '/play/?c=pine-ridge'); await p.waitForTimeout(2500); await shot(p, 'a03-course');
  await tab(p, 'hole'); await shot(p, 'a04-hole');
  const tiles = p.locator('.y-four button'), n = await tiles.count();
  for (let i = 0; i < n; i++) { await tiles.nth(i).click(); await shot(p, `a05-hole-panel-${i + 1}`); await tiles.nth(i).click().catch(() => {}); }
  await tap(p, 'button', 'See the green'); await p.waitForTimeout(1200); await shot(p, 'a06-green'); await tap(p, 'button', 'Back to the hole');
  await tap(p, 'button', 'Next hole'); await shot(p, 'a07-hole-2'); await tap(p, 'button', 'Hole before');
  await tab(p, 'card'); await shot(p, 'a08-card-before');
  await tab(p, 'pace'); await shot(p, 'a09-pace-before');
  await tab(p, 'you'); await shot(p, 'a10-you');
  for (const t of ['Rounds', 'Stats', 'Clubs', 'Practice', 'Settings']) { await p.getByRole('button', { name: t, exact: true }).first().click(); await shot(p, `a11-you-${t.toLowerCase()}`); }
  await tab(p, 'course'); await tap(p, 'button', 'Play here'); await shot(p, 'a12-start-sheet');
  await tap(p, 'button', /^Start on hole/); await shot(p, 'a13-location-ask'); await maybe(p, 'button', 'Not now');
  await p.locator('.y-do .main').click(); await shot(p, 'a14-score-sheet');
  await p.locator('.s-tiles button').nth(1).click(); await shot(p, 'a15-score-picked');
  await p.locator('.s-save .main').click(); await p.waitForTimeout(250); await p.screenshot({ path: path.join(OUT, 'a16-birdie.png'), animations: 'disabled' }); made.push('a16-birdie');
  await p.waitForTimeout(2500); await shot(p, 'a17-hole-2-playing');
  await tab(p, 'card'); await shot(p, 'a18-card-after');
  await maybe(p, 'button', /Full scorecard/); await shot(p, 'a19-full-scorecard'); await p.keyboard.press('Escape'); await p.waitForTimeout(500); await p.goto(BASE + '/play/?c=pine-ridge').catch(() => p.goto(BASE + '/play/?c=pine-ridge')); await p.waitForTimeout(2000);
  await tab(p, 'course'); await shot(p, 'a20-clubhouse');
  await tab(p, 'pace'); await shot(p, 'a21-pace-playing');
  await p.context().close();

  p = await phone(b, { w: 375, h: 667 }); await p.goto(BASE + '/play/?c=pine-ridge'); await p.waitForTimeout(2000); await tab(p, 'hole'); await shot(p, 'b01-small-phone-hole'); await p.context().close();
  p = await phone(b, { app: false }); await p.goto(BASE + '/play/?c=pine-ridge'); await p.waitForTimeout(2000); await tab(p, 'hole'); await shot(p, 'b02-web-hole'); await p.context().close();
  for (const [name, url] of [['c01-site-home', '/'], ['c02-site-golfers', '/golfers/'], ['c03-site-courses', '/courses/'], ['c04-site-privacy', '/privacy/']]) {
    const s = await b.newPage({ viewport: { width: 1440, height: 900 } }); await s.clock.setFixedTime(WHEN);
    await s.goto(BASE + url); await s.waitForTimeout(1500); await s.evaluate(() => document.querySelectorAll('video').forEach(v => { v.pause(); v.currentTime = 0; v.removeAttribute('autoplay'); }));
    await s.screenshot({ path: path.join(OUT, name + '.png'), fullPage: true, animations: 'disabled' }); made.push(name); if (process.env.RULES) for (const k of await s.evaluate(collect)) used[k] = 1; await s.close();
  }
  if (process.env.RULES && process.env.DEMO) { // the live demo (moving groups) is only read for style use, never compared as pictures
    const d = await b.newPage({ viewport: { width: 1500, height: 1000 } }); await d.goto(process.env.DEMO + '/demo'); await d.waitForTimeout(4000);
    const P = '.phoneside .phone '; for (const k of ['hole', 'pace', 'card', 'you', 'course', 'hole']) { await d.locator(P + `.g-tabs [data-k=${k}]`).first().click().catch(() => {}); await d.waitForTimeout(900); for (const r of await d.evaluate(collect)) used[r] = 1; }
    const t = d.locator(P + '.y-four button'); for (let i = 0; i < await t.count(); i++) { await t.nth(i).click().catch(() => {}); await d.waitForTimeout(500); for (const r of await d.evaluate(collect)) used[r] = 1; }
    for (const u of ['/', '/golfers/', '/courses/', '/product/', '/get-app/', '/about/', '/contact/', '/guides/', '/compare/', '/tools/', '/whats-new/', '/manage?demo=1']) { await d.goto(process.env.DEMO + u).catch(() => {}); await d.waitForTimeout(1500); for (const r of await d.evaluate(collect)) used[r] = 1; }
    await d.close(); }
  if (process.env.RULES) fs.writeFileSync(path.join(OUT, 'rules-used.json'), JSON.stringify(Object.keys(used)));
  fs.writeFileSync(path.join(OUT, 'errors.json'), JSON.stringify([...new Set(errors)], null, 1));
  console.log(`${made.length} screens in ${OUT}${errors.length ? `, ${new Set(errors).size} page errors` : ''}`);
  await b.close();
})().catch(e => { console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
