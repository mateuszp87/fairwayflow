// The film uses the actual Golfer and Watch components, joined to one local round.
import { html, render, useState, useEffect, useRef } from './vendor/preact.js';
import { Watch } from './watch-ui.mjs';
import { Golfer } from './golfer.mjs';
import { Day } from './day.mjs';
import { companionLink } from './watch-link.mjs';
import { beside } from '../shared/walk.mjs';
import { lengthOf } from './map.mjs';
const scenes = {
 tee: ['At the tee.', 'The same hole. The same yardages.', 0],
 target: ['Plan on your phone.', 'Your watch keeps the pin distance in view.', 0],
 fairway: ['Walk up. Glance down.', 'Both screens follow your position.', 0.58],
 green: ['Your next shot, together.', 'Check the pin, your pace and the holes ahead.', 0.88],
 scoring: ['Finish the hole.', 'Score, fairway, green, chips and putts.', 0.88],
 birdie: ['A birdie worth a moment.', 'Save on your watch. See it on your phone.', 0.88],
};
function Film({map}) {
 const [scene,setScene]=useState('tee'),[version,setVersion]=useState(0),day=useRef(),link=useRef(),position=useRef(),api=useRef();
 const reset=()=>{day.current?.stop();day.current=new Day(map,{seed:23,place:4,speed:0,run:false});day.current.toTee([6]);day.current.self(true);position.current=map.holes[5].path[0];link.current=companionLink();api.current={...day.current.api('golfer'),where:()=>({hole:6,at:position.current})};};
 if(!day.current)reset();
 useEffect(()=>{let raf;const change=e=>{
   const name=e.detail;if(name==='reset'){cancelAnimationFrame(raf);reset();setScene('tee');setVersion(n=>n+1);return;}
   if(!scenes[name])return;setScene(name);const from=position.current,to=beside(map.holes[5].path,lengthOf(map.holes[5].path)*scenes[name][2],name==='fairway'?-16:0),begin=performance.now();cancelAnimationFrame(raf);
   const move=t=>{const x=Math.min(1,(t-begin)/1100),k=x*x*(3-2*x);position.current=from.map((v,i)=>v+(to[i]-v)*k);if(x<1)raf=requestAnimationFrame(move);};raf=requestAnimationFrame(move);
 };addEventListener('ff-watch-film',change);return()=>{cancelAnimationFrame(raf);removeEventListener('ff-watch-film',change);day.current?.stop();};},[map]);
 return html`<main class="w-film w-film-paired"><header class="w-film-head"><img src=${new URL('logo.png',import.meta.url).href} alt="Fairway Flow"/><div><span>Fairway Flow · iPhone + Apple Watch</span><b>One round. Two screens.</b></div><span class="w-film-sync"><i/>One connected round</span></header><div class="w-film-devices" key=${version}><div class="w-film-phone"><p class="w-device-label">On your iPhone</p><div class="phone w-phone"><div class="app"><${Golfer} api=${api.current} map=${map} dayKey="DEMO" memory quiet canLocate=${false} scoreModal=${false} companion=${link.current}/></div></div></div><div class="w-film-watch"><div class="w-film-scene" key=${scene}><h1>${scenes[scene][0]}</h1><p>${scenes[scene][1]}</p></div><div class="w-film-hardware"><${Watch} link=${link.current} started size="regular" film/></div><p class="w-film-device-label">On your Apple Watch</p></div></div><p class="w-film-footer">Simulated round · time compressed · both displays use the same phone round</p></main>`;
}
export function startWatchFilm(root,map){document.body.replaceChildren(root);document.body.dataset.watchFilm='';render(html`<${Film} map=${map}/>`,root);}
