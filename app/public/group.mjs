// Playing together at any course: one live card for the group. Each phone scores itself; friends join by
// invite, link or code and pick their own tees. No account is needed to join; each phone keeps its own key.
import { html, useState, useEffect, useRef } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { Sheet, saved } from './ui.mjs';
import { golfCall, friendsApi, useFriends, useAccount } from './friends.mjs';
import { Face } from './me.mjs';
import { Tees } from './card.mjs';
import { qr } from './qr.mjs';
import * as R from './round.mjs';

const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
export const groupApi = {
  make: b => golfCall('POST', '/api/group/new', b),
  peek: code => golfCall('POST', '/api/group/peek', { code }),
  join: b => golfCall('POST', '/api/group/join', b),
  score: b => golfCall('POST', '/api/group/score', b),
  leave: b => golfCall('POST', '/api/group/leave', b),
};
// Inside the phone app the page lives at capacitor://localhost, so links always point at the website, which opens the app or the web version.
export const joinLink = (course, code) => `${/^https?:$/.test(location.protocol) && !/^localhost$/.test(location.hostname) ? location.origin : /localhost/.test(location.hostname) && location.port ? location.origin : 'https://playfairwayflow.com'}/play?c=${encodeURIComponent(course)}&j=${code}`;
const myHi = () => { const v = R.myIndex(R.pastRounds())?.value; return v === null || v === undefined || v === '' ? null : Number(v); };
const nameNow = () => saved.get('ff-name') || '';

// What a tee gives you: course handicap from your handicap, the tee's rating and slope. 95% for stroke play, like the card.
export function strokesOn(map, tee, hi, holes = 18) {
  if (hi === null || !Number.isFinite(hi)) return null;
  const r = { tee, hcps: [hi], game: 'strokes', plan: holes, start: 1, size: map.holes.length };
  try { return R.playing(map, r, 0); } catch { return null; }
}

// Keep this phone's scores on the group card, and bring back everyone else's. Every 12 seconds while the round is open.
export function useGroup({ map, r, say }) {
  const grp = r?.grp && r.course === map.id && !r.done ? r.grp : null, [view, setView] = useState(null), seen = useRef(null);
  const mine = grp ? JSON.stringify({ scores: Object.fromEntries(Object.entries(r.scores || {}).filter(([, x]) => x?.strokes?.[0]).map(([h, x]) => [h, x.strokes[0]])), tee: r.tee }) : null;
  useEffect(() => {
    if (!grp) { setView(null); seen.current = null; return; }
    let on = true, timer; const tick = async () => {
      try {
        const m = JSON.parse(mine), g = (await groupApi.score({ id: grp.id, m: grp.m, key: grp.key, scores: m.scores, me: { name: nameNow() || 'Golfer', tee: m.tee, hi: myHi() } })).group; if (!on) return;
        const was = seen.current; if (was) for (const x of g.members) if (!was.has(x.m) && x.m !== grp.m) say?.(`${x.name} joined${x.tee ? `, playing the ${x.tee} tees` : ''}`);
        seen.current = new Set(g.members.map(x => x.m)); setView(g);
      } catch { /* no signal: the card keeps what it had and tries again */ }
      if (on) timer = setTimeout(tick, 12_000);
    };
    tick(); return () => { on = false; clearTimeout(timer); };
  }, [grp?.id, mine]);
  const cards = view && grp ? view.members.map(x => ({ name: x.m === grp.m ? nameNow() || 'You' : x.name, scores: view.cards?.[x.m] || {}, hi: x.hi, tee: x.tee, strokes: strokesOn(map, x.tee, x.hi, r.plan || 18), mine: x.m === grp.m })) : null;
  return { grp, view, cards };
}

// "Who's playing with you?" Starts the group the first time it opens.
export function GroupSheet({ map, r, put, say, onClose }) {
  const account = useAccount(), data = useFriends(), [grp, setGrp] = useState(r?.grp || null), [err, setErr] = useState(''), [pick, setPick] = useState([]), [sent, setSent] = useState(false), [code, showCode] = useState(false), [name, setName] = useState(''), [members, setMembers] = useState(null);
  useEffect(() => {
    if (grp || !r) return; let on = true;
    groupApi.make({ course: map.id, name: map.name, holes: r.plan || map.holes.length, start: r.start || 1, me: { name: nameNow() || 'Golfer', tee: r.tee, hi: myHi() } })
      .then(x => { if (!on) return; const g = { id: x.group.id, code: x.group.code, m: x.m, key: x.key }; put(o => (o && o.id === r.id ? { ...o, grp: g } : o)); setGrp(g); setMembers(x.group.members); })
      .catch(e => on && setErr(e.message)); return () => { on = false; };
  }, []);
  const url = grp ? joinLink(map.id, grp.code) : '';
  const share = async () => { if (navigator.share) return navigator.share({ title: 'Join my round', text: `Play ${map.name} with me on Fairway Flow`, url }).catch(() => {}); try { await navigator.clipboard.writeText(url); say?.('Link copied. Send it to your group.'); } catch { say?.('Copy the link under the code.', true); } };
  const send = async () => { try { const x = await friendsApi.invite(pick, map.name, url); setSent(true); say?.(`Sent to ${x.sent} friend${x.sent === 1 ? '' : 's'}.`); } catch (e) { say?.(e.message, true); } };
  const addName = () => { const n = name.trim().slice(0, 14); if (!n) return; put(o => o && ({ ...o, players: [...(o.players || ['You']), n] })); setName(''); say?.(`${n} is on your card. You keep their score.`); };
  const friends = data?.friends || [];
  return html`<${Sheet} title="Who's playing with you?" onClose=${onClose}><div class="gp">
    <p class="gp-sub">They join on their own phone and pick their own tees. Scores show on everyone’s card.</p>
    ${err ? html`<p class="bad" role="alert">${err}</p>` : !grp ? html`<p class="hint">Setting up your group…</p>` : html`
      ${account.me && friends.length > 0 && html`<h4>Friends</h4><ul class="gp-list">${friends.map(f => html`<li key=${f.id}><label><${Face} name=${f.name}/><span><b>${f.name}</b></span><input type="checkbox" checked=${pick.includes(f.id)} onChange=${e => setPick(l => (e.target.checked ? [...l, f.id] : l.filter(x => x !== f.id)))}/><i class="ck"></i></label></li>`)}</ul>
        <button class="main a-big" disabled=${!pick.length || sent} onClick=${send}>${sent ? 'Sent' : pick.length ? `Send invite to ${pick.length}` : 'Pick who to invite'}</button>`}
      <h4>More ways</h4><ul class="gp-list">
        <li><button onClick=${share}><i class="gi"><${Icon} name="route"/></i><span><b>Send a link</b><small>Text, iMessage, anything</small></span></button></li>
        <li><button aria-expanded=${code} onClick=${() => showCode(!code)}><i class="gi"><${Icon} name="qr-code"/></i><span><b>Show a code</b><small>They point their camera at it, or type ${grp.code}</small></span></button></li>
        ${code && html`<li class="gp-qr"><div class="qr" role="img" aria-label="Code that opens this round" dangerouslySetInnerHTML=${{ __html: qr(url) }}></div><b>${grp.code}</b></li>`}
        <li class="gp-add"><i class="gi"><${Icon} name="user-plus"/></i><span><b>Someone without the app</b><small>You keep their score on your card</small><span class="gp-in"><input maxlength="14" placeholder="Their name" value=${name} onInput=${e => setName(e.target.value)} onKeyDown=${e => e.key === 'Enter' && addName()}/><button class="quiet" disabled=${!name.trim()} onClick=${addName}>Add</button></span></span></li>
      </ul>
      ${members && members.length > 1 && html`<h4>In this round</h4><ul class="gp-list">${members.map(x => html`<li key=${x.m}><span class="gp-row"><${Face} name=${x.name}/><b>${x.name}</b><small>${x.tee ? `${x.tee} tees` : ''}</small></span></li>`)}</ul>`}`}
    ${!account.me && grp && html`<p class="hint">Sign in on the You tab to send invites straight to friends.</p>`}
  </div></${Sheet}>`;
}

// Opened from a friend's link or code: pick your tees, see your strokes, and start on their hole.
export function JoinSheet({ map, code, onJoin, onClose }) {
  const [g, setG] = useState(null), [err, setErr] = useState(''), [tee, setTee] = useState(saved.get('ff-tee') && map.tees.some(t => t.name === saved.get('ff-tee')) ? saved.get('ff-tee') : R.fitTee?.(map) || map.tees[0]?.name), [name, setName] = useState(nameNow()), [busy, setBusy] = useState(false), hi = myHi();
  useEffect(() => { groupApi.peek(code).then(x => setG(x.group), e => setErr(e.message)); }, [code]);
  const owner = g?.members.find(x => x.owner) || g?.members[0], shots = strokesOn(map, tee, hi, g?.holes || 18);
  const go = async () => { setBusy(true); try { if (name.trim()) saved.set('ff-name', name.trim().slice(0, 14)); const x = await groupApi.join({ code, me: { name: name.trim() || 'Golfer', tee, hi } }); onJoin({ tee, start: g.start, plan: g.holes, grp: { id: x.group.id, code: x.group.code, m: x.m, key: x.key } }); } catch (e) { setErr(e.message); setBusy(false); } };
  return html`<${Sheet} title=${g ? `Join ${owner?.name || 'your friend'}’s round` : 'Join a round'} onClose=${onClose}><div class="gp">
    ${err ? html`<p class="bad" role="alert">${err}</p>` : !g ? html`<p class="hint">Finding the round…</p>` : html`
      <p class="gp-sub">${map.name}, starting on hole ${g.start}, ${g.holes} holes${g.members.length > 1 ? `. With ${g.members.map(x => x.name).join(', ')}` : ''}</p>
      <${Tees} map=${map} value=${tee} onPick=${setTee}/>
      <ul class="gp-list">
        <li><span class="gp-row"><b>Handicap</b><small>${hi === null ? 'Play a few rounds and your net score shows here too' : `${hi} from your rounds${shots !== null ? `, so ${shots} strokes on the ${tee} tees` : ''}`}</small></span></li>
        ${!nameNow() && html`<li class="gp-add"><span><b>Your name on the card</b><span class="gp-in"><input maxlength="14" placeholder="Your name" value=${name} onInput=${e => setName(e.target.value)}/></span></span></li>`}
      </ul>
      <button class="main a-big" disabled=${busy} onClick=${go}>${busy ? 'Joining…' : `Join and start on hole ${g.start}`}</button>`}
  </div></${Sheet}>`;
}
