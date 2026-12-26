import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source = fs.readFileSync(new URL('../public/theme.mjs', import.meta.url), 'utf8').replace(/export /g, '');
function page({ standalone = false, preference = null, systemDark = true } = {}) {
  const root = { dataset: {}, style: {}, hasAttribute: name => standalone && name === 'data-golfer-app' }, saved = new Map(preference ? [['ff-theme', preference]] : []), listeners = {};
  const context = vm.createContext({ document: { documentElement: root, querySelector: () => null }, localStorage: { getItem: k => saved.get(k), setItem: (k,v) => saved.set(k,v), removeItem: k => saved.delete(k) }, matchMedia: () => ({ matches: systemDark, addEventListener: (name, f) => { listeners[name] = f; } }) });
  vm.runInContext(source, context); return { root, context, listeners };
}
test('embedded golfer imports never change public or staff page colors', () => {
  for (const preference of [null,'dark','light']) { const p = page({ preference }); assert.equal(p.root.dataset.theme, undefined); vm.runInContext("setTheme('dark')", p.context); p.listeners.change(); assert.equal(p.root.dataset.theme, undefined); assert.equal(p.root.style.colorScheme, undefined); }
});
test('standalone golfer app still supports system and chosen appearance', () => {
  const p = page({ standalone: true }); assert.equal(p.root.dataset.theme, 'dark'); vm.runInContext("setTheme('light')", p.context); assert.equal(p.root.dataset.theme, 'light'); vm.runInContext("setTheme('auto')", p.context); assert.equal(p.root.dataset.theme, 'dark');
  assert.match(fs.readFileSync(new URL('../public/play.html', import.meta.url),'utf8'), /<html[^>]+data-golfer-app/);
});
