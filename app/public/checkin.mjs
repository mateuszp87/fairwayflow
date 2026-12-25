// Checking in for a tee time: the page a course links to before the round, and the promise shown when a group joins.
// One promise, said the same way everywhere: the course sees the tee time and where the group is, never a name, and it stops by itself.
import { html } from './vendor/preact.js';
import { Sheet } from './ui.mjs';
import { icon } from './icons.mjs';

const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
// Opened from the Home Screen or a store app, rather than a browser tab.
export const isApp = () => !!globalThis.FF_NATIVE || matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const iphone = () => /iPhone|iPad/.test(navigator.userAgent);

export const PROMISE = [
  ['flag', 'The course sees your tee time and where your group is on the course.'],
  ['user', 'Never your name, and other golfers only see a dot.'],
  ['circle-check', 'It stops by itself when you finish or leave the course.'],
];
export const Shared = () => html`<ul class="ci-promise">${PROMISE.map(([pic, text]) => html`<li key=${pic}><${Icon} name=${pic}/><span>${text}</span></li>`)}</ul>`;

// The link in a course's confirmation text or email: /play?c=<course>&ready
export function Ready({ map, onClose }) {
  const app = isApp();
  const steps = [
    app ? ['Fairway Flow is on your phone', 'You are set. Open it from your Home Screen when you get to the course.', true]
      : iphone() ? ['Put Fairway Flow on your phone', html`In Safari, tap <b>Share</b>, then <b>Add to Home Screen</b>. It takes ten seconds and opens like an app.`]
      : ['Put Fairway Flow on your phone', html`Open your browser menu and tap <b>Add to Home screen</b> or <b>Install app</b>.`],
    ['Scan the sign when you get here', 'It is at the first tee and the counter. Tap your tee time and your group is checked in. One phone per group is enough.'],
    ['Play your round', 'See the group ahead, your finish time and yardages to every green.'],
  ];
  return html`<${Sheet} title=${`Your round at ${map.name}`} onClose=${onClose}><div class="ci-ready">
    <p class="ci-lead">${map.name} uses Fairway Flow to keep rounds moving. Get set up now and check-in is one scan.</p>
    <ol class="ci-steps">${steps.map(([title, text, done], i) => html`<li key=${i} class=${done ? 'done' : ''}><span class="n">${done ? html`<${Icon} name="check"/>` : i + 1}</span><div><b>${title}</b><p>${text}</p></div></li>`)}</ol>
    <div class="ci-box"><h3>What gets shared</h3><${Shared}/></div>
    <button class="main a-big" onClick=${onClose}>Look around the course</button>
    <p class="hint ci-small">No account needed.</p>
  </div></${Sheet}>`;
}
