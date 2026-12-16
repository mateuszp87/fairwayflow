// The public site. Each page is a plain HTML file in site/pages. The header and footer are shared.
// Pages can use a few short codes, all handled in this file:
//   {{i:clock}}            a line icon from public/icons.mjs
//   {{routing:bandon}}     all 18 holes of a course, drawn from its map
//   {{hole:pebble:7}}      one hole, drawn from its map
//   {{tools}} {{tools:8}}  cards from tools.mjs, all of them or the first few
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
function routing(id) {
  const m = mapOf(id), xs = m.holes.flatMap(h => h.path.map(p => p[0])), ys = m.holes.flatMap(h => h.path.map(p => p[1])), pad = 60, x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
  const w = Math.max(...xs) + pad - x, h = Math.max(...ys) + pad - y, turn = h > w * 1.15; // lay tall courses on their side so the drawings match
  const inner = `${m.holes.map(o => `<polyline points="${round(o.path)}"/>`).join('')}${m.holes.map(o => { const [cx, cy] = o.path.at(-1); return `<circle cx="${Math.round(cx)}" cy="${Math.round(cy)}" r="20"/>`; }).join('')}`;
  return turn ? `<svg class="routing" viewBox="0 0 ${Math.round(h)} ${Math.round(w)}" aria-hidden="true"><g transform="translate(0 ${Math.round(w)}) rotate(-90) translate(${-Math.round(x)} ${-Math.round(y)})">${inner}</g></svg>`
    : `<svg class="routing" viewBox="${Math.round(x)} ${Math.round(y)} ${Math.round(w)} ${Math.round(h)}" aria-hidden="true">${inner}</svg>`;
}
// One hole lying left to right, with the ground around it.
function hole(id, n) {
  const m = mapOf(id), path = m.holes[n - 1].path, a = path[0], b = path.at(-1), angle = -Math.atan2(b[1] - a[1], b[0] - a[0]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const turn = ([x, y]) => [(x - c[0]) * Math.cos(angle) - (y - c[1]) * Math.sin(angle), (x - c[0]) * Math.sin(angle) + (y - c[1]) * Math.cos(angle)];
  const p = path.map(turn), w = Math.max(430, Math.max(...p.map(q => q[0])) * 2 + 130), h = w * 0.56, mid = (Math.max(...p.map(q => q[1])) + Math.min(...p.map(q => q[1]))) / 2;
  const near = m.areas.map(x => ({ k: x.k, p: x.p.map(turn) })).filter(x => x.p.some(q => Math.abs(q[0]) < w / 2 && Math.abs(q[1] - mid) < h / 2)), draw = (...kinds) => near.filter(x => kinds.includes(x.k)).map(x => `<polygon class="a-${x.k}" points="${round(x.p)}"/>`).join('');
  const others = m.holes.filter(o => o.hole !== +n).map(o => `<polyline class="a-strip" points="${round(o.path.map(turn))}"/>`).join(''), [gx, gy] = p.at(-1);
  return `<svg class="holepic" viewBox="${Math.round(-w / 2)} ${Math.round(mid - h / 2)} ${Math.round(w)} ${Math.round(h)}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${draw('wood', 'water')}${others}<polyline class="a-strip" points="${round(p)}"/>${draw('fairway', 'tee', 'sand', 'green')}<polyline class="shot-line" points="${round(p)}"/><circle class="cup" cx="${Math.round(gx)}" cy="${Math.round(gy)}" r="7"/></svg>`;
}

const toolCard = t => `<li data-who="${t.who}"><a class="tool" href="${t.href}">${icon(t.icon)}<b>${t.name}</b><span>${t.text}</span><em>${WHO[t.who]}</em></a></li>`;
const guideCard = g => `<li><a class="story" href="/guides/${g.slug}"><div class="cover">${hole(...g.cover)}</div><b>${g.title}</b><span>${g.read} min read</span></a></li>`;
const newsCard = n => `<li><a class="item" href="/whats-new#${n.id}"><time datetime="${n.date}">${n.when}</time><b>${n.title}</b>${icon('arrow-right')}</a></li>`;

export function compose(route, { contact = true } = {}) {
  const [file, title, about] = PAGES[route];
  return read('layout.html').replace('{{main}}', () => read(`pages/${file}.html`)).replaceAll('{{title}}', title).replaceAll('{{about}}', about)
    .replace(/{{contact}}([\s\S]*?)(?:{{else}}([\s\S]*?))?{{\/contact}}/g, (_, yes, no = '') => (contact ? yes : no))
    .replace(/{{routing:(\w+)}}/g, (_, id) => routing(id))
    .replace(/{{hole:(\w+):(\d+)}}/g, (_, id, n) => hole(id, n))
    .replace(/{{tools(?::(\w+))?}}/g, (_, n) => (n ? TOOLS.filter(t => t.first).slice(0, +n) : TOOLS).map(toolCard).join(''))
    .replace(/{{guides(?::(\d+))?}}/g, (_, n) => GUIDES.slice(0, n ? +n : 99).map(guideCard).join(''))
    .replace(/{{news(?::(\d+))?}}/g, (_, n) => NEWS.slice(0, n ? +n : 99).map(newsCard).join(''))
    .replace('{{newslist}}', () => NEWS.map(n => `<li id="${n.id}"><time datetime="${n.date}">${n.when}</time><div><h2 class="t3">${n.title}</h2><p>${n.text}</p>${n.href ? `<p><a class="link" href="${n.href}">${n.link}</a></p>` : ''}</div></li>`).join(''))
    .replace(/{{i:([\w-]+)}}/g, (_, n) => icon(n))
    .replace(new RegExp(`(<a class="top" href="${route}")`), '$1 aria-current="page"');
}
