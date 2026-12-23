// Product stills stay visible until a real screen, including its maps, has painted.
import {render} from './vendor/preact.js';
import {sceneOf} from './map.mjs';

export async function previewPainted(app,{current=()=>true,signal,timeout=12000}={}) {
  await document.fonts.ready;
  let until=performance.now()+timeout;
  while(app.isConnected&&current()&&!signal?.aborted) {
    const box=app.getBoundingClientRect();
    const modal=document.querySelector('dialog[open]');
    if(document.hidden||(modal&&!modal.contains(app))||!box.width||!box.height||box.bottom<=0||box.top>=innerHeight||box.right<=0||box.left>=innerWidth){until=performance.now()+timeout;await new Promise(r=>setTimeout(r,100));continue;}
    const maps=[...app.querySelectorAll('.gmap')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.bottom>Math.max(0,box.top)&&r.top<Math.min(innerHeight,box.bottom)&&r.right>Math.max(0,box.left)&&r.left<Math.min(innerWidth,box.right);});
    if(!app.querySelector('.loading')&&app.querySelector('section,nav,button,canvas,table')&&maps.every(e=>sceneOf(e)?.read()?.ready)) {
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      return app.isConnected&&current()&&!signal?.aborted;
    }
    if(performance.now()>until)throw Error('The product preview could not load.');
    await new Promise(r=>setTimeout(r,50));
  }
  return false;
}

const mounts=new WeakMap();
export async function mountPreview(host,draw) {
  const previous=mounts.get(host);previous?.controller.abort();
  if(previous?.pending){render(null,previous.pending);previous.pending.remove();}
  const active=previous?.active?.isConnected?previous.active:host.querySelector(':scope > .app'),app=document.createElement('div'),controller=new AbortController();
  const state={active,pending:app,controller};mounts.set(host,state);
  app.className='app';app.tabIndex=-1;app.dataset.previewPending='';app.inert=true;app.setAttribute('aria-hidden','true');
  // Keep the current screen in place while a tab or demo day prepares its replacement.
  if(active){const r=active.getBoundingClientRect(),p=host.getBoundingClientRect(),zoom=+getComputedStyle(active).zoom||1;Object.assign(app.style,{position:'absolute',left:`${(r.left-p.left-host.clientLeft)/zoom}px`,top:`${(r.top-p.top-host.clientTop)/zoom}px`,width:`${r.width/zoom}px`,height:`${r.height/zoom}px`});active.inert=true;}
  host.setAttribute('aria-busy','true');host.querySelector(':scope > .preview-status')?.setAttribute('hidden','');host.append(app);
  try {
    draw(app);
    if(!await previewPainted(app,{signal:controller.signal,current:()=>mounts.get(host)===state}))return;
    if(active){render(null,active);active.remove();}
    app.removeAttribute('style');delete app.dataset.previewPending;app.inert=false;app.removeAttribute('aria-hidden');
    state.active=app;state.pending=null;host.dataset.previewReady='true';host.classList.add('ready');
  } catch(e) {
    if(!controller.signal.aborted){render(null,app);app.remove();state.pending=null;if(active)active.inert=false;previewFailed(host);console.error(e);}
  } finally {if(mounts.get(host)===state)host.removeAttribute('aria-busy');}
}

export function previewFailed(host) {
  let note=host.querySelector(':scope > .preview-status');
  if(!note){note=document.createElement('p');note.className='preview-status';note.setAttribute('role','status');host.append(note);}
  note.textContent='Interactive preview unavailable. Please reload to try again.';note.hidden=false;
}
