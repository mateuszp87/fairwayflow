// Help for when the phone is blocking location. A web page cannot open the phone's settings, so it says exactly where to tap.
import { html } from './vendor/preact.js';

export const where = () => {
  const ua = navigator.userAgent || '';
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (globalThis.FF_NATIVE?.settings) return { steps: ['Open the Fairway Flow settings on your phone', 'Location', 'While using the app'], open: true };
  if (apple && /CriOS/.test(ua)) return { steps: ['Settings app', 'Apps', 'Chrome', 'Location', 'While using the app'] };
  if (apple) return { steps: ['Settings app', 'Privacy & Security', 'Location Services', 'Safari Websites', 'While using the app'] };
  if (/Android/.test(ua)) return { steps: ['Tap the icon left of the web address', 'Permissions', 'Location', 'Allow'] };
  return { steps: ['Click the icon left of the web address', 'Location', 'Allow'] };
};

export const LocHelp = ({ onAgain, onClose }) => {
  const w = where();
  return html`<div class="g-ask loc-help" role="dialog" aria-label="Turn on location"><p><b>Your phone is blocking location</b>Turn it on, then come back and tap Try again.</p><ol class="loc-steps">${w.steps.map(s => html`<li key=${s}>${s}</li>`)}</ol><div>${onClose && html`<button class="quiet" onClick=${onClose}>Not now</button>`}${w.open ? html`<button class="main" onClick=${() => globalThis.FF_NATIVE.settings()}>Open settings</button>` : html`<button class="main" onClick=${onAgain}>Try again</button>`}</div></div>`;
};
