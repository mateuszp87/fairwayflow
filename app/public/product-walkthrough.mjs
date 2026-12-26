import {html,render} from './vendor/preact.js';
import {Manage} from './manage.mjs';
import {Golfer} from './golfer.mjs';
import {GolfMap,sceneOf} from './map.mjs';
import {Day} from './day.mjs';
import {stageCamera,stageBounds,blendCamera,blendBounds,smooth} from './walk-camera.mjs';

const STEPS=[
  {side:'course',title:'Your whole course, at a glance',text:'See how many groups are out, how long the round is taking, and how many groups are waiting. One live picture for the pro shop.',target:'.l-top',short:'Course overview'},
  {side:'course',title:'Find where the wait builds',text:'Compare every hole with its target. See how long it is taking and which holes have groups waiting, before you decide where to look closer.',target:'.l-holes',short:'Hole by hole',hole:true},
  {side:'course',title:'Know what needs attention',text:'Open a group to review its time on this hole, minutes spent waiting, and expected finish. Staff can message them or correct their hole. Waiting on others is kept separate from slow play.',target:'.grp',short:'Staff alerts',group:true},
  {side:'course',title:'Reach golfers from the pro shop',text:'Send a course-wide update, or open a group to message just them. Staff can write their own note or use a suggested message. This example stays inside the demo.',target:'.sheet-in',short:'Communication',message:true},
  {side:'golfer',title:'The same hole. Your view.',text:'Now you are with one group on the very same course. The rest of the course steps back, leaving your hole, today’s pin and the group ahead in focus.',target:'.g-title',short:'Your hole'},
  {side:'golfer',title:'Plan your next shot',text:'The shot-planning panel is open. Compare your target with the pin, see the hole profile and choose a club. Try dragging the target on the map to compare landing spots.',target:'.y-open',short:'Yardages & shots',aim:true},
  {side:'golfer',title:'Understand the round ahead',text:'See your expected finish window and the waits ahead. The estimate follows the round, and the app distinguishes waiting from your own playing time.',target:'.fx-hero, .fx-pill, .fx-track',short:'Pace & finish',tab:'pace'},
  {side:'golfer',title:'Keep your round in one place',text:'Record a score for everyone in your group and add putting and shot details. Your card, tracked shots and pace stay together. Close the scoring window to explore the phone.',target:'.sheet-in',fallback:'.y-do .main',short:'Your round',score:true},
];
const frame=()=>new Promise(requestAnimationFrame);
const ready=async(test,ms=12000)=>{const end=performance.now()+ms;while(!test()){if(performance.now()>end)throw Error('The walkthrough is taking too long to load.');await new Promise(r=>setTimeout(r,50));}};

export function startProductWalkthrough(trigger) {
  trigger.setAttribute('role','button');trigger.setAttribute('aria-haspopup','dialog');
  trigger.addEventListener('keydown',e=>{if(e.key===' '){e.preventDefault();trigger.click();}});
  let dialog,day,map,step=0,busy=false,detailsOpen=true,run=0,timer,load,courseVersion=0,golferVersion=0,paused=[],pausedVideos=[];
  const $=q=>dialog.querySelector(q), motion=matchMedia('(prefers-reduced-motion: reduce)');
  function build() {
    dialog=document.createElement('dialog');dialog.className='product-walk';dialog.setAttribute('aria-labelledby','walk-title');
    dialog.innerHTML=`<div class="walk-head"><div><span class="status-chip">A guided look</span><h2 id="walk-title">One course. Both sides of the round.</h2></div><button class="walk-close" type="button" aria-label="Close walkthrough">✕</button></div>
      <div class="walk-audience" role="group" aria-label="Walkthrough perspective"><button type="button" data-walk-side="course" aria-pressed="true">For the courses</button><span aria-hidden="true">→</span><button type="button" data-walk-side="golfer" aria-pressed="false">Also for the golfers</button><div class="walk-state"><p data-walk-status role="status">Opening the course…</p><button type="button" class="walk-details-toggle" data-walk-details aria-expanded="true" aria-controls="walk-details">Hide details</button></div></div>
      <div class="walk-visual"><div class="walk-stage" data-side="course"><div class="walk-moving" aria-hidden="true"><div class="app"></div></div><div class="walk-course" inert aria-hidden="true"><div class="app"></div></div><div class="walk-phone" inert aria-hidden="true"><div class="walk-phone-in"><div class="app"></div></div></div><div class="walk-ring" aria-hidden="true"><span>1</span></div></div>
      <aside class="walk-note" id="walk-details" aria-live="polite" aria-atomic="true"><div class="walk-note-head"><p class="walk-count">For the courses · <span data-walk-count>1 of 4</span></p><button type="button" class="walk-note-close" aria-label="Hide step details">✕</button></div><h3 data-walk-title>Your whole course, at a glance</h3><p data-walk-copy>Loading the real Fairway Flow screens…</p><div class="walk-dots" role="group" aria-label="Walkthrough steps"></div></aside></div>
      <div class="walk-bottom"><button class="btn ghost" type="button" data-walk-back>Back</button><p>Product walkthrough · simulated groups and pace</p><button class="btn" type="button" data-walk-next>Next: hole by hole →</button></div>
      <p class="walk-credit">Course imagery: Oregon Statewide Imagery Program · Map © OpenStreetMap contributors</p>
      <div class="walk-error" hidden role="alert"><p></p><a class="btn" href="${new URL('demo/',import.meta.url).pathname}">Open the full demo</a></div>`;
    document.body.append(dialog);
    $('.walk-close').addEventListener('click',()=>dialog.close());
    $('.walk-note-close').addEventListener('click',()=>showDetails(false,true));
    $('[data-walk-details]').addEventListener('click',()=>showDetails(!detailsOpen));
    dialog.addEventListener('cancel',e=>{const close=$(STEPS[step].side==='course'?'.walk-course .sheet [aria-label="Close"]':'.walk-phone .sheet [aria-label="Close"]');if(close&&!busy){e.preventDefault();close.click();}});
    dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
    dialog.addEventListener('close',()=>{run++;clearInterval(timer);day?.stop();render(null,$('.walk-course .app'));render(null,$('.walk-phone .app'));render(null,$('.walk-moving .app'));day=null;paused.forEach(s=>s.pause(false));paused=[];pausedVideos.forEach(v=>v.play().catch(()=>{}));pausedVideos=[];document.documentElement.style.overflow='';trigger.focus({preventScroll:true});});
    $('[data-walk-next]').addEventListener('click',()=>step===STEPS.length-1?dialog.close():go(step+1));
    $('[data-walk-back]').addEventListener('click',()=>go(step-1));
    dialog.querySelectorAll('[data-walk-side]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.walkSide==='course'?0:4)));
    dialog.addEventListener('keydown',e=>{if(busy||e.target.closest('.walk-stage')||!['ArrowRight','ArrowLeft'].includes(e.key))return;e.preventDefault();if(e.key==='ArrowLeft'&&step>0)go(step-1);if(e.key==='ArrowRight'&&step<STEPS.length-1)go(step+1);});
    new ResizeObserver(()=>{const s=$('.walk-stage').getBoundingClientRect();$('.walk-phone').style.setProperty('--phone-scale',Math.min(1,(s.height-30)/684,(s.width-28)/334));if(!busy)place();}).observe($('.walk-stage'));
    addEventListener('pagehide',()=>{if(dialog.open)dialog.close();});
  }
  function controls(locked) {
    busy=locked;dialog.dataset.busy=String(locked);
    dialog.querySelectorAll('[data-walk-next],[data-walk-back],[data-walk-side],.walk-dots button').forEach(b=>b.disabled=locked);
    $('[data-walk-back]').disabled=locked||step===0;
    for(const side of ['course','golfer']){const host=$(side==='course'?'.walk-course':'.walk-phone'),inactive=locked||STEPS[step].side!==side;host.inert=inactive;host.setAttribute('aria-hidden',String(inactive));}
  }
  function showDetails(open,focus=false) {
    detailsOpen=open;$('.walk-note').hidden=!open;$('.walk-visual').dataset.details=String(open);
    const toggle=$('[data-walk-details]');toggle.setAttribute('aria-expanded',String(open));toggle.textContent=open?'Hide details':'Show details';
    if(!open)$('.walk-ring').hidden=true;else place();
    if(focus)toggle.focus({preventScroll:true});
  }
  function course() {render(html`<${Manage} key=${++courseVersion} api=${day.api('staff')} map=${map} name="Course team" only="live" canPrint=${false} dialogsModal=${false}/>`,$('.walk-course .app'));}
  function golfer(tab='hole') {render(html`<${Golfer} key=${++golferVersion} api=${day.api('golfer')} map=${map} dayKey="DEMO" canLocate=${false} memory quiet start=${tab} scoreModal=${false}/>`,$('.walk-phone .app'));}
  function visibleMaps(side) {sceneOf($('.walk-course'))?.pause(side!=='course');sceneOf($('.walk-phone'))?.pause(side!=='golfer');sceneOf($('.walk-moving'))?.pause(true);}
  function place() {
    if(!day||!dialog.open||busy||!detailsOpen)return;
    const s=STEPS[step],host=$(s.side==='course'?'.walk-course':'.walk-phone'),el=host.querySelector(s.target)||(s.message?host.querySelector('.todo .full'):s.fallback?host.querySelector(s.fallback):null),ring=$('.walk-ring'),stage=$('.walk-stage').getBoundingClientRect();
    if(!el){ring.hidden=true;return;}
    const r=el.getBoundingClientRect(),left=Math.max(stage.left+4,r.left-5),top=Math.max(stage.top+4,r.top-5),right=Math.min(stage.right-4,r.right+5),bottom=Math.min(stage.bottom-4,r.bottom+5);
    ring.hidden=bottom-top<10||right-left<10;
    Object.assign(ring.style,{left:`${left-stage.left}px`,top:`${top-stage.top}px`,width:`${right-left}px`,height:`${bottom-top}px`});
  }
  function words() {
    const s=STEPS[step],part=step%4;
    $('[data-walk-title]').textContent=s.title;$('[data-walk-copy]').textContent=s.text;
    $('.walk-count').textContent=`${s.side==='course'?'For the courses':'Also for the golfers'} · ${part+1} of 4`;
    $('.walk-ring span').textContent=String(part+1);
    $('[data-walk-status]').textContent=s.side==='course'?'The real course desktop':`The real golfer app · hole ${day.where().hole}`;
    $('[data-walk-next]').textContent=step===3?'Switch to the golfer’s perspective →':step===7?'Finish walkthrough':`Next: ${STEPS[step+1].short.toLowerCase()} →`;
    dialog.querySelectorAll('[data-walk-side]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.walkSide===s.side)));
    const dots=$('.walk-dots');dots.replaceChildren();
    STEPS.forEach((x,i)=>{if(x.side!==s.side)return;const b=document.createElement('button');b.type='button';b.textContent=`${i%4+1}. ${x.short}`;b.setAttribute('aria-label',x.short);if(i===step)b.setAttribute('aria-current','step');b.addEventListener('click',()=>go(i));dots.append(b);});
  }
  async function transition(to,token) {
    const stage=$('.walk-stage'),desktop=$('.walk-course'),phone=$('.walk-phone'),layer=$('.walk-moving'),forward=to==='golfer';
    // Reset to the native hole/whole-course cameras before measuring either endpoint.
    render(html`<${GolfMap} map=${map} hole=${day.where().hole} touch=${false} credit=${false}/>`,$('.walk-moving .app'));
    if(forward)golfer();else course();await frame();await frame();sceneOf(desktop)?.pause(false);sceneOf(phone)?.pause(false);await ready(()=>sceneOf(desktop)?.read()?.ready&&sceneOf(phone)?.read()?.ready);
    // Let the destination's native camera settle before freezing the projection.
    let previous=null,stable=0;const until=performance.now()+2400;while(stable<4&&performance.now()<until){await new Promise(r=>setTimeout(r,60));const camera=sceneOf(forward?phone:desktop)?.read()?.camera;stable=camera&&previous&&Object.keys(camera).every(k=>Math.abs(camera[k]-previous[k])<0.01)?stable+1:0;previous=camera;}await frame();
    const source=sceneOf(forward?desktop:phone),target=sceneOf(forward?phone:desktop),moving=sceneOf(layer);
    await ready(()=>!!moving?.read());
    const saved=[];moving.pause(false);source.pause(true);target.pause(true);
    for(const root of [desktop,phone]) {const e=sceneOf(root).read().element,canvas=e.querySelector('canvas');saved.push([canvas,'visibility',canvas.style.visibility]);canvas.style.visibility='hidden';let p=e;while(p&&p!==stage){saved.push([p,'background',p.style.background]);p.style.background='transparent';p=p.parentElement;}}
    layer.style.opacity='1';$('.walk-ring').hidden=true;$('.walk-note').style.opacity='0';
    $('[data-walk-status]').textContent=forward?`Following this group into hole ${day.where().hole}…`:'Returning to the course view…';
    const duration=motion.matches?0:2000,start=performance.now();
    try {
      for(;;){if(!dialog.open||run!==token)return;const p=duration?Math.min(1,(performance.now()-start)/duration):1,t=smooth(p),r=stage.getBoundingClientRect(),a=stageCamera(source.read(),r),b=stageCamera(target.read(),r),camera=blendCamera(a,b,t),bounds=blendBounds(stageBounds(source.read().element,r),stageBounds(target.read().element,r),t);
        moving.present(camera,forward?smooth(Math.min(1,Math.max(0,(p-.12)/.7))):1-smooth(Math.min(1,Math.max(0,(p-.12)/.7))));
        layer.style.clipPath=`inset(${bounds.top}px ${r.width-bounds.right}px ${r.height-bounds.bottom}px ${bounds.left}px round ${12+24*(forward?t:1-t)}px)`;
        (forward?desktop:phone).style.opacity=String(1-smooth(Math.min(1,p/.22)));
        (forward?phone:desktop).style.opacity='0';await frame();if(p===1)break;
      }
      // Reveal controls over the settled projection; the map never moves under the phone frame.
      target.pause(false);await frame();await frame();const revealStart=performance.now(),reveal=motion.matches?0:420;
      for(;;){if(!dialog.open||run!==token)return;const p=reveal?Math.min(1,(performance.now()-revealStart)/reveal):1;(forward?phone:desktop).style.opacity=String(smooth(p));await frame();if(p===1)break;}
    } finally {for(const [el,key,value] of saved)el.style[key]=value;target.pause(false);await frame();await frame();layer.style.opacity='0';moving.present(null);moving.pause(true);}
    stage.dataset.side=to;
  }
  async function go(next) {
    if(busy||!day||next<0||next>=STEPS.length)return;
    const token=run,old=STEPS[step].side,to=STEPS[next].side;$('.walk-visual').scrollTop=0;controls(true);$('.walk-note').style.opacity='0';$('.walk-ring').hidden=true;day.speed=0;
    try {
      if(old!==to)await transition(to,token);
      if(!dialog.open||run!==token)return;
      step=next;
      if(to==='course'){if(old===to)course();await frame();await frame();
        if(STEPS[step].hole){await ready(()=>!!$('.walk-course .l-holes button'));const holes=[...dialog.querySelectorAll('.walk-course .l-holes button')];(holes.find(b=>b.classList.contains('jam')||b.classList.contains('slow'))||holes[day.where().hole-1]).click();}
        if(STEPS[step].group){await ready(()=>!!$('.walk-course .a-seg button'));dialog.querySelectorAll('.walk-course .a-seg button')[1].click();await frame();await frame();await ready(()=>!!$('.walk-course .grouplist button'));const slow=day.view('staff').todo.find(t=>t.kind==='slow');const index=day.view('staff').groups.findIndex(g=>g.id===slow?.group);dialog.querySelectorAll('.walk-course .grouplist button')[Math.max(0,index)].click();}
        if(STEPS[step].message){await ready(()=>!!$('.walk-course .todo .full'));$('.walk-course .todo .full').click();await frame();await frame();}}
      else {if(old===to||STEPS[step].tab||STEPS[step].score||STEPS[step].aim)golfer(STEPS[step].tab||'hole');await frame();await frame();if(STEPS[step].aim){await ready(()=>!!$('.walk-phone .g-pins button:first-child'));$('.walk-phone .g-pins button:first-child').click();await frame();await frame();}if(STEPS[step].score){await ready(()=>!!$('.walk-phone .y-do .main'));$('.walk-phone .y-do .main').click();await frame();await frame();}}
      await ready(()=>{const el=$(to==='course'?'.walk-course':'.walk-phone').querySelector(STEPS[step].target);return el&&el.getBoundingClientRect().height>0;});
      const cue=$(to==='course'?'.walk-course':'.walk-phone').querySelector(STEPS[step].target);
      await Promise.all(cue.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));await frame();
      if(!dialog.open||run!==token)return;
      visibleMaps(to);words();controls(false);$('.walk-note').style.opacity='1';place();day.speed=motion.matches?0:1;$('[data-walk-next]').focus({preventScroll:true});
    } catch(e){fail(e);}
  }
  function fail(e) {if(!dialog.open)return;dialog.dataset.loading='false';controls(true);$('.walk-error').hidden=false;$('.walk-error p').textContent=e.message;$('.walk-ring').hidden=true;$('[data-walk-status]').textContent='The walkthrough could not open.';}
  trigger.addEventListener('click',async e=>{
    e.preventDefault();if(!dialog)build();if(dialog.open)return;
    step=0;run++;const token=run;dialog.showModal();document.documentElement.style.overflow='hidden';controls(true);showDetails(true);dialog.dataset.loading='true';$('.walk-close').focus();$('.walk-error').hidden=true;$('.walk-note').style.opacity='1';$('.walk-stage').dataset.side='course';$('.walk-course').style.opacity='1';$('.walk-phone').style.opacity='0';$('[data-walk-status]').textContent='Opening the course…';
    paused=[...document.querySelectorAll('.gmap')].filter(e=>!dialog.contains(e)).map(sceneOf).filter(Boolean);paused.forEach(s=>s.pause(true));pausedVideos=[...document.querySelectorAll('video')].filter(v=>!v.paused);pausedVideos.forEach(v=>v.pause());
    try {
      map=await(load||=(fetch(new URL('maps/pine-ridge.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('The example course could not load.');return r.json();}).catch(e=>{load=null;throw e;})));
      if(!dialog.open||run!==token)return;map.name='Your course';map.region='';
      day=new Day(map,{scene:'slow',seed:23,speed:0,run:false});const player=day.sim.players.find(p=>p.id===day.mine);player.held=true;
      course();golfer();render(html`<${GolfMap} map=${map} hole=${day.where().hole} touch=${false} credit=${false}/>`,$('.walk-moving .app'));
      await document.fonts.ready;await ready(()=>sceneOf($('.walk-course'))?.read()?.ready&&sceneOf($('.walk-phone'))?.read()?.ready&&sceneOf($('.walk-moving'))?.read()?.ready);await frame();await frame();
      if(!dialog.open||run!==token)return;dialog.dataset.loading='false';visibleMaps('course');words();controls(false);place();day.speed=motion.matches?0:1;day.stamp=performance.now();
      let last=performance.now();timer=setInterval(()=>{if(!day||!dialog.open)return;const now=performance.now(),dt=Math.min(1000,now-last);last=now;if(!document.hidden&&!busy&&!motion.matches){day.go(day.now+dt);day.stamp=now;day.push();}place();},500);
    }catch(e){fail(e);}
  });
  motion.addEventListener('change',()=>{if(day)day.speed=motion.matches?0:1;});
}
