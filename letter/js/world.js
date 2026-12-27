// 画面。眼睛固定在桌前，只转头和变焦；房间是 Blender 渲的全景，纸、信封、水、绳子是真 3D，用同一只眼睛画上去。
// 坐标是米：x 右，y 远离人，z 上，桌面 z=0。draw(s) 只看传进来的状态 s，导出动图用的是同一份代码。
import { program, texture, update, full, grid, mesh, swarm, image } from './gl.js'
import { DEV, random, clamp, smooth, surface } from './water.js'
import { EW, EH, FLAP, SKINS, sew } from './letter.js'
import { WAIT, EMPTY } from './hang.js'

export { EW, EH, FLAP }
const RAD = Math.PI / 180
export const EYE = [0, -.32, .42], LETTER = [0, .10, 0]
export const TRAY = { x: .250, y: -.061, yaw: -44 * RAD, a: .1076, b: .1426, r: .0296, floor: .0018, level: .0145, rim: .0318 }
export const ASPECT = TRAY.b / TRAY.a
export const LINE = { y: .30, z: .56 }
const FLOOR = [.104, .139, .026], FLARE = .0105, DEEP = .030, TH = .0013      // 盘底半宽半高圆角、壁外扩、盘深；信封厚
const BOX = [-.45, -.35, 1, .8]                                                // light 图覆盖的桌面
// 挂件自己的坐标：原点在晾绳上，y 向上，z 朝照片正面。从上到下：麻绳环 → 夹子顶 → 弹簧轴 → 照片上边 → 夹口。夹口咬住白边 6 毫米（白边 8.8）
export const CLIP = { knot: -.0082, pin: -.0338, paper: -.0518, tip: -.0578, half: .0046 }

// ---------- 向量和小矩阵（按列存） ----------
const { sin, cos, tan, abs, hypot, PI } = Math
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const rx = a => [1, 0, 0, 0, cos(a), sin(a), 0, -sin(a), cos(a)], ry = a => [cos(a), 0, -sin(a), 0, 1, 0, sin(a), 0, cos(a)], rz = a => [cos(a), sin(a), 0, -sin(a), cos(a), 0, 0, 0, 1]
const mul = (a, b) => { const o = Array(9); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2]; return o }
const app = (m, v) => [0, 1, 2].map(r => m[r] * v[0] + m[3 + r] * v[1] + m[6 + r] * v[2])
const inv = (m, v) => [0, 1, 2].map(c => m[c * 3] * v[0] + m[c * 3 + 1] * v[1] + m[c * 3 + 2] * v[2])
// 物体朝向 R = Rz(yaw)·Rx(pitch)·Rz(roll)·Ry(turn)。画、点按、影子、反光都用这一个。
export const orient = o => mul(rz(o.yaw || 0), mul(rx(o.pitch || 0), mul(rz(o.roll || 0), ry(o.turn || 0))))

// ---------- 镜头 ----------
// 手机轻轻歪一下，头也跟着偏一点；手里拿的东西不动，前后就分开了
function view(s) {
  const y = s.cam.yaw + (s.tilt?.[0] || 0) * .05, p = s.cam.pitch + (s.tilt?.[1] || 0) * .05, t = tan(s.cam.fov / 2)
  return { f: [sin(y) * cos(p), cos(y) * cos(p), sin(p)], r: [cos(y), -sin(y), 0], u: [-sin(y) * sin(p), -cos(y) * sin(p), cos(p)], t }
}
export function project(s, p) { const v = view(s), d = sub(p, EYE), z = dot(d, v.f); return [dot(d, v.r) / z / v.t / 2, dot(d, v.u) / z / v.t / 2, z > 0 ? hypot(...d) : -hypot(...d)] }
export function ray(s, u, w) { const v = view(s), d = add(add(v.f, v.r, u * 2 * v.t), v.u, w * 2 * v.t), l = hypot(...d); return { o: EYE, d: d.map(x => x / l) } }
export function onSheet(s, u, w, o, W, H) {
  const { d } = ray(s, u, w), R = orient(o), n = [R[6], R[7], R[8]], k = dot(d, n), c = [o.x, o.y, o.z], t = dot(sub(c, EYE), n) / k
  if (abs(k) < 1e-4 || t <= 0) return null
  const p = inv(R, sub(add(EYE, d, t), c)), m = o.scale ?? 1, back = k > 0                 // 看到的是背面时左右对调，手写才不会反
  return [(back ? -p[0] : p[0]) / m / W + .5, ((o.hung ? 0 : H / 2) - p[1] / m) / W]
}
export function onWater(s, u, w) {
  const { d } = ray(s, u, w); if (d[2] > -1e-3) return null
  const p = inv(rz(TRAY.yaw), sub(add(EYE, d, (TRAY.level - EYE[2]) / d[2]), [TRAY.x, TRAY.y, 0])); return [p[0] / TRAY.a / 2 + .5, p[1] / TRAY.b / 2 + .5]
}
export function facing(cam, dist, { dx = 0, dy = 0 } = {}) {
  const v = view({ cam }), w = 2 * dist * v.t, p = add(add(add(EYE, v.f, dist), v.r, dx * w), v.u, dy * w); return { x: p[0], y: p[1], z: p[2], yaw: -cam.yaw, pitch: PI / 2 + cam.pitch }
}
// 挂件（麻绳环、夹子、照片）是一个整体，绕晾绳上的挂点摆，绕自己的竖轴转。h：x、sag 绳子坠下多少、pitch roll turn（0 是正着垂下来）、grip 1 咬合 0 张开
export const idle = () => ({ x: 0, sag: EMPTY, grip: 1, pitch: 0, roll: 0, turn: WAIT })
const hook = h => [h.x || 0, LINE.y, LINE.z + .055 * (h.x || 0) ** 2 - (h.sag || 0)], poise = h => ({ yaw: 0, pitch: PI / 2 + (h.pitch || 0), roll: h.roll || 0, turn: h.turn || 0 })
export function pinned(h) { const o = poise(h), p = add(hook(h), app(orient(o), [0, CLIP.paper, 0])); return { ...o, hung: 1, x: p[0], y: p[1], z: p[2] } }
// 盘子坐标换成房间坐标
export const fromTray = (x, y, z = TRAY.level) => { const p = app(rz(TRAY.yaw), [x, y, 0]); return [p[0] + TRAY.x, p[1] + TRAY.y, z] }

// ---------- 着色器 ----------
const EYES = `const vec3 EYE = vec3(${EYE.map(x => x.toFixed(4))});\n`
const BASE = /* glsl */`
uniform vec2 uRes; uniform vec4 uLook;            // 时间、底部压暗、颗粒、曝光
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
uniform sampler2D uFog; float cloud(vec2 p){ return textureLod(uFog, p / 16., 0.).r; }   // 事先算好的一团团噪声，比现算省得多
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec3 lin(vec3 c){ return pow(max(c, 0.), vec3(2.2)); }
// 同一卷胶片：暗角、曲线、极细的颗粒
vec3 finish(vec3 x){
  vec2 q = gl_FragCoord.xy / uRes; float r = length((q - vec2(.5, .53)) * vec2(1.02, .96));
  x *= uLook.w * (1. - .46 * smoothstep(.20, .86, r)); float low = uLook.y * (1. - smoothstep(.10, .44, q.y)); x *= (1. - .40 * low) / (1. + 3.2 * low * dot(x, vec3(.3, .55, .15)));   // 底部给字留底：亮光斑压得多，木头压得少，不会黑成一片
  x = max(mix(vec3(dot(x, vec3(.27, .60, .13))), x, .93), 0.);
  vec3 c = pow(clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.), vec3(1. / 2.2));
  if (uLook.z > 0.) c += (hash(gl_FragCoord.xy + fract(uLook.x * 3.17) * 211.) + hash(gl_FragCoord.yx * 1.31 + fract(uLook.x * 5.71) * 97.) - 1.) * uLook.z * (1.1 - c);
  return c;
}`
const CAM = `uniform vec3 uF, uX, uU; uniform vec2 uT;\n` + EYES + `vec4 seen(vec3 p){ vec3 d = p - EYE; float w = dot(d, uF); return vec4(dot(d, uX) / uT.x, dot(d, uU) / uT.y, w - .08, w); }   // 深度只有挂件那一组用
\n`
const PANO = (pitch, a, b) => { const f = x => x.toFixed(6), c = f(cos(pitch)), s = `(${f(sin(pitch))})`; return `
vec2 pano(vec3 d){ float F = d.y * ${c} + d.z * ${s}, U = -d.y * ${s} + d.z * ${c}; return vec2((atan(d.x, F) - (${f(a[0])})) / ${f(a[1] - a[0])}, (asin(U / length(d)) - (${f(b[0])})) / ${f(b[1] - b[0])}); }
vec3 unpano(vec2 q){ float a = mix(${f(a[0])}, ${f(a[1])}, q.x), b = mix(${f(b[0])}, ${f(b[1])}, q.y); vec3 l = vec3(sin(a) * cos(b), cos(a) * cos(b), sin(b)); return vec3(l.x, l.y * ${c} - l.z * ${s}, l.y * ${s} + l.z * ${c}); }\n` }
// 房间的光：漫反射用球谐，反光用三档粗糙度的环境图，桌面附近再乘上当地的明暗
const LIT = /* glsl */`
uniform vec3 uSh[9], uLightInv, uMid; uniform vec4 uKeyAt; uniform sampler2D uEnvA, uEnvB, uEnvC, uLight;
vec3 shade(vec3 n){ return max(uSh[0] + uSh[1]*n.y + uSh[2]*n.z + uSh[3]*n.x + uSh[4]*(n.x*n.y) + uSh[5]*(n.y*n.z) + uSh[6]*(3.*n.z*n.z - 1.) + uSh[7]*(n.x*n.z) + uSh[8]*(n.x*n.x - n.y*n.y), 0.01); }
// 主灯的远近：同一张纸，靠灯的一边亮，远的一边暗
float fall(vec3 p){ vec3 a = uKeyAt.xyz - uMid, b = uKeyAt.xyz - p; return mix(1., pow(dot(a, a) / dot(b, b), 1.5), uKeyAt.w); }
vec3 spot(vec3 p){ float k = 1. - smoothstep(.03, .16, p.z), f = fall(p); if (k <= 0.) return vec3(f);
  return mix(vec3(f), clamp(lin(textureLod(uLight, (p.xy - vec2(${BOX[0].toFixed(2)}, ${BOX[1].toFixed(2)})) / vec2(${BOX[2].toFixed(2)}, ${BOX[3].toFixed(2)}), 0.).rgb) * uLightInv, .15, 2.2), k); }
vec2 sky(vec3 d){ return vec2(atan(d.x, d.y) * .15915494 + .5, asin(clamp(d.z, -1., 1.)) * .31830989 + .5); }
vec3 glow(sampler2D s, vec3 d){ return lin(textureLod(s, sky(d), 0.).rgb) * 16.; }
// 人身后那半边屋子没渲，用前面这半边的镜像补上：正对着看时相纸上也映得出窗和灯串；减掉一点底，照片暗部才不发灰
vec3 around(sampler2D s, vec3 d){ return mix(glow(s, d), max(glow(s, vec3(d.x, abs(d.y), d.z)) - .26, 0.) * 1.9, smoothstep(.0, .45, -d.y)); }
float schlick(float f, float c){ return f + (1. - f) * pow(1. - clamp(c, 0., 1.), 5.); }`
const PRINTED = /* glsl */`
uniform sampler2D uPhoto, uDev; uniform vec4 uSheet; uniform float uDone;
vec3 soft(vec2 im, float lod){
  vec3 crisp = texture(uPhoto, im).rgb; if (lod < .02) return crisp;
  vec2 r = exp2(lod) / vec2(textureSize(uPhoto, 0)) * .8; vec3 c = textureLod(uPhoto, im, lod).rgb * .28;
  for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + .4; c += textureLod(uPhoto, clamp(im + vec2(cos(a), sin(a)) * r, .002, .998), lod).rgb * .12; }
  return mix(crisp, c, smoothstep(0., .9, lod));
}
// 颜色像水彩一样先晕开，暗部最后才沉下去。uv 是整张相纸，y 向上，返回反射率。
vec3 printed(vec2 uv){
  vec2 s = uSheet.xy, p = uv * s; float m = uSheet.z; vec2 im = (p - m) / (s - 2. * m), k = p * 3.846;
  float P = mix(texture(uDev, uv).r, 1., uDone), nz = .5; vec3 c, w; float wash = 1., sharp = 1.;
  if (P < .999) { nz = cloud(k * 5.5 + 3.) * .62 + cloud(k * 17.) * .38; wash = smoothstep(nz * .46 - .02, nz * .46 + .26, P) * smoothstep(.0, .05, P); sharp = smoothstep(.34, .97, P); }
  c = soft(im + (nz - .5) * .05 * (1. - sharp), 6.3 * pow(1. - sharp, 1.2)); float l = dot(c, vec3(.3, .56, .14));
  w = mix(vec3(l), c, 1.42 - .38 * sharp); w = clamp(mix(1. - (1. - w) * .50, w, smoothstep(.30, 1., sharp)), 0., 1.);
  vec3 paper = vec3(.885, .865, .825);
  float d = max(max(m - p.x, p.x - s.x + m), max(m - p.y, p.y - s.y + m)), px = fwidth(d) * .7 + .00004, in_ = 1. - smoothstep(-px, px, d);
  vec3 o = mix(paper, lin(w) * paper * 1.03 + .004, wash * in_);
  return o * (1. - .10 * 4. * wash * (1. - wash) * in_);
}`

const FLAT = `layout(location=0) in vec2 a; out vec2 vUv; void main(){ vUv = a*.5+.5; gl_Position = vec4(a, 0, 1); }`
const ROOM_FS = BASE + /* glsl */`in vec2 vUv; out vec4 o; uniform sampler2D uRoom, uInfo; uniform vec4 uLens; uniform float uAlpha, uOver; // 孔径 1/对焦 每弧度像素 亮度上限
void main(){ vec3 c; float R = 0.;
  if (uLens.x > 0.) R = abs(texture(uInfo, vUv).g * 4. - uLens.y) * uLens.x * .5 * uLens.z;
  c = lin(texture(uRoom, vUv).rgb);                                // 放在判断外面取：不然清楚和虚化的交界上会冒一排亮点
  if (R > .8) { vec3 b = c; vec2 k = R / vec2(textureSize(uRoom, 0)); float lod = max(0., log2(R * .95)), w = 0.; c = vec3(0.);
    for (int i = 0; i < 13; i++) { float f = (float(i) + .5) / 13., a = float(i) * 2.39996; vec3 q = textureLod(uRoom, vUv + vec2(cos(a), sin(a)) * sqrt(f) * k, lod).rgb; q *= q; float g = 1. + 3. * max(q.r, max(q.g, q.b)); c += q * g; w += g; }
    c = mix(b, pow(c / w, vec3(1.1)), smoothstep(.8, 2.2, R)); }                                   // 循环里用平方代替 2.2 次方，省时间，最后补回来
  o = vec4(finish(c * uLens.w), 1.) * uAlpha * (uOver > .5 ? smoothstep(.62, .30, texture(uInfo, vUv).r) : 1.); }`   // uOver：只画窗框和墙，盖住飞到窗外的东西

// 上边被夹住，越往下落后得越多，两边的角也往后掠一点
const WRING = `uniform float uTwist; vec3 wring(vec3 q, float a){ return vec3(q.x*cos(a) + q.z*sin(a), q.y, q.z*cos(a) - q.x*sin(a)); }
float lagAt(vec2 p, float h){ float v = clamp(-p.y / h, 0., 1.); return uTwist * v * (.45 + .55*v); }\n`
const SHEET_VS = `layout(location=0) in vec2 a; uniform vec2 uSize, uPivot; uniform mat3 uR; uniform vec3 uPos; uniform vec4 uBend; uniform float uPuff; uniform vec4 uLip; out vec2 vUv; out vec3 vPos, vN, vTan;   // uLip：袋口还没粘住，抹到哪、翘多高、多宽一条、从哪边抹起
` + CAM + WRING + `vec3 shape(vec2 p){ vec2 d = vec2(cos(uBend.y), sin(uBend.y)); float s = dot(p, d), k = uBend.x; vec3 q = vec3(p, 0.);
  if (abs(k) > .01) { q.xy += d * (sin(k*s)/k - s); q.z += (1. - cos(k*s))/k; }
  q.z += uBend.z * sin(s * 34. + uBend.w) * (.35 + abs(s) * 3.8);
  if (uPuff != 0.) { vec2 h = (p + uPivot) / uSize * 2.; h *= h; q.z += uPuff * (1. - h.x*h.x) * (1. - h.y*h.y); }
  if (uLip.y != 0.) { float v = clamp((p.y - uSize.y * .5 + uLip.z) / uLip.z, 0., 1.), e = p.x / uSize.x * 2.; q.z += uLip.y * v * v * smoothstep(-.010, .030, (p.x - uLip.x) * uLip.w) * (1. - e*e*e*e); }
  if (uTwist != 0.) { q.z -= uTwist * 2.6 * p.x * abs(p.x); q = wring(q, lagAt(p, uSize.y)); } return q; }
void main(){ vUv = a; vec2 p = (a - .5) * uSize - uPivot; vec3 q = shape(p); float e = .0012; vec3 x = shape(p + vec2(e, 0.)) - q, y = shape(p + vec2(0., e)) - q;
  vN = uR * normalize(cross(x, y)); vTan = uR * normalize(x); vPos = uPos + uR * q; gl_Position = seen(vPos); }`
// 纸的厚度：沿四边立起的一圈窄边
const RIM_VS = `layout(location=0) in vec4 a; uniform vec2 uSize, uPivot, uThick, uInset; uniform mat3 uR; uniform vec3 uPos; uniform vec4 uBend; out vec3 vPos, vN; out float vS; out vec2 vA;
` + CAM + WRING + `void main(){ vec2 p = (clamp(a.xy, a.w < 2. ? vec2(uInset.x, 0.) : vec2(0., uInset.y), a.w < 2. ? vec2(1. - uInset.x, 1.) : vec2(1., 1. - uInset.y)) - .5) * uSize - uPivot, d = vec2(cos(uBend.y), sin(uBend.y)); float s = dot(p, d), k = uBend.x; vec3 q = vec3(p, 0.), n = vec3(0,0,1);
  if (abs(k) > .01) { q.xy += d * (sin(k*s)/k - s); q.z += (1. - cos(k*s))/k; n = vec3(-d * sin(k*s), cos(k*s)); }
  q.z += uBend.z * sin(s * 34. + uBend.w) * (.35 + abs(s) * 3.8); vS = a.z; vA = a.xy;
  vec3 m = vec3(a.w < 2. ? vec2(0., a.w * 2. - 1.) : vec2(a.w * 2. - 5., 0.), 0.);
  if (uTwist != 0.) { q.z -= uTwist * 2.6 * p.x * abs(p.x); float g = lagAt(p, uSize.y); q = wring(q, g); n = wring(n, g); m = wring(m, g); }
  vN = uR * m; vPos = uPos + uR * (q + n * mix(uThick.x, uThick.y, a.z)); gl_Position = seen(vPos); }`
const RIM_FS = BASE + LIT + `in vec3 vPos, vN; in float vS; in vec2 vA; out vec4 o; uniform vec4 uCol, uCut;
` + EYES + `void main(){ vec3 n = normalize(vN); if (uCut.w > .5) { if (vA.y < .999) discard; n = -n; }      // 封盖翻开时，折边里侧露出来的那一条
  if (dot(n, EYE - vPos) < 0. || uCut.y > .5 && vA.x < uCut.x && vA.y > .915) discard; o = vec4(finish(uCol.rgb * shade(n) * spot(vPos) * mix(.62, 1.08, vS)), 1.) * uCol.a; }`

const SURF = `in vec2 vUv; in vec3 vPos, vN, vTan; out vec4 o; uniform sampler2D uPaper; uniform vec2 uGrain; uniform float uAlpha;\n` + EYES
const PHOTO_FS = BASE + LIT + PRINTED + SURF + /* glsl */`
const float CLIP_HALF = ${CLIP.half}, CLIP_BITE = ${(CLIP.paper - CLIP.tip).toFixed(4)};
uniform sampler2D uNote; uniform float uWet, uHung, uShine; uniform vec4 uClip;   // 夹口：咬合、影子往哪边落（米）、灯在正面还是背面
float jaw(vec2 q){ return box(q - vec2(uSheet.x * .5, uSheet.y + .010), vec2(CLIP_HALF, .010 + CLIP_BITE), .0008); }
float bite(vec2 p, float side){ if (uClip.x <= 0. || abs(p.x - uSheet.x * .5) > .03 || p.y < uSheet.y - .035) return 1.;
  float d = max(jaw(p), 0.), c = 1. - smoothstep(-.0009, .0012 + length(uClip.yz) * .45, jaw(p - uClip.yz)); return (1. - .55 * uClip.x * exp(-d / .0013)) * (1. - .42 * uClip.x * c * smoothstep(.0, .22, uClip.w * side)); }
uniform vec4 uBead[7];   // 往下滑的几颗水珠：位置（米）、大小、拖尾长
void main(){
  vec3 V = normalize(EYE - vPos), N = normalize(vN), T = normalize(vTan), B = cross(N, T); bool face = dot(N, V) > 0.;
  vec4 pm = texture(uPaper, vUv * uGrain); vec2 nm = pm.rg * 2. - 1.; vec3 al, c; vec2 p = vUv * uSheet.xy;
  if (face) {
    al = printed(vUv); float ink = 1. - dot(al, vec3(.333)), drop = 0.; vec2 bump = vec2(0.);
    // 相纸表面很平，只有一点点绒感和手拿过的起伏
    vec2 w = nm * .045 * (1. - uWet) + (vec2(cloud(p * 38.), cloud(p * 38. + 9.)) - .5) * .022;
    // 刚出水：整面一层水膜，竖着往下淌，下边积得厚一点
    if (uWet > .01) { vec2 q = p * vec2(46., 13.) + vec2(0., uLook.x * .35); w += (vec2(cloud(q), cloud(q + 5.3)) - .5) * vec2(.16, .07) * uWet; w.y -= .45 * uWet * exp(-p.y / .0022);
      for (int i = 0; i < 7; i++) { vec2 d = p - uBead[i].xy; float R = uBead[i].z; if (R < .0002) continue; d.y = d.y > 0. ? d.y / (1. + uBead[i].w) : d.y; d /= R; float k = max(0., 1. - dot(d, d)); bump += d * k * .85; drop += k * k; } }
    vec3 n = normalize(N + T * w.x + B * w.y), r = reflect(-V, n);
    float F = schlick(.050, dot(n, V)); vec3 sheen = mix(around(uEnvB, r), around(uEnvA, r), .72 + .28 * uWet) * (1. - .35 * uWet);
    if (drop > 0.) sheen = max(sheen, around(uEnvA, reflect(-V, normalize(n + T * bump.x + B * bump.y))) * .8);                    // 水珠只会更亮，不会变成黑点
    sheen = mix(sheen, mix(vec3(dot(sheen, vec3(.33))) * vec3(1.05, 1., .93), sheen, .30), uHung);                                      // 转的时候会扫到台灯，不要闪一道橙
    c = al * bite(p, 1.) * shade(n) * spot(vPos) * (1. - .08 * uWet) * (1. + .10 * drop) + min(sheen, 9. - 7.2 * uWet) * F * (.95 + .35 * ink) * (1. + .8 * min(drop, 1.));
    float az = abs(atan(r.x, -r.y) + .22 * r.z) - .86; c += uShine * exp(-az * az / .034) * vec3(.125, .122, .115) * (1. + .3 * uWet);      // 转过去时，侧面窗子的光从纸面上柔柔地扫过
  } else {
    vec4 k = texture(uNote, vec2(1. - vUv.x, vUv.y)); vec4 pc = texture(uPaper, vUv * uGrain * .31 + .4); nm = nm * .42 + (pc.rg * 2. - 1.) * .40; vec3 n = normalize(-N - T * nm.x - B * nm.y);
    al = mix(vec3(.80, .775, .72) * (.82 + .20 * pm.b + .16 * pc.b), lin(k.rgb / max(k.a, .004)), k.a * .94);
    c = al * bite(p, -1.) * shade(n) * spot(vPos) + glow(uEnvC, reflect(-V, n)) * schlick(.035, dot(n, V)) * .45;
  }
  vec2 e = min(p, uSheet.xy - p); c *= 1. - .10 * (1. - smoothstep(0., .0006, min(e.x, e.y)));
  o = vec4(finish(c), 1.) * uAlpha;
}`
const LETTER_FS = BASE + LIT + SURF + /* glsl */`
uniform sampler2D uA, uB, uMap, uFoil; uniform vec2 uSize, uPart; uniform vec3 uPrint; uniform vec4 uForm, uInner;  // 用不用折痕图、背面左右对调、里衬的遮蔽、是不是封盖；里面那张照片顶出来多少、多高、半宽高；uPart：贴图里哪一截
uniform vec4 uGold, uCut, uPane;                                  // 金色和压凸的深浅；撕到哪（uv.x）、开没开；半透明的纸：多透、里面那张纸的高度和半宽高
float ripAt(float x){ return 1. - .078 - .016 * (cloud(vec2(x * 21., 3.)) - .5) - .010 * (cloud(vec2(x * 74., 9.)) - .5) - .0055 * (cloud(vec2(x * 290., 5.)) - .5); }
void main(){
  vec3 V = normalize(EYE - vPos), N = normalize(vN), T = normalize(vTan), B = cross(N, T); bool face = dot(N, V) > 0.; float sg = face ? 1. : -1.;
  vec4 m = vec4(.5, .5, 1., 1.); if (uForm.x > .5) { m = texture(uMap, vUv); if (m.a < .004) discard; m.rgb /= m.a; }
  vec2 at = face ? vec2(vUv.x, vUv.y * uPart.x + uPart.y) : vec2(mix(vUv.x, 1. - vUv.x, uForm.y), vUv.y);
  float rip = 9.; if (uCut.y > .5) { float k = smoothstep(uCut.x + .012, uCut.x - .012, vUv.x); rip = vUv.x > uCut.x + .012 ? 9. : ripAt(vUv.x) + (1. - k) * .2 - vUv.y; if (rip < 0.) discard; }
  vec4 t = face ? texture(uA, at) : texture(uB, at); if (t.a < .004) discard; vec3 al = lin(t.rgb / t.a);
  vec4 pm = texture(uPaper, vUv * uGrain), pc = texture(uPaper, vUv * uGrain * .31 + .4); vec2 f = m.rg * 2. - 1., g = (pm.rg * 2. - 1.) * .58 + (pc.rg * 2. - 1.) * .30; if (!face) f *= -.55;
  // 烫金和压凸：高低算进法线。贴了东西、写了字的地方颜色不再是印的金色，就不反光
  float foil = 0.; vec2 fg = vec2(0.); if (uGold.a > 0. && (face || uForm.y > .5)) { vec2 e = 1.6 / vec2(textureSize(uFoil, 0)); fg = vec2(texture(uFoil, at + vec2(e.x, 0.), .6).g - texture(uFoil, at - vec2(e.x, 0.), .6).g, texture(uFoil, at + vec2(0., e.y), .6).g - texture(uFoil, at - vec2(0., e.y), .6).g);
    if (!face) fg.x = -fg.x; f -= fg * uGold.a; foil = texture(uFoil, at, -.4).r; if (!face) foil *= 1. - smoothstep(.10, .26, distance(t.rgb / t.a, uPrint)); }
  if (uPane.x > 0.) { vec2 pq = abs((vUv - .5) * uSize - vec2(0., uPane.y)) - uPane.zw; al *= mix(.86, 1.07, (1. - smoothstep(-.0014, .0014, max(pq.x, pq.y))) * (uPane.x - 1.)); }
  if (rip < .03) al = mix(al, vec3(.93, .91, .86), smoothstep(.013 + .010 * cloud(vec2(vUv.x * 520., vUv.y * 90.)), .004, rip));   // 撕口露出白色的纤维
  // 棉纸：纤维、深浅不匀、折痕
  al *= (.80 + .26 * pm.b + .14 * pc.b) * (.95 + .10 * cloud(vUv * vec2(9., 7.)));
  vec2 q = (vUv - .5) * uSize, side = uSize * .5 - abs(q); vec3 lift = vec3(1.);
  float ao = m.b; if (uForm.z > 0.) { float a = textureLod(uMap, vUv, 5.5).a, b = textureLod(uMap, vUv + vec2(-.012, .02), 4.2).a; ao *= (1. - .52 * a * uForm.z) * (1. - .42 * b * uForm.z); }
  // 四边是折过来的，边上微微圆下去；封盖的折边磨得发亮；里面有照片时顶出一个方方的鼓
  if (uForm.w < .5) f += sign(q) * exp(-side / .0011) * .75; else { float t = side.y + (q.y < 0. ? 1. : 0.); f.y += .8 * exp(-t / .0012); lift += .35 * exp(-t / .0009); }
  if (uInner.x > 0.) { vec2 k = q - vec2(0., uInner.y), a = abs(k) - uInner.zw; float d = max(a.x, a.y); f += (a.x > a.y ? vec2(sign(k.x), 0.) : vec2(0., sign(k.y))) * .13 * uInner.x * exp(-d * d / .000016); }
  vec3 n = normalize(N * sg + T * (f.x * 1.15 + g.x) + B * (f.y * 1.15 + g.y)), r = reflect(-V, n);
  vec3 c = al * shade(n) * spot(vPos) * mix(.30, 1., ao) * lift; c += (around(uEnvC, r) * .55 + glow(uEnvB, r) * .20) * schlick(.032, dot(n, V)) * ao * .60;
  if (foil > .004) { vec2 cr = (vec2(cloud(vUv * vec2(74., 58.)), cloud(vUv * vec2(61., 77.) + 7.)) - .5) * .16 + (pm.rg * 2. - 1.) * .16; vec3 m2 = normalize(N * sg + T * (cr.x - fg.x * 1.6) + B * (cr.y - fg.y * 1.6)), R2 = reflect(-V, m2);
    vec3 g = around(uEnvA, R2) * .62 + around(uEnvB, R2) * .55; g = mix(vec3(dot(g, vec3(.33))), g, .45); c = mix(c, (g * uGold.rgb * 1.25 + uGold.rgb * shade(m2) * spot(vPos) * .34) * mix(.4, 1., ao), foil); }
  o = vec4(finish(c), 1.) * t.a * m.a * uAlpha;
}`

// ---------- 影子：把四个角沿主灯投到接影子的平面上；另有一圈贴着平面的接触阴影 ----------
const SHADOW_VS = `layout(location=0) in vec2 a; uniform vec4 uBox; uniform mat3 uR; uniform vec3 uPos; out vec2 vQ;\n` + CAM + `void main(){ vQ = mix(uBox.xy, uBox.zw, a*.5+.5); gl_Position = seen(uPos + uR * vec3(vQ, 0.)); }`
const SHADOW_FS = `in vec2 vQ; out vec4 o; uniform vec2 uA[4], uB[4]; uniform vec4 uSoft, uNear, uDark, uMask;  // 每个角的虚边；每个角的高度；主影 接触影 圆角；只画在这块里
float poly(vec2 p, vec2 v[4]){ float d = dot(p - v[0], p - v[0]), s = 1.; for (int i = 0, j = 3; i < 4; j = i, i++) { vec2 e = v[j] - v[i], w = p - v[i], b = w - e * clamp(dot(w, e) / max(dot(e, e), 1e-9), 0., 1.); d = min(d, dot(b, b));
  bvec3 c = bvec3(p.y >= v[i].y, p.y < v[j].y, e.x * w.y > e.y * w.x); if (all(c) || all(not(c))) s = -s; } return s * sqrt(d); }
float near(vec2 p, vec2 v[4], vec4 w){ float a = 0., b = 0.; for (int i = 0; i < 4; i++) { vec2 d = p - v[i]; float k = 1. / (dot(d, d) + 1e-5); a += w[i] * k; b += k; } return a / b; }
void main(){ float w = near(vQ, uA, uSoft), k = 1. - smoothstep(-w, w, poly(vQ, uA) - uDark.z), h = near(vQ, uB, uNear), g = 1. - smoothstep(-h * .9 - .0008, h * 1.5 + .0052, poly(vQ, uB) - uDark.z); g *= exp(-h * 22.);
  float m = 1.; if (uMask.x > 0.) { vec2 q = abs(vQ) - uMask.xy; m = 1. - smoothstep(-.0004, .0004, max(q.x, q.y)); }
  vec3 f = (1. - uDark.x * k * m * vec3(1., .97, .93)) * (1. - uDark.y * g * m); o = vec4(pow(max(f, .02), vec3(.62)), 1.); }`

// ---------- 水 ----------
const WATER_VS = `layout(location=0) in vec2 a; uniform vec4 uBox; uniform mat3 uR; uniform vec3 uPos; out vec3 vPos;\n` + CAM + `void main(){ vPos = uPos + uR * vec3(mix(uBox.xy, uBox.zw, a*.5+.5), 0.); gl_Position = seen(vPos); }`
const WATER_FS = pano => BASE + LIT + PRINTED + pano + EYES + /* glsl */`
in vec3 vPos; out vec4 o;
uniform sampler2D uRoom, uSurf; uniform mat3 uR; uniform vec3 uPos, uKey; uniform vec4 uPaperAt, uCalm; uniform vec2 uTurn; uniform float uHas, uMaxR, uShare;  // 照片中心 半宽高；流动、没沉到底、倾斜
const vec2 A = vec2(${TRAY.a}, ${TRAY.b}); const float LV = ${TRAY.level}, FL = ${TRAY.floor}, RIM = ${TRAY.rim};
vec4 surf(vec2 p){ vec2 s = vec2(textureSize(uSurf, 0)), q = clamp(p / A * .5 + .5, 0., 1.) * s - .5, f = fract(q), i = floor(q);
  vec2 w0 = (1.-f)*(1.-f)*(1.-f)/6., w1 = (4.-6.*f*f+3.*f*f*f)/6., w2 = (1.+3.*f+3.*f*f-3.*f*f*f)/6., w3 = f*f*f/6., g0 = w0+w1, g1 = w2+w3, a = (i - .5 + w1/g0)/s, b = (i + 1.5 + w3/g1)/s;
  return (texture(uSurf,a)*g0.x + texture(uSurf,vec2(b.x,a.y))*g1.x)*g0.y + (texture(uSurf,vec2(a.x,b.y))*g0.x + texture(uSurf,b)*g1.x)*g1.y; }
// 静下来时水面还有一点点细波
vec2 idle(vec2 p, float t){ vec2 q = p * 150. + 2.2 * vec2(cloud(p * 30. + t * .10), cloud(p * 30. + 9. - t * .13)); float a = q.x*.86 + q.y*.42 + t*1.3, b = -q.x*.50 + q.y*.94 - t*1.55, c = q.x*1.7 - q.y*1.25 + t*2.1;
  return vec2(cos(a)*.86 - cos(b)*.50 + cos(c)*.62, cos(a)*.42 + cos(b)*.94 - cos(c)*.46); }
// 水底游动的光网
float web(vec2 p, float t){ p = p * 62. - 250.; vec2 i = p; float c = 1.; for (int n = 0; n < 3; n++) { float k = t * (1. - 3.5 / float(n + 1)); i = p + vec2(cos(k - i.x) + sin(k + i.y), sin(k - i.y) + cos(k + i.x)); c += 1. / length(vec2(p.x / (sin(i.x + k) / .005), p.y / (cos(i.y + k) / .005))); }
  c = 1.17 - pow(c / 3., 1.4); return min(pow(abs(c), 6.), 1.5); }
vec3 bedAt(vec2 f, float z){ return lin(texture(uRoom, pano(uPos + uR * vec3(f, z - uPos.z) - EYE)).rgb) * uMaxR; }
void main(){
  mat3 M = transpose(uR); vec3 P = M * (vPos - uPos), d = normalize(M * (vPos - EYE)); P.z += uPos.z;
  // 近处的盘沿挡住一截水面
  float open = box(P.xy + d.xy * ((RIM - P.z) / d.z), vec2(${(FLOOR[0] + FLARE).toFixed(4)}, ${(FLOOR[1] + FLARE).toFixed(4)}), ${(FLOOR[2] + FLARE).toFixed(4)}), edge = box(P.xy, A, ${TRAY.r}), px = length(vec2(dFdx(edge), dFdy(edge))) + 1e-6, po = length(vec2(dFdx(open), dFdy(open))) + 1e-6;
  float cover = (1. - smoothstep(-px, px * .5, edge)) * (1. - smoothstep(-po, po, open));
  vec4 w = surf(P.xy); vec2 g = w.yz + idle(P.xy, uLook.x) * (.015 + .020 * uCalm.x) + uCalm.zw; g -= normalize(P.xy / A + 1e-5) * .16 * exp(edge / .0011);
  vec3 n = normalize(vec3(-g, 1.)), t0 = refract(d, vec3(0., 0., 1.), .75), t = refract(d, n, .75); t.xy = mix(t0.xy, t.xy, 2.6); float dep = LV + w.x - FL, h = 0.; vec2 F = P.xy + t.xy * (dep / -t.z);   // 水浅，折射的抖动放大一些才看得出
  for (int i = 0; i < 2; i++) { h = clamp(box(F, vec2(${FLOOR[0]}, ${FLOOR[1]}), ${FLOOR[2]}) / ${FLARE}, 0., 1.) * ${DEEP.toFixed(3)}; F = P.xy + t.xy * (max(dep - h, 0.) / -t.z); }
  // 近边的盘壁在底图里被盘沿挡着，折射到那里时往里收一点，免得取到盘沿的颜色
  vec3 e = M * (EYE - uPos); e.z += uPos.z; float s = (RIM - FL - h) / (e.z - FL - h); vec2 X = mix(F, e.xy, s), O = vec2(${(FLOOR[0] + FLARE).toFixed(4)}, ${(FLOOR[1] + FLARE).toFixed(4)}); const float RO = ${(FLOOR[2] + FLARE).toFixed(4)};
  float over = box(X, O, RO) + .0035; if (over > 0.) F -= normalize(max(abs(X) - O + RO, 0.) + 1e-6) * sign(X) * over / (1. - s);
  vec3 bed = bedAt(F, FL + h), K = normalize(uKey - vec3(F, 0.)); vec2 S = F + K.xy / 1.333 * (dep - h);
  // 水波像透镜，把灯光聚成亮纹
  vec4 ws = texture(uSurf, S / A * .5 + .5); float focus = clamp(1. / max(.30, 1. + .46 * dep * ws.w), .66, 2.0), net = web(S + ws.yz * .05, uLook.x * .55), amt = (.28 + .46 * uCalm.x) * smoothstep(.10, .55, dot(bed, vec3(.33))), sun = 1. - uShare + uShare * focus * (1. - amt * .42 + amt * 1.8 * net); vec3 ab = vec3(15., 4.4, 4.2) / max(-t.z, .3), path = exp(-(dep - h) * ab);
  if (uHas > .5) {
    float up = mix(.0011, dep - .0008, uCalm.y); vec2 q = P.xy + t.xy * ((dep - up) / -t.z) - uPaperAt.xy, k = vec2(q.x*uTurn.x + q.y*uTurn.y, -q.x*uTurn.y + q.y*uTurn.x), H = uPaperAt.zw;
    vec2 sq = F - uPaperAt.xy + K.xy / max(K.z, .2) * up * .8; sq = vec2(sq.x*uTurn.x + sq.y*uTurn.y, -sq.x*uTurn.y + sq.y*uTurn.x); float so = .0012 + up * .55;
    bed *= 1. - .50 * (1. - smoothstep(-so, so * 1.6, box(sq, H, .001)));
    float b = box(k, H, .0006), aa = length(vec2(dFdx(b), dFdy(b))) + 1e-6, on = 1. - smoothstep(-aa, aa * .4, b);
    vec3 pp = printed(clamp(k / H * .5 + .5, 0., 1.)) * shade(vec3(0., 0., 1.)) * spot(vec3(vPos.xy, 0.)) * 1.02; pp *= 1. + .35 * (1. - smoothstep(0., .0007, -b)) * step(k.y, 0.);
    bed = mix(bed, pp, on); path = mix(path, exp(-(dep - up) * ab), on);
  }
  vec3 c = bed * sun * path;
  float fr = schlick(.0205, dot(-d, n)); vec3 r = uR * reflect(d, n); r = vec3(r.x * .719 - r.y * .695, r.x * .695 + r.y * .719, abs(r.z)); r = vec3(r.x, r.y * .966 + r.z * .259, r.z * .966 - r.y * .259);   // 往窗那边转，水面才映得到窗和灯串
  c = c * (1. - fr) + mix(min(glow(uEnvA, r), 14.), glow(uEnvB, r), .40) * fr * 2.1;
  c *= 1. - .22 * exp(-pow((edge + .0002) / .0006, 2.)); c += (min(glow(uEnvB, uR * normalize(vec3(P.xy / A * .7, .8))), 4.) * .16 + .05) * exp(-pow((edge + .0015) / .0008, 2.));
  o = vec4(finish(c), 1.) * cover;
}`

// ---------- 绳子、夹子、小点 ----------
const ROPE_VS = `layout(location=0) in vec2 a; uniform vec4 uRope; out vec3 vPos, vT; out vec2 vS;\n` + CAM + `
float up(float x){ float k = abs(x - uRope.y), q = clamp(k / .55, 0., 1.); return uRope.x + .055*x*x - uRope.z * ((1. - q*q*(3.-2.*q)) * .80 + .20 * exp(-k * 45.)); }
void main(){ float s = a.x * 2. - 1., x = .95 * s * abs(s), e = .002; vec3 p = vec3(x, uRope.w, up(x)); vT = normalize(vec3(2.*e, 0., up(x+e) - up(x-e))); vec3 w = normalize(cross(normalize(p - EYE), vT)); vS = vec2(x, a.y * 2. - 1.); vPos = p + w * vS.y * .0015; gl_Position = seen(vPos); }`
const ROPE_FS = BASE + LIT + `in vec3 vPos, vT; in vec2 vS; out vec4 o;\n` + EYES + `
uniform vec3 uPly;   // 拧得多密、斜多少、转到哪
void main(){ float y = vS.y; vec3 V = normalize(EYE - vPos), w = normalize(cross(-V, vT)); float tw = (vS.x + y * uPly.y) * uPly.x + uPly.z, b = sin(tw), z = sqrt(max(0., 1. - y*y)); vec3 n = normalize(w * (y + .35 * cos(tw)) + V * z + vT * .55 * cos(tw));
  float a = 1. - smoothstep(.80 + .14 * b, 1., abs(y)); vec3 c = vec3(.56, .41, .25) * (.80 + .4 * cloud(vS * vec2(2600., 3.))) * shade(n) * (.42 + .58 * smoothstep(-1., .5, b)); o = vec4(finish(c), 1.) * a; }`
// 小木夹：一片画两次，第二次绕竖轴转半圈
const CLIP_VS = `layout(location=0) in vec4 a; layout(location=1) in vec3 b; layout(location=2) in vec2 t; uniform mat3 uR; uniform vec3 uPos, uOpen; out vec3 vPos, vN; out vec2 vT; out float vM;   // 张开的 cos sin；哪一片
` + CAM + `vec3 hinge(vec3 v){ v = vec3(v.x, v.y * uOpen.x + v.z * uOpen.y, v.z * uOpen.x - v.y * uOpen.y); v.xz *= uOpen.z; return v; }
void main(){ vec3 p = hinge(a.xyz); p.y += ${CLIP.pin}; vPos = uPos + uR * p; vN = uR * hinge(b); vT = t; vM = a.w; gl_Position = seen(vPos); }`
const CLIP_FS = BASE + LIT + `in vec3 vPos, vN; in vec2 vT; in float vM; out vec4 o; uniform sampler2D uMap;\n` + EYES + `
void main(){ vec3 V = normalize(EYE - vPos), n = normalize(vN), r = reflect(-V, n), c;
  if (vM > .01) { vec3 g = glow(uEnvB, r) * .75 + glow(uEnvC, r) * .35; c = (mix(vec3(dot(g, vec3(.33))), g, .45) * vec3(.80, .78, .74) + shade(n) * .10) * vM; }
  else { vec3 al = lin(texture(uMap, vT).rgb); c = al * shade(n) * fall(vPos) + glow(uEnvC, r) * schlick(.04, dot(n, V)) * .5; }
  o = vec4(finish(c), 1.); }`
// 麻绳环：两股从晾绳上绕过去，在下面打个结，一股往下拴在弹簧上。画成一直朝着眼睛的窄条
const CORD_VS = `layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform mat3 uR; uniform vec3 uPos; out vec3 vPos, vT; out vec2 vS;\n` + CAM + `
void main(){ vec3 p = uPos + uR * a.xyz; vT = uR * b.xyz; vec3 w = normalize(cross(normalize(p - EYE), vT)); vS = vec2(b.w, sign(a.w)); vPos = p + w * a.w; gl_Position = seen(vPos); }`
const DOT_VS = pano => `layout(location=0) in vec2 a; layout(location=1) in vec4 i; layout(location=2) in vec4 j; out vec2 vQ, vI; out vec4 vJ; out vec3 vD;\n` + CAM + pano + `
void main(){ float c = cos(j.y), s = sin(j.y); vec2 q = a * i.w * vec2(1., j.w); q = vec2(q.x*c - q.y*s, q.x*s + q.y*c); vec3 p = i.xyz + uX * q.x + uU * q.y; vQ = a; vJ = j; vD = p - EYE; vI = pano(vD); gl_Position = seen(p); }`
const DOT_FS = BASE + LIT + `in vec2 vQ, vI; in vec4 vJ; in vec3 vD; out vec4 o; uniform sampler2D uInfo; uniform vec3 uX, uU, uF, uTint;
void main(){ float r = length(vQ), a, view = texture(uInfo, vI).r; vec3 c = uTint;
  if (vJ.z < .5) a = (1. - smoothstep(.35, 1., r)) * smoothstep(.35, .75, view);                                                          // 雪
  else if (vJ.z < 1.5) { vec2 q = vQ; q.y *= 1.3 + .5 * q.x; a = (1. - smoothstep(.45, 1., length(q))) * smoothstep(.35, .75, view); }     // 花瓣
  else if (vJ.z < 2.5) { vec2 q = vQ; q.x *= 1.1 + .6 * max(0., q.y); r = length(q); if (r > 1.) discard; vec3 n = normalize(uX * q.x + uU * q.y - uF * sqrt(1. - r*r)), d = normalize(vD); a = (1. - smoothstep(.86, 1., r)) * (.20 + .55 * r * r); vec3 g = glow(uEnvC, refract(d, n, .75));
    c = mix(vec3(dot(g, vec3(.33))), g, .35) * (1.15 - .75 * r * r) + min(glow(uEnvA, reflect(d, n)) * schlick(.03, dot(-d, n)) / max(a, .2), 3.); }   // 水滴
  else a = 1. - smoothstep(.0, 1., r);                                                                                                      // 光里的浮尘
  o = vec4(finish(c), 1.) * a * vJ.x; }`
// 把环境图按粗糙度先模糊好，反光才顺，不会一块一块
const BLUR_FS = `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform float uWide;
vec2 sky(vec3 d){ return vec2(atan(d.x, d.y) * .15915494 + .5, asin(clamp(d.z, -1., 1.)) * .31830989 + .5); }
void main(){ float a = (vUv.x - .5) * 6.2831853, b = (vUv.y - .5) * 3.14159265; vec3 n = vec3(sin(a)*cos(b), cos(a)*cos(b), sin(b)), t = normalize(cross(abs(n.z) > .9 ? vec3(1,0,0) : vec3(0,0,1), n)), u = cross(n, t), c = vec3(0.); float w = 0., lod = max(0., log2(float(textureSize(uTex, 0).x) * .16 * uWide * .42));
  for (int i = 0; i < 72; i++) { float f = (float(i) + .5) / 72., r = uWide * sqrt(-log(1. - f * .985)) * .72, q = float(i) * 2.39996; vec3 d = normalize(n + tan(min(r, 1.45)) * (t * cos(q) + u * sin(q))); float k = max(dot(d, n), 0.); c += pow(textureLod(uTex, sky(d), lod).rgb, vec3(2.2)) * k; w += k; }
  o = vec4(pow(c / w, vec3(1. / 2.2)), 1.); }`
const STILL_FS = BASE + PRINTED + `in vec2 vUv; out vec4 o; void main(){ o = vec4(pow(clamp(printed(vUv) * 1.07, 0., 1.), vec3(1. / 2.2)), 1.); }`

// ---------- 素材 ----------
const SHARED = ['pocket', 'flap', 'paper', 'clip'], PER = ['room', 'info', 'env', 'light']
export async function loadArt(src, key, old = {}) {
  const need = [...SHARED, ...PER.map(n => n + '_' + key)].filter(n => !old[n])
  const json = async n => { const r = await fetch(String(src(n)).replace('.json.webp', '.json')); if (!r.ok) throw Error(n + ' 没加载出来'); return r.json() }
  const [scene, shape, ...got] = await Promise.all([old.scene || json('scene.json'), old.shape || json('clip.json'), ...need.map(n => image(src(n)))])
  old.scene = scene; old.shape = shape; need.forEach((n, i) => { old[n] = got[i] }); return old
}
const bytes = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), rgb = h => bytes(h).map(x => (x / 255) ** 2.2)   // 十六进制 → 线性光
const FLATBEND = [0, 0, 0, 0]

const kit = (skin, lid) => `kit_${skin}_${lid === 'face' ? lid : +!!lid}`                       // 有封盖、没封盖、正面
export class World {
  constructor(gl, art) {
    this.gl = gl; this.art = art; this.tex = {}; this.tools = {}; this.jobs = []
    const { pano, max } = art.scene, P = PANO(pano.pitch * RAD, pano.lon.map(x => x * RAD), pano.lat.map(x => x * RAD)), p = (v, f) => program(gl, v, f)
    this.max = max; this.wide = (pano.lon[1] - pano.lon[0]) * RAD
    this.pRoom = p(`layout(location=0) in vec2 a; out vec2 vUv;\n` + CAM + P + `void main(){ vUv = a; gl_Position = seen(EYE + unpano(a)); }`, ROOM_FS)
    this.pPhoto = p(SHEET_VS, PHOTO_FS); this.pLetter = p(SHEET_VS, LETTER_FS); this.pClip = p(CLIP_VS, CLIP_FS); this.pCord = p(CORD_VS, ROPE_FS); this.pRim = p(RIM_VS, RIM_FS)
    this.pShadow = p(SHADOW_VS, SHADOW_FS); this.pWater = p(WATER_VS, WATER_FS(P)); this.pRope = p(ROPE_VS, ROPE_FS); this.pDot = p(DOT_VS(P), DOT_FS); this.pBlur = p(FLAT, BLUR_FS); this.pStill = p(FLAT, STILL_FS)
    this.tri = full(gl); this.dome = grid(gl, 42, 60); this.cloth = grid(gl, 30, 30); this.strip = grid(gl, 160, 1); this.quad = grid(gl, 1, 1); this.box = mesh(gl, [[new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), 2]]); this.ring = ring(gl, 30)
    { const c = art.shape, f = (a, k) => Float32Array.from(a, v => v * k); this.clip = mesh(gl, [[Float32Array.from(c.p, (v, i) => v * (i % 4 < 3 ? 1e-5 : .01)), 4], [f(c.n, .01), 3], [f(c.t, 1 / 2000), 2]], new Uint32Array(c.i)); this.cord = cord(gl) }
    this.dots = swarm(gl, 2, 160); this.dotData = new Float32Array(160 * 8)
    this.dev = texture(gl, { w: DEV, h: DEV, format: 'r16f', data: new Float32Array(DEV * DEV) })
    this.none = texture(gl, { w: 1, h: 1, data: new Uint8Array(4) }); this.white = texture(gl, { w: 1, h: 1, data: new Uint8Array([255, 255, 255, 255]) })
    this.fog = texture(gl, { w: 256, h: 256, format: 'r8', data: fog(), repeat: true })
    this.photo = null; this.sheet = { w: .1573, h: .2028, m: .0088 }
    const r = random(11); this.flakes = Array.from({ length: 76 }, () => [r(), r(), r(), r(), r()])
  }
  img(n) { return this.tex[n] ||= texture(this.gl, { source: this.art[n], flip: true, mip: !/^light/.test(n), repeat: n === 'paper', pre: /^(pocket|flap)$/.test(n) }).t }
  // 会变的画布贴图：name 信封正面，note 照片背面
  card(slot, canvas) {
    const o = this.tex[slot]
    if (o && o.w === canvas.width && o.h === canvas.height) update(this.gl, o, canvas, true)
    else { if (o) this.gl.deleteTexture(o.t); this.tex[slot] = texture(this.gl, { source: canvas, w: canvas.width, h: canvas.height, flip: true, mip: true, pre: true }) }
  }
  setPhoto(p, sheet) { if (this.photo) this.gl.deleteTexture(this.photo.t); this.photo = p && texture(this.gl, { source: p, flip: true, mip: true }); if (sheet) this.sheet = sheet }
  // 提前把一个主题的大图传进显存，换信封时不会卡一下
  warm(key) { if (this.art['room_' + key]) { for (const n of ['room', 'info', 'light']) this.img(n + '_' + key); this.glossy(key) } }
  // 信封的花样第一次用到才画。prep 排队，work 每帧做几毫秒；等不及的时候 dress 一口气做完
  prep(skin, lid = true, first = false) {
    const id = kit(skin, lid); if (this.tex[id]) return Promise.resolve()
    let j = this.jobs.find(j => j.id === id); if (!j) { j = { id, run: this.sewn(id, skin, lid) }; j.done = new Promise(r => { j.ok = r }); this.jobs.push(j) }
    if (first) this.jobs = [j, ...this.jobs.filter(q => q !== j)]; return j.done
  }
  work(ms = 4) { const t = performance.now(); while (this.jobs.length && performance.now() - t < ms) { const j = this.jobs[0]; if (j.run.next().done) { this.jobs.shift(); j.ok() } } }
  dress(skin, lid = true) { const id = kit(skin, lid); if (!this.tex[id]) { this.prep(skin, lid, true); const j = this.jobs[0]; while (!j.run.next().done); this.jobs.shift(); j.ok() } return this.tex[id] }
  *sewn(id, skin, lid) {
    const { gl } = this, S = SKINS[skin], o = { col: rgb(S.paper), gold: [...rgb(S.gold), S.relief], print: bytes(S.print).map(x => x / 255), clear: S.clear ? 1 : 0, all: [] }, up = (c, more) => { const t = texture(gl, { source: c, w: c.width, h: c.height, flip: true, mip: true, ...more }).t; o.all.push(t); return t }
    const c = yield* sew(skin, lid); o.part = c.part
    for (const [k, more] of [['body', { pre: true }], ['foil', { format: 'rg8' }], ['inside', { pre: true }], ['liner', { pre: true }], ['face', { format: 'rg8' }]]) if (c[k]) { o[k] = up(c[k], more); c[k].width = c[k].height = 0; yield }      // 画布马上放掉，手机上画布占的内存有限
    this.tex[id] = o
  }
  // 只留这几件，别的从显存里放掉
  keep(...list) { const ids = list.map(a => kit(...a)); this.jobs = this.jobs.filter(j => ids.includes(j.id) || (j.ok(), 0)); for (const n in this.tex) if (/^kit_/.test(n) && !ids.includes(n)) { for (const t of this.tex[n].all) this.gl.deleteTexture(t); delete this.tex[n] } }
  // 雪、蜡、绳要用的显卡程序和小贴图：用到才建，丢了显存重建世界时会再建一次
  tool(name, make) { return this.tools[name] ||= make(this.gl) }
  glossy(key) {
    const id = 'gloss_' + key; if (this.tex[id]) return this.tex[id]
    const { gl } = this, V = gl.size || gl.getParameter(gl.VIEWPORT), back = gl.getParameter(gl.FRAMEBUFFER_BINDING), f = gl.createFramebuffer(), src = texture(gl, { source: this.art['env_' + key], flip: true, mip: true, repeat: true })
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    const out = [[512, .035], [256, .15], [64, .55]].map(([w, wide]) => {
      const t = texture(gl, { w, h: w / 2, repeat: true }); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.t, 0); gl.viewport(0, 0, w, w / 2); this.pBlur.use({ uTex: src.t, uWide: wide }); this.tri.draw(); return t.t
    })
    gl.bindFramebuffer(gl.FRAMEBUFFER, back); gl.deleteFramebuffer(f); gl.deleteTexture(src.t); gl.viewport(...V); gl.enable(gl.BLEND); return this.tex[id] = out
  }
  // 换了主题就把不用的大图放掉
  tidy(...keep) { for (const n in this.tex) { const m = n.match(/^(room|info|light)_(\w+)$/); if (m && !keep.includes(m[2])) { this.gl.deleteTexture(this.tex[n]); delete this.tex[n] } } }

  // ---------- 某一点的光 ----------
  light(p) {
    const at = { table: [0, .10, .03], hold: [0, -.08, .19], tray: [.25, -.061, .03], line: [0, .27, .46] }, w = {}; let sum = 0
    for (const k in at) { const d = sub(p, at[k]); sum += w[k] = 1 / (dot(d, d) + 1e-4) ** 2 }
    const { theme, next, fade = 0 } = this.s, T = this.art.scene.themes, o = new Float32Array(27)
    for (const [key, a] of [[theme, next ? 1 - fade : 1], [next, fade]]) if (key && a > 0) for (const k in at) { const c = T[key].sh[k], g = a * w[k] / sum; for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] += c[i][j] * g }
    // 桌面那点的平放亮度，用来把 light 图变成相对明暗
    const f = T[next && fade > .5 ? next : theme].sh, flat = [0, 1, 2].map(j => { let v = 0; for (const k of ['table', 'tray']) v += (f[k][0][j] + f[k][2][j] + 2 * f[k][6][j]) * w[k] / (w.table + w.tray); return this.max.light / Math.max(v, .02) })
    // 手里和绳上的东西离灯远，人这边补一点柔光，不然白纸发黄发暗
    const g = .34 * smooth(.05, .20, p[2]), d = sub(EYE, p), l = hypot(...d); [1, .95, .87].forEach((c, j) => { o[j] += g * c * .5; o[3 + j] += g * c * .5 * d[1] / l; o[6 + j] += g * c * .5 * d[2] / l; o[9 + j] += g * c * .5 * d[0] / l })
    return { uSh: o, uLightInv: flat }
  }
  use(p, at, v) { const k = this.art.scene.themes[this.s.theme].key; p.use({ ...this.cam, ...(at ? { ...this.light(at), uMid: at, uKeyAt: [...k.pos, Math.min(.9, k.share)] } : null), ...this.gloss, ...v }) }

  // ---------- 纸 ----------
  corners(R, pos, w, h, py = 0) { return [[-w / 2, -h / 2 - py], [w / 2, -h / 2 - py], [w / 2, h / 2 - py], [-w / 2, h / 2 - py]].map(([x, y]) => add(pos, app(R, [x, y, 0]))) }
  shadow(poly, { o = [0, 0, 0], R = rz(0), mask = null } = {}, k = 1, round = 0) {
    const key = this.art.scene.themes[this.s.theme].key, K = inv(R, sub(key.pos, o)), c = poly.map(p => inv(R, sub(p, o))), away = K[2] < .12, G = away ? inv(R, [-.30, -.50, .62]) : K; if (G[2] < .05) return
    const z = c.map(p => Math.max(p[2], .0004)), low = Math.min(...z); if (low > .32 || z.some(q => G[2] - q < .04)) return
    const a = c.map((p, i) => { const t = G[2] / (G[2] - z[i]); return [G[0] + (p[0] - G[0]) * t, G[1] + (p[1] - G[1]) * t] }), soft = z.map(q => Math.min(.12, (away ? .13 : key.radius * 1.7) * q / (G[2] - q) + (mask ? .004 : .0004))), near = z.map(q => Math.min(q, .05)), pad = Math.max(...soft.map(q => q * 1.1), ...near.map(q => q * 1.5)) + .006 + round
    const pts = [...a, ...c], b = [Math.min(...pts.map(p => p[0])) - pad, Math.min(...pts.map(p => p[1])) - pad, Math.max(...pts.map(p => p[0])) + pad, Math.max(...pts.map(p => p[1])) + pad], avg = z.reduce((x, y) => x + y) / 4
    // 纸和光几乎平行时影子只剩一条线，看着像根头发，淡掉
    const area = abs(a.reduce((t, p, i) => { const q = a[(i + 1) % 4]; return t + p[0] * q[1] - q[0] * p[1] }, 0)) / 2, thin = round ? 1 : smooth(.02, .22, area / Math.max(...a.map((p, i) => { const q = a[(i + 1) % 4]; return hypot(p[0] - q[0], p[1] - q[1]) })) ** 2)
    const { gl } = this; gl.blendFunc(gl.DST_COLOR, gl.ZERO)
    this.use(this.pShadow, null, { uBox: b, uR: R, uPos: o, uA: a.flat(), uB: c.flatMap(p => p.slice(0, 2)), uSoft: soft, uNear: near, uDark: [(away ? .42 : Math.min(.92, key.share)) * k * thin / (1 + avg * 1.2), .62 * k * Math.exp(-low / .035), round, 0], uMask: mask ? [...mask, 0, 0] : FLATBEND })
    this.box.draw(); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }
  // 没有照片时是一张白纸：不显影
  print(done) { const S = this.sheet, p = this.photo; return { uFog: this.fog.t, uPhoto: (p || this.white).t, uDev: (p ? this.dev : this.none).t, uSheet: [S.w, S.h, S.m, 0], uDone: p ? done || 0 : 0 } }
  // 夹口的影子往背着灯的那边落
  jaw(R, pos, grip) { const K = inv(R, sub(this.art.scene.themes[this.s.theme].key.pos, pos)), l = hypot(...K), z = Math.max(abs(K[2]), .30 * l), k = .0026 / z; return [grip, clamp(-K[0] * k, -.007, .007), clamp(-K[1] * k, -.007, .007), K[2] / l] }
  photoSheet(ph, held = 0) {
    const S = this.sheet, k = ph.scale ?? 1, w = S.w * k, h = S.h * k, R = orient(ph), pos = [ph.x, ph.y, ph.z], bend = [ph.bend || 0, ph.axis || 0, ph.wave || 0, ph.phase || 0], pivot = ph.hung ? [0, h / 2] : [0, 0], A = ph.alpha ?? 1
    const at = add(pos, app(R, [0, -pivot[1], 0])), thick = ph.hung ? .00032 : .00016, [time, dim, grain, expo] = this.cam.uLook, base = { uLook: [time, ph.held ? dim * .3 : dim, grain, expo], uSize: [w, h], uPivot: pivot, uR: R, uPos: pos, uBend: bend, uTwist: ph.twist || 0 }
    if (A > .98) { this.use(this.pRim, at, { ...base, uInset: [0, 0], uThick: [-thick, thick], uCol: [.80, .78, .72, 1] }); this.ring.draw() }
    this.use(this.pPhoto, at, { uHung: ph.hung || 0, uShine: ph.shine || 0, uClip: held ? this.jaw(R, pos, held) : FLATBEND, ...base, uPuff: 0, uPaper: this.img('paper'), uGrain: [w / .06, h / .06], uNote: this.tex.note?.t || this.none.t, uWet: ph.wet || 0, uBead: this.beads(ph.wet || 0, S), uAlpha: A, ...this.print(ph.done) }); this.cloth.draw()
  }
  beads(wet, S) {
    const o = this.bead ||= new Float32Array(28), t = this.s.time; if (wet < .02) return o.fill(0)
    for (let i = 0; i < 7; i++) {
      const [a, b, c, d, e] = this.flakes[i + 3], u = (t * (.16 + .20 * d) + b) % 1, go = u + .055 * sin(u * 19 + e * 6), r = (.0011 + .0019 * c * c) * smooth(0, .12, u) * smooth(1, .93, u) * smooth(.05, .6, wet)      // 走走停停，到下边就并进积水里
      o.set([S.w * (.06 + .88 * a) + .0012 * sin(u * 11 + e * 6), S.h * (1 - .30 * e) * (1 - clamp(go) ** 1.4) + .001, r, 1.2 + 2.2 * u], i * 4)
    }
    return o
  }
  photoPoly(ph) { const S = this.sheet, k = ph.scale ?? 1; return this.corners(orient(ph), [ph.x, ph.y, ph.z], S.w * k, S.h * k, ph.hung ? S.h * k / 2 : 0) }

  // ---------- 信封 ----------
  // e.gear 是拆法（gear.js），在几个地方插进来画自己的东西；e.fill 里面装得多满，e.paper 里面那张纸的高低
  envelope(e, middle) {
    const g = e.gear, lidded = g ? g.lid : true, D = this.dress(e.skin, lidded), Q = orient(e), k = e.scale ?? 1, P = [e.x, e.y, e.z], at = v => add(P, app(Q, v), k), w = EW * k, h = EH * k, back = dot([Q[6], Q[7], Q[8]], sub(EYE, P)) > 0
    const flap = e.flap || 0, fill = e.fill || 0, puff = (.0009 + .0027 * fill) * k, bend = [(e.bend || 0) / k, 0, 0, 0], none = this.none.t, cutAt = g?.cut || FLATBEND, y = ((e.paper || 0) - .004) * k, hw = Math.max(this.sheet.w, this.sheet.h) / 2 * k, hh = Math.min(this.sheet.w, this.sheet.h) / 2 * k
    const L = o => { this.use(this.pLetter, P, { uSize: [w, h], uPivot: [0, 0], uR: Q, uBend: bend, uPuff: 0, uLip: [0, 0, 1, 1], uPaper: this.img('paper'), uGrain: [w / .06, h / .06], uAlpha: 1, uMap: none, uA: none, uB: none, uPart: [1, 0], uFoil: none, uGold: FLATBEND, uPrint: D.print, uInner: FLATBEND, uCut: cutAt, uPane: FLATBEND, ...o }); this.cloth.draw() }
    // 封盖绕上边转；翻开一半时纸会弯，被手指带快了也会弯
    const Rf = mul(Q, rx(-flap)), hinge = at([0, EH / 2, TH]), fb = [((e.curl || 0) + .25 + 1.9 * sin(flap) - 1.4 * smooth(1.2, 2.7, flap)) / k, PI / 2, 0, 0], tip = v => add(hinge, app(Rf, v), k), F = { Q, k, P, at, flap, Rf, hinge, tip }
    const inner = fill > .02 ? [fill, y, hw, hh] : FLATBEND, pane = (on, up = 0) => D.clear ? [1 + on * Math.min(1, fill * 3), y - up, hw, hh] : FLATBEND
    const lid = () => { const c = EH / 2 - FLAP / 2; L({ uSize: [w, FLAP * k], uPivot: [0, FLAP * k / 2], uR: Rf, uPos: hinge, uBend: fb, uA: D.body, uPart: D.part[1], uB: D.liner, uMap: this.img('flap'), uGrain: [w / .06, FLAP * k / .06], uForm: [1, 0, 0, 1], uFoil: D.foil, uGold: D.gold, uPane: pane(smooth(.5, .05, flap), c * k) }) }
    const lidPoly = [tip([-EW / 2, 0, 0]), tip([EW / 2, 0, 0]), tip([.004, -FLAP, 0]), tip([-.004, -FLAP, 0])]
    const face = this.face = { o: at([0, 0, TH + puff * .6 / k]), R: Q, mask: [w / 2, h / 2], z: Q[8] }
    this.shadow(this.corners(Q, P, w, h)); if (lidded && flap > 1.2) this.shadow(lidPoly, undefined, .85)
    const rim = () => { this.use(this.pRim, P, { uSize: [w, h], uPivot: [0, 0], uR: Q, uPos: P, uBend: bend, uInset: lidded ? [.0024 / EW, .0024 / EH] : [0, 0], uThick: [-.0002 * k, TH * k], uCol: [...D.col, 1], uCut: cutAt }); this.ring.draw() }, fold = () => { this.use(this.pRim, P, { uSize: [w, h], uPivot: [0, 0], uR: Q, uPos: P, uBend: bend, uInset: [.0024 / EW, 0], uThick: [-.0002 * k, TH * k], uCol: [...D.col, 1], uCut: [0, 0, 0, 1] }); this.ring.draw() }
    if (!back) { g?.behind?.(this, F); if (lidded && flap > 1.6) lid(); rim(); L({ uPos: at([0, 0, -.0002]), uPuff: -puff * .7, uB: this.tex.name?.t || none, uForm: [0, 1, 0, 0], uInner: inner, uFoil: this.dress(e.skin, 'face').face, uGold: D.gold, uPane: pane(1) }); g?.front?.(this, F); return }
    if (!lidded) {                                                                              // 撕口：前后两片，口子在上边
      L({ uPos: at([0, 0, 0]), uSize: [w * .99, h * .99], uA: D.inside, uForm: [0, 0, 0, 0] }); middle?.(); rim()
      L({ uPos: at([0, 0, TH]), uPuff: puff, uLip: g?.lip ? [g.lip[0] * k, g.lip[1] * k, g.lip[2] * k, g.lip[3]] : [0, 0, 1, 1], uA: D.body, uForm: [0, 0, 0, 0], uInner: inner, uFoil: D.foil, uGold: D.gold, uPane: pane(1) }); g?.over?.(this, F); return
    }
    if (flap > 1.55) { lid(); fold(); g?.onLid?.(this, F) }
    L({ uPos: at([0, EH * .009, 0]), uSize: [w * .98, h * .98], uA: D.inside, uMap: this.img('pocket'), uForm: [0, 0, 1, 0] }); middle?.(); rim()
    L({ uPos: at([0, 0, TH]), uPuff: puff, uA: D.body, uPart: D.part[0], uMap: this.img('pocket'), uForm: [1, 0, 0, 0], uInner: inner, uFoil: D.foil, uGold: D.gold, uPane: pane(1) }); g?.mid?.(this, F)
    if (flap <= 1.55) { this.shadow(lidPoly.map(p => add(p, [Q[6], Q[7], Q[8]], .0012 * k)), face, .9); lid(); g?.onLid?.(this, F) }
    g?.over?.(this, F)
  }

  // ---------- 一帧 ----------
  begin(s) {
    const { gl } = this, v = view(s), V = gl.size || gl.getParameter(gl.VIEWPORT), off = gl.getParameter(gl.FRAMEBUFFER_BINDING)
    this.s = s; gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    // 导出小动图时不加颗粒，不然压不小
    this.cam = { uFog: this.fog.t, uF: v.f, uX: v.r, uU: v.u, uT: [v.t, v.t * s.H], uRes: [V[2], V[3]], uLook: [s.time % 97, s.dim || 0, s.grain ?? (off ? (V[2] < 600 ? 0 : .010) : .020), s.expo ?? 1.0] }
    const env = s.next && s.fade > .5 ? s.next : s.theme, g = this.glossy(env); this.gloss = { uEnvA: g[0], uEnvB: g[1], uEnvC: g[2], uLight: this.img('light_' + env) }
  }
  room(s, key, alpha, over = 0) {
    const px = this.art['room_' + key].naturalWidth / this.wide
    this.use(this.pRoom, null, { uRoom: this.img('room_' + key), uInfo: this.img('info_' + key), uLens: [(s.blur || 0) * .030, 1 / (s.focus || .6), px, this.max.room], uAlpha: alpha, uOver: over }); this.dome.draw()
  }
  draw(s) {
    const { gl } = this; this.begin(s); gl.clearColor(.05, .03, .02, 1); gl.clear(gl.COLOR_BUFFER_BIT)
    if (this.last !== s.theme && !s.next) { if (this.last) this.tidy(s.theme); this.last = s.theme }
    if (s.dev) update(gl, this.dev, s.dev)
    this.room(s, s.theme, 1); if (s.next && s.fade > 0 && this.art['room_' + s.next]) this.room(s, s.next, s.fade)
    this.weather(s)
    const ph = s.photo?.on ? s.photo : null, e = s.env?.on ? s.env : null, tray = project(s, [TRAY.x, TRAY.y, 0]); this.face = null
    if (s.water && s.ripple && tray[2] > 0 && abs(tray[0]) < 1.4) this.water(s, ph)
    const air = ph && ph.layer !== 'water' && ph.layer !== 'letter' ? ph : null
    if (air) { const p = this.photoPoly(air), c = [0, 1].map(j => p.reduce((t, q) => t + q[j], 0) / 4), l = inv(rz(TRAY.yaw), [c[0] - TRAY.x, c[1] - TRAY.y, 0]), over = abs(l[0]) < TRAY.a && abs(l[1]) < TRAY.b; this.shadow(p, over ? { o: [TRAY.x, TRAY.y, TRAY.level], R: rz(TRAY.yaw), mask: [TRAY.a, TRAY.b] } : undefined, over ? .55 : 1) }
    const one = () => e && this.envelope(e, ph?.layer === 'letter' ? () => this.photoSheet(ph) : null), away = e && e.y > LINE.y, two = () => { if (!air) return; if (this.face && this.face.z > .5 && air.z > e.z) this.shadow(this.photoPoly(air), this.face, .9); this.photoSheet(air) }
    // 信封平躺、照片在它上方时先画信封，否则远的先画
    const far = o => { const d = sub([o.x, o.y, o.z], EYE); return dot(d, d) }, lying = e && air && abs(orient(e)[8]) > .8 && air.z > e.z + .0005 && abs(orient(air)[8]) > .5
    if (s.env2?.on) { this.envelope(s.env2); this.face = null }                                 // 正被换下去的那个
    if (!e) this.rig(s, air)
    else { if (!away) this.rig(s); if (air && !lying && far(e) < far(air)) { two(); one() } else { one(); two() } if (away) { if (e.y > .82) this.room(s, s.theme, 1, 1); this.rig(s) } }       // 信飞到窗外时，窗框和晾绳在它前面
    if (s.drops?.length) { const D = this.dotData; let n = 0; for (const d of s.drops.slice(0, 60)) D.set([d.x, d.y, d.z, d.r, d.a ?? 1, 0, 2, 1.35], n++ * 8); this.use(this.pDot, [s.drops[0].x, s.drops[0].y, s.drops[0].z], { uInfo: this.none.t, uTint: [1, 1, 1] }); this.dots.draw(D, n) }
  }
  // 晾绳、麻绳环、夹子、照片。只有这一组开深度测试：前片在纸前，后片在纸后，转到哪都对
  rig(s, photo) {
    const { gl } = this, h = s.hang || idle(), O = hook(h), R = orient(poise(h)), at = add(O, app(R, [0, CLIP.pin, 0])), c = project(s, at), seen = c[2] > 0 && abs(c[0]) < .8 && abs(c[1]) < s.H / 2 + .3
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT)
    this.use(this.pRope, O, { uRope: [LINE.z, h.x || 0, h.sag || 0, LINE.y], uPly: [1750, .0011, 0] }); this.strip.draw()
    if (seen) { const a = (1 - (h.grip ?? 1)) * .15; for (const side of [1, -1]) { this.use(this.pClip, at, { uR: R, uPos: O, uOpen: [cos(a), sin(a), side], uMap: this.img('clip') }); this.clip.draw() } }
    if (photo) this.photoSheet(photo, photo.hung && photo.held ? h.grip ?? 1 : 0)
    if (seen) { this.use(this.pCord, add(O, [0, 0, -.01]), { uR: orient({ ...poise(h), turn: 0 }), uPos: O, uPly: [3300, .00055, h.turn || 0] }); this.cord.draw() }
    gl.disable(gl.DEPTH_TEST)
  }
  water(s, ph) {
    const { gl } = this, d = surface(s.water, s.ripple, TRAY.a * 2), r = s.ripple, S = this.sheet, wet = ph?.layer === 'water', k = ph?.scale ?? 1, R = rz(TRAY.yaw), key = this.art.scene.themes[s.theme].key
    if (!this.surf || this.surf.w !== r.nx || this.surf.h !== r.ny) { if (this.surf) gl.deleteTexture(this.surf.t); this.surf = texture(gl, { w: r.nx, h: r.ny, format: 'rgba16f', data: d }) } else update(gl, this.surf, d)
    this.use(this.pWater, [TRAY.x, TRAY.y, .03], {
      uBox: [-TRAY.a - .001, -TRAY.b - .001, TRAY.a + .001, TRAY.b + .001], uR: R, uPos: [TRAY.x, TRAY.y, TRAY.level], uRoom: this.img('room_' + s.theme), uSurf: this.surf.t, uMaxR: this.max.room, uKey: inv(R, sub(key.pos, [TRAY.x, TRAY.y, 0])), uShare: Math.min(.85, key.share),
      uCalm: [clamp(s.water.rough * 9), wet ? ph.sink || 0 : 0, (s.tilt?.[0] || 0) * .10, (s.tilt?.[1] || 0) * .10], uHas: wet ? 1 : 0, uPaperAt: wet ? [ph.x, ph.y, S.w * k / 2, S.h * k / 2] : [9, 9, .1, .1], uTurn: wet ? [cos((ph.yaw || 0) + (ph.roll || 0)), sin((ph.yaw || 0) + (ph.roll || 0))] : [1, 0],
      ...this.print(ph?.done),
    }); this.box.draw()
  }
  weather(s) {                                                    // 圣诞窗外下雪，春节飘花瓣，平日屋里几粒浮尘
    const k = s.theme, t = s.time, D = this.dotData, A = (s.blur || 0) * .015, F = 1 / (s.focus || .6), extra = k === 'xmas' ? 0 : s.snowing || 0; let n = 0
    // 离焦时变大变淡，和底图的虚化一致
    const put = (x, y, z, r, a, turn, kind, wide) => { const d = hypot(x - EYE[0], y - EYE[1], z - EYE[2]), R = r + A * abs(1 - d * F); D.set([x, y, z, R, a * Math.max((r / R) ** 1.5, .10), turn, kind, wide], n++ * 8) }
    this.flakes.forEach(([a, b, c, d, e], i) => {
      if (k === 'plain') { if (i < 16) put(-.35 + .8 * a + .03 * sin(t * .3 + e * 6), .05 + .5 * b, .05 + ((.45 * c + t * .006 * (1 + d)) % .45), .0006 + .0007 * d, .30 + .25 * sin(t * .7 + e * 9), 0, 3, 1); return }
      if (k === 'spring' && i > 15) return
      const y = 1.05 + 2.4 * c, W = (y + .4) * .62, fall = k === 'xmas' ? .16 + .12 * d : .09 + .06 * d, z = 2.0 - ((b * 2.9 + t * fall) % 2.9), x = (a - .5) * 2 * W + .08 * sin(t * (.4 + d * .5) + e * 6), out = (y - .28) * .0052
      k === 'xmas' ? put(x, y, z, .0035 + .003 * d + out, .85 / (1 + out * 90) + .1, 0, 0, 1) : put(x, y, z, .013 + .008 * d + out * .5, .72, t * (.5 + d) + e * 6, 1, .8)
    })
    const show = tint => { if (n) { this.use(this.pDot, [0, .27, .46], { uInfo: this.img('info_' + k), uTint: tint }); this.dots.draw(D, n) } n = 0 }
    show(k === 'xmas' ? [.80, .86, 1.0] : k === 'spring' ? [1.0, .66, .64] : [1.3, 1.1, .8])
    // 盖着雪的信从别的窗口来去时，外面也下一阵雪
    if (extra > .01) { this.flakes.forEach(([a, b, c, d, e]) => { const y = 1.05 + 2.4 * c; put((a - .5) * 2 * (y + .4) * .62 + .08 * sin(t * (.4 + d * .5) + e * 6), y, 2.0 - ((b * 2.9 + t * (.16 + .12 * d)) % 2.9), .0035 + .003 * d + (y - .28) * .0052, .7 * extra, 0, 0, 1) }); show([.80, .86, 1.0]) }
  }
  // 洗好的照片铺满画面，不带反光和环境，存照片用。视口由调用的人设好
  still() {
    const { gl } = this, V = gl.size || gl.getParameter(gl.VIEWPORT); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND)
    this.pStill.use({ uRes: [V[2], V[3]], uLook: [0, 0, 0, 1], ...this.print(1) }); this.tri.draw(); gl.enable(gl.BLEND)
  }
}
function cord(gl) {                                               // 挂件坐标里的几段麻绳；a：中心和半宽（正负是两边），b：方向和走了多远
  const v = [], q = [], idx = [], K = CLIP.knot, line = (P, w) => {
    const n = 7, L = [], at = (k, j) => P[clamp(k, 0, P.length - 1)][j]; let s = 0
    for (let i = 0; i <= (P.length - 1) * n; i++) { const k = Math.min(P.length - 2, i / n | 0), t = i / n - k; L.push([0, 1, 2].map(j => { const a = at(k - 1, j), b = at(k, j), c = at(k + 1, j), d = at(k + 2, j); return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) })) }
    L.forEach((p, i) => { const d = sub(L[Math.min(i + 1, L.length - 1)], L[Math.max(i - 1, 0)]), l = hypot(...d); if (i) s += hypot(...sub(p, L[i - 1])); for (const e of [-1, 1]) { v.push(...p, e * w(i / (L.length - 1))); q.push(...d.map(x => x / l), s) } })
    for (let i = v.length / 4 - L.length * 2, k = 1; k < L.length; k++, i += 2) idx.push(i, i + 1, i + 3, i, i + 3, i + 2)
  }
  const even = () => .00068
  for (const x of [-1, 1]) line([[0, K, -.0002], [x * .0011, K + .0024, -.0015], [x * .0019, -.0014, -.0023], [x * .0020, .0010, -.0020], [x * .0020, .0018, 0], [x * .0020, .0010, .0020], [x * .0019, -.0014, .0023], [x * .0011, K + .0024, .0014], [0, K, .0002]], even)
  line([[0, K, 0], [0, CLIP.pin + .012, 0], [0, CLIP.pin + .0026, 0]], even)
  line([[-.0013, K - .0002, .0009], [0, K, .0012], [.0013, K + .0002, .0009]], t => .0013 * Math.sqrt(Math.max(.02, 1 - (2 * t - 1) ** 2 * .9)))
  return mesh(gl, [[new Float32Array(v), 4], [new Float32Array(q), 4]], new Uint32Array(idx))
}
function ring(gl, n) {                                           // 四条边，每条 n 段；a.w：0 下 1 上 2 左 3 右
  const v = []; for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) { const p = [i / n, (i + 1) / n].map(t => k < 2 ? [t, k] : [k - 2, t]); for (const [q, z] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) v.push(...p[q], z, k) }
  return mesh(gl, [[new Float32Array(v), 4]])
}
function fog() {                                                  // 256×256 可平铺：三层叠起来的柔和噪声
  const r = random(5), o = new Float32Array(65536)
  for (const [n, w] of [[16, .55], [32, .28], [64, .17]]) {
    const g = Array.from({ length: n * n }, r), c = 256 / n
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const X = x / c, Y = y / c, i = X | 0, j = Y | 0, f = smooth(0, 1, X - i), h = smooth(0, 1, Y - j), a = j * n, b = (j + 1) % n * n, k = (i + 1) % n; o[y * 256 + x] += w * ((g[a + i] * (1 - f) + g[a + k] * f) * (1 - h) + (g[b + i] * (1 - f) + g[b + k] * f) * h) }
  }
  return Uint8Array.from(o, v => v * 255)
}

// 屏幕上的一点 → 信封平面上的米（x 右，y 上）；up 是离纸面多高。正面朝人时传 front
export function onLetter(s, u, w, e, up = 0, front = 0) { const Q = front ? mul(orient(e), ry(PI)) : orient(e), { d } = ray(s, u, w), q = inv(Q, sub(EYE, add([e.x, e.y, e.z], [Q[6], Q[7], Q[8]], up))), v = inv(Q, d), t = -q[2] / v[2]; return abs(v[2]) > 1e-4 && t > 0 ? [q[0] + v[0] * t, q[1] + v[1] * t] : null }
export { mul, rx, ry, rz, app, inv, add, sub, dot, rgb, BASE, LIT, SURF, CAM, EYES, SHEET_VS, FLATBEND, TH }
