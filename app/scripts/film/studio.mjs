// Capture-only scene: one production map camera moves from the real desktop to the real phone.
import {html,render} from '/vendor/preact.js';
import {Manage} from '/manage.mjs';
import {Golfer} from '/golfer.mjs';
import {GolfMap} from '/map.mjs';
import {Day} from '/day.mjs';
globalThis.FF_PREVIEW=true;globalThis.__filmMaps={mask:0};
// Let the production renderers paint requested frames, then idle during PNG capture.
const nativeRaf=requestAnimationFrame.bind(window);window.requestAnimationFrame=callback=>{if(callback.name!=='loop')return nativeRaf(callback);const draw=t=>{if(globalThis.__filmMaps.idle)nativeRaf(draw);else callback(t);};return nativeRaf(draw);};
const map=await (await fetch('/maps/pine-ridge.json')).json();map.name='Your course';map.region='';
const day=new Day(map,{scene:'normal',seed:23,speed:0,run:false});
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
// A fixed logical clock makes each lossless frame independent of rendering speed.
const realNow=performance.now.bind(performance);let clock=null;
Object.defineProperty(performance,'now',{value:()=>clock??realNow()});
const FPS=30,LEAD=10,MOVE=5.8,REVEAL=1.2,TAIL=8,DURATION=LEAD+MOVE+REVEAL+TAIL;
let context=null;
window.film={day,hole,metrics:null,prepare(){
 const registry=globalThis.__filmMaps,{course,golfer,moving}=registry;if(!course||!golfer||!moving)throw Error('Capture camera bridge is missing');
 const source=pose(course),target=pose(golfer),from=course.element.getBoundingClientRect(),to=golfer.element.getBoundingClientRect();
 context={registry,course,golfer,moving,source,target,from,to,spin:((((target.a-source.a)%360)+540)%360)-180,base:day.now,wall:realNow(),started:false,samples:[],maxError:0,last:-1};
 registry.idle=true;return {fps:FPS,duration:DURATION,courseSpeed:1,width:1440,height:900};
},async seek(t){
 const c=context;if(!c||t<c.last)throw Error('Prepare the film and render frames in time order');c.last=t;clock=c.wall+t*1000;
 const {registry,course,golfer,moving}=c,S=moving.state;
 const phoneTime=Math.max(0,t-LEAD-MOVE-REVEAL),simulation=c.base+Math.min(t,LEAD)*1000+phoneTime*1000;
 if(phoneTime>0)day.sim.players.find(p=>p.id===day.mine).held=false;
 registry.idle=false;if(simulation>day.now)day.go(simulation);day.speed=0;day.push();await frame();await frame();registry.idle=true;
 if(t<LEAD)return;
 if(!c.started){
  c.started=true;transparentAncestors(course);transparentAncestors(golfer);
  course.element.querySelector('canvas').style.visibility='hidden';golfer.element.querySelector('canvas').style.visibility='hidden';
  registry.movingState=S;$('#moving-map').style.opacity='1';
 }
 const p=Math.min(1,(t-LEAD)/MOVE),e=smooth(p),target=pose(golfer),source=c.source;
 // The real phone UI is revealed only after the camera and viewport stop moving.
 const reveal=smooth(Math.max(0,Math.min(1,(t-LEAD-MOVE)/REVEAL)));
 const v={x:mix(source.x,target.x,e),y:mix(source.y,target.y,e),s:Math.exp(mix(Math.log(source.s),Math.log(target.s),e)),a:source.a+c.spin*e,ox:mix(source.ox,target.ox,e),oy:mix(source.oy,target.oy,e)};
 Object.assign(moving.props,golfer.props,{hole});S.view=v;S.goal={...v};S.from=null;S.glide=null;S.user={z:1,x:0,y:0};S.ptr.clear();S.dirty=true;
 registry.mask=smooth(Math.min(1,Math.max(0,(p-.12)/.7)));
 const left=mix(c.from.left,c.to.left,e),top=mix(c.from.top,c.to.top,e),right=mix(c.from.right,c.to.right,e),bottom=mix(c.from.bottom,c.to.bottom,e);
 $('#moving-map').style.clipPath=`inset(${top}px ${1440-right}px ${900-bottom}px ${left}px round ${mix(24,0,e)}px)`;
 $('#desktop').style.opacity=String(1-smooth(Math.min(1,p/.18)));$('#phone').style.opacity=String(reveal);$('#notes').style.opacity=String(reveal);
 if(p>.5){$('#title').textContent='Also for the golfers';$('#caption').textContent='The same hole. Now your view.';}
 registry.idle=false;await frame();await frame();registry.idle=true;
 // This single map renderer remains underneath the UI for the rest of the film.
 // There is no canvas handoff, no second map crossfade and no phone-frame motion.
 if(p===1){const native=pose(golfer);for(const anchor of [map.holes[hole-1].path[0],map.holes[hole-1].path.at(-1)]){const a=point(v,anchor),b=point(native,anchor);c.maxError=Math.max(c.maxError,Math.hypot(a[0]-b[0],a[1]-b[1]));}}
 c.samples.push({t,p,reveal,camera:v,viewport:{left,top,right,bottom},mask:registry.mask});
},finish(){
 const c=context;if(c.maxError>.5)throw Error(`Map registration moved by ${c.maxError}px`);
 return window.film.metrics={duration:DURATION,fps:FPS,hole,courseSpeed:1,courseElapsedMs:LEAD*1000,registrationError:c.maxError,continuousMap:true,samples:c.samples};
}};
