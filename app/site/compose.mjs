// The public site. Each page is a plain HTML file in site/pages. The header and footer are shared.
// Pages can use a few short codes, all handled in this file:
//   {{i:clock}}            a line icon from public/icons.mjs
//   {{pic:links:30:60}}    a real photo from public/photos/real, and which part to show (percent across, percent down)
//   {{tour:golfers}}      a step by step walkthrough: golfers or courses, from tours.mjs
//   {{film:course}}        a short silent loop from public/film, with a still behind it
//   {{tools}}              every tool in tools.mjs, grouped by who uses it
//   {{guides}} {{news:3}}  cards from guides.mjs and news.mjs
//   {{contact}}...{{else}}...{{/contact}}   the first part shows where forms can be sent, the second where they cannot
import { tour } from './tours.mjs';
import { addPreviewCovers } from './previews.mjs';
import fs from 'node:fs';
import { icon } from '../public/icons.mjs';
import { TOOLS, WHO } from './tools.mjs';
import { GUIDES } from './guides.mjs';
import { NEWS } from './news.mjs';

const read = f => fs.readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');

export const PAGES = {
  '/': ['home', 'Fairway Flow: know where everyone is on the golf course', 'Golfers see the wait ahead and when they will finish. Courses see what needs doing. One live picture, with no tracking hardware.'],
  '/product': ['product', 'How it works, Fairway Flow', 'One tap at each tee becomes waits, finish times and a to-do list for the course. Here is how.'],
  '/courses': ['courses', 'For courses, Fairway Flow', 'See every group on one screen, with a to-do list for the pro shop, rangers, grounds crew and kitchen.'],
  '/golfers': ['golfers', 'For golfers, Fairway Flow', 'Scan a code at the first tee to see the wait ahead, yards to the green and when you will finish. No account needed.'],
  '/tools': ['tools', 'All the tools, Fairway Flow', 'Every tool in Fairway Flow for golfers and course staff, and a link to try each one.'],
  '/compare': ['compare', 'Why Fairway Flow: your round, connected to the course', 'Yardages, scoring and pace for golfers, with a shared course picture and staff tools for partner courses. Explore what Fairway Flow adds to your round.'],
  '/guides': ['guides', 'Guides, Fairway Flow', 'Short reads on pace of play, getting golfers to check in, and how finish times are worked out.'],
  ...Object.fromEntries(GUIDES.map(g => [`/guides/${g.slug}`, [`guides/${g.slug}`, `${g.title}, Fairway Flow`, g.about]])),
  '/whats-new': ['whats-new', 'What is new, Fairway Flow', 'What we have built lately.'],
  '/about': ['about', 'About, Fairway Flow', 'Why we are building Fairway Flow, what we believe, and where it stands today.'],
  '/get-app': ['get-app', 'Get the app, Fairway Flow', 'The golfer app for iPhone and Android. Yardages, your card and the group ahead.'],
  '/watch': ['watch', 'Apple Watch preview, Fairway Flow', 'An interactive companion watch concept for yardages, scoring and pace, sharing a simulated phone round.'],
  '/demo': ['demo', 'Live demo, Fairway Flow', 'Try the golfer phone and the course screen side by side.'],
  '/contact': ['contact', 'Talk to us, Fairway Flow', 'Tell us about your course and we will walk through it with you.'],
  '/privacy': ['privacy', 'Privacy, Fairway Flow', 'What Fairway Flow stores, who sees it, and what stays on your phone.'],
  '/terms': ['terms', 'Terms of use, Fairway Flow', 'The rules for using Fairway Flow, in plain words.'],
  '/help': ['help', 'Help, Fairway Flow', 'Answers to common questions about the Fairway Flow golfer app, and how to report a problem.'],
};

const pic = (id, x, y) => `<img src="/photos/real/${id}.webp" alt="" loading="lazy" style="object-position:${x}% ${y}%">`;
// The film itself is added by site.mjs, so a slow phone, or someone who prefers less motion, only gets the still.
const film = id => `<div class="film" data-film="${id}" aria-hidden="true"><img src="/film/${id}.webp" alt=""></div>`;

const toolRow = t => `<li><a href="${t.href}">${icon(t.icon)}<span><b>${t.name}</b>${t.text}</span>${icon('arrow-right')}</a></li>`;
const toolGroups = () => Object.entries(WHO).map(([who, name]) => `<section data-who="${who}"><h2 class="t1">${name}</h2><ul>${TOOLS.filter(t => t.who === who).map(toolRow).join('')}</ul></section>`).join('');
const guideCard = g => `<li><a class="story" href="/guides/${g.slug}"><div class="cover">${pic(...g.cover)}</div><b>${g.title}</b><span>${g.read} min read</span></a></li>`;
const newsCard = n => `<li><a class="item" href="/whats-new#${n.id}"><time datetime="${n.date}">${n.when}</time><b>${n.title}</b>${icon('arrow-right')}</a></li>`;

export function compose(route, { contact = true, mail = '' } = {}) {
  const [file, title, about] = PAGES[route];
  const availability = ['/','/courses','/golfers','/product','/get-app','/demo'].includes(route) ? `<section class="availability" aria-label="Product availability"><div class="wrap"><h2 class="t2">What you can use today</h2><div class="availability-grid"><article><span class="status-chip">Available in this browser</span><h3>Your own round</h3><p>Course search, supported maps and yardages, local scoring and round tools. Availability depends on course data.</p></article><article><span class="status-chip">Interactive demo</span><h3>Both sides of the course</h3><p>Traffic, staff actions and example forecasts use a simulated day. No real course is being monitored in these demonstrations.</p></article><article><span class="status-chip">Partner pilot</span><h3>Connected course operations</h3><p>Shared group progress and staff communication require an enrolled course and a configured live backend. Field accuracy is not yet validated; native background tracking is still in development.</p></article></div></div></section>` : '';
  const page = read(`pages/${file}.html`).replace('</section>', '</section>'+availability);
  return addPreviewCovers(read('layout.html').replace('{{main}}', () => page).replace(/{{tour:(\w+)}}/, (_, name) => tour(name)).replaceAll('{{title}}', title).replaceAll('{{about}}', about)
    .replace(/{{mail}}([\s\S]*?){{\/mail}}/g, (_, text) => (mail ? text.replaceAll('{{address}}', mail) : ''))
    .replace(/{{contact}}([\s\S]*?)(?:{{else}}([\s\S]*?))?{{\/contact}}/g, (_, yes, no = '') => (contact ? yes : no))
    .replace(/{{pic:(\w+):(\d+):(\d+)}}/g, (_, id, x, y) => pic(id, x, y))
    .replace(/{{film:(\w+)}}/g, (_, id) => film(id))
    .replace('{{onphoto}}', () => (/^<section class="(hero plain|opening)"/.test(read(`pages/${file}.html`)) && file !== 'contact' ? ' onphoto' : ''))
    .replace('{{tools}}', toolGroups)
    .replace(/{{guides(?::(\d+))?}}/g, (_, n) => GUIDES.slice(0, n ? +n : 99).map(guideCard).join(''))
    .replace(/{{news(?::(\d+))?}}/g, (_, n) => NEWS.slice(0, n ? +n : 99).map(newsCard).join(''))
    .replace('{{newslist}}', () => NEWS.map(n => `<li id="${n.id}"><time datetime="${n.date}">${n.when}</time><div><h2 class="t3">${n.title}</h2><p>${n.text}</p>${(n.list || []).map(([head, items]) => `<h3 class="t2">${head}</h3><ul class="newslist">${items.map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join('')}</ul>`).join('')}${n.href ? `<p><a class="link" href="${n.href}">${n.link}</a></p>` : ''}</div></li>`).join(''))
    .replace(/{{i:([\w-]+)}}/g, (_, n) => icon(n))
    .replace(new RegExp(`(<a class="top" href="${route}")`), '$1 aria-current="page"'),route);
}
