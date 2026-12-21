import test from 'node:test';
import assert from 'node:assert/strict';
import {stageCamera,blendCamera} from '../public/walk-camera.mjs';

const project=(c,[x,y])=>{const a=c.a*Math.PI/180,dx=(x-c.x)/c.s,dy=(y-c.y)/c.s;return [c.ox+dx*Math.cos(a)-dy*Math.sin(a),c.oy+dx*Math.sin(a)+dy*Math.cos(a)];};

test('walkthrough camera keeps landmarks registered through CSS zoom and phone scaling',()=>{
  const camera={x:400,y:800,s:1.7,a:48,ox:150,oy:320},stage={left:40,top:180};
  for(const scale of [.38,.85,1,1.5]){
    const element={getBoundingClientRect:()=>({left:250,top:200,width:316*scale})};
    const global=stageCamera({camera,element,width:316},stage);
    for(const point of [[360,1000],[700,700]]){
      const native=project(camera,point),actual=project(global,point),expected=[210+native[0]*scale,20+native[1]*scale];
      assert.ok(Math.hypot(actual[0]-expected[0],actual[1]-expected[1])<1e-9);
    }
  }
});

test('camera zoom is continuous and takes the short rotation across north',()=>{
  const a={x:1,y:2,s:2,a:358,ox:30,oy:40},b={x:100,y:200,s:8,a:2,ox:300,oy:400};
  const mid=blendCamera(a,b,.5);
  assert.equal(mid.a,360);assert.ok(Math.abs(mid.s-4)<1e-12);
  for(const t of [0,1]){
    const pose=blendCamera(a,b,t),native=project(t?b:a,[170,290]),actual=project(pose,[170,290]);
    assert.ok(Math.hypot(actual[0]-native[0],actual[1]-native[1])<1e-9);
  }
});
