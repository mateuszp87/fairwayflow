import test from 'node:test';
import assert from 'node:assert/strict';
import { photoOffset, startCourseMotion } from '../public/course-motion.mjs';
import { compose } from '../site/compose.mjs';

test('course photos move within their overscan, with no movement at the viewport centre',()=>{
 assert.equal(photoOffset(0,800,800),0);
 assert.equal(photoOffset(-10000,800,800),22);
 assert.equal(photoOffset(10000,800,800),-22);
});
test('reduced motion skips animation and scroll frames are coalesced and cleaned up',()=>{
 const listeners={},frames=new Map();let id=0,change;
 const preference={matches:true,addEventListener(_,fn){change=fn;},removeEventListener(){}};
 const win={innerHeight:800,matchMedia:()=>preference,addEventListener:(name,fn)=>listeners[name]=fn,removeEventListener:name=>delete listeners[name],requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id)};
 const doc={querySelectorAll:()=>[],querySelector:()=>null};
 const stop=startCourseMotion({doc,win});
 listeners.scroll();assert.equal(frames.size,0);
 preference.matches=false;change();listeners.scroll();listeners.scroll();assert.equal(frames.size,1);
 const draw=[...frames.values()][0];frames.clear();draw();listeners.scroll();assert.equal(frames.size,1);
 stop();assert.equal(frames.size,0);assert.equal(listeners.scroll,undefined);
});
test('courses offer a demo request before the walkthrough and again at the end',()=>{
 const html=compose('/courses',{contact:true});
 const requests=[...html.matchAll(/href="\/contact">Request a demo/g)];
 assert.equal(requests.length,2);
 assert.ok(requests[0].index<html.indexOf('id="shop"'));
 assert.ok(requests[1].index>html.indexOf('id="shop"'));
});
