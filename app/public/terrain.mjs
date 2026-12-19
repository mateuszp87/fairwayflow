// A round piece of the real ground you can turn in your hand. Heights come from the survey, the surface is painted from the map and the photo.
// No 3D library: one mesh, one shader, and a little arithmetic to know where things land on the screen.
import { heightAt, tiltAt } from '../shared/ground.mjs';

const RINGS = 84, TURNS = 192, TAU = Math.PI * 2;
const VERT = `#version 300 es
in vec3 p; in vec3 n; in vec2 t; in float w; uniform mat4 m; out vec3 N; out vec2 T; out vec3 P; out float W;
void main(){ N=n; T=t; P=p; W=w; gl_Position=m*vec4(p,1.); }`;
const FRAG = `#version 300 es
precision highp float; in vec3 N; in vec2 T; in vec3 P; in float W; uniform sampler2D art, mask; uniform vec3 sun; uniform float lift, gap, show; out vec4 o;
vec3 ramp(float s){ vec3 a=vec3(.42,.78,.4), b=vec3(.98,.9,.4), c=vec3(.99,.58,.26), d=vec3(.88,.27,.24); return s<.025? mix(a,b,smoothstep(.008,.025,s)) : s<.045? mix(b,c,smoothstep(.025,.045,s)) : mix(c,d,smoothstep(.045,.07,s)); }
void main(){
  if(W>.5){ float d=clamp(-P.z*.16,0.,1.); vec3 c=mix(vec3(.24,.2,.14),vec3(.07,.09,.07),d); c*=.75+.35*max(0.,dot(normalize(N),sun)); o=vec4(c,1.); return; }
  vec3 c=texture(art,T).rgb, n=normalize(N); float g=texture(mask,T).r, s=length(N.xy/N.z)/lift, l=dot(n,sun);
  c*=mix(.62,1.22,clamp(l*1.15-.05,0.,1.));
  vec3 r=ramp(s)*mix(.72,1.14,clamp(l*1.2-.08,0.,1.)); c=mix(c,r,g*.78*show);
  float h=P.z/lift/gap, f=abs(fract(h-.5)-.5)/max(fwidth(h),1e-5); c=mix(c,vec3(1.,1.,.94),g*step(.01,show)*mix(.3,.5,show)*(1.-smoothstep(.5,1.5,f)));
  o=vec4(c,1.);
}`;
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const times = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let v = 0; for (let k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = v; } return o; };

export function terrain(canvas, { grid, centre, radius, lift = 3 }) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false }); if (!gl) return null;
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }, prog = gl.createProgram(); gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog); gl.useProgram(prog);
  const at = k => gl.getUniformLocation(prog, k), base = grid ? heightAt(grid, centre) : 0, rise = p => (grid ? heightAt(grid, p) - base : 0);
  // Map metres run right and down. Here x is right, y is away from you and z is up.
  const lowest = (() => { let z = 0; for (let i = 0; i < 90; i++) z = Math.min(z, rise([centre[0] + Math.cos((i / 90) * TAU) * radius, centre[1] + Math.sin((i / 90) * TAU) * radius])); return z; })(), foot = lowest * lift - radius * 0.13;
  const data = [], put = (x, y, z, n, w) => data.push(x, y, z, ...n, 0.5 + x / radius / 2, 0.5 - y / radius / 2, w), index = [];
  for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= TURNS; j++) { const r = radius * (i / RINGS) ** 0.92, a = (j / TURNS) * TAU, x = Math.cos(a) * r, y = Math.sin(a) * r, p = [centre[0] + x, centre[1] - y], [tx, ty] = grid ? tiltAt(grid, p) : [0, 0]; put(x, y, rise(p) * lift, [-tx * lift, ty * lift, 1], 0); }
  const row = TURNS + 1; for (let i = 0; i < RINGS; i++) for (let j = 0; j < TURNS; j++) { const k = i * row + j; index.push(k, k + row, k + 1, k + 1, k + row, k + row + 1); }
  const skirt = data.length / 9; for (let j = 0; j <= TURNS; j++) { const a = (j / TURNS) * TAU, x = Math.cos(a) * radius, y = Math.sin(a) * radius, z = rise([centre[0] + x, centre[1] - y]) * lift; put(x, y, z, [Math.cos(a), Math.sin(a), 0.2], 1); put(x * 0.985, y * 0.985, foot, [Math.cos(a), Math.sin(a), 0], 1); }
  for (let j = 0; j < TURNS; j++) { const k = skirt + j * 2; index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW);
  [['p', 3, 0], ['n', 3, 12], ['t', 2, 24], ['w', 1, 32]].forEach(([k, n, o]) => { const l = gl.getAttribLocation(prog, k); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 36, o); });
  const skin = (unit, name) => { const t = gl.createTexture(); return src => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); const any = gl.getExtension('EXT_texture_filter_anisotropic'); if (any) gl.texParameterf(gl.TEXTURE_2D, any.TEXTURE_MAX_ANISOTROPY_EXT, 8); gl.uniform1i(at(name), unit); }; };
  gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
  const cam = { yaw: 0, pitch: 0.9, far: radius * 3.3, up: 0, fov: 0.62 }; let matrix, eye, right, up, ahead, W = 1, H = 1;
  const look = () => { const c = Math.cos(cam.pitch), f = [Math.sin(cam.yaw) * c, Math.cos(cam.yaw) * c, -Math.sin(cam.pitch)]; ahead = f; right = norm(cross(f, [0, 0, 1])); up = cross(right, f); const aim = [0, 0, -radius * 0.04]; eye = aim.map((v, i) => v - f[i] * cam.far); const k = 1 / Math.tan(cam.fov / 2), near = 1, far = cam.far + radius * 3, wide = W / H, kx = wide < 1 ? k : k / wide, ky = wide < 1 ? k * wide : k, proj = new Float32Array([kx, 0, 0, 0, 0, ky, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, (-2 * far * near) / (far - near), 0]); proj[9] = -cam.up; matrix = times(proj, new Float32Array([right[0], up[0], -f[0], 0, right[1], up[1], -f[1], 0, right[2], up[2], -f[2], 0, -dot(right, eye), -dot(up, eye), dot(f, eye), 1])); };
  const place = p => [p[0] - centre[0], centre[1] - p[1], rise(p) * lift];
  // Where a spot on the ground is on the screen, and how big a metre looks there.
  const onScreen = (p, high = 0) => { const [x, y, z0] = place(p), z = z0 + high, m = matrix, w = m[3] * x + m[7] * y + m[11] * z + m[15], sx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, sy = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w; return [((sx + 1) / 2) * W, ((1 - sy) / 2) * H, (Math.min(W, H) / 2 / Math.tan(cam.fov / 2)) / w]; };
  const pick = ([px, py]) => { const k = Math.tan(cam.fov / 2) / (Math.min(W, H) / 2), dx = (px - W / 2) * k, dy = (H / 2 - py) * k - cam.up * (H / 2) * k, d = norm(ahead.map((v, i) => v + right[i] * dx + up[i] * dy)); let s = (eye[2] - 6 * lift) / -d[2] - 4; for (let i = 0; i < 400; i++, s += 0.3) { const x = eye[0] + d[0] * s, y = eye[1] + d[1] * s, z = eye[2] + d[2] * s, p = [centre[0] + x, centre[1] - y]; if (z <= rise(p) * lift) return Math.hypot(x, y) < radius ? p : null; } return null; };
  return { cam, onScreen, pick, art: skin(0, 'art'), mask: skin(1, 'mask'), size: (w, h, d) => { W = w; H = h; canvas.width = w * d; canvas.height = h * d; gl.viewport(0, 0, canvas.width, canvas.height); }, look,
    draw(show = 1) { look(); gl.useProgram(prog); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(at('m'), false, matrix); const a = cam.yaw - 0.9; gl.uniform3fv(at('sun'), norm([Math.sin(a) * 0.75, Math.cos(a) * 0.75, 0.72])); gl.uniform1f(at('lift'), lift); gl.uniform1f(at('gap'), 0.0762); gl.uniform1f(at('show'), show); gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_INT, 0); },
    end() { gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
}
