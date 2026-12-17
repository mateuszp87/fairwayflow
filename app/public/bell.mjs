// A bell for the kitchen. It rings when an order lands and keeps ringing every half minute until somebody says they have it.
// Browsers only allow sound after a tap, so turning it on is that tap. After a reload the first touch anywhere wakes it again.
let ctx = null, lock = null;
export function wake() { try { ctx ||= new (globalThis.AudioContext || globalThis.webkitAudioContext)(); ctx.resume?.(); } catch { /* no sound here */ } }
export const asleep = () => !ctx || ctx.state !== 'running';
export function ring() {
  if (asleep()) return false; const t = ctx.currentTime;
  for (const [at, hz] of [[0, 1046], [0.22, 1318], [0.44, 1568]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(0.5, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.7); o.connect(g).connect(ctx.destination); o.start(t + at); o.stop(t + at + 0.75); }
  return true;
}
// Keep the screen from going dark while the bell is on. The browser drops this when the page is hidden, so it is asked for again.
export async function stayOn(want) { try { if (!want) { await lock?.release(); lock = null; } else if (document.visibilityState === 'visible' && (!lock || lock.released)) lock = await navigator.wakeLock?.request('screen'); } catch { /* low battery, or not allowed */ } }
