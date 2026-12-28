import test from 'node:test';
import assert from 'node:assert/strict';
import { companionLink } from '../public/watch-link.mjs';
test('watch preview preserves its last snapshot while disconnected and refreshes on reconnect', () => {
 const link = companionLink(); link.publish({ hole: 6, middle: 180 }); const old = link.snapshot;
 link.connect(false); link.publish({ hole: 7, middle: 250 }); assert.equal(link.snapshot, old); assert.equal(link.command({type:'score'}), false);
 link.connect(true); assert.equal(link.snapshot.hole, 7); assert.equal(link.snapshot.middle, 250);
});
test('companion command listener is removed and cannot call an unmounted phone', () => {
 const link = companionLink(); let called = 0; const stop = link.listen(a => { called++; return a.hole===6; });
 assert.equal(link.command({hole:6}), true); link.connect(false); assert.equal(link.command({hole:6}), false); link.connect(true);stop();assert.equal(link.command({hole:6}), false); assert.equal(called,1);
});
test('multiple watch listeners receive snapshots without mutating the phone payload', () => {
 const link = companionLink(), payload={hole:6}; let a=0,b=0;const stop=link.subscribe(()=>a++);link.subscribe(()=>b++);
 link.publish(payload);stop();link.publish(payload);assert.equal(a,1);assert.equal(b,2);assert.equal(payload.updatedAt,undefined);assert.ok(link.snapshot.updatedAt>0);
});

import { watchSteps, watchDraft, watchScore } from '../public/watch-score.mjs';
test('a detailed watch score preserves other players and phone-only details', () => {
 const before={strokes:[5,4,null,6],putts:3,chips:1,green:'short',fairway:'left',sand:1,pen:0,notes:'Bunker'};
 const after=watchScore({strokes:4,putts:2,chips:0,green:'hit',fairway:'hit'},before,4);
 assert.deepEqual(after,{...before,strokes:[4,4,null,6],putts:2,chips:0,green:'hit',fairway:'hit'});
 assert.equal(before.strokes[0],5);assert.equal(watchDraft(after,4).putts,2);
});
test('skipping a watch detail clears it without converting unknown counts into zero', () => {
 const score=watchScore({strokes:5,skipped:['putts','chips','green','fairway']},{strokes:[6],putts:3,chips:1,green:'hit',fairway:'hit'},4);
 assert.equal(score.putts,null);assert.equal(score.chips,null);assert.equal(score.green,null);assert.equal(score.fairway,null);
 assert.equal(watchDraft(null,4).putts,null);
});
test('par three scoring omits fairway and clears stale fairway data', () => {
 assert.deepEqual(watchSteps(3),['strokes','green','chips','putts','review']);
 assert.equal(watchScore({strokes:3,fairway:'hit',putts:2,chips:0},{},3).fairway,null);
});
test('invalid watch details cannot overwrite the phone score', () => {
 for (const action of [{strokes:0},{strokes:4.5},{strokes:100},{strokes:4,putts:5},{strokes:4,putts:3,chips:2},{strokes:4,chips:-1},{strokes:4,green:'sure'},{strokes:4,skipped:['strokes']}]) assert.equal(watchScore(action),null,JSON.stringify(action));
 assert.ok(watchScore({strokes:3,putts:1,chips:0,green:'hit',fairway:'hit'}));
 assert.equal(watchScore({strokes:5},{putts:2,chips:1},4).putts,2);
});

import { mountWatchVideo } from '../public/watch-video.mjs';
function videoHarness(reduce = false) {
 class Video extends EventTarget { paused=true; plays=0; play(){this.paused=false;this.plays++;this.dispatchEvent(new Event('play'));return Promise.resolve();} pause(){this.paused=true;this.dispatchEvent(new Event('pause'));} }
 const video=new Video(),media=Object.assign(new EventTarget(),{matches:reduce}),page=Object.assign(new EventTarget(),{hidden:false});let visible;
 class Observer {constructor(f){visible=on=>f([{isIntersecting:on}]);}observe(){}disconnect(){visible=()=>{};} }
 const stop=mountWatchVideo(video,{media,page,Observer});return{video,media,page,stop,visible:on=>visible(on)};
}
test('watch hero is muted, loops and pauses offscreen without losing manual pause intent',()=>{
 const h=videoHarness();assert.ok(h.video.muted&&h.video.defaultMuted&&h.video.loop);h.video.play();assert.equal(h.video.paused,true);h.visible(true);assert.equal(h.video.paused,false);h.visible(false);assert.equal(h.video.paused,true);h.visible(true);assert.equal(h.video.paused,false);
 h.video.pause();h.visible(false);h.visible(true);assert.equal(h.video.paused,true);h.video.play();h.visible(false);h.visible(true);assert.equal(h.video.paused,false);h.stop();
});
test('watch hero respects reduced motion and stops when the tab is hidden',()=>{
 const h=videoHarness(true);h.visible(true);assert.equal(h.video.plays,0);assert.equal(h.video.autoplay,false);h.media.matches=false;h.media.dispatchEvent(new Event('change'));assert.equal(h.video.paused,false);h.page.hidden=true;h.page.dispatchEvent(new Event('visibilitychange'));assert.equal(h.video.paused,true);h.page.hidden=false;h.page.dispatchEvent(new Event('visibilitychange'));assert.equal(h.video.paused,false);h.stop();const calls=h.video.plays;h.page.dispatchEvent(new Event('visibilitychange'));assert.equal(h.video.plays,calls);
});

import { watchPace, watchYardage } from '../public/watch-display.mjs';
test('watch pace separates remaining duration from finish clock times with AM and PM',()=>{
 const s={finishLow:Date.UTC(2026,5,13,18,55),finishHigh:Date.UTC(2026,5,13,19,10),tz:'America/Los_Angeles',remaining:80,timeZoneLabel:'Course local time'};
 const p=watchPace(s);assert.equal(p.remaining,'1h 20m');assert.match(p.low,/11:55\sAM/);assert.match(p.high,/12:10\sPM/);assert.equal(p.range,true);assert.equal(p.zone,'Course local time');
 assert.deepEqual(watchPace({...s,remaining:null,finishLow:null,finishHigh:null}),{low:'Updating',high:'Updating',range:false,remaining:'Updating',zone:'Course local time'});
});
test('a single finish estimate and zero minutes remaining are not presented as a range or unknown',()=>{
 const p=watchPace({finish:Date.UTC(2026,5,13,20,30),tz:'America/Los_Angeles',remaining:0});assert.equal(p.remaining,'0m');assert.equal(p.range,false);assert.match(p.low,/1:30\sPM/);
});
test('watch stays on pin distance and its plays-like value regardless of phone targets',()=>{
 const s={middle:363,playsLike:338,units:'yards',source:'Phone location',onGreen:false,greenFeet:20};
 const expected={label:'Pin',value:363,units:'yd',playsLike:338};
 for(const target of [null,{distance:155,playsLike:150},{distance:0,playsLike:0}])assert.deepEqual(watchYardage({...s,target}),expected);
 assert.deepEqual(watchYardage({...s,onGreen:true,target:{distance:155}}),{label:'To pin',value:20,units:'ft',playsLike:null});
 assert.equal(watchYardage({...s,units:'metres',middle:332,target:{distance:150}}).value,332);
 assert.equal(watchYardage({...s,source:'Tee estimate'}).label,'Pin from tee');
});

import { watchLocation } from '../public/watch-display.mjs';
test('fresh companion heartbeats cannot turn stale GPS into Live GPS',()=>{
 const now=1_000_000,s={updatedAt:now,location:{kind:'gps',fixAt:now-61_000,accuracy:5}};
 assert.deepEqual(watchLocation(s,now),{label:'Last GPS · 1m ago',tone:'old'});
 assert.equal(watchLocation({...s,updatedAt:now+10000},now+10000).tone,'old');
 assert.equal(watchLocation({...s,location:{...s.location,fixAt:now-5000}},now).label,'Live GPS');
 assert.equal(watchLocation({...s,location:{...s.location,fixAt:now,accuracy:40}},now).label,'Approximate GPS');
 assert.equal(watchLocation({...s,location:{kind:'gps'}},now).label,'Location unconfirmed');
 for(const [kind,label] of [['tee','From tee · no GPS'],['manual','Manual position'],['simulated','Demo position'],['updating','Finding location…']])assert.equal(watchLocation({location:{kind}},now).label,label);
 assert.equal(watchLocation({},now).label,'Location unconfirmed');
});
test('companion waits for the phone report acknowledgement, including a rejection',async()=>{
 const link=companionLink();let ack;
 link.listen(()=>new Promise(resolve=>ack=resolve));const pending=link.command({type:'report',kind:'waiting'});
 let settled=false;pending.then(()=>settled=true);await Promise.resolve();assert.equal(settled,false);
 ack(false);assert.equal(await pending,false);
 link.listen(async()=>true);assert.equal(await link.command({type:'report',kind:'hand'}),true);
 link.connect(false);assert.equal(link.command({type:'report',kind:'hand'}),false);
});
