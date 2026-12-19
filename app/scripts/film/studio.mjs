// Capture-only scene: one production map camera moves from the real desktop to the real phone.
import {html,render} from '/vendor/preact.js';
import {Manage} from '/manage.mjs';
import {Golfer} from '/golfer.mjs';
import {GolfMap} from '/map.mjs';
import {Day} from '/day.mjs';
globalThis.FF_PREVIEW=true;globalThis.__filmMaps={mask:0};
const map=await (await fetch('/maps/pine-ridge.json')).json();map.name='Your course';map.region='';
const day=new Day(map,{scene:'normal',seed:23,speed:0});
let selected=null;for(let i=0;i<600&&!selected;i++){for(const g of day.day.groups){const w=day.people(g.id),tee=map.holes[5].path[0];if(w?.hole===6&&Math.hypot(w.people[0][0]-tee[0],w.people[0][1]-tee[1])<18){selected=g;break;}}if(!selected){day.go(day.now+15000);day.cache={};}}
if(!selected)throw Error('No group reached the selected tee');day.follow(selected.id);day.run('check',{hole:6});day.speed=0;day.push();
const hole=day.where().hole;day.sim.players.find(p=>p.id===day.mine).held=true;
render(html`<${Manage} api=${day.api('staff')} map=${map} name="Course team" only="live" canPrint=${false}/>`,document.querySelector('#desktop .app'));
render(html`<${Golfer} api=${day.api('golfer')} map=${map} dayKey="DEMO" canLocate=${false} quiet memory start="hole"/>`,document.querySelector('#phone .app'));
render(html`<${GolfMap} map=${map} hole=${hole} touch=${false} credit=${false}/>`,document.querySelector('#moving-map .app'));
await document.fonts.ready;
const $=s=>document.querySelector(s),wait=ms=>new Promise(r=>setTimeout(r,ms)),frame=()=>new Promise(requestAnimationFrame),mix=(a,b,t)=>a+(b-a)*t,smooth=t=>t*t*(3-2*t);
// Convert the actual renderer camera through its CSS zoom into stage coordinates.
const pose=entry=>{const r=entry.element.getBoundingClientRect(),S=entry.state,v=S.view,u=S.user,k=r.width/S.w;return {x:v.x,y:v.y,s:v.s/(u.z*k),a:v.a,ox:r.left+(v.ox+u.x)*k,oy:r.top+(v.oy+u.y)*k};};
const point=(v,p)=>{const a=v.a*Math.PI/180,x=p[0]-v.x,y=p[1]-v.y;return [v.ox+(x*Math.cos(a)-y*Math.sin(a))/v.s,v.oy+(x*Math.sin(a)+y*Math.cos(a))/v.s];};
const transparentAncestors=entry=>{let e=entry.element;while(e&&e.id!=='stage'){e.style.setProperty('background','transparent','important');e=e.parentElement;}};
window.film={day,hole,metrics:null,async play(){
 day.speed=42;const start=performance.now();await wait(7500);day.speed=0;day.push();await frame();await frame();
 const registry=globalThis.__filmMaps,{course,golfer,moving}=registry;if(!course||!golfer||!moving)throw Error('Capture camera bridge is missing');
 const source=pose(course),target=pose(golfer),from=course.element.getBoundingClientRect(),to=golfer.element.getBoundingClientRect(),spin=((((target.a-source.a)%360)+540)%360)-180;
 const samples=[];const movingProps=moving.props;Object.assign(movingProps,golfer.props,{hole});registry.movingState=moving.state;
 transparentAncestors(course);transparentAncestors(golfer);
 const sourceUnder=course.element.querySelector('canvas'),phoneUnder=golfer.element.querySelector('canvas');sourceUnder.style.visibility='hidden';phoneUnder.style.visibility='hidden';
 const layer=$('#moving-map'),S=moving.state,runFrame=t=>{
  const e=smooth(t),v={x:mix(source.x,target.x,e),y:mix(source.y,target.y,e),s:Math.exp(mix(Math.log(source.s),Math.log(target.s),e)),a:source.a+spin*e,ox:mix(source.ox,target.ox,e),oy:mix(source.oy,target.oy,e)};
  S.view=v;S.goal={...v};S.from=null;S.glide=null;S.user={z:1,x:0,y:0};S.dirty=true;
  registry.mask=smooth(Math.min(1,Math.max(0,(t-.12)/.7)));
  const left=mix(from.left,to.left,e),top=mix(from.top,to.top,e),right=mix(from.right,to.right,e),bottom=mix(from.bottom,to.bottom,e);
  layer.style.clipPath=`inset(${top}px ${1440-right}px ${900-bottom}px ${left}px round ${mix(24,0,e)}px)`;
  $('#desktop').style.opacity=String(1-smooth(Math.min(1,t/.18)));
  $('#phone').style.opacity=String(smooth(Math.max(0,Math.min(1,(t-.88)/.12))));
  $('#notes').style.opacity=String(smooth(Math.max(0,Math.min(1,(t-.83)/.17))));
  samples.push({t,camera:{...v},viewport:{left,top,right,bottom},mask:registry.mask});return v;
 };
 runFrame(0);layer.style.opacity='1';registry.freeze=true;S.ptr.set('capture',{});
 // The same map stays fully opaque throughout: pan, rotate, zoom and shrink its viewport.
 const lead=(performance.now()-start)/1000,rate=4,began=performance.now(),duration=5800*rate;let final;
 for(;;){const t=Math.min(1,(performance.now()-began)/duration);final=runFrame(t);if(t>.5&&$('#title').textContent!=='Also for the golfers'){$('#title').textContent='Also for the golfers';$('#caption').textContent='The same hole. Now your view.';}await frame();if(t===1)break;}
 S.ptr.clear();S.dirty=true;await frame();await frame();
 const anchors=[map.holes[hole-1].path[0],map.holes[hole-1].path.at(-1)],end=pose(golfer),error=Math.max(...anchors.map(p=>{const a=point(final,p),b=point(end,p);return Math.hypot(a[0]-b[0],a[1]-b[1]);}));
 window.film.metrics={registrationError:error,continuousMap:true,hole,samples};if(error>.5)throw Error(`Camera handoff moved by ${error}px`);
 // Native golfer imagery takes over only at the identical projection; no cut or crossfade.
 phoneUnder.style.visibility='visible';layer.style.opacity='0';registry.freeze=false;
 const morphEnd=(performance.now()-start)/1000;day.sim.players.find(p=>p.id===day.mine).held=false;day.speed=5;await wait(8000);day.speed=0;
 return {duration:(performance.now()-start)/1000,hole,transition:{start:lead,end:morphEnd,rate},...window.film.metrics};
}};
