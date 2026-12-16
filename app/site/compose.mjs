// The public site. Each page is a plain HTML file in site/pages. The header and footer are shared.
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');

export const PAGES = {
  '/': ['home', 'Fairway Flow: know where everyone is on the golf course', 'Golfers see the wait ahead and when they will finish. Courses see what needs doing. One live picture, with no tracking hardware.'],
  '/courses': ['courses', 'For courses, Fairway Flow', 'See every group on one screen, with a to-do list for the pro shop, rangers, grounds crew and kitchen.'],
  '/golfers': ['golfers', 'For golfers, Fairway Flow', 'Scan a code at the first tee to see the wait ahead, yards to the green and when you will finish. No account.'],
  '/get-app': ['get-app', 'Get the app, Fairway Flow', 'Open Fairway Flow in your phone browser or add it to your Home Screen.'],
  '/demo': ['demo', 'Live demo, Fairway Flow', 'Try the golfer phone and the course screen side by side.'],
  '/privacy': ['privacy', 'Privacy, Fairway Flow', 'What Fairway Flow stores, who sees it, and what never leaves your phone.'],
};

export function compose(route) {
  const [file, title, about] = PAGES[route];
  return read('layout.html').replaceAll('{{title}}', title).replaceAll('{{about}}', about).replace('{{main}}', () => read(`pages/${file}.html`))
    .replace(new RegExp(`(<a class="top" href="${route}")`), '$1 aria-current="page"');
}
