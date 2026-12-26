// Activity: what friends are playing and have played, the week's board, and our own posts. Opened from the bell on Home.
// Posts stay short. Tapping one opens the whole round from the bottom of the screen; tapping a live round follows it hole by hole.
import { html, useState, useEffect, useRef } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { Sheet, useBack } from './ui.mjs';
import { useAccount, actApi, friendsApi, SignIn, spaced, canSignIn } from './friends.mjs';

const Icon = ({ name, size }) => html`<span class="ic" style=${size ? `width:${size}px;height:${size}px` : ''} aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
const short = n => String(n || '').replace(/\s+(golf (club|course|links|resort)|country club|golf & country club)$/i, '');
const dayOf = ms => { const d = new Date(ms), t = new Date(), y = new Date(Date.now() - 864e5); return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-US', { weekday: Date.now() - ms < 6 * 864e5 ? 'long' : undefined, month: 'short', day: 'numeric' }); };
const clock = ms => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const ago = m => (m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ago`);
const toPar = n => (n === 0 ? 'E' : n > 0 ? `+${n}` : `−${-n}`);
const pct = v => (v && v[1] ? Math.round((v[0] / v[1]) * 100) : null);
const TONES = ['c1', 'c2', 'c3', 'c4', 'c5'], toneOf = id => TONES[[...String(id || '')].reduce((n, c) => n + c.charCodeAt(0), 0) % TONES.length];
const initials = name => String(name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
export const Av = ({ who, size = 44 }) => html`<span class=${`av ${toneOf(who?.id)}`} style=${`width:${size}px;height:${size}px;font-size:${Math.round(size * 0.34)}px`} aria-hidden="true">${initials(who?.name)}</span>`;
const Dots = () => html`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></svg>`;
const an = n => (n === 11 || n === 18 || String(n).startsWith('8') ? 'an' : 'a');
const kind = (s, p) => (s - p < 0 ? 'bi' : s - p === 0 ? '' : s - p === 1 ? 'bo' : 'db');

// A title the golfer would have written: the best thing that happened in the round.
export function titleOf(p) {
  if (p.best?.kind === 'broke') return `Broke ${p.best.mark}`; if (p.best?.kind === 'low') return 'New personal best';
  const birds = p.line.filter(x => x[2] && x[2] < x[1]), eagle = p.line.find(x => x[2] && x[2] <= x[1] - 2);
  if (eagle) return `Eagle on ${eagle[0]}`; if (birds.length === 1) return `Birdie on ${birds[0][0]}`; if (birds.length > 1) return `${birds.length} birdies`;
  if (p.holes === 9) return `Nine holes at ${short(p.name)}`; const out = p.line.slice(0, 9).reduce((n, x) => n + x[2], 0), inn = p.line.slice(9).reduce((n, x) => n + x[2], 0);
  return p.line.length === 18 && Math.abs(out - inn) >= 4 ? (inn < out ? `Strong finish, ${inn} on the back` : `${out} on the front`) : `A round at ${short(p.name)}`;
}

// ---------- The whole screen ----------
export function Activity({ onClose }) {
  const s = useAccount(), [tab, setTab] = useState('friends'), [round, setRound] = useState(null), [live, setLive] = useState(null), [asks, setAsks] = useState(false), [add, setAdd] = useState(false), [signIn, setSignIn] = useState(false);
  useBack(true, onClose);
  const top = html`<header class="ac-head"><button class="ac-back" onClick=${onClose} aria-label="Back"><${Icon} name="chevron-left"/></button><h1>Activity</h1>${s.me && html`<button class="ac-btn" onClick=${() => setAdd(true)} aria-label="Add friends"><${Icon} name="user-plus"/></button>`}</header>
    <nav class="ac-tabs" role="tablist">${[['friends', 'Friends'], ['week', 'This week'], ['us', 'From us']].map(([k, t]) => html`<button key=${k} role="tab" aria-selected=${tab === k} class=${tab === k ? 'on' : ''} onClick=${() => setTab(k)}>${t}</button>`)}</nav>`;
  const body = !s.me ? html`<${Guest} cfg=${s.cfg} onSignIn=${() => setSignIn(true)} tab=${tab}/>` : tab === 'friends' ? html`<${Feed} me=${s.me} onRound=${setRound} onLive=${setLive} onAsks=${() => setAsks(true)} onAdd=${() => setAdd(true)}/>` : tab === 'week' ? html`<${Week} onAdd=${() => setAdd(true)} onRound=${setRound}/>` : html`<${FromUs}/>`;
  return html`<div class="act" role="dialog" aria-modal="true" aria-label="Activity"><div class="act-in">${top}${body}</div>
    ${round && html`<${RoundSheet} at=${round} me=${s.me} onClose=${() => setRound(null)}/>`}
    ${live && html`<${LiveSheet} at=${live} onClose=${() => setLive(null)}/>`}
    ${asks && html`<${Asks} onClose=${() => setAsks(false)}/>`}${add && html`<${AddFriends} me=${s.me} onClose=${() => setAdd(false)}/>`}${signIn && html`<${SignIn} onClose=${() => setSignIn(false)}/>`}</div>`;
}

function Guest({ cfg, onSignIn, tab }) {
  return html`<div class="ac-empty"><span class="ac-ill"><${Icon} name="users"/></span><h3>${tab === 'us' ? 'News from Fairway Flow' : 'See how your friends are playing'}</h3>
    <p>${canSignIn(cfg) ? 'Sign in to follow friends\' rounds, cheer them on while they play and see who had the best week.' : 'Friends need an account, and accounts are not switched on in this version of the app yet.'}</p>
    ${canSignIn(cfg) && html`<button class="ac-main" onClick=${onSignIn}>Sign in</button>`}</div>`;
}

// ---------- Friends ----------
function Feed({ me, onRound, onLive, onAsks, onAdd }) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [older, setOlder] = useState([]), [more, setMore] = useState(null), [busy, setBusy] = useState(false);
  const load = () => actApi.feed().then(x => { setD(x); setErr(''); if (!older.length) setMore(x.more); }).catch(e => setErr(e.message));
  useEffect(() => { load(); const t = setInterval(() => document.visibilityState === 'visible' && load(), 20_000); return () => clearInterval(t); }, []);
  const changed = (owner, id, part) => setD(x => x && { ...x, posts: x.posts.map(p => (p.who.id === owner && p.id === id ? { ...p, ...part } : p)) });
  if (!d) return html`<div class="ac-wait">${err ? html`<p class="bad" role="alert">${err}</p><button class="ac-quiet" onClick=${load}>Try again</button>` : html`<p class="hint" role="status">Loading…</p>`}</div>`;
  const posts = [...d.posts, ...older], lonely = !d.friends, waiting = d.asks + d.invites + d.notes.length;
  return html`${waiting > 0 && html`<button class="ac-asks" onClick=${onAsks}><span class="ac-dot"></span><span><b>${[d.asks && `${d.asks} friend request${d.asks > 1 ? 's' : ''}`, d.invites && `${d.invites} invite${d.invites > 1 ? 's' : ''}`, d.notes.length && `${d.notes.length} new`].filter(Boolean).join(', ')}</b><small>${d.notes[0] ? noteLine(d.notes[0]) : 'Tap to answer'}</small></span><${Icon} name="chevron-right"/></button>`}
    ${lonely && html`<${NoFriends} me=${me} onAdd=${onAdd}/>`}
    ${d.playing.length > 0 && html`<section class="ac-sec"><h2 class="ac-h">Playing now</h2><div class="ac-now">${d.playing.map(l => html`<button key=${l.who.id} class="ac-np" onClick=${() => onLive(l)}><span class="ac-np-top"><${Av} who=${l.who} size=${34}/><span><b>${l.who.name.split(' ')[0]}</b><small><i class=${`ac-live${l.quiet >= 30 ? ' quiet' : ''}`}></i>${l.hole ? `Hole ${l.hole}` : 'Finishing'}</small></span></span><span class="ac-np-sc"><b class=${l.strokes - l.par < 0 ? 'u' : ''}>${toPar(l.strokes - l.par)}</b><small>${l.quiet >= 30 ? ago(l.quiet) : `Thru ${l.line.length}`}</small></span></button>`)}</div></section>`}
    ${lonely && posts.length > 0 && html`<h2 class="ac-h ac-mine">Your rounds</h2>`}
    ${posts.map(p => html`<${Post} key=${p.who.id + p.id} p=${p} onOpen=${() => onRound(p)} changed=${changed} onGone=${() => load()}/>`)}
    ${!posts.length && !lonely && html`<div class="ac-empty small"><h3>No rounds yet</h3><p>When your friends finish a round it shows up here.</p></div>`}
    ${more && html`<button class="ac-quiet ac-older" disabled=${busy} onClick=${() => { setBusy(true); actApi.feed(posts.at(-1).when).then(x => { setOlder(o => [...o, ...x.posts]); setMore(x.more); }).catch(e => setErr(e.message)).finally(() => setBusy(false)); }}>Show older rounds</button>`}
    ${err && html`<p class="bad ac-pad" role="alert">${err}</p>`}`;
}
const noteLine = n => (n.kind === 'finished' ? `${n.from.name} finished: ${n.text}` : n.kind === 'comment' ? `${n.from.name}: ${n.text}` : '');

function NoFriends({ me, onAdd }) {
  const invite = async () => { const text = `I'm on Fairway Flow. Add me with my friend code ${spaced(me.code)}`; try { if (navigator.share) await navigator.share({ text, url: location.origin }); else await navigator.clipboard.writeText(text); } catch { /* closed */ } };
  return html`<div class="ac-empty"><span class="ac-ill"><${Icon} name="users"/></span><h3>Golf's better with friends</h3><p>Add the people you play with to see their rounds, cheer them on and compare each week.</p>
    <div class="ac-two"><button class="ac-main" onClick=${onAdd}>Add a friend</button><button class="ac-quiet" onClick=${invite}>Send an invite</button></div></div>`;
}

// One round in the feed: who, where, the score with net beside it, three numbers, and who they played with.
function Post({ p, onOpen, changed, onGone }) {
  const [menu, setMenu] = useState(false), nice = () => { changed(p.who.id, p.id, { iNice: !p.iNice, niceCount: p.niceCount + (p.iNice ? -1 : 1) }); actApi.nice(p.who.id, p.id).then(x => changed(p.who.id, p.id, x)).catch(() => changed(p.who.id, p.id, { iNice: p.iNice, niceCount: p.niceCount })); };
  const first = p.who.name.split(' ')[0], with_ = p.group.slice(1).filter(g => g.name !== 'You' && g.name !== p.who.name && g.name !== first).slice(0, 3);
  return html`<article class="ac-post">
    <header class="ac-by"><${Av} who=${p.who}/><button class="ac-by-txt" onClick=${onOpen}><b>${p.mine ? 'You' : p.who.name}</b><small><${Icon} name="map-pin"/>${short(p.name)}, ${dayOf(p.when)}</small></button><button class="ac-more" aria-label="More" onClick=${() => setMenu(true)}><${Dots}/></button></header>
    ${p.best && html`<button class="ac-best" onClick=${onOpen}><span><small><${Icon} name="star"/>Personal best</small><b>${p.best.kind === 'broke' ? `Broke ${p.best.mark}` : 'New low round'}</b><em>Old best was ${p.best.old}</em></span><i><small>Score</small>${p.strokes}</i></button>`}
    <button class="ac-box" onClick=${onOpen}>
      ${!p.best && html`<b class="ac-title">${titleOf(p)}</b>`}
      <div class="ac-tiles"><div class="ac-hero"><span><small>Gross</small><b>${p.strokes}</b></span><em>${typeof p.net === 'number' ? `Net ${Math.round(p.net)}` : `${p.holes} holes`}</em></div>
        <div class="ac-tile"><small>To par</small><b>${toPar(p.strokes - p.par)}</b></div><div class="ac-tile"><small>Putts</small><b>${p.putts && p.puttHoles === p.holes ? p.putts : '–'}</b></div><div class="ac-tile"><small>Greens</small><b>${pct(p.greens) ?? '–'}${pct(p.greens) !== null ? html`<sub>%</sub>` : ''}</b></div></div>
      <span class="ac-foot">${with_.length ? html`<span class="ac-faces">${with_.map(g => html`<${Av} key=${g.name} who=${{ id: g.name, name: g.name }} size=${24}/>`)}</span>With ${with_.map(g => g.name.split(' ')[0]).join(' and ')}` : html`<span>${p.tee ? `${p.tee} tees, ` : ''}${p.holes} holes</span>`}<span class="ac-go">Full round<${Icon} name="chevron-right"/></span></span>
    </button>
    <footer class="ac-acts"><button class=${p.iNice ? 'on' : ''} aria-pressed=${p.iNice} onClick=${nice} disabled=${p.mine}><${Icon} name="flag"/>${p.mine ? 'Nice rounds' : 'Nice round'}${p.niceCount ? html` <em>${p.niceCount}</em>` : ''}</button><button onClick=${onOpen}><${Icon} name="message-square"/>Comment${p.commentCount ? html` <em>${p.commentCount}</em>` : ''}</button></footer>
    ${menu && html`<${PostMenu} p=${p} onClose=${() => setMenu(false)} onGone=${onGone}/>`}</article>`;
}

function PostMenu({ p, onClose, onGone, cid = null }) {
  const [step, setStep] = useState(''), [err, setErr] = useState(''), go = f => f().then(() => { onGone?.(); onClose(); }).catch(e => setErr(e.message));
  return html`<${Sheet} title=${p.mine && !cid ? 'Your round' : 'Options'} onClose=${onClose}><div class="ac-menu">
    ${p.mine && !cid ? html`<button onClick=${() => go(() => actApi.hide(p.id, true))}><${Icon} name="eye-off"/><span><b>Hide this round</b><small>Friends won't see it. It stays in your history.</small></span></button>`
      : step === 'report' ? html`<p class="hint">Why are you reporting it? It's hidden until we've looked, and we read every report.</p>${['Rude or hateful', 'Spam', 'Fake score', 'Something else'].map(w => html`<button key=${w} onClick=${() => go(() => actApi.report(p.who.id, p.id, cid, w))}><span><b>${w}</b></span></button>`)}`
      : html`<button onClick=${() => setStep('report')}><${Icon} name="triangle-alert"/><span><b>Report ${cid ? 'comment' : 'round'}</b><small>We'll take a look.</small></span></button>${!cid && html`<button onClick=${() => go(() => actApi.block(p.who.id))}><${Icon} name="user-x"/><span><b>Block ${p.who.name}</b><small>You won't see each other's rounds or comments, and you stop being friends.</small></span></button>`}`}
    ${err && html`<p class="bad" role="alert">${err}</p>`}</div></${Sheet}>`;
}

// ---------- A round, opened ----------
function Card9({ line, from, now }) {
  const nine = Array.from({ length: 9 }, (_, k) => from + k + 1), at = h => line.find(x => x[0] === h), sum = nine.reduce((n, h) => n + (at(h)?.[2] || 0), 0), par = nine.reduce((n, h) => n + (at(h)?.[1] || 0), 0), any = nine.some(h => at(h));
  if (!any && !nine.includes(now)) return null;
  return html`<div class="ac-card"><span class="l">Hole</span>${nine.map(h => html`<span key=${h} class="h">${h}</span>`)}<span class="h r">${from ? 'In' : 'Out'}</span>
    <span class="l">Par</span>${nine.map(h => html`<span key=${h} class="h">${at(h)?.[1] || ''}</span>`)}<span class="h r">${nine.every(h => at(h)?.[1]) ? par : ''}</span>
    <span class="l">Score</span>${nine.map(h => { const x = at(h); return x?.[2] ? html`<span key=${h} class=${`s ${kind(x[2], x[1])}`}>${x[2]}</span>` : h === now ? html`<span key=${h} class="s nx">${h}</span>` : html`<span key=${h} class="s e">–</span>`; })}<span class="tot">${nine.every(h => at(h)?.[2]) ? sum : ''}</span></div>`;
}

function RoundSheet({ at, me, onClose }) {
  const [p, setP] = useState(null), [err, setErr] = useState(''), [text, setText] = useState(''), [busy, setBusy] = useState(false), [menu, setMenu] = useState(null);
  const load = () => actApi.post(at.who.id, at.id).then(x => setP(x.post)).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  const x = p || at, send = async () => { const t = text.trim(); if (!t) return; setBusy(true); try { const { comment } = await actApi.comment(x.who.id, x.id, t); setP(v => ({ ...v, comments: [...(v.comments || []), comment] })); setText(''); } catch (e) { setErr(e.message); } setBusy(false); };
  const nice = () => actApi.nice(x.who.id, x.id).then(r => setP(v => ({ ...v, ...r }))).catch(e => setErr(e.message));
  const pl = x.played, g = x.group || [];
  return html`<${Sheet} title=${x.mine ? 'Your round' : `${x.who.name.split(' ')[0]}'s round`} onClose=${onClose}><div class="ac-round">
    <div class="ac-by"><${Av} who=${x.who}/><span class="ac-by-txt"><b>${x.mine ? 'You' : x.who.name}</b><small>${x.name}, ${dayOf(x.when)}</small></span></div>
    <h3 class="ac-rtitle">${titleOf(x)}</h3><p class="ac-meta">${[x.tee && `${x.tee} tees`, `${x.holes} holes`, x.minutes && `${Math.floor(x.minutes / 60)}h ${String(x.minutes % 60).padStart(2, '0')}m`].filter(Boolean).join(', ')}</p>
    <div class="ac-tiles"><div class="ac-hero"><span><small>Gross</small><b>${x.strokes}</b></span><em>${typeof x.net === 'number' ? `Net ${Math.round(x.net)}` : 'No net yet'}</em></div>
      <div class="ac-tile"><small>To par</small><b>${toPar(x.strokes - x.par)}</b></div><div class="ac-tile"><small>Fairways</small><b>${pct(x.fairways) ?? '–'}${pct(x.fairways) !== null ? html`<sub>%</sub>` : ''}</b></div><div class="ac-tile"><small>Greens</small><b>${pct(x.greens) ?? '–'}${pct(x.greens) !== null ? html`<sub>%</sub>` : ''}</b></div></div>
    ${pl && html`<p class="ac-pl"><b>Played like ${an(pl.value)} ${pl.value}</b> on an average par 72${x.tough ? html`<span class=${`ac-tag ${x.tough}`}>${x.tough === 'hard' ? 'Hard course' : 'Easy course'}</span>` : ''}${pl.unrated ? ' (no rating for these tees, so it uses par)' : pl.est ? ' (estimated rating)' : ''}</p>`}
    <div class="ac-sub"><b>Scorecard</b>${x.signed?.length ? html`<span><${Icon} name="check"/>Signed by ${x.signed.join(' and ')}</span>` : ''}</div>
    <${Card9} line=${x.line} from=${0}/><${Card9} line=${x.line} from=${9}/>
    <p class="ac-meta">${x.spread ? [x.spread.birdie && `${x.spread.birdie} birdie${x.spread.birdie > 1 ? 's' : ''}`, `${x.spread.par} par${x.spread.par === 1 ? '' : 's'}`, `${x.spread.bogey} bogey${x.spread.bogey === 1 ? '' : 's'}`, x.spread.double && `${x.spread.double} double${x.spread.double > 1 ? 's' : ''} or worse`].filter(Boolean).join(', ') : ''}${x.putts && x.puttHoles === x.holes ? `. ${x.putts} putts.` : ''}</p>
    ${g.length > 1 && html`<div class="ac-sub"><b>The group</b><span>${g.every(r => typeof r.net === 'number') ? 'Gross and net' : 'Gross'}</span></div><div class="ac-group">${g.map(r => html`<div key=${r.name}><${Av} who=${{ id: r.name, name: r.name }} size=${36}/><b>${r.name === 'You' && !x.mine ? x.who.name.split(' ')[0] : r.name}</b><strong>${r.strokes}</strong><small>${typeof r.net === 'number' ? `Net ${Math.round(r.net)}` : toPar(r.strokes - r.par)}</small></div>`)}</div>`}
    <div class="ac-sub"><b>Comments</b><span>${x.niceCount ? `${x.niceCount} nice round${x.niceCount > 1 ? 's' : ''}` : ''}</span></div>
    ${(x.comments || []).map(c => html`<div key=${c.id} class=${`ac-cmt${c.held ? ' held' : ''}`}><${Av} who=${{ id: c.by, name: c.name }} size=${32}/><p><b>${c.mine ? 'You' : c.name}</b>${c.text}<small>${dayOf(c.at)}${c.held ? '. Only you can see this until we have looked at it.' : ''}</small></p>${(c.mine || x.mine) ? html`<button class="ac-x" aria-label="Delete comment" onClick=${() => actApi.uncomment(x.who.id, x.id, c.id).then(load)}><${Icon} name="x"/></button>` : html`<button class="ac-x" aria-label="Report comment" onClick=${() => setMenu(c.id)}><${Dots}/></button>`}</div>`)}
    ${p && !(p.comments || []).length && html`<p class="hint">No comments yet.</p>`}${err && html`<p class="bad" role="alert">${err}</p>`}
    <form class="ac-say" onSubmit=${e => { e.preventDefault(); send(); }}><input value=${text} maxlength="280" placeholder="Add a comment" aria-label="Add a comment" onInput=${e => setText(e.target.value)}/>${text.trim() ? html`<button class="ac-main small" disabled=${busy}>Post</button>` : !x.mine && html`<button type="button" class=${`ac-main small${x.iNice ? ' on' : ''}`} onClick=${nice}><${Icon} name="flag"/>${x.iNice ? 'Nice round!' : 'Nice round'}</button>`}</form>
    ${menu && html`<${PostMenu} p=${x} cid=${menu} onClose=${() => setMenu(null)} onGone=${load}/>`}</div></${Sheet}>`;
}

// ---------- A friend's round, live ----------
function LiveSheet({ at, onClose }) {
  const [l, setL] = useState(at), [err, setErr] = useState(''), [cheered, setCheered] = useState({});
  useEffect(() => { const ask = () => actApi.live(at.who.id).then(x => setL(x.live)).catch(e => setErr(e.message)); ask(); const t = setInterval(() => document.visibilityState === 'visible' && ask(), 10_000); return () => clearInterval(t); }, []);
  const cheer = h => { setCheered(c => ({ ...c, [h]: true })); actApi.cheer(at.who.id, h).catch(() => {}); };
  const watch = () => actApi.watch(at.who.id, !l.watching).then(x => setL(v => ({ ...v, watching: x.watching }))).catch(e => setErr(e.message));
  const done = [...(l.line || [])].reverse(), first = at.who.name.split(' ')[0], name = h => (h[2] - h[1] <= -2 ? 'Eagle' : h[2] - h[1] === -1 ? 'Birdie' : h[2] === h[1] ? 'Par' : h[2] - h[1] === 1 ? 'Bogey' : h[2] - h[1] === 2 ? 'Double bogey' : `${h[2] - h[1]} over`);
  return html`<${Sheet} title=${`${first}'s round`} onClose=${onClose}><div class="ac-round">
    <div class="ac-by"><${Av} who=${at.who}/><span class="ac-by-txt"><b>${at.who.name}</b><small>${short(l.name)}, started ${clock(l.began)}</small></span><span class="ac-livetag"><i class="ac-live"></i>Live</span></div>
    <div class="ac-tiles"><div class="ac-hero"><span><small>To par</small><b>${toPar(l.strokes - l.par)}</b></span><em>Thru ${l.line.length}</em></div><div class="ac-tile"><small>Hole</small><b>${l.hole || '–'}</b></div><div class="ac-tile"><small>Strokes</small><b>${l.strokes}</b></div><div class="ac-tile"><small>${l.quiet >= 30 ? 'Updated' : 'Playing'}</small><b class="sm">${l.quiet >= 30 ? ago(l.quiet) : `${l.plan} holes`}</b></div></div>
    <div class="ac-sub"><b>${(l.hole || 0) > 9 || l.line.some(x => x[0] > 9) ? 'Scorecard' : 'Front nine'}</b><span>Updates as ${first} scores</span></div><${Card9} line=${l.line} from=${0} now=${l.hole}/>${l.line.some(x => x[0] > 9) || l.hole > 9 ? html`<${Card9} line=${l.line} from=${9} now=${l.hole}/>` : ''}
    <div class="ac-sub"><b>Hole by hole</b><span>Newest first</span></div>
    ${done.map(h => html`<div key=${h[0]} class="ac-mom"><span class=${`s ${kind(h[2], h[1])}`}>${h[2]}</span><p>${name(h)} on ${h[0]}<small>Par ${h[1]}</small></p><button class=${`ac-cheer${cheered[h[0]] ? ' on' : ''}`} onClick=${() => cheer(h[0])} disabled=${cheered[h[0]]}>${cheered[h[0]] ? 'Cheered' : 'Cheer'}</button></div>`)}
    <p class="hint">Cheers reach ${first} after the round, not mid-swing.</p>${err && html`<p class="bad" role="alert">${err}</p>`}
    <div class="ac-two pinned"><button class=${`ac-main${cheered[0] ? ' on' : ''}`} onClick=${() => cheer(0)} disabled=${cheered[0]}><${Icon} name="flag"/>${cheered[0] ? 'Cheered' : 'Cheer'}</button><button class=${`ac-quiet${l.watching ? ' on' : ''}`} onClick=${watch}><${Icon} name="bell"/>${l.watching ? 'We\'ll tell you' : 'Tell me at 18'}</button></div></div></${Sheet}>`;
}

// ---------- This week ----------
function Week({ onAdd }) {
  const [w, setW] = useState(null), [err, setErr] = useState('');
  useEffect(() => { actApi.week().then(setW).catch(e => setErr(e.message)); }, []);
  if (!w) return html`<div class="ac-wait">${err ? html`<p class="bad" role="alert">${err}</p>` : html`<p class="hint" role="status">Loading…</p>`}</div>`;
  const d = ms => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), rows = w.board.filter(r => r.best), open = Math.max(0, 3 - rows.length);
  const award = a => (a.kind === 'improved' ? ['trending-up', 'Most improved', `${a.who.name}, ${a.by} better than usual`, `−${a.by}`] : a.kind === 'holes' ? ['flag', 'Most holes played', a.who.name, a.n] : ['star', 'Most birdies', a.who.name, a.n]);
  return html`<section class="ac-wk"><div class="ac-sub top"><b>Best round this week</b><span>${d(w.from)} to ${d(w.to - 864e5)}</span></div>
    <p class="ac-note">Every round is turned into the same average course, so a score is fair wherever it was played. Resets Monday.</p>
    <ol class="ac-board">${rows.map((r, i) => html`<li key=${r.who.id} class=${r.me ? 'me' : ''}><i>${i + 1}</i><${Av} who=${r.who} size=${38}/><p><b>${r.me ? 'You' : r.who.name}</b><small>Shot ${r.best.strokes} at ${short(r.best.name)}${r.best.holes < 18 ? ' (9)' : ''}${r.best.tough ? html`<span class=${`ac-tag ${r.best.tough}`}>${r.best.tough === 'hard' ? 'Hard course' : 'Easy course'}</span>` : ''}</small></p><span class="r"><small>Played like</small><b>${r.best.played.value}${r.best.played.est ? html`<sup>*</sup>` : ''}</b></span></li>`)}
      ${Array.from({ length: open }, (_, i) => html`<li key=${`o${i}`} class="open"><i>${rows.length + i + 1}</i><span class="av open">+</span><p><b>Open spot</b><small>${w.friends ? 'Nobody else has played yet' : 'Invite a friend to fill it'}</small></p></li>`)}</ol>
    ${rows.some(r => r.best.played.est) && html`<p class="ac-note">* Worked out from the yards or par, because those tees have no rating yet.</p>`}
    ${!w.friends && html`<button class="ac-main wide" onClick=${onAdd}>Add friends</button>`}
    <div class="ac-sub"><b>Your week</b><span>${w.you.rounds} round${w.you.rounds === 1 ? '' : 's'}</span></div>
    <div class="ac-tiles three"><div class="ac-tile"><small>Best</small><b>${w.you.best ?? '–'}</b></div><div class="ac-tile"><small>${w.you.average ? 'Average' : 'Holes'}</small><b>${w.you.average ?? w.you.holes}</b></div><div class="ac-tile"><small>Birdies</small><b>${w.you.birdies}</b></div></div>
    ${w.awards.length > 0 && html`<div class="ac-sub"><b>Also this week</b></div>${w.awards.map(a => { const [ic, t, who, v] = award(a); return html`<div key=${a.kind} class="ac-aw"><span><${Icon} name=${ic}/></span><p><b>${t}</b><small>${who}</small></p><b>${v}</b></div>`; })}`}</section>`;
}

// ---------- From us ----------
function FromUs() {
  const [list, setList] = useState(null), [err, setErr] = useState(''), load = () => actApi.news().then(x => setList(x.news)).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (!list) return html`<div class="ac-wait">${err ? html`<p class="bad" role="alert">${err}</p>` : html`<p class="hint" role="status">Loading…</p>`}</div>`;
  const join = n => actApi.join(n.id, n.joined).then(load).catch(e => setErr(e.message)), when = ms => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return html`${list.map(n => html`<article key=${n.id} class="ac-us"><span class="ac-k"><span class="ac-lg"><${Icon} name=${n.kind === 'challenge' ? 'flag' : n.kind === 'tip' ? 'target' : 'star'}/></span>${n.kind === 'challenge' ? 'Challenge' : n.kind === 'tip' ? 'Tip' : n.kind === 'course' ? 'Course spotlight' : 'New in the app'}</span>
    ${n.photo && html`<div class="ac-photo" style=${`background-image:url(${n.photo})`}><span>${n.open ? `Ends ${when(n.ends - 864e5)}` : 'Finished'}</span></div>`}
    <h3>${n.title}</h3><p>${n.body}</p>
    ${n.kind === 'challenge' && html`<div class="ac-prog" aria-label=${`${n.done} of ${n.holes} holes`}>${Array.from({ length: Math.min(18, n.holes) }, (_, i) => html`<i key=${i} class=${i < Math.round((n.done / n.holes) * Math.min(18, n.holes)) ? 'f' : ''}></i>`)}</div>
      <div class="ac-row"><span>${n.joined ? (n.done >= n.holes ? 'Done. It\'s on your profile.' : `${n.done} of ${n.holes} holes`) : n.friendsIn ? `${n.friendsIn} friend${n.friendsIn > 1 ? 's' : ''} joined` : 'Be the first of your friends'}</span>${n.open && html`<button class=${n.joined ? 'ac-quiet' : 'ac-main'} onClick=${() => join(n)}>${n.joined ? 'Leave' : 'Join'}</button>`}</div>`}
    ${n.kind !== 'challenge' && html`<small class="ac-when">${when(n.at)}</small>`}</article>`)}${err && html`<p class="bad ac-pad" role="alert">${err}</p>`}`;
}

// ---------- Requests, invites and what's new ----------
function Asks({ onClose }) {
  const [d, setD] = useState(null), [notes, setNotes] = useState([]), [err, setErr] = useState('');
  const load = () => friendsApi.list().then(setD).catch(e => setErr(e.message));
  useEffect(() => { load(); actApi.feed().then(x => setNotes(x.notes)).then(() => actApi.seen()).catch(() => {}); }, []);
  const answer = (id, yes) => friendsApi.answer(id, yes).then(load).catch(e => setErr(e.message));
  return html`<${Sheet} title="Requests" onClose=${onClose}><div class="ac-round">
    ${d?.incoming.map(f => html`<div key=${f.id} class="ac-req"><${Av} who=${f} size=${40}/><p><b>${f.name}</b><small>Wants to be friends</small></p><button class="ac-main small" onClick=${() => answer(f.id, true)}>Accept</button><button class="ac-quiet small" onClick=${() => answer(f.id, false)}>No</button></div>`)}
    ${d?.invites.map(x => html`<a key=${x.from.id} class="ac-req" href=${x.link}><${Av} who=${x.from} size=${40}/><p><b>${x.from.name}</b><small>Invited you to their round at ${short(x.name)}</small></p><span class="ac-main small">Join</span></a>`)}
    ${notes.map(n => html`<div key=${n.id} class="ac-req"><${Av} who=${n.from} size=${40}/><p><b>${n.from.name}</b><small>${n.kind === 'finished' ? `Finished: ${n.text}` : `Commented: ${n.text}`}</small></p></div>`)}
    ${d && !d.incoming.length && !d.invites.length && !notes.length && html`<p class="hint">Nothing waiting.</p>`}${err && html`<p class="bad" role="alert">${err}</p>`}</div></${Sheet}>`;
}

function AddFriends({ me, onClose }) {
  const [code, setCode] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const add = () => friendsApi.add(code).then(x => { setMsg(x.state === 'friends' ? `You and ${x.friend.name} are friends.` : `Asked ${x.friend.name}. They'll see it next time they open the app.`); setCode(''); setErr(''); }).catch(e => setErr(e.message));
  const share = async () => { const text = `Add me on Fairway Flow: my friend code is ${spaced(me.code)}`; try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(spaced(me.code)); setMsg('Copied your code.'); } } catch { /* closed */ } };
  return html`<${Sheet} title="Add friends" onClose=${onClose}><div class="ac-round">
    <p class="hint">Friends add each other with a code. You both see each other's rounds, unless one of you turns that off.</p>
    <div class="ac-sub"><b>Your code</b></div><div class="ac-codebox"><b>${spaced(me.code)}</b><button class="ac-quiet small" onClick=${share}><${Icon} name="share-2"/>Share</button></div>
    <div class="ac-sub"><b>Their code</b></div><form class="ac-say" onSubmit=${e => { e.preventDefault(); add(); }}><input value=${code} maxlength="9" placeholder="8 letters and numbers" aria-label="Friend code" autocapitalize="characters" onInput=${e => setCode(e.target.value)}/><button class="ac-main small" disabled=${code.replace(/\W/g, '').length < 8}>Add</button></form>
    ${msg && html`<p class="hint" role="status">${msg}</p>`}${err && html`<p class="bad" role="alert">${err}</p>`}</div></${Sheet}>`;
}

// The bell on Home: a dot when something is waiting. Checks once when Home opens.
export function useWaiting(me) { const [n, setN] = useState(0); useEffect(() => { if (!me) return setN(0); let on = true; actApi.feed().then(x => on && setN(x.asks + x.invites + x.notes.length + x.playing.length)).catch(() => {}); return () => { on = false; }; }, [me?.id]); return n; }
