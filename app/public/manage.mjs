// What course staff see. `api` is the live server, or the in-page demo.
import { html, useState, useEffect, useRef } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { useLive, useToast, CourseMap, HoleLine, Sheet, HolePicker, STATUS, tone, clockText, duration, minutes, Root, saved } from './ui.mjs';

const TABS = [['now', 'Now', 'list-checks'], ['spot', 'Spotter', 'binoculars'], ['grounds', 'Grounds crew', 'sprout'], ['food', 'Food orders', 'utensils'], ['sheet', 'Tee sheet', 'calendar-clock'], ['learned', 'What we learned', 'chart-column'], ['settings', 'Settings', 'settings-2']];
const Icon = ({ name }) => html`<span class="ic" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;

const ALERTS = 'ff-staff-alerts';
const KIND = { closing: 'wait', slow: 'bad', report: 'bad', jam: 'wait', hold: 'wait', unseen: 'unsure', late: 'unsure' };

// `only` locks it to one screen, which the public site uses to show real screens.
export function Manage({ api, map, name, link, qr, onLogout, canPrint = true, only, start = 'now' }) {
  const [view, linked] = useLive(api), [say, toast] = useToast(), [chosen, setTab] = useState(TABS.some(x => x[0] === start) ? start : 'now'), [group, setGroup] = useState(null), [write, setWrite] = useState(null), tab = only || chosen;
  // Pop up on this computer when something new needs doing. Only while this page is open.
  const known = useRef(null);
  useEffect(() => {
    if (!view || only || globalThis.FF_PREVIEW) return;
    const before = known.current; known.current = new Set(view.todo.map(x => x.key));
    if (before && saved.get(ALERTS) === 'on' && globalThis.Notification?.permission === 'granted') for (const x of view.todo) if (!before.has(x.key)) try { new Notification(x.title, { body: x.why, tag: x.key }); } catch { /* some phones only allow this from an installed app */ }
  }, [view]);
  if (!view) return html`<${Root()} class="manage"><p class="loading">Opening the course…</p></${Root()}>`;
  const t = ms => (ms ? clockText(ms, view.tz) : '');
  const act = async (action, body, done) => { try { await api.post(`staff/${action}`, { name, ...body }); if (done) say(done); return true; } catch (e) { say(e.message, true); return false; } };
  const shared = { view, t, act, setGroup, setWrite, say, map }, count = { now: view.todo.length, food: view.orders.filter(o => o.state === 'new').length };
  const picked = view.groups.find(g => g.id === group), Screen = { now: Now, spot: Spotter, grounds: Grounds, food: Food, sheet: TeeSheet, learned: Learned, settings: Settings }[tab];
  return html`<${Root()} class="manage ${only ? 'only' : ''}">
    <header class="bar"><h1>${map.name}</h1><time>${t(view.now)}</time>${!only && html`<nav aria-label="Sections">${TABS.map(([k, label, pic]) => html`<button key=${k} aria-current=${tab === k ? 'page' : null} onClick=${() => setTab(k)}><${Icon} name=${pic}/>${label}${count[k] ? html`<i aria-label=${`${count[k]} waiting`}>${count[k]}</i>` : ''}</button>`)}</nav>`}${onLogout && html`<button class="out" onClick=${onLogout}><${Icon} name="log-out"/>Sign out</button>`}</header>
    <div class="screen">${!linked && html`<p class="offline" role="status">Connection lost. Showing ${t(view.now)}. Trying again.</p>`}
      <${Screen} ...${shared} selected=${group} link=${link} qr=${qr} canPrint=${canPrint}/></div>
    ${picked && html`<${Group} g=${picked} ...${shared} onClose=${() => setGroup(null)}/>`}
    ${write && html`<${Write} ...${write} ...${shared} onClose=${() => setWrite(null)}/>`}
    ${toast}</${Root()}>`;
}

function Now({ view, t, act, setGroup, setWrite, selected, map }) {
  const on = view.groups.filter(g => g.started && !g.finished), [hole, setHole] = useState(null);
  const pins = on.map(g => ({ id: g.id, hole: g.hole, frac: g.frac, kind: tone(g.status), label: t(g.tee), strong: tone(g.status) === 'bad' || g.id === selected, name: `${t(g.tee)} group, hole ${g.hole}, ${STATUS[g.status]}` }));
  const good = on.filter(g => tone(g.status) === 'ok').length;
  const worst = view.holes.reduce((a, h) => (h.wait > a.wait ? h : a), { wait: 0 });
  return html`${on.length > 0 && html`<dl class="stats"><div><dt>On the course</dt><dd>${on.length}<small>groups</small></dd></div><div><dt>Moving well</dt><dd>${good}<small>of ${on.length} groups</small></dd></div><div><dt>Longest wait</dt><dd>${worst.wait >= 1 ? `${worst.wait} min` : 'None'}<small>${worst.wait >= 1 ? `on hole ${worst.hole}` : 'no hole is backed up'}</small></dd></div><div><dt>Checking in</dt><dd>${view.checking}<small>of ${view.onCourse} groups</small></dd></div></dl>`}<section class="field"><h2 class="sr">Every group in order</h2>${on.length ? html`<div class="scroll"><${HoleLine} holes=${view.holes} groups=${view.groups} tz=${view.tz} selected=${selected} onGroup=${setGroup}/></div>` : html`<p class="none">No groups on the course. ${view.groups.length ? 'They show up here at their first check-in.' : 'Add today’s tee times to get started.'}</p>`}</section>
    <div class="cols"><section class="todo" aria-label="To do"><header><h2>${view.todo.length ? `${view.todo.length} thing${view.todo.length === 1 ? '' : 's'} to do` : 'Nothing to do right now'}</h2><p>${view.todo.length ? 'The one holding up the most people is first.' : on.length ? 'Everyone is moving. We will tell you when that changes.' : ''}</p></header>
        <ul>${view.todo.map(x => html`<li key=${x.key} class=${KIND[x.kind]}><h3>${x.title}</h3><p>${x.why}</p><div class="row">${buttons(x, { act, setWrite, setGroup })}</div></li>`)}</ul>
        <button class="quiet" onClick=${() => setWrite({ to: 'all' })}>Message every group</button></section>
      <section class="where" aria-label="Map"><${CourseMap} map=${map} holes=${view.holes} groups=${pins} focus=${hole} onHole=${h => setHole(hole === h ? null : h)} onGroup=${setGroup}/>${hole && html`<button class="back" onClick=${() => setHole(null)}>Whole course</button>`}</section></div>
    <section class="all"><h2>Today's groups</h2><div class="scroll"><table><thead><tr><th>Tee time</th><th>Where</th><th>Status</th><th>Behind</th><th>Waited</th><th>Finish</th></tr></thead>
      <tbody>${view.groups.map(g => html`<tr key=${g.id} class=${g.finished ? 'past' : ''}><td><button class="plain" onClick=${() => setGroup(g.id)}>${t(g.tee)}</button></td><td>${g.finished ? 'In' : g.started ? `Hole ${g.hole}` : 'Not out yet'}</td><td><span class="dot ${tone(g.status)}">${STATUS[g.status]}</span></td><td>${g.started ? (g.behind > 1 ? `${g.behind} min` : 'On time') : ''}</td><td>${g.started && g.waited >= 1 ? `${g.waited} min` : ''}</td><td>${g.finished ? t(g.finish[0]) : `${t(g.finish[0])} to ${t(g.finish[1])}`}</td></tr>`)}</tbody></table></div></section>`;
}

function buttons(x, { act, setWrite, setGroup }) {
  const done = (did, label = did, cls = 'quiet') => html`<button class=${cls} onClick=${() => act('handle', { key: x.key, did }, 'Marked as done.')}>${label}</button>`;
  const msg = cls => html`<button class=${cls} onClick=${() => setWrite({ to: x.group, text: x.text || '', todo: x.key })}>Message them</button>`;
  if (x.kind === 'slow') return html`${msg('main')}${done('Went to see them', 'I went to see them')}`;
  if (x.kind === 'unseen') return html`<button class="main" onClick=${() => setGroup(x.group)}>Set their hole</button>${msg('quiet')}`;
  if (x.kind === 'closing') return html`${msg('main')}${done('Took care of it')}`;
  if (x.kind === 'late') return html`<button class="main" onClick=${() => act('move', { group: x.group, hole: 1 }, 'Started them on hole 1.')}>They teed off</button><button class="quiet" onClick=${() => act('remove', { group: x.group }, 'Taken off the sheet.')}>No-show</button>`;
  if (x.kind === 'hold') return html`<button class="main" onClick=${async () => { if (await act('hold', { group: x.group, minutes: x.minutes }, `Moved back ${x.minutes} minutes.`)) act('handle', { key: x.key, did: `Held ${x.minutes} minutes` }); }}>Hold ${x.minutes} minutes</button>${done('Let them go on time', 'Send them anyway')}`;
  return html`${done('Took care of it', 'Took care of it', 'main')}${x.group ? msg('quiet') : ''}`;
}

function Group({ g, t, act, setWrite, onClose, view }) {
  const [move, setMove] = useState(false);
  return html`<${Sheet} title=${`${t(g.tee)} group`} onClose=${onClose}>
    <p class="dot ${tone(g.status)}">${STATUS[g.status]}${g.started && !g.finished ? ` on hole ${g.hole}` : ''}</p>
    <dl><div><dt>Finish</dt><dd>${g.finished ? t(g.finish[0]) : `${t(g.finish[0])} to ${t(g.finish[1])}`}</dd></div><div><dt>Behind target</dt><dd>${g.behind > 1 ? minutes(g.behind) : 'On time'}</dd></div><div><dt>Spent waiting</dt><dd>${minutes(g.waited)}</dd></div><div><dt>Last check-in</dt><dd>${g.lastAt ? `Hole ${g.lastHole} at ${t(g.lastAt)}` : 'None yet'}</dd></div></dl>
    ${g.started && !g.finished && g.behind >= 8 && html`<p>${g.waited > g.behind / 2 ? 'Most of their delay is from waiting on others. They are not the cause.' : 'Most of their delay is their own.'}</p>`}
    ${move ? html`<p>Which tee are they on?</p><${HolePicker} current=${g.hole} onPick=${async h => { if (await act('move', { group: g.id, hole: h }, 'Moved.')) onClose(); }}/>`
      : html`<div class="row"><button class="main" onClick=${() => { onClose(); setWrite({ to: g.id, text: '' }); }}>Message them</button><button class="quiet" onClick=${() => setMove(true)}>Set their hole</button>${g.lastAt && html`<button class="quiet" onClick=${() => act('undo', { group: g.id }, 'Last check-in removed.')}>Undo check-in</button>`}${!g.started && html`<button class="quiet" onClick=${async () => { if (await act('remove', { group: g.id }, 'Taken off the sheet.')) onClose(); }}>Take off sheet</button>`}</div>`}</${Sheet}>`;
}

function Write({ to, text = '', todo, t, view, act, onClose }) {
  const [value, set] = useState(text), g = view.groups.find(g => g.id === to);
  const ready = ['You have open holes ahead. Please pick up the pace when you can. Thank you!', 'Please wave up the group behind you on the next par 3.', 'Weather is close. Please head to the clubhouse now.'];
  return html`<${Sheet} title=${to === 'all' ? 'Message every group' : `Message the ${t(g?.tee)} group`} onClose=${onClose}>
    <form onSubmit=${async e => { e.preventDefault(); if (await act('message', { to, text: value }, 'Sent.')) { if (todo) act('handle', { key: todo, did: 'Sent a message' }); onClose(); } }}>
      <label for="msg">Message</label><textarea id="msg" maxlength="160" rows="3" value=${value} onInput=${e => set(e.target.value)} required></textarea>
      <div class="choices small">${ready.map(r => html`<button type="button" key=${r} onClick=${() => set(r)}>${r}</button>`)}</div>
      ${g && !g.joined && html`<p class="error">Nobody in this group has joined on a phone, so they may not see it.</p>`}
      <button class="main">Send</button></form></${Sheet}>`;
}

const readTimes = text => text.split(/\n/).map(x => x.trim()).filter(Boolean).map(line => {
  const m = line.match(/(\d{1,2}):(\d{2})\s*([ap])?/i); if (!m) return { line };
  let h = +m[1]; if (m[3]) h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0); else if (h < 5) h += 12; // golf does not start at 2 in the morning
  const size = line.slice(m.index + m[0].length).match(/\b([1-6])\b/);
  return h > 23 || +m[2] > 59 ? { line } : { minutes: h * 60 + +m[2], size: size ? +size[1] : 4 };
});

function TeeSheet({ view, t, act, link, qr, map, canPrint }) {
  const [first, setFirst] = useState('07:30'), [lastT, setLast] = useState('14:00'), [every, setEvery] = useState(10), [text, setText] = useState(view.groups.map(g => `${t(g.tee)} ${g.size}`).join('\n')), [bad, setBad] = useState('');
  const fill = () => { const [a, b] = [first, lastT].map(x => { const [h, m] = x.split(':').map(Number); return h * 60 + m; }); const out = []; for (let m = a; m <= b && out.length < 120; m += Math.max(5, every)) out.push(`${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} 4`); setText(out.join('\n')); };
  const url = link?.(view.key);
  return html`<div class="cols sheetcols"><section class="edit"><h2>Today's tee times</h2><p>One per line: the time, then how many players. Paste them from your booking system, or fill the day below.</p>
      <div class="fill"><label>First<input type="time" value=${first} onInput=${e => setFirst(e.target.value)}/></label><label>Last<input type="time" value=${lastT} onInput=${e => setLast(e.target.value)}/></label><label>Every<select value=${every} onChange=${e => setEvery(+e.target.value)}>${[7, 8, 9, 10, 11, 12, 15].map(n => html`<option value=${n}>${n} min</option>`)}</select></label><button class="quiet" type="button" onClick=${fill}>Fill the list</button></div>
      <label for="times">Tee times</label><textarea id="times" rows="12" value=${text} onInput=${e => { setText(e.target.value); setBad(''); }}></textarea>${bad && html`<p class="error" role="alert">${bad}</p>`}
      <button class="main" onClick=${() => { const rows = readTimes(text), wrong = rows.find(r => r.line); if (wrong) return setBad(`Could not read "${wrong.line}". Write it like 8:10 4.`); act('teesheet', { rows }, `Saved ${rows.length} tee times.`); }}>Save tee times</button><p class="hint">Groups already on the course keep their check-ins.</p></section>
    <section class="sign"><div class="poster"><h2>See your finish time</h2>${qr && url ? html`<div class="qr" dangerouslySetInnerHTML=${{ __html: qr(url) }}/>` : html`<p class="code">${view.key}</p>`}<p>Scan, pick your tee time, and tap once at each tee. No app to download.</p><p class="small">${map.name}. Today's code is ${view.key}.</p></div>
      <div class="row">${canPrint && html`<button class="main" onClick=${() => globalThis.print()}>Print this sign</button>`}<button class="quiet" onClick=${() => act('newkey', {}, 'New code made. Old signs will stop working.')}>Make a new code</button></div></section></div>`;
}

function Learned({ view, t }) {
  const l = view.learned, most = Math.max(10, ...l.holes.map(h => h.wait)), log = view.log;
  return html`<section class="learned"><h2>${l.started < 3 ? 'Not enough golf yet today' : l.totalWait >= 10 ? `Groups have waited ${duration(l.totalWait)} in total today` : 'Very little waiting today'}</h2>
      <p>${l.finished ? `${l.finished} group${l.finished === 1 ? ' has' : 's have'} finished, averaging ${duration(l.averageRound)} against a target of ${duration(l.target)}.` : `No group has finished yet. The target is ${duration(l.target)}.`}</p>
      <h3>Minutes lost to waiting, by hole</h3><ol class="bars">${l.holes.map(h => html`<li key=${h.hole} class=${h.wait === most && h.wait >= 10 ? 'top' : ''}><em>${h.wait || ''}</em><i style=${`height:${(h.wait / most) * 100}%`}></i><b>${h.hole}</b></li>`)}</ol></section>
    <div class="cols"><section class="todo" aria-label="What to change"><header><h2>${l.advice.length ? 'What to change' : 'Nothing to change yet'}</h2>${!l.advice.length && html`<p>Suggestions appear once enough groups have played through.</p>`}</header><ul>${l.advice.map(a => html`<li key=${a.title} class="plainitem"><h3>${a.title}</h3><p>${a.why}</p></li>`)}</ul></section>
      <section class="log">${l.said.count > 0 && html`<div class="said"><h2>Golfers rated today ${l.said.enjoy} out of 5</h2><p>${l.said.count} group${l.said.count === 1 ? '' : 's'} answered. ${l.said.rushed ? `${l.said.rushed} felt rushed.` : 'Nobody felt rushed.'}</p>${l.said.notes.length > 0 && html`<ul>${l.said.notes.map(n => html`<li><div>${n}</div></li>`)}</ul>`}</div>`}<h2>What staff did</h2>${log.length ? html`<ul>${log.map(e => html`<li key=${e.id}><time>${t(e.at)}</time><div><b>${e.did}</b><p>${e.title}. ${e.by}.</p>${e.before !== null && html`<p class="result">${e.after === null ? `Gap was ${minutes(e.before)}. Checking again 20 minutes after.` : e.after < e.before - 2 ? `The gap closed, from ${e.before} to ${Math.max(0, e.after)} minutes.` : `The gap did not close. It went from ${e.before} to ${e.after} minutes.`}</p>`}</div></li>`)}</ul>` : html`<p>Actions you take on the to-do list are logged here, with whether they helped.</p>`}</section></div>`;
}

// For a starter, ranger or anyone standing at a tee. One tap per group, so the course is covered even if golfers leave their phones in the bag.
function Spotter({ view, t, act }) {
  const [hole, setHole] = useState(9), due = view.groups.filter(g => !g.finished && (g.started || g.tee - view.now < 30 * 60_000) && (g.lastHole || 0) < hole).slice(0, 6), passed = view.groups.filter(g => g.lastHole === hole).slice(-3);
  return html`<section class="pad spot"><div><h2>Tap each group as it reaches this tee</h2><p>Use this when golfers are not checking in on their own phones. It counts the same.</p></div>
    <label class="inline">You are at hole <select value=${hole} onChange=${e => setHole(+e.target.value)}>${Array.from({ length: 18 }, (_, i) => html`<option value=${i + 1}>${i + 1}</option>`)}</select></label>
    ${due.length ? html`<ul class="bigtaps">${due.map((g, i) => html`<li key=${g.id}><button class=${i ? 'quiet' : 'main'} onClick=${() => act('move', { group: g.id, hole }, `${t(g.tee)} group is on hole ${hole}.`)}><b>${t(g.tee)}</b><span>${g.size} player${g.size === 1 ? '' : 's'}, ${g.started ? `near hole ${g.hole}` : 'not out yet'}</span></button></li>`)}</ul>` : html`<p>Every group has passed this tee.</p>`}
    ${passed.length > 0 && html`<div><h3>Here now or just left</h3><ul class="plainlist">${passed.map(g => html`<li key=${g.id}><span>${t(g.tee)} group, ${t(g.lastAt)}</span><button class="plain" onClick=${() => act('undo', { group: g.id }, 'Undone.')}>Undo</button></li>`)}</ul></div>`}</section>`;
}

function Grounds({ view, t, act, map }) {
  const [edit, setEdit] = useState(null), open = view.grounds.filter(h => !h.busy && (h.done || (h.until ?? h.next) - view.now >= 12 * 60_000)).sort((a, b) => (b.done ? 1e15 : b.until ?? b.next) - (a.done ? 1e15 : a.until ?? a.next)), best = open[0];
  const line = h => { const left = Math.round(((h.until ?? h.next) - view.now) / 60_000); if (h.done && !h.busy) return ['Clear for the day', 'free']; if (!h.busy && h.next && (h.next - view.now) / 60_000 >= 12) return [`Clear for ${Math.round((h.next - view.now) / 60_000)} minutes, until ${t(h.next)}`, 'free']; if (h.done) return [`Last group leaves around ${t(h.from)}`, 'soon']; if (h.until && h.from > view.now) return [`Next opening ${t(h.from)} to ${t(h.until)}`, 'soon']; return [`Busy${h.next ? `, next group ${t(Math.max(h.next, view.now))}` : ''}`, '']; };
  return html`<section class="pad"><div><h2>${best ? `Hole ${best.hole} is clear ${best.done ? 'for the day' : `until ${t(best.until ?? best.next)}`}` : 'No hole is clear long enough right now'}</h2><p>Work where nobody is playing. Times are estimates, so watch for groups.</p></div>
    <ul class="holes">${view.grounds.map(h => { const [text, kind] = line(h), pin = view.settings.pins[h.hole]; return html`<li key=${h.hole} class=${kind}><b>${h.hole}</b><p>${text}</p><button class="plain" onClick=${() => setEdit(h.hole)}>${pin ? `Pin ${pin.depth} ${pin.side}` : 'Set pin'}</button></li>`; })}</ul>
    ${edit && html`<${Sheet} title=${`Pin on hole ${edit}`} onClose=${() => setEdit(null)}><p>Golfers see this next to their yardage. Back of the green is at the top.</p><div class="green">${['back', 'middle', 'front'].flatMap(d => ['left', 'center', 'right'].map(x => html`<button key=${d + x} aria-pressed=${view.settings.pins[edit]?.depth === d && view.settings.pins[edit]?.side === x} onClick=${async () => { if (await act('pin', { hole: edit, depth: d, side: x }, `Pin set on hole ${edit}.`)) setEdit(edit < 18 ? edit + 1 : null); }}>${d} ${x}</button>`))}</div></${Sheet}>`}</section>`;
}

function Food({ view, t, act }) {
  return html`<section class="pad"><div><h2>${view.orders.length ? `${view.orders.length} order${view.orders.length === 1 ? '' : 's'}, soonest first` : view.settings.food.on ? 'No orders right now' : 'Food orders are off'}</h2><p>${view.settings.food.on ? 'Arrival times move as the group moves, so start each one when it makes sense.' : 'Turn them on in Settings. Golfers get asked on holes 7 to 9 and 16 to 18.'}</p></div>
    <ul class="orders">${view.orders.map(o => { const left = Math.round((o.due - view.now) / 60_000); return html`<li key=${o.id} class=${o.state}><div><h3>${o.items.map(i => `${i.n} ${i.name}`).join(', ')}</h3><p>${t(o.tee)} group, ${o.after === 9 ? 'at the turn' : 'at the finish'}${o.hole ? `, now on hole ${o.hole}` : ''}</p></div><p class="due"><b>${left <= 1 ? 'Here now' : `${left} min`}</b><span>${t(o.due)}</span></p><button class=${o.state === 'new' ? 'main' : 'quiet'} onClick=${() => act('orderstate', { id: o.id, state: o.state === 'new' ? 'ready' : 'done' }, o.state === 'new' ? 'The group can see it is ready.' : 'Done.')}>${o.state === 'new' ? 'Ready' : 'Picked up'}</button></li>`; })}</ul></section>`;
}

function Settings({ view, act, t, say }) {
  const { food, perk } = view.settings, [menu, setMenu] = useState(food.menu.join('\n')), [foodOn, setFood] = useState(food.on), [perkOn, setPerk] = useState(perk.on), [gift, setGift] = useState(perk.text), [limit, setLimit] = useState(perk.minutes || view.learned.target);
  const rules = view.settings, hhmm = m => (m === null ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`), [flagAfter, setFlag] = useState(rules.flagAfter), [closes, setCloses] = useState(hhmm(rules.closes)), [alerts, setAlerts] = useState(saved.get(ALERTS) === 'on');
  const ring = async want => { if (want && (!globalThis.Notification || (await Notification.requestPermission()) !== 'granted')) { say('This browser did not allow alerts.', true); return setAlerts(false); } saved.set(ALERTS, want ? 'on' : null); setAlerts(want); };
  return html`<section class="pad two"><form onSubmit=${e => { e.preventDefault(); const [h, m] = closes.split(':').map(Number); act('rules', { flagAfter: +flagAfter, closes: closes ? h * 60 + m : null }, 'Alert settings saved.'); }}><h2>When to tell staff</h2><label for="flag">Tell us when a group's own delay reaches, in minutes</label><input id="flag" type="number" inputmode="numeric" min="8" max="30" value=${flagAfter} onInput=${e => setFlag(e.target.value)}/><p class="hint">Time spent waiting on others is not part of this.</p><label for="closes">Course closes at (optional)</label><input id="closes" type="time" value=${closes} onInput=${e => setCloses(e.target.value)}/><p class="hint">You will hear early about groups that may not finish.</p><button class="main">Save alert settings</button>${!globalThis.FF_PREVIEW && html`<label class="switch"><input type="checkbox" checked=${alerts} onChange=${e => ring(e.target.checked)}/><span><b>Pop up on this computer</b>When something new needs doing, while this page is open.</span></label>`}</form>
    <form onSubmit=${e => { e.preventDefault(); act('food', { on: foodOn, menu: menu.split('\n') }, 'Food settings saved.'); }}><h2>Food orders</h2><label class="switch"><input type="checkbox" checked=${foodOn} onChange=${e => setFood(e.target.checked)}/><span><b>Let golfers order for the turn and the finish</b>They pay at the counter.</span></label><label for="menu">Menu, one item per line</label><textarea id="menu" rows="7" value=${menu} onInput=${e => setMenu(e.target.value)}></textarea><button class="main">Save food settings</button></form>
    <form onSubmit=${e => { e.preventDefault(); act('perk', { on: perkOn, text: gift, minutes: +limit }, 'Good pace settings saved.'); }}><h2>Thank good pace</h2><label class="switch"><input type="checkbox" checked=${perkOn} onChange=${e => setPerk(e.target.checked)}/><span><b>Offer something for a good-paced round</b>Time spent waiting on others never counts against a group.</span></label><label for="gift">What they get</label><input id="gift" value=${gift} maxlength="60" onInput=${e => setGift(e.target.value)}/><label for="limit">Finish within, in minutes of golf</label><input id="limit" type="number" inputmode="numeric" value=${limit} onInput=${e => setLimit(e.target.value)}/><button class="main">Save good pace settings</button>
      ${view.perks.length > 0 && html`<div><h3>Earned today</h3><ul class="plainlist">${view.perks.map(p => html`<li key=${p.id}><span>${t(p.tee)} group, code <b>${p.code}</b></span>${p.used ? 'Picked up' : html`<button type="button" class="plain" onClick=${() => act('redeem', { group: p.id }, 'Marked as picked up.')}>Mark picked up</button>`}</li>`)}</ul></div>`}</form></section>`;
}

// `offline` is the public copy of the site, which has no server to log in to.
export function Login({ onIn, demo, offline }) {
  const [error, setError] = useState('');
  return html`<main class="login"><a href="/"><img src="/logo.png" alt="Fairway Flow home" width="153" height="90"/></a>${offline ? html`<div class="card"><h1>Course log in</h1><p>Staff codes go out when a course is set up, and we are looking for our first ones now.</p><p>Until then you can use every screen with a made-up morning.</p><a class="main" href="/manage?c=bandon">Open the course screen</a></div>`
    : html`<form onSubmit=${async e => { e.preventDefault(); const f = new FormData(e.target); const r = await fetch('/api/staff/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: f.get('code') }) }).catch(() => null); if (!r) return setError('No connection. Try again.'); if (!r.ok) return setError((await r.json()).error); onIn(String(f.get('name')).trim()); }}>
    <h1>Course log in</h1><label for="n">Your name</label><input id="n" name="name" autocomplete="given-name" maxlength="24" required/><label for="c">Staff code</label><input id="c" name="code" type="password" autocomplete="current-password" required/>${demo && html`<p class="hint">This is the demo. The code is demo.</p>`}${error && html`<p class="error" role="alert">${error}</p>`}<button class="main">Log in</button></form>`}<p><a href="/courses">New here? See what courses get</a><br/><a href="/play">Playing a round? Go to the golfer app</a></p></main>`;
}
