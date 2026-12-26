// Recording stage: the same Watch component and scoring flow, with labelled simulated positions.
import { html, render, useState, useEffect, useRef } from './vendor/preact.js';
import { Watch } from './watch-ui.mjs';
import { companionLink } from './watch-link.mjs';
import { watchScore } from './watch-score.mjs';
const scenes = {
  tee: ['01', 'Start on your phone.', 'Your watch follows the round.', 'At the tee', 358, 332, 368, 334, 0],
  fairway: ['02', 'A glance. Your next shot.', 'Front, pin and back. Right where you need them.', 'In the fairway', 146, 120, 156, 142, 1],
  green: ['03', 'Stay in the round.', 'Check your pace without reaching for your phone.', 'On the green', 12, 0, 22, null, 2],
  scoring: ['04', 'One tap at a time.', 'Score. Fairway. Green. Chips. Putts. Then review.', 'Finishing hole 6', 12, 0, 22, null, 2],
  birdie: ['05', 'A birdie worth a moment.', 'Your score and hole details stay with the phone round.', 'Hole complete', 12, 0, 22, null, 2],
};
function Film({map}) {
  const [scene,setScene] = useState('tee'), link = useRef(companionLink()), scores = useRef({});
  const row = scenes[scene], H = map.holes[5];
  const make = name => { const a=scenes[name];return {roundId:'film-round',course:'Sample course',hole:6,par:4,active:true,finished:false,units:'yards',source:'Phone location',front:a[5],middle:a[4],back:a[6],playsLike:a[7],wind:a[7]!==null?'7 mph SW':null,waiting:0,finishLow:1781376600000,finishHigh:1781377200000,tz:'America/Los_Angeles',behind:0,elapsed:scene==='tee'?74:83,shots:a[8],scores:scores.current,messages:[],upcoming:[{hole:7,wait:0},{hole:8,wait:2}],path:H.path}; };
  useEffect(()=>{const l=link.current;const off=l.listen(action=>{if(action.type==='score'){const score=watchScore(action,scores.current[6],4);if(!score)return false;scores.current={...scores.current,6:score};l.publish({...l.snapshot,scores:scores.current});return true;}return false;});return off;},[]);
  useEffect(()=>{link.current.publish(make(scene));},[scene]);
  useEffect(()=>{const change=e=>{if(scenes[e.detail])setScene(e.detail);};addEventListener('ff-watch-film',change);return()=>removeEventListener('ff-watch-film',change);},[]);
  const path=H.path,xx=path.map(p=>p[0]),yy=path.map(p=>p[1]),minX=Math.min(...xx),minY=Math.min(...yy),k=Math.min(200/(Math.max(...xx)-minX||1),230/(Math.max(...yy)-minY||1)),p=path.map(q=>[40+(q[0]-minX)*k,35+(q[1]-minY)*k]);
  const points=[p[0],p[Math.floor(p.length/2)],p.at(-1)],active=scene==='tee'?0:scene==='fairway'?1:2;
  return html`<main class="w-film"><div class="w-film-copy"><img class="w-film-logo" src=${new URL('logo.png',import.meta.url).href} alt="Fairway Flow"/><span class="w-film-eyebrow">A hole with Fairway Flow · Apple Watch</span><h1 key=${scene}>${row[1]}</h1><p class="w-film-description" key=${scene+'desc'}>${row[2]}</p><div class="w-film-course"><svg viewBox="0 0 290 300" aria-label="Simulated hole progress"><polyline points=${p.map(q=>q.join(',')).join(' ')} fill="none" stroke="var(--forest-tint)" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/><polyline points=${p.map(q=>q.join(',')).join(' ')} fill="none" stroke="var(--leaf)" stroke-width="2" stroke-dasharray="4 6"/>${points.map((q,i)=>html`<circle cx=${q[0]} cy=${q[1]} r=${i===active?9:5} fill=${i===active?'var(--forest)':'var(--leaf)'} stroke="var(--paper)" stroke-width="3"/>`)}<text x=${points[0][0]+16} y=${points[0][1]+4}>Tee</text><text x=${points.at(-1)[0]+16} y=${points.at(-1)[1]+4}>Green</text></svg><div><span class="status-chip">Hole 6 · Par 4</span><b>${row[3]}</b><span>${row[0]} / 05</span><div class="w-film-progress">${Object.keys(scenes).map(key=>html`<i class=${key===scene?'on':''}/>` )}</div></div></div><p class="w-film-label">Design demonstration · simulated data · time compressed</p></div><div class="w-film-hardware"><${Watch} link=${link.current} started size="regular" film/></div></main>`;
}
export function startWatchFilm(root,map) { document.body.replaceChildren(root); document.body.dataset.watchFilm='';render(html`<${Film} map=${map}/>`,root); }
