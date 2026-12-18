import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {syncConnections,validateSync,mergeSync,projectSync,syncSummary} from '../backend/tee-sync.mjs';
import {createBackend,localDate,atLocal} from '../backend/backend.mjs';
import * as E from '../shared/engine.mjs';
const map=JSON.parse(fs.readFileSync(new URL('../public/maps/bandon.json',import.meta.url))),date='2026-12-18',tee=Date.UTC(2026,11,18,16),token='a'.repeat(40);
const slot=(changes={})=>({id:'slot-1',version:1,status:'booked',tee,size:4,start:1,holes:18,...changes});
const event=(slots=[slot()],eventId='event-1')=>({eventId,provider:'partner',date,slots});
const validated=e=>validateSync(e,date,t=>localDate(t,'America/Los_Angeles'));
test('connection contract validates config and slot data without retaining personal fields',()=>{
 assert.throws(()=>syncConnections('bad'),/configuration/);
 assert.throws(()=>syncConnections([{provider:'partner',token}]),/configuration/);
 assert.throws(()=>syncConnections([{course:'bandon',provider:'partner',token:'weak'}]),/configuration/);
 assert.equal(syncConnections([{course:'bandon',provider:'partner',token}]).length,1);
 const e=validated(event([slot({email:'discard@example.com',name:'discard'})]));
 assert.equal(JSON.stringify(e).includes('discard'),false);
 for(const bad of [slot({version:0}),slot({size:7}),slot({status:'open'}),slot({tee:tee+86400000}),slot({start:19}),slot({holes:10})])assert.throws(()=>validated(event([bad])),/Invalid slot/);
 assert.throws(()=>validated(event([slot(),slot()])),/Invalid slot/);
});
test('retries and stale versions cannot duplicate or roll back slots; conflicting versions fail atomically',()=>{
 const first=mergeSync(null,validated(event()),tee);
 assert.equal(mergeSync(first.state,validated(event()),tee+1).duplicate,true);
 const update=mergeSync(first.state,validated(event([slot({version:3,size:2})],'event-2')),tee+2);
 assert.equal(mergeSync(update.state,validated(event([slot({version:2})],'old')),tee+3).state.slots[0].size,2);
 assert.throws(()=>mergeSync(update.state,validated(event([slot({version:3,size:4})],'conflict')),tee+4),/reused/);
 assert.equal(update.state.slots[0].size,2);
 assert.equal(syncSummary(update.state,tee+16*60000).stale,true);
});
test('booking changes preserve group identity; cancellations remove unstarted groups but preserve play and scores',()=>{
 let state=mergeSync(null,validated(event()),tee).state;
 let day=projectSync(E.newDay(date,'TEST',18),state);const group=day.groups[0].id;
 assert.equal(day.groups[0].checks.length,0);assert.equal(day.groups[0].joined,false);
 state=mergeSync(state,validated(event([slot({version:2,tee:tee+600000,size:2})],'change')),tee).state;
 day=projectSync(day,state);assert.equal(day.groups[0].id,group);assert.equal(day.groups[0].tee,tee+600000);
 day.groups[0].checks.push({hole:1,at:tee+600000});day.groups[0].cards={phone:{scores:[4]}};
 const cancelled=mergeSync(state,validated(event([slot({version:3,status:'cancelled',size:0})],'cancel')),tee).state;
 const kept=projectSync(day,cancelled);assert.equal(kept.groups.length,1);assert.equal(kept.groups[0].cards.phone.scores[0],4);assert.ok(kept.groups[0].bookingReview);
 const empty=projectSync(projectSync(E.newDay(date,'TEST',18),state),cancelled);assert.equal(empty.groups.length,0);
});
test('open slots create no phantom groups, imports are adopted once and ambiguous imports need review',()=>{
 const open=mergeSync(null,validated(event([slot({status:'open',size:0})])),tee).state;
 assert.equal(projectSync(E.newDay(date,'TEST',18),open).groups.length,0);
 const d=E.newDay(date,'TEST',18);E.setTeeSheet(d,[slot()]);const id=d.groups[0].id;
 const state=mergeSync(null,validated(event()),tee).state;
 const linked=projectSync(d,state);assert.equal(linked.groups.length,1);assert.equal(linked.groups[0].id,id);
 E.setTeeSheet(d,[slot(),slot()]);assert.throws(()=>projectSync(d,state),/needs review/);
});
const memory=()=>{const m=new Map();return {m,get:async k=>structuredClone(m.get(k)||null),put:async(k,v)=>{m.set(k,structuredClone(v));},list:async()=>[]};};
const backend=(store,options={})=>createBackend({store,inside:['bandon'],findMap:async()=>map,secret:'s'.repeat(32),staffCode:'owner-code',teeSyncConnections:JSON.stringify([{course:'bandon',provider:'partner',token}]),log:()=>{},...options});
const send=async(b,path,data={},auth=token,cookie='')=>{const r=await b.handle(new Request('https://example.test'+path,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${auth}`,cookie},body:JSON.stringify(data)}));return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
const todayEvent=()=>{const date=localDate(Date.now(),'America/Los_Angeles');return {...event([{...slot(),tee:atLocal(date,480,'America/Los_Angeles')}]),date,c:'bandon'};};
test('intake is scoped and authenticated, persists through restart and exposes booking state only to staff',async()=>{
 const store=memory(),b=backend(store),e=todayEvent();let again;
 try{
  assert.equal((await send(b,'/api/integrations/teesheet',e,'bad')).status,401);
  assert.equal((await send(b,'/api/integrations/teesheet',{...e,c:'other'})).status,401);
  assert.equal((await send(b,'/api/integrations/teesheet',{...e,provider:'other'})).status,401);
  const results=await Promise.all([send(b,'/api/integrations/teesheet',e),send(b,'/api/integrations/teesheet',e)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);assert.equal(results.filter(r=>r.body.duplicate).length,1);
  assert.equal((await b.club('bandon')).day.groups.length,1);
  const login=await send(b,'/api/staff/login',{code:'owner-code'});
  assert.equal((await send(b,'/api/staff/bookingstatus',{c:'bandon'},token,login.cookie)).body.status.slots[0].status,'booked');
  assert.equal((await send(b,'/api/staff/bookingstatus',{c:'bandon'})).status,401);
  assert.equal((await send(b,'/api/staff/teesheet',{c:'bandon',rows:[]},token,login.cookie)).status,409);
  assert.equal((await b.club('bandon')).view('public').teeSync,undefined);
  // Simulate a crash before the debounced course save: replay durable booking state on startup.
  again=backend(store);assert.equal((await again.club('bandon')).day.groups.length,1);
  assert.equal(JSON.stringify([...store.m.values()]).includes(token),false);
 }finally{await b.close();await again?.close();}
});
test('failed durable writes are not acknowledged, and a retry can succeed',async()=>{
 const store=memory(),put=store.put;let fail=true;store.put=async(k,v)=>{if(k.startsWith('tee-sync-')&&fail)throw new Error('disk');return put(k,v);};
 const b=backend(store),e=todayEvent();try{
  assert.equal((await send(b,'/api/integrations/teesheet',e)).status,500);assert.equal((await b.club('bandon')).day.groups.length,0);
  fail=false;assert.equal((await send(b,'/api/integrations/teesheet',e)).status,200);assert.equal((await b.club('bandon')).day.groups.length,1);
 }finally{await b.close();}
});
test('staff review acknowledgments survive replay; a later booking revision needs review again',()=>{
 let state=mergeSync(null,validated(event()),tee).state;
 let day=projectSync(E.newDay(date,'TEST',18),state);day.groups[0].checks.push({hole:1,at:tee});
 state=mergeSync(state,validated(event([slot({version:2,status:'cancelled',size:0})],'cancel-2')),tee).state;
 day=projectSync(day,state);assert.equal(day.groups[0].bookingReviewVersion,2);
 day.groups[0].bookingReviewedVersion=2;delete day.groups[0].bookingReview;
 day=projectSync(day,state);assert.equal(day.groups[0].bookingReview,undefined);
 state=mergeSync(state,validated(event([slot({version:3,status:'cancelled',size:0})],'cancel-3')),tee).state;
 assert.equal(projectSync(day,state).groups[0].bookingReviewVersion,3);
});
test('missing or invalid configuration fails closed without accepting a connection',async()=>{
 for(const config of ['', 'invalid']){
  const b=backend(memory(),{teeSyncConnections:config});
  try{assert.equal((await send(b,'/api/integrations/teesheet',todayEvent())).status,config?503:401);}finally{await b.close();}
 }
});
test('a golfer joining an imported group waits for an in-flight source update',async()=>{
 const store=memory(),put=store.put;let unblock,entered;
 const blocked=new Promise(r=>entered=r),release=new Promise(r=>unblock=r);
 store.put=async(k,v)=>{if(k.startsWith('tee-sync-')){entered();await release;}return put(k,v);};
 const b=backend(store),e=todayEvent();
 try{
  const c=await b.club('bandon');E.setTeeSheet(c.today(),e.slots);const group=c.day.groups[0].id,key=c.day.key;
  const intake=send(b,'/api/integrations/teesheet',e);await blocked;
  let joined=false;const joining=send(b,'/api/join',{c:'bandon',key,group}).then(r=>{joined=true;return r;});
  await new Promise(r=>setTimeout(r,20));assert.equal(joined,false);
  unblock();assert.equal((await intake).status,200);assert.equal((await joining).status,200);
  assert.equal(c.day.groups.length,1);assert.equal(c.day.groups[0].id,group);assert.equal(c.day.groups[0].joined,true);
 }finally{unblock();await b.close();}
});
