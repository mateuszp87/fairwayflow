// Light or dark. The golfer picks in Settings: match the phone (the default), always light, or always dark.
// Only the golfer app sets this; the course site and the public site stay light.
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
export const THEMES = [['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']];
export const theme = () => { try { const t = localStorage.getItem('ff-theme'); return t === 'light' || t === 'dark' ? t : 'auto'; } catch { return 'auto'; } };
export function applyTheme() {
  if (typeof document === 'undefined' || !document.documentElement.hasAttribute('data-golfer-app')) return;
  const t = theme(), dark = t === 'dark' || (t === 'auto' && !!media?.matches), root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light'; root.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0c100e' : '#f6f5f0');
  globalThis.FF_NATIVE?.statusBar?.(dark ? 'light' : 'dark'); // the phone app's clock and battery follow along
}
export function setTheme(t) { try { if (t === 'light' || t === 'dark') localStorage.setItem('ff-theme', t); else localStorage.removeItem('ff-theme'); } catch { /* private mode: still changes for this visit */ } applyTheme(); }
media?.addEventListener?.('change', applyTheme);
applyTheme();
