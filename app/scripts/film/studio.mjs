// Capture-only scene. Both products use their production components and one shared Day.
import {html,render} from '/vendor/preact.js';
import {Manage} from '/manage.mjs';
import {Golfer} from '/golfer.mjs';
import {GolfMap} from '/map.mjs';
import {Day} from '/day.mjs';
globalThis.FF_PREVIEW=true;
const map=await (await fetch('/maps/pine-ridge.json')).json();map.name='Your course';map.region='';
const day=new Day(map,{scene:'normal',seed:23,speed:0});
let selected=null;for(let i=0;i<600&&!selected;i++){for(const g of day.day.groups){const w=day.people(g.id),tee=map.holes[5].path[0];if(w?.hole===6&&Math.hypot(w.people[0][0]-tee[0],w.people[0][1]-tee[1])<18){selected=g;break;}}if(!selected){day.go(day.now+15000);day.cache={};}}
if(!selected)throw Error('No group reached the selected tee');day.follow(selected.id);day.run('check',{hole:6});day.speed=0;day.push();
const hole=day.where().hole;day.sim.players.find(p=>p.id===day.mine).held=true;
render(html`<${Manage} api=${day.api('staff')} map=${map} name="Course team" only="live" canPrint=${false}/>`,document.querySelector('#desktop .app'));
render(html`<${Golfer} api=${day.api('golfer')} map=${map} dayKey="DEMO" canLocate=${false} quiet memory start="hole"/>`,document.querySelector('#phone .app'));
render(html`<${GolfMap} map=${map} hole=${hole} touch=${false} credit=${false} pad=${{top:25,bottom:25,left:30,right:30}}/>`,document.querySelector('#detail .app'));
await document.fonts.ready;
const $=s=>document.querySelector(s),animate=(el,keyframes,duration)=>el.animate(keyframes,{duration,fill:'forwards',easing:'cubic-bezier(.25,.7,.25,1)'});
window.film={day,hole,async play(){
 day.speed=42;const start=performance.now();
 await new Promise(r=>setTimeout(r,8500));day.speed=0;day.push();
 // Enlarge the actual map around the followed group before revealing that hole's phone view.
 const box=$('#desktop .gmap').getBoundingClientRect(),H=map.holes[hole-1];
 // Match the production overview's fit (portrait course, no rotation at this aspect).
 const all=map.holes.flatMap(h=>h.path),fw=box.width-68,fh=box.height-126,rot=(p,a)=>[p[0]*Math.cos(a)-p[1]*Math.sin(a),p[0]*Math.sin(a)+p[1]*Math.cos(a)],extent=a=>{const q=all.map(p=>rot(p,a)),x=q.map(p=>p[0]),y=q.map(p=>p[1]);return {x0:Math.min(...x)-26,x1:Math.max(...x)+26,y0:Math.min(...y)-26,y1:Math.max(...y)+26};},fit=a=>{const e=extent(a);return Math.max((e.x1-e.x0)/fw,(e.y1-e.y0)/fh);};
 const best=[-90,-75,-60,-45,-30,-15,0,15,30,45,60,75].map(d=>d*Math.PI/180).sort((a,b)=>fit(a)-fit(b))[0],angle=fit(best)<fit(0)*.86?best:0,e=extent(angle),scale=fit(angle),mid=rot(H.path[Math.floor(H.path.length/2)],angle),px=box.left+34+fw/2+(mid[0]-(e.x0+e.x1)/2)/scale,py=box.top+92+fh/2+(mid[1]-(e.y0+e.y1)/2)/scale;
 $('#desktop').style.transformOrigin=`${px-60}px ${py-225}px`;
 animate($('#desktop'),[{transform:'scale(1)'},{transform:'scale(2.8)'}],3000);
 animate($('#shade'),[{opacity:0},{opacity:.82}],3000);
 await new Promise(r=>setTimeout(r,1800));
 animate($('#title'),[{opacity:1},{opacity:0}],450);animate($('#caption'),[{opacity:1},{opacity:0}],450);
 await new Promise(r=>setTimeout(r,500));$('#title').textContent='Also for the golfers';$('#caption').textContent='Focus on your hole. Know what is ahead.';
 animate($('#title'),[{opacity:0},{opacity:1}],700);animate($('#caption'),[{opacity:0},{opacity:1}],700);
 animate($('#detail'),[{opacity:0,transform:'scale(1.2)'},{opacity:1,transform:'scale(1)'}],1500);
 animate($('#phone'),[{opacity:0,transform:`translate(${px-1152}px,${py-492}px) scale(.6)`},{opacity:1,transform:'translateY(0) scale(1)'}],1700);
 animate($('#desktop'),[{opacity:1},{opacity:0}],1500);animate($('#shade'),[{opacity:.82},{opacity:0}],1500);
 await new Promise(r=>setTimeout(r,1800));animate($('#notes'),[{opacity:0},{opacity:1}],700);day.sim.players.find(p=>p.id===day.mine).held=false;day.speed=5;
 await new Promise(r=>setTimeout(r,8500));day.speed=0;
 return {duration:(performance.now()-start)/1000,hole};
}};
