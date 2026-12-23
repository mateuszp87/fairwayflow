// Convert a native map camera (including CSS zoom/scale) into walkthrough coordinates.
export function stageCamera({camera, element, width}, stage) {
  const r=element.getBoundingClientRect(), k=r.width/width;
  return {...camera,s:camera.s/k,ox:r.left-stage.left+camera.ox*k,oy:r.top-stage.top+camera.oy*k};
}
export const smooth = t => t*t*(3-2*t);
export function blendCamera(a,b,t) {
  const mix=k=>a[k]+(b[k]-a[k])*t, spin=((((b.a-a.a)%360)+540)%360)-180;
  return {x:mix('x'),y:mix('y'),s:Math.exp(Math.log(a.s)+(Math.log(b.s)-Math.log(a.s))*t),a:a.a+spin*t,ox:mix('ox'),oy:mix('oy')};
}
export function stageBounds(element,stage) {
  const r=element.getBoundingClientRect();
  return {left:r.left-stage.left,top:r.top-stage.top,right:r.right-stage.left,bottom:r.bottom-stage.top};
}
export function blendBounds(a,b,t) {
  return Object.fromEntries(Object.keys(a).map(k=>[k,a[k]+(b[k]-a[k])*t]));
}
