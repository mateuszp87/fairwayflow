// Signing in, backing up and friends. All optional: without an account the app works exactly the same, and nothing leaves the phone.
// With one, rounds are backed up and friends can see your Fairway Flow handicap and recent rounds (each can be switched off).
import { html, useState, useEffect, useRef } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { Sheet, saved } from './ui.mjs';
import * as R from './round.mjs';
import { Face } from './me.mjs';

const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
const still = globalThis.FF_STATIC, base = still && !still.live ? null : globalThis.FF_SERVER || ''; // a copy of the site with no server has no accounts
const short = n => String(n || '').replace(/\s+(golf (club|course|links|resort)|country club)$/i, '');
const day = ms => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const ago = ms => { const m = Math.round((Date.now() - ms) / 60e3); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : day(ms); };
export const spaced = c => (c ? `${c.slice(0, 4)} ${c.slice(4)}` : '');

// ---------- One shared state for the whole app ----------
let state = { cfg: null, me: R.read('ff-me', null), session: saved.get('ff-session'), busy: false, error: '' };
const subs = new Set(), set = x => { state = { ...state, ...x }; for (const f of subs) f(state); };
// Once per visit, a signed-in phone backs up and picks up any round a friend scored for it.
let opened = false;
export function useAccount() { const [s, put] = useState(state); useEffect(() => { subs.add(put); put(state); config().then(cfg => { if (cfg && state.session && !opened) { opened = true; setTimeout(sync, 1200); } }); return () => subs.delete(put); }, []); return s; }
export const canSignIn = cfg => !!(cfg && (cfg.google || cfg.apple || cfg.email || cfg.dev));

export async function golfCall(method, path, body) { return call(method, path, body); }
async function call(method, path, body) {
  const r = await fetch(`${base}${path}`, { method, headers: { ...(state.session ? { authorization: `Bearer ${state.session}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => null);
  if (!r) throw new Error('No connection right now. Try again when you have signal.');
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && state.session) forget();
  if (!r.ok) throw new Error(j.error || 'That did not work. Try again.');
  return j;
}
let asked = null;
export function config() { if (base === null) { set({ cfg: false }); return Promise.resolve(false); } asked ||= call('GET', '/api/auth/config').then(cfg => (set({ cfg }), cfg)).catch(() => { asked = null; set({ cfg: false }); return false; }); return asked; }
function forget() { saved.set('ff-session', null); saved.set('ff-me', null); set({ session: null, me: null }); }
const keepMe = me => { R.write('ff-me', me); set({ me }); };

// ---------- Signing in ----------
async function finish(p) {
  set({ busy: true, error: '' });
  try {
    const { session, me } = await p; saved.set('ff-session', session); set({ session }); keepMe(me);
    const name = saved.get('ff-name'), user = saved.get('ff-user');
    if (name || user) keepMe(await call('PUT', '/api/me', { ...(name ? { name } : {}), ...(user ? { user } : {}) })); else if (me.name) saved.set('ff-name', me.name);
    await sync(); set({ busy: false }); return true;
  } catch (e) { set({ busy: false, error: e.message }); return false; }
}
const load = src => new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = Object.assign(document.createElement('script'), { src, async: true, onload: ok, onerror: () => no(new Error('Could not reach the sign-in page. Check your connection.')) }); document.head.append(s); });
export async function withApple() {
  set({ error: '' });
  try {
    await load('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js');
    globalThis.AppleID.auth.init({ clientId: state.cfg.apple, scope: 'name', redirectURI: `${location.origin}/play`, usePopup: true });
    const r = await globalThis.AppleID.auth.signIn(), n = r.user?.name;
    return finish(call('POST', '/api/auth/apple', { token: r.authorization.id_token, name: n?.firstName || '' }));
  } catch (e) { if (e?.error !== 'popup_closed_by_user') set({ error: e.message || 'Apple sign-in did not finish.' }); return false; }
}
// Email: we send a 6-digit code, the golfer types it in.
export async function askCode(email) { set({ busy: true, error: '' }); try { const r = await call('POST', '/api/auth/email', { email }); set({ busy: false }); return r; } catch (e) { set({ busy: false, error: e.message }); return null; } }
export const withCode = (email, code) => finish(call('POST', '/api/auth/code', { email, code, name: saved.get('ff-name') || '' }));
function EmailWay({ alone }) {
  const s = useAccount(), [email, setEmail] = useState(''), [sent, setSent] = useState(null), [code, setCode] = useState(''), [open, setOpen] = useState(alone), box = useRef();
  useEffect(() => { if (sent) box.current?.focus(); }, [sent]);
  const send = async e => { e?.preventDefault(); const r = await askCode(email.trim()); if (r) { setSent(r); setCode(''); } };
  const check = c => { setCode(c); if (c.length === 6 && !s.busy) withCode(email.trim(), c); };
  if (!open) return html`<button class="ac-mail" onClick=${() => setOpen(true)}><${Icon} name="mail"/>Continue with email</button>`;
  if (!sent) return html`<form class="ac-email" onSubmit=${send}><label for="ace">Your email</label><input id="ace" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" value=${email} onInput=${e => setEmail(e.target.value)} placeholder="you@example.com" maxlength="254" required/><button class="main" disabled=${s.busy || !email.includes('@')}>Send me a code</button><small>We email you a 6-digit code. No password.</small></form>`;
  return html`<form class="ac-email" onSubmit=${e => { e.preventDefault(); if (code.length === 6) withCode(email.trim(), code); }}><label for="acc">Code sent to <b>${email.trim()}</b></label><input id="acc" ref=${box} class="ac-digits" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" value=${code} onInput=${e => check(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000"/>${sent.code && html`<small>Test server: your code is ${sent.code}</small>`}<button class="main" disabled=${s.busy || code.length !== 6}>Sign in</button><div class="ac-again"><button type="button" class="quiet" disabled=${s.busy} onClick=${send}>Send a new code</button><button type="button" class="quiet" onClick=${() => { setSent(null); setCode(''); set({ error: '' }); }}>Use another email</button></div><small>Not there? Check your spam folder. The code works for 10 minutes.</small></form>`;
}
export const withDev = name => finish(call('POST', '/api/auth/dev', { who: name, name }));
function GoogleButton({ done }) {
  const el = useRef();
  useEffect(() => { let live = true; load('https://accounts.google.com/gsi/client').then(() => { if (!live || !el.current) return; const g = globalThis.google.accounts.id; g.initialize({ client_id: state.cfg.google, callback: r => finish(call('POST', '/api/auth/google', { token: r.credential })).then(ok => ok && done()) }); g.renderButton(el.current, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: Math.min(360, el.current.clientWidth || 320) }); }).catch(e => set({ error: e.message })); return () => { live = false; }; }, []);
  return html`<div class="ac-google" ref=${el}></div>`;
}
export async function signOut() { try { await call('POST', '/api/auth/out'); } catch { /* signed out here either way */ } forget(); }
export async function deleteAccount() { await call('DELETE', '/api/me'); forget(); }

// ---------- Backing up ----------
// Every round on the phone and every round in the account end up in both places. A round deleted on the phone stays deleted.
export function summary(list) {
  const own = list.filter(r => r.type !== 'practice'), last = own[0], rated = own.find(r => r.rate), hc = R.handicap(own, { rate: rated?.rate, holes: rated?.size || 18 }), mine = saved.get('ff-hcp');
  return { hi: mine && !Number.isNaN(+mine) ? +mine : hc.hi, last: last ? { name: last.name, when: last.when, strokes: last.strokes, par: last.par, holes: last.holes } : null, scores: own.filter(r => r.holes === 18).slice(0, 12).map(r => ({ when: r.when, strokes: r.strokes })), rounds: own.length };
}
let running = null;
export function sync() {
  if (!state.session) return Promise.resolve(false);
  running ||= (async () => {
    try {
      await flush();
      const gone = new Set(R.read('ff-gone', [])), got = await call('GET', '/api/me/rounds'), theirs = got.rounds || [], inbox = (got.inbox || []).map(x => x.round).filter(r => r?.id), all = new Map();
      for (const r of [...inbox, ...theirs, ...R.pastRounds()]) if (r?.id && !gone.has(r.id)) all.set(r.id, r);
      const list = [...all.values()].sort((a, b) => b.when - a.when).slice(0, 400);
      if (JSON.stringify(list) !== JSON.stringify(R.pastRounds())) R.write('ff-rounds', list, { quiet: true });
      const done = await call('PUT', '/api/me/rounds', { rounds: list, summary: summary(list), took: inbox.map(r => r.id) }); keepMe({ ...state.me, backedUp: done.backedUp }); return true;
    } catch (e) { set({ error: e.message }); return false; } finally { running = null; }
  })();
  return running;
}
let wait; globalThis.addEventListener?.('ff-rounds', () => { if (!state.session) return; clearTimeout(wait); wait = setTimeout(sync, 2500); });
// A round this phone scored for friends who have accounts: each of them gets their own share in their history.
// Kept on the phone until it sends, so a round finished with no signal still gets there.
async function flush() { const list = R.read('ff-send', []); if (!list.length || !state.session) return; const left = []; for (const x of list) { try { await call('POST', '/api/friends/round', x); } catch (e) { if (/signal|connection/i.test(e.message)) left.push(x); } } R.write('ff-send', left.length ? left : null); }
globalThis.addEventListener?.('ff-left', e => { const v = e.detail?.v; if (v) sendLive({ left: true }, v); });
globalThis.addEventListener?.('ff-finished', e => { const { map, v } = e.detail || {}; if (!v?.links) return; const out = v.links.map((to, i) => (to && i ? { to, round: R.entryFor(map, v, i) } : null)).filter(Boolean); if (!out.length) return; R.write('ff-send', [...R.read('ff-send', []), ...out].slice(-20)); flush().catch(() => {}); });

// ---------- Activity ----------
export const actApi = {
  feed: before => call('GET', `/api/act/feed${before ? `?before=${before}` : ''}`), post: (owner, id) => call('GET', `/api/act/post?owner=${encodeURIComponent(owner)}&id=${encodeURIComponent(id)}`), live: owner => call('GET', `/api/act/live?owner=${encodeURIComponent(owner)}`),
  nice: (owner, id) => call('POST', '/api/act/nice', { owner, id }), comment: (owner, id, text) => call('POST', '/api/act/comment', { owner, id, text }), uncomment: (owner, id, cid) => call('POST', '/api/act/uncomment', { owner, id, cid }),
  hide: (id, hidden) => call('POST', '/api/act/hide', { id, hidden }), report: (owner, id, cid, why) => call('POST', '/api/act/report', { owner, id, cid, why }), block: id => call('POST', '/api/act/block', { id }),
  watch: (owner, on) => call('POST', '/api/act/watch', { owner, on }), cheer: (owner, hole) => call('POST', '/api/act/watch', { owner, cheer: true, hole }), seen: () => call('POST', '/api/act/seen'),
  week: () => call('GET', `/api/act/week?tz=${new Date().getTimezoneOffset()}`), news: () => call('GET', '/api/act/news'), join: (id, out = false) => call('POST', '/api/act/join', { id, out }),
  notify: async notify => keepMe(await call('PUT', '/api/me', { notify })),
};
// The round being played, for friends to follow: sent a few seconds after each score while signed in and sharing.
// Done when the round is finished; left when a new course is started over it. Friends stop seeing it after two quiet hours anyway.
let liveWait, liveSent = '';
export function sendLive(extra = {}, v = R.openRound(), map = v && R.read(`ff-map-${v.course}`, null)) {
  if (!state.session || state.me?.share?.live === false || state.me?.share?.rounds === false) return;
  if (!v?.id || v.type === 'practice' || !map?.holes) return;
  const seq = R.seqOf(v), line = seq.map(h => [h, R.parOf(map, h), v.scores?.[h]?.strokes?.[0] || 0]).filter(x => x[2]), next = seq.find(h => !v.scores?.[h]?.strokes?.[0]);
  if (!line.length && !extra.left) return;
  const live = { id: v.id, course: v.course, name: map.name || v.name, tee: v.tee || '', size: map.holes.length, plan: seq.length, began: v.began || v.at || Date.now(), line, hole: next || null, done: !!v.done || !next, ...extra }, key = JSON.stringify(live);
  if (key === liveSent) return; liveSent = key; call('PUT', '/api/act/live', { live }).catch(() => { liveSent = ''; });
}
globalThis.addEventListener?.('ff-round', () => { clearTimeout(liveWait); liveWait = setTimeout(() => sendLive(), 4000); });
globalThis.addEventListener?.('ff-left', e => { const v = e.detail?.v; if (v) sendLive({ left: true }, v); });
globalThis.addEventListener?.('ff-finished', e => { clearTimeout(liveWait); const { map, v } = e.detail || {}; sendLive({ done: true }, v, map); });

// ---------- Friends ----------
export const friendsApi = {
  list: () => call('GET', '/api/friends'), invite: (ids, name, link) => call('POST', '/api/friends/invite', { ids, name, link }), clearInvite: from => call('POST', '/api/friends/invite/clear', { from }), add: code => call('POST', '/api/friends/add', { code }), answer: (id, yes) => call('POST', '/api/friends/answer', { id, yes }), remove: id => call('POST', '/api/friends/remove', { id }),
  share: async share => keepMe(await call('PUT', '/api/me', { share })), newCode: async () => keepMe(await call('POST', '/api/me/code')), profile: async (name, user) => state.session && keepMe(await call('PUT', '/api/me', { name, user })),
};
const shareCode = async (code, setNote) => {
  const text = `Add me on Fairway Flow: my friend code is ${spaced(code)}`;
  try { if (navigator.share) { await navigator.share({ text }); return; } await navigator.clipboard.writeText(spaced(code)); setNote('Copied your code.'); } catch { /* they closed the share sheet */ }
};

// ---------- Sign in ----------
export function SignIn({ onClose }) {
  const s = useAccount(), [name, setName] = useState('');
  useEffect(() => { if (s.session && !s.busy) onClose(true); }, [s.session, s.busy]);
  return html`<${Sheet} title="Sign in" onClose=${() => onClose(false)}><div class="ac">
    <p class="ac-lead">Back up your rounds and add friends. It's optional: the app works the same without an account.</p>
    <div class="ac-ways">
      ${s.cfg?.apple && html`<button class="ac-apple" disabled=${s.busy} onClick=${withApple}><svg viewBox="0 0 17 20" aria-hidden="true"><path d="M14.2 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.5 1.3-.1 1.8-.8 3.3-.8s2 .8 3.4.8c1.4 0 2.3-1.2 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.7-1-2.7-4zM11.6 3c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.1.1 2.3-.6 3-1.5z"/></svg>Continue with Apple</button>`}
      ${s.cfg?.google && html`<${GoogleButton} done=${() => onClose(true)}/>`}
      ${s.cfg?.email && html`<${EmailWay} alone=${!s.cfg.apple && !s.cfg.google}/>`}
      ${s.cfg?.dev && html`<form class="ac-dev" onSubmit=${e => { e.preventDefault(); if (name.trim()) withDev(name.trim()); }}><label for="acd">Test account (only on this test server)</label><div><input id="acd" value=${name} onInput=${e => setName(e.target.value)} placeholder="A name" maxlength="24"/><button class="quiet" disabled=${s.busy}>Sign in</button></div></form>`}
    </div>
    ${s.busy && html`<p class="hint" role="status">Signing in…</p>`}${s.error && html`<p class="bad" role="alert">${s.error}</p>`}
    <p class="ac-small">We keep the name you choose, your rounds and who your friends are. If you use email, we use your address to send the code and keep only a scrambled copy of it. We never get a password. You can delete it all from Settings. <a href="/privacy" target="_blank" rel="noopener">Privacy</a></p>
  </div></${Sheet}>`;
}

// ---------- Your account (in Settings) ----------
export function AccountRow({ onOpen, onSignIn }) {
  const s = useAccount(); if (!canSignIn(s.cfg)) return null;
  return s.me ? html`<button class="u-row two ac-row" onClick=${onOpen}><b>Account<small>Signed in${s.me.backedUp ? `, backed up ${ago(s.me.backedUp)}` : ''}</small></b><${Icon} name="chevron-right"/></button>`
    : html`<button class="u-row two ac-row" onClick=${onSignIn}><b>Sign in<small>Back up your rounds and add friends</small></b><${Icon} name="chevron-right"/></button>`;
}
export function AccountSheet({ onClose }) {
  const s = useAccount(), me = s.me || {}, [sure, setSure] = useState(false), [note, setNote] = useState(''), [err, setErr] = useState(''), act = async (f, said) => { setErr(''); try { await f(); if (said) setNote(said); } catch (e) { setErr(e.message); } };
  const pick = (label, k) => html`<div class="pick2" role="group" aria-label=${label}><b>${label}</b><div>${[[false, 'Off'], [true, 'On']].map(([v, t]) => html`<button key=${t} aria-pressed=${(me.share?.[k] !== false) === v} onClick=${() => act(() => friendsApi.share({ ...me.share, [k]: v }))}>${t}</button>`)}</div></div>`;
  return html`<${Sheet} title="Your account" onClose=${onClose}><div class="ac">
    <div class="ac-me"><${Face} name=${me.name} photo=${saved.get('ff-photo')}/><span><b>${me.name || 'No name yet'}</b><small>${me.backedUp ? `Rounds backed up ${ago(me.backedUp)}` : 'Not backed up yet'}</small></span><button class="quiet" disabled=${s.busy} onClick=${() => act(sync, 'Backed up.')}>Back up now</button></div>
    <h4>What friends see</h4>${pick('Your handicap', 'hc')}${pick('Your rounds and scores', 'rounds')}${pick('The round you are playing', 'live')}
    <h4>Alerts</h4><div class="pick2" role="group" aria-label="When a friend you follow finishes"><b>When a friend you follow finishes</b><div>${[[false, 'Off'], [true, 'On']].map(([v, t]) => html`<button key=${t} aria-pressed=${(me.notify?.friends !== false) === v} onClick=${() => act(() => actApi.notify({ friends: v }))}>${t}</button>`)}</div></div>
    <h4>Your friend code</h4><div class="ac-code"><b>${spaced(me.code)}</b><button class="quiet" onClick=${() => shareCode(me.code, setNote)}>Share</button></div>
    <p class="hint">Anyone with this code can ask to be your friend. You say yes or no. <button class="plain" onClick=${() => act(friendsApi.newCode, 'New code made. The old one no longer works.')}>Make a new code</button></p>
    ${note && html`<p class="hint" role="status">${note}</p>`}${(err || s.error) && html`<p class="bad" role="alert">${err || s.error}</p>`}
    <div class="ac-end"><button class="quiet" onClick=${() => signOut().then(() => onClose())}>Sign out</button>
    ${sure ? html`<div class="ac-sure"><p>This deletes your account, your backed-up rounds and your friends list. Rounds on this phone stay.</p><button class="ac-delete" onClick=${() => act(() => deleteAccount().then(() => onClose()))}>Delete everything</button><button class="plain" onClick=${() => setSure(false)}>Keep my account</button></div>` : html`<button class="plain ac-del" onClick=${() => setSure(true)}>Delete account</button>`}</div>
  </div></${Sheet}>`;
}

// ---------- Friends on the Overview ----------
const Spark = ({ pts }) => { if (pts.length < 2) return null; const W = 280, H = 70, v = pts.map(p => p.strokes), lo = Math.min(...v) - 1, hi = Math.max(...v) + 1, x = i => 8 + (i * (W - 16)) / (pts.length - 1), y = s => 8 + ((s - lo) / (hi - lo)) * (H - 16), d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.strokes).toFixed(1)}`).join(''); return html`<svg class="fr-spark" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${`Recent scores: ${v.join(', ')}`}><path d=${d}/>${pts.map((p, i) => html`<circle key=${i} cx=${x(i)} cy=${y(p.strokes)} r=${i === pts.length - 1 ? 4 : 2.5}/>`)}</svg>`; };
const lastLine = f => (f.last ? `${f.last.strokes} at ${short(f.last.name)}, ${day(f.last.when)}` : f.rounds === null ? 'Keeps rounds private' : 'No rounds yet');
const showHi = h => (h === null || h === undefined ? '–' : h < 0 ? `+${Math.abs(h).toFixed(1)}` : h.toFixed(1));

export function Friends({ mine }) {
  const s = useAccount(), [data, setData] = useState(null), [err, setErr] = useState(''), [pop, setPop] = useState(null), [open, setOpen] = useState(null);
  const load = () => friendsApi.list().then(d => { setData(d); setErr(''); }).catch(e => setErr(e.message));
  useEffect(() => { if (s.me) load(); else setData(null); }, [s.me?.id]);
  if (!canSignIn(s.cfg)) return null;
  if (!s.me) return html`<section class="fr"><div class="fr-ask"><span><b>Play with friends</b>Add friends and back up your rounds.</span><button class="quiet" onClick=${() => setPop('in')}>Sign in</button></div>${pop === 'in' && html`<${SignIn} onClose=${() => setPop(null)}/>`}</section>`;
  const n = data?.friends.length || 0;
  return html`<section class="fr"><${Invites}/><div class="fr-top"><h3>Friends${n ? html`<small>${n}</small>` : ''}</h3><button class="plain fr-add" onClick=${() => setPop('add')}><${Icon} name="plus"/>Add</button></div>
    ${err && html`<p class="bad" role="alert">${err}</p>`}
    ${data?.incoming.length > 0 && html`<ul class="fr-asks">${data.incoming.map(f => html`<li key=${f.id}><${Face} name=${f.name}/><span><b>${f.name}</b>wants to add you</span><button class="quiet" onClick=${() => friendsApi.answer(f.id, true).then(load)}>Accept</button><button class="plain" aria-label=${`Decline ${f.name}`} onClick=${() => friendsApi.answer(f.id, false).then(load)}>Not now</button></li>`)}</ul>`}
    ${data && (n ? html`<ul class="fr-list">${[...data.friends].sort((a, b) => (b.last?.when || 0) - (a.last?.when || 0)).map(f => html`<li key=${f.id}><${Row} f=${f} onOpen=${() => setOpen(f)}/></li>`)}</ul>` : !data.outgoing.length && !data.incoming.length && html`<div class="fr-none"><p>Share your code and your friends can add you.</p><div class="ac-code"><b>${spaced(s.me.code)}</b><button class="quiet" onClick=${() => setPop('add')}>Share</button></div></div>`)}
    ${data?.outgoing.length > 0 && html`<ul class="fr-wait">${data.outgoing.map(f => html`<li key=${f.id}><span>Waiting for <b>${f.name}</b> to say yes</span><button class="plain" onClick=${() => friendsApi.remove(f.id).then(load)}>Cancel</button></li>`)}</ul>`}
    ${pop === 'add' && html`<${AddFriend} code=${s.me.code} onClose=${() => { setPop(null); load(); }}/>`}
    ${open && html`<${FriendSheet} f=${open} mine=${mine} onClose=${() => setOpen(null)} onRemove=${() => friendsApi.remove(open.id).then(() => { setOpen(null); load(); })}/>`}</section>`;
}
function Row({ f, onOpen }) { return html`<button class="fr-row" onClick=${onOpen}><${Face} name=${f.name}/><span><b>${f.name}</b><small>${lastLine(f)}</small></span><strong>${showHi(f.hi)}<em>${f.hi === null ? (f.rounds === null ? '' : 'no handicap') : 'handicap'}</em></strong></button>`; }

function AddFriend({ code, onClose }) {
  const [v, setV] = useState(''), [note, setNote] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async e => { e.preventDefault(); setErr(''); setNote(''); setBusy(true); try { const r = await friendsApi.add(v); setNote(r.state === 'friends' ? `You and ${r.friend.name} are friends now.` : `Sent. ${r.friend.name} shows up once they say yes.`); setV(''); } catch (x) { setErr(x.message); } setBusy(false); };
  return html`<${Sheet} title="Add a friend" onClose=${onClose}><div class="ac">
    <h4>Your code</h4><div class="ac-code big"><b>${spaced(code)}</b><button class="quiet" onClick=${() => shareCode(code, setNote)}>Share</button></div>
    <form class="ac-their" onSubmit=${go}><label for="frc">Their code</label><div><input id="frc" value=${v} onInput=${e => setV(e.target.value.toUpperCase())} placeholder="ABCD EFGH" maxlength="10" autocapitalize="characters" autocomplete="off" spellcheck="false"/><button class="main" disabled=${busy || v.replace(/[^A-Z0-9]/gi, '').length !== 8}>Add</button></div></form>
    ${note && html`<p class="ac-ok" role="status">${note}</p>`}${err && html`<p class="bad" role="alert">${err}</p>`}
    <p class="ac-small">Friends see your Fairway Flow handicap and recent rounds. You can turn either off in Settings, Account.</p></div></${Sheet}>`;
}

function FriendSheet({ f, mine, onClose, onRemove }) {
  const [sure, setSure] = useState(false), pts = [...(f.scores || [])].reverse();
  return html`<${Sheet} title=${f.name} onClose=${onClose}><div class="ac fr-one">
    <div class="ac-me"><${Face} name=${f.name}/><span><b>${f.name}</b><small>${f.user ? `@${f.user}` : 'Friend'}${f.rounds ? `, ${f.rounds} rounds` : ''}</small></span></div>
    <dl class="fr-vs"><div><dt>${f.name}</dt><dd>${showHi(f.hi)}</dd></div><div><dt>You</dt><dd>${showHi(mine)}</dd></div></dl><p class="ac-small">Fairway Flow handicaps${f.hi === null ? `. ${f.name} keeps theirs private or doesn't have one yet` : ''}.</p>
    ${f.last && html`<h4>Last round</h4><p class="fr-last"><b>${f.last.strokes}</b><span>${short(f.last.name)}<small>${day(f.last.when)}, ${f.last.holes} holes</small></span></p>`}
    ${pts.length > 1 && html`<h4>Recent 18-hole scores</h4><${Spark} pts=${pts}/>`}
    <div class="ac-end">${sure ? html`<div class="ac-sure"><p>Remove ${f.name}? You'll stop seeing each other's rounds.</p><button class="ac-delete" onClick=${onRemove}>Remove</button><button class="plain" onClick=${() => setSure(false)}>Keep</button></div>` : html`<button class="plain ac-del" onClick=${() => setSure(true)}>Remove friend</button>`}</div>
  </div></${Sheet}>`;
}

// ---------- Rounds with friends ----------
let known = null;
export function useFriends() { const s = useAccount(), [list, set] = useState(known); useEffect(() => { if (!s.me) return; let on = true; friendsApi.list().then(d => { known = d; if (on) set(d); }).catch(() => {}); return () => { on = false; }; }, [s.me?.id]); return s.me ? list : null; }

// In the group's invite sheet: send the round to friends, who see it the next time they open the app.
export function InviteFriends({ url, course, say }) {
  const data = useFriends(), [pick, setPick] = useState([]), [sent, setSent] = useState(false), [busy, setBusy] = useState(false);
  if (!data?.friends?.length) return null;
  const go = async () => { setBusy(true); try { const r = await friendsApi.invite(pick, course, url); setSent(true); say?.(`Sent to ${r.sent} friend${r.sent === 1 ? '' : 's'}.`); } catch (e) { say?.(e.message, true); } setBusy(false); };
  return html`<section class="fr-inv"><h4>Or send it to friends</h4><ul>${data.friends.map(f => html`<li key=${f.id}><label><input type="checkbox" checked=${pick.includes(f.id)} onChange=${e => setPick(l => (e.target.checked ? [...l, f.id] : l.filter(x => x !== f.id)))}/><${Face} name=${f.name}/><span><b>${f.name}</b>${f.user ? `@${f.user}` : ''}</span></label></li>`)}</ul>
    <button class="quiet a-big" disabled=${busy || !pick.length || sent} onClick=${go}>${sent ? 'Sent' : pick.length ? `Send to ${pick.length} friend${pick.length === 1 ? '' : 's'}` : 'Pick friends to send to'}</button><p class="hint">They see it next time they open Fairway Flow, for the next six hours.</p></section>`;
}

// When a friend asked you to join their round: on the first screen and in You.
export function Invites() {
  const data = useFriends(), [gone, setGone] = useState([]), list = (data?.invites || []).filter(x => !gone.includes(x.from.id));
  if (!list.length) return null;
  return html`<ul class="fr-invites">${list.map(x => html`<li key=${x.from.id}><${Face} name=${x.from.name}/><span><b>${x.from.name} invited you</b>${x.name ? `To play ${short(x.name)}, ` : ''}${new Date(x.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span><a class="main" href=${x.link}>Join</a><button class="plain" aria-label=${`Dismiss ${x.from.name}'s invite`} onClick=${() => { setGone(g => [...g, x.from.id]); friendsApi.clearInvite(x.from.id).catch(() => {}); }}><${Icon} name="x"/></button></li>`)}</ul>`;
}

// In the start sheet: add a friend as a player you score for. When the round ends they get it in their history.
export function FriendPicks({ taken, onPick }) {
  const data = useFriends(), left = (data?.friends || []).filter(f => !taken.includes(f.id));
  if (!left.length) return null;
  return html`<div class="fr-picks"><span>Add a friend</span>${left.slice(0, 8).map(f => html`<button type="button" key=${f.id} onClick=${() => onPick(f)}><${Face} name=${f.name}/>${f.name}</button>`)}</div>`;
}
