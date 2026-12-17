// Starting a round: how many holes and which, who is playing, what game, and how they are getting round. Everything has a sensible answer already picked.
import { html, useState } from './vendor/preact.js';
import { icon } from './icons.mjs';
import { Sheet, saved } from './ui.mjs';
import { Tees } from './card.mjs';
import * as R from './round.mjs';
const Icon = ({ name }) => html`<span class="ic" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
const Pick = ({ label, options, value, set }) => html`<fieldset><legend>${label}</legend><div class="a-pick">${options.map(([v, text]) => html`<button key=${v} type="button" aria-pressed=${value === v} onClick=${() => set(v)}>${text}</button>`)}</div></fieldset>`;
const TYPES = [['casual', 'Casual'], ['tournament', 'Tournament'], ['practice', 'Practice']], ABOUT = { casual: 'Counts in your stats and your handicap estimate.', tournament: 'Plain yards only. Green slopes, plays-like yards and the caddie are off, the way the rules want it.', practice: 'Saved with your rounds, but it does not touch your handicap estimate.' };

export function Setup({ Code, onWhich, onType, map, api, dayKey, posted, live, busy, onClose, onCode, onStart }) {
  const n = map.holes.length, long = n > 9, last = R.read('ff-last-setup', {}), own = R.myIndex(R.pastRounds())?.value || '', mid = map.tees[Math.floor((map.tees.length - 1) / 2)].name;
  const [part, setPart] = useState(long ? 'all' : 'all'), [start, setStart] = useState(1), [count, setCount] = useState(6), [tee, setTee] = useState(saved.get('ff-tee') || mid), [folk, setFolk] = useState([{ name: saved.get('ff-name') || 'You', hcp: own }]), [game, setGame] = useState(last.game || 'strokes'), [net, setNet] = useState(!!last.net), [ride, setRide] = useState(last.ride || 'cart'), [type, setType] = useState('casual'), [more, setMore] = useState(false);
  const can = live && !posted, [share, setShare] = useState(saved.get('ff-share') === 'yes'), [people, setPeople] = useState(4);
  const [from, plan] = part === 'front' ? [1, 9] : part === 'back' ? [10, 9] : part === 'pick' ? [start, count] : [1, n], games = R.GAMES.filter(g => folk.length >= g[3]), pickGame = games.some(g => g[0] === game) ? game : 'strokes', mates = folk.slice(1);
  const edit = (i, k, v) => setFolk(l => l.map((p, j) => (j === i ? { ...p, [k]: v } : p))), mins = Math.round((map.holes.slice(0).reduce((t, h) => t + { 3: 11.2, 4: 13.6, 5: 16.2 }[h.par], 0) * (plan / n) * R.RIDE[ride][1]) / 5) * 5;
  const go = () => {
    const me = folk[0].name.trim(), list = [{ ...folk[0], name: 'You' }, ...mates.filter(p => p.name.trim())]; if (me && me !== 'You') saved.set('ff-name', me.slice(0, 14)); if (folk[0].hcp !== own && folk[0].hcp !== '') saved.set('ff-hcp', String(folk[0].hcp)); R.write('ff-last-setup', { game: pickGame, net, ride });
    onStart({ plan, start: from, tee: map.tees.some(x => x.name === tee) ? tee : mid, players: list.map(p => p.name.trim().slice(0, 12)).slice(0, 4), hcps: list.map(p => Number(p.hcp) || 0), game: pickGame, net, ride, type }, can && share ? people : 0);
  };
  return html`<${Sheet} title="Start a round" onClose=${onClose}>
    ${api && posted && html`<${Code} start=${dayKey} onCode=${onCode}/>`}
    ${onWhich && map.rounds?.length > 1 && html`<fieldset><legend>Which course?</legend><div class="a-pick">${map.rounds.slice(0, 9).map((name, k) => html`<button key=${k} type="button" aria-pressed=${k === map.which} onClick=${() => k !== map.which && onWhich(k)}>${name}</button>`)}</div></fieldset>`}
    <${Pick} label="Holes" value=${part} set=${setPart} options=${long ? [['all', `All ${n}`], ['front', 'Front 9'], ['back', 'Back 9'], ['pick', 'Pick']] : [['all', `All ${n}`], ['pick', 'Pick']]}/>
    ${part === 'pick' && html`<div class="u-two"><label>Start on<select value=${start} onChange=${e => setStart(+e.target.value)}>${map.holes.map(h => html`<option key=${h.hole} value=${h.hole} selected=${h.hole === start}>Hole ${h.hole}</option>`)}</select></label><label>How many<select value=${count} onChange=${e => setCount(+e.target.value)}>${map.holes.map(h => html`<option key=${h.hole} value=${h.hole} selected=${h.hole === count}>${h.hole}</option>`)}</select></label></div>`}
    <${Tees} map=${map} value=${map.tees.some(x => x.name === tee) ? tee : mid} onPick=${v => { setTee(v); saved.set('ff-tee', v); }} onEdit=${onType}/>
    <fieldset><legend>Players</legend><ul class="u-folk">${folk.map((p, i) => html`<li key=${i}><input aria-label=${i ? `Player ${i + 1} name` : 'Your name'} value=${p.name} maxlength="12" placeholder="Name" onInput=${e => edit(i, 'name', e.target.value)}/><input class="hc" aria-label=${`Handicap for ${p.name || `player ${i + 1}`}`} inputmode="decimal" value=${p.hcp} placeholder="Hcp" maxlength="5" onInput=${e => edit(i, 'hcp', e.target.value.replace(/[^\d.+-]/g, ''))}/>${i ? html`<button type="button" aria-label=${`Remove ${p.name || 'player'}`} onClick=${() => setFolk(l => l.filter((_, j) => j !== i))}><${Icon} name="x"/></button>` : html`<i></i>`}</li>`)}</ul>${folk.length < 4 && html`<button type="button" class="plain" onClick=${() => setFolk(l => [...l, { name: '', hcp: '' }])}>Add a player</button>`}</fieldset>
    <${Pick} label="Game" value=${pickGame} set=${setGame} options=${games.map(g => [g[0], g[1]])}/><p class="hint">${R.GAMES.find(g => g[0] === pickGame)[2]}</p>
    <label class="switch"><input type="checkbox" checked=${net} onChange=${e => setNet(e.target.checked)}/><span><b>Use handicaps</b>Gives strokes on the hardest holes first</span></label>
    <button type="button" class="u-more" aria-expanded=${more} onClick=${() => setMore(!more)}>More options<${Icon} name="chevron-right"/></button>
    ${more && html`<${Pick} label="Getting around" value=${ride} set=${setRide} options=${Object.entries(R.RIDE).map(([k, v]) => [k, v[0]])}/><p class="hint">About ${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m for ${plan} hole${plan === 1 ? '' : 's'} with nobody in the way.</p>
      <${Pick} label="Kind of round" value=${type} set=${setType} options=${TYPES}/><p class="hint">${ABOUT[type]}</p>`}
    ${can && html`<div class="sharebox"><label class="switch"><input type="checkbox" checked=${share} onChange=${e => { setShare(e.target.checked); saved.set('ff-share', e.target.checked ? 'yes' : 'no'); }}/><span><b>Make this round live</b>Friends join from their own phones and you see each other’s scores.</span></label>${share && html`<${Pick} label="How many of you?" value=${people} set=${setPeople} options=${[1, 2, 3, 4].map(x => [x, x])}/>`}</div>`}
    <div class="u-go"><button class="main a-big" disabled=${busy} onClick=${go}>${busy ? 'Starting…' : `Start on hole ${from}`}</button></div></${Sheet}>`;
}
