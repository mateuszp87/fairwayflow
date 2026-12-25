// How a group shows up on everyone else's map: two or three letters and a colour of their own. Blue is always you.
import { html } from './vendor/preact.js';
import { saved } from './ui.mjs';
export const HUES = ['#b4553a', '#7a5a8c', '#2f7a78', '#a8506a', '#9a6a2e', '#2f6b4a', '#4a5e9a', '#7a5a3e'];
export const tidy = s => String(s || '').normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
export const lettersOf = () => { const own = saved.get('ff-letters'); if (own) return tidy(own); const n = (saved.get('ff-name') || '').trim().split(/\s+/).filter(Boolean); return tidy(n.length > 1 ? n[0][0] + n.at(-1)[0] : (n[0] || '').slice(0, 2)) || 'ME'; };
export const hue = () => { const h = saved.get('ff-hue'); return h === null || h === undefined || h === '' ? [...lettersOf()].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % HUES.length : +h % HUES.length; };
export const Badge = ({ b, size = 2 }) => html`<i class="p-badge" style=${`--hue:${b ? HUES[b.c] || HUES[0] : '#5d6b62'}`} aria-hidden="true">${b ? b.t : size}</i>`;
// How far along the course they are, in words people use.
export const away = g => (g.gap === null || g.gap === undefined ? '' : Math.abs(g.gap) < 0.75 ? 'right by you' : `${Math.round(Math.abs(g.gap)) || 1} ${Math.round(Math.abs(g.gap)) > 1 ? 'holes' : 'hole'} ${g.gap > 0 ? 'ahead' : 'behind'}`);
export const where = g => (g.frac < 0.1 ? `On the tee of ${g.hole}` : g.frac > 0.85 ? `On the green of ${g.hole}` : `On hole ${g.hole}`);
export function People({ list, pick, at, t = null }) { return html`<ul class="p-list">${list.map(g => html`<li key=${g.id}><button aria-pressed=${at === g.id} onClick=${() => pick(at === g.id ? null : g.id)}><${Badge} b=${g.badge} size=${g.size2 || g.size}/><span><b>${where(g)}</b><small>${[t && g.tee ? `${t(g.tee)} tee time` : '', `${g.size2 || g.size} ${(g.size2 || g.size) === 1 ? 'player' : 'players'}`, away(g)].filter(Boolean).join(', ')}</small></span><em class=${g.fresh ? 'on' : ''}>${g.fresh ? 'Live' : 'About there'}</em></button></li>`)}</ul>`; }
