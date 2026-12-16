// The public site. Each page is a plain HTML file in site/pages. The header and footer are shared.
// Pages can use a few short codes, all handled in this file:
//   {{i:clock}}            a line icon from public/icons.mjs
//   {{photo:bandon:30:60}} an aerial photo of a course, and which part to show (percent across, percent down)
//   {{hole:pebble:7}}      one hole, seen from above
//   {{tools}}              every tool in tools.mjs, grouped by who uses it
//   {{guides}} {{news:3}}  cards from guides.mjs and news.mjs
//   {{contact}}...{{else}}...{{/contact}}   the first part shows where forms can be sent, the second where they cannot
import fs from 'node:fs';
import { icon } from '../public/icons.mjs';
import { TOOLS, WHO } from './tools.mjs';
import { GUIDES } from './guides.mjs';
import { NEWS } from './news.mjs';

const read = f => fs.readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');
const maps = {};
const mapOf = id => (maps[id] ||= JSON.parse(fs.readFileSync(new URL(`../public/maps/${id}.json`, import.meta.url), 'utf8')));

export const PAGES = {
  '/': ['home', 'Fairway Flow: know where everyone is on the golf course', 'Golfers see the wait ahead and when they will finish. Courses see what needs doing. One live picture, with no tracking hardware.'],
  '/product': ['product', 'How it works, Fairway Flow', 'One tap at each tee becomes waits, finish times and a to-do list for the course. Here is how.'],
  '/courses': ['courses', 'For courses, Fairway Flow', 'See every group on one screen, with a to-do list for the pro shop, rangers, grounds crew and kitchen.'],
  '/golfers': ['golfers', 'For golfers, Fairway Flow', 'Scan a code at the first tee to see the wait ahead, yards to the green and when you will finish. No account.'],
  '/tools': ['tools', 'All the tools, Fairway Flow', 'Every tool in Fairway Flow for golfers and course staff, and a link to try each one.'],
  '/compare': ['compare', 'How we compare, Fairway Flow', 'Fairway Flow next to GPS units, yardage apps and a ranger with a radio, including where each of them is better.'],
  '/guides': ['guides', 'Guides, Fairway Flow', 'Short reads on pace of play, getting golfers to check in, and how finish times are worked out.'],
  ...Object.fromEntries(GUIDES.map(g => [`/guides/${g.slug}`, [`guides/${g.slug}`, `${g.title}, Fairway Flow`, g.about]])),
  '/whats-new': ['whats-new', 'What is new, Fairway Flow', 'What we have built lately.'],
  '/about': ['about', 'About, Fairway Flow', 'Why we are building Fairway Flow, what we believe, and where it stands today.'],
  '/get-app': ['get-app', 'Get the app, Fairway Flow', 'Open Fairway Flow in your phone browser or add it to your Home Screen.'],
  '/demo': ['demo', 'Live demo, Fairway Flow', 'Try the golfer phone and the course screen side by side.'],
  '/contact': ['contact', 'Talk to us, Fairway Flow', 'Tell us about your course and we will walk through it with you.'],
  '/privacy': ['privacy', 'Privacy, Fairway Flow', 'What Fairway Flow stores, who sees it, and what never leaves your phone.'],
};

const round = p => p.map(q => q.map(n => Math.round(n)).join(',')).join(' ');
// One hole lying left to right on the real photo.
function hole(id, n) {
  const m = mapOf(id), path = m.holes[n - 1].path, a = path[0], b = path.at(-1), angle = -Math.atan2(b[1] - a[1], b[0] - a[0]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const turn = ([x, y]) => [(x - c[0]) * Math.cos(angle) - (y - c[1]) * Math.sin(angle), (x - c[0]) * Math.sin(angle) + (y - c[1]) * Math.cos(angle)];
  const p = path.map(turn), w = Math.max(...p.map(q => Math.abs(q[0]))) * 2 + 110, h = w * 0.62, mid = (Math.max(...p.map(q => q[1])) + Math.min(...p.map(q => q[1]))) / 2, [gx, gy] = p.at(-1);
  return `<svg class="holepic" viewBox="${Math.round(-w / 2)} ${Math.round(mid - h / 2)} ${Math.round(w)} ${Math.round(h)}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g transform="rotate(${((angle * 180) / Math.PI).toFixed(2)}) translate(${-c[0].toFixed(1)} ${-c[1].toFixed(1)})"><image href="/photos/small/${id}.webp" width="${m.w}" height="${m.h}" preserveAspectRatio="none"/></g><polyline class="shot-line" points="${round(p)}"/><circle class="cup" cx="${Math.round(gx)}" cy="${Math.round(gy)}" r="7"/></svg>`;
}

const toolRow = t => `<li><a href="${t.href}">${icon(t.icon)}<span><b>${t.name}</b>${t.text}</span>${icon('arrow-right')}</a></li>`;
const toolGroups = () => Object.entries(WHO).map(([who, name]) => `<section data-who="${who}"><h2 class="t1">${name}</h2><ul>${TOOLS.filter(t => t.who === who).map(toolRow).join('')}</ul></section>`).join('');
const guideCard = g => `<li><a class="story" href="/guides/${g.slug}"><div class="cover">${hole(...g.cover)}</div><b>${g.title}</b><span>${g.read} min read</span></a></li>`;
const newsCard = n => `<li><a class="item" href="/whats-new#${n.id}"><time datetime="${n.date}">${n.when}</time><b>${n.title}</b>${icon('arrow-right')}</a></li>`;

export function compose(route, { contact = true } = {}) {
  const [file, title, about] = PAGES[route];
  return read('layout.html').replace('{{main}}', () => read(`pages/${file}.html`)).replaceAll('{{title}}', title).replaceAll('{{about}}', about)
    .replace(/{{contact}}([\s\S]*?)(?:{{else}}([\s\S]*?))?{{\/contact}}/g, (_, yes, no = '') => (contact ? yes : no))
    .replace(/{{photo:(\w+):(\d+):(\d+)}}/g, (_, id, x, y) => `<img src="/photos/small/${id}.webp" alt="" loading="lazy" style="object-position:${x}% ${y}%">`)
    .replace(/{{hole:(\w+):(\d+)}}/g, (_, id, n) => hole(id, n))
    .replace('{{tools}}', toolGroups)
    .replace(/{{guides(?::(\d+))?}}/g, (_, n) => GUIDES.slice(0, n ? +n : 99).map(guideCard).join(''))
    .replace(/{{news(?::(\d+))?}}/g, (_, n) => NEWS.slice(0, n ? +n : 99).map(newsCard).join(''))
    .replace('{{newslist}}', () => NEWS.map(n => `<li id="${n.id}"><time datetime="${n.date}">${n.when}</time><div><h2 class="t3">${n.title}</h2><p>${n.text}</p>${n.href ? `<p><a class="link" href="${n.href}">${n.link}</a></p>` : ''}</div></li>`).join(''))
    .replace(/{{i:([\w-]+)}}/g, (_, n) => icon(n))
    .replace(new RegExp(`(<a class="top" href="${route}")`), '$1 aria-current="page"');
}
