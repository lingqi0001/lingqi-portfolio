// 火漆：一小片会流的蜡。热的地方才流，凉了就定住；盖章压出花样；掰开时按裂纹碎成一片片
import { EYE, BASE, LIT, CAM, EYES, inv } from './world.js'
import { grid, program, texture, update, mesh } from './gl.js'
import { board, P2, plum, leaf, random } from './press.js'
import { SKINS } from './letter.js'
const N = 208, S = .1200, WIDE = S, PAD = 12, SEAL = .0195, K = 18, f = x => x.toFixed(5)
const VS = `layout(location=0) in vec2 a; uniform sampler2D uH; uniform mat3 uR; uniform vec3 uPos; uniform float uK; uniform vec4 uBox; out vec2 vUv; out vec3 vPos;\n` + CAM + `void main(){ vUv = uBox.xy + a * uBox.zw; vPos = uPos + uR * vec3((vUv - .5) * ${f(S)}, textureLod(uH, vUv, 0.).r) * uK; gl_Position = seen(vPos); }`
const FS = BASE + LIT + EYES + `in vec2 vUv; in vec3 vPos; out vec4 o; uniform sampler2D uH, uImp; uniform mat3 uR; uniform vec3 uWax, uSun; uniform vec2 uSeed[${K}]; uniform vec4 uCrk; uniform vec3 uEdge; uniform vec2 uC; uniform float uPress, uShd, uMet;   // uMet：掺了多少金粉
vec4 cub(vec2 p){ vec2 n = vec2(${N}.), q = p * n - .5, i = floor(q), f = q - i, f2 = f*f, f3 = f2*f, w0 = (1. - 3.*f + 3.*f2 - f3) / 6., w1 = (4. - 6.*f2 + 3.*f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3, a = (i - .5 + w1 / g0) / n, b = (i + 1.5 + w3 / g1) / n;
  return (texture(uH, a) * g0.x + texture(uH, vec2(b.x, a.y)) * g1.x) * g0.y + (texture(uH, vec2(a.x, b.y)) * g0.x + texture(uH, b) * g1.x) * g1.y; }
vec2 im(vec2 p){ return ((p - .5) * ${f(S)} - uC) / .06 + .5; }     // 章面的花样跟着章落在哪里走
float hi(vec2 p){ return cub(p).r + uPress * (texture(uImp, im(p)).r - .5) * .0011; }
void main(){ if (uShd > .5) { float d = 0.; vec2 q = uSun.xy / uSun.z / ${f(S)}; for (int i = 0; i < 7; i++) { float t = float(i) * .0006; d = max(d, smoothstep(.0002, .0010, texture(uH, vUv + q * t).r - t)); } float c = smoothstep(.0, .0012, textureLod(uH, vUv, 0.).b); o = vec4(vec3(1. - .55 * max(d * .8, c * .7)), 1.); return; }
  vec4 h = cub(vUv); float al = clamp((h.r - .00046) / max(fwidth(h.r), .00012) + .5, 0., 1.); if (al < .01) discard; float edge = 1.; vec2 pp = (vUv - .5) * ${f(S)}, jag = (vec2(cloud(vUv * 92.), cloud(vUv * 92. + 9.)) - .5) * .0016 + pp;
  bool far = distance(jag, uC) > ${f(SEAL)}; if (uCrk.x > 99.) { if (!far || (pp.y > uEdge.x + abs(pp.x) * uEdge.y) != (uCrk.x < 100.5)) discard; } else if (uCrk.x > -.5 && far) discard;      // 印子外面拖出来的蜡不碎，封盖上的归封盖，信封上的归信封
  if (uCrk.x > -1.5 && uCrk.x < 99.) { float a = 9., b = 9.; int id = 0, jd = 0; for (int i = 0; i < ${K}; i++) { float d = distance(jag, uSeed[i]); if (d < a) { b = a; jd = id; a = d; id = i; } else if (d < b) { b = d; jd = i; } } if (uCrk.x > -.5 && id != int(uCrk.x + .5)) discard; vec2 m = uSeed[jd] - uSeed[id]; edge = dot((uSeed[id] + uSeed[jd]) * .5 - jag, m) / length(m); }
  float e = .42 / ${N}.; vec2 g = vec2(hi(vUv + vec2(e, 0.)) - hi(vUv - vec2(e, 0.)), hi(vUv + vec2(0., e)) - hi(vUv - vec2(0., e))) / (2. * e * ${f(S)}); float gap = 0.;
  if (uCrk.x > -1.5 && uCrk.x < 99.) { float reach = uCrk.x > -.5 ? 1. : smoothstep(uCrk.y, uCrk.y - .004, distance(pp, uCrk.zw)); gap = reach * smoothstep(.00042, .00008, edge); g += normalize(vec2(dFdx(edge), dFdy(edge)) + 1e-7) * reach * smoothstep(.0009, .0002, edge) * .8; }
  vec3 V = normalize(EYE - vPos), N = uR[2], n = normalize(uR * vec3(-g + (vec2(cloud(vUv * 18.), cloud(vUv * 18. + 5.)) - .5) * .10 * (1. - h.g), 1.)), r = reflect(-V, n); float F = mix(schlick(.055, dot(n, V)), .30, uMet), hot = h.g;
  float thin = smoothstep(.0030, .0006, h.r), ao = 1. - uPress * .42 * smoothstep(.62, .30, texture(uImp, im(vUv)).r); vec3 li = mix(shade(n), shade(normalize(n + N)), .4) * spot(vPos), base = uWax * (1. + .35 * thin) * mix(vec3(1.), vec3(1.25, .92, .85), hot * (1. - uMet));
  vec3 s = around(uEnvA, r) * mix(1.6, 2.6, hot) + around(uEnvB, r) * mix(.8, .3, hot); s = mix(vec3(dot(s, vec3(.33))) * vec3(1.05, 1., .94), s, .4) * mix(vec3(1.), vec3(1., .72, .36), uMet); vec3 c = base * li * ao + s * F * ao; c = mix(c, uWax * li * .16, gap * .85); if (uCrk.x > -.5 && uCrk.x < 99.) c = mix(c, (uWax * .8 + .10) * li * 1.5, smoothstep(.0011, .0004, edge) * .5);
  o = vec4(finish(c), 1.) * al; }`
// 铜章：绕轴转一圈的形状
const LVS = `layout(location=0) in vec4 a; layout(location=1) in vec2 b; uniform mat3 uR; uniform vec3 uPos; out vec3 vPos, vN; out float vH;\n` + CAM + `void main(){ vPos = uPos + uR * a.xyz; vN = uR * vec3(b.x * normalize(a.xy + 1e-6), b.y); vH = a.w; gl_Position = seen(vPos); }`
const LFS = BASE + LIT + EYES + `in vec3 vPos, vN; in float vH; out vec4 o; uniform vec3 uWax; void main(){ vec3 V = normalize(EYE - vPos), n = normalize(vN), r = reflect(-V, n); vec3 c; if (vH > 1.5) { vec3 g = around(uEnvA, r) * 2. + around(uEnvB, r) * .4; c = uWax * vec3(1.2, .95, .88) * shade(n) + g * schlick(.055, dot(n, V)); } else if (vH < .5) { vec3 g = around(uEnvA, r) * .7 + around(uEnvB, r) * .5; g = mix(vec3(dot(g, vec3(.33))), g, .4); c = g * vec3(.95, .68, .34) * 1.2 + vec3(.8, .52, .2) * shade(n) * .22; } else { float k = cloud(vec2(vPos.x * 900., vPos.z * 40.)) * .6 + cloud(vec2(vPos.x * 300., vPos.z * 11.)) * .4; c = mix(vec3(.075, .030, .014), vec3(.13, .055, .026), smoothstep(.2, .8, k)) * shade(n) + (around(uEnvB, r) * .7 + around(uEnvC, r) * .5) * schlick(.04, dot(n, V)) * .8; } o = vec4(finish(c), 1.); }`
const STAMP = [[0, 0, 0], [.0118, 0, 0], [.0124, .0006, 0], [.0124, .0052, 0], [.0116, .0062, 0], [.0070, .0070, 0], [.0050, .0092, 0], [.0050, .0130, 0], [.0062, .0142, 0], [.0062, .0160, 0], [.0052, .0166, 1], [.0078, .0230, 1], [.0098, .0330, 1], [.0098, .0420, 1], [.0074, .0520, 1], [.0060, .0580, 1], [.0078, .0660, 1], [.0082, .0740, 1], [.0058, .0800, 1], [0, .0815, 1]]
// 勺子：外壁、口沿、内壁，里面盛着蜡（第三个数 2）
const LADLE = [[0, 0, 0], [.0055, .0003, 0], [.0088, .0024, 0], [.0104, .0062, 0], [.0110, .0098, 0], [.0106, .0102, 0], [.0101, .0096, 0], [.0098, .0078, 0], [.0098, .0078, 2], [.0060, .0078, 2], [0, .0078, 2]]
function lathe(gl, P) {
  const M = 44, a = [], b = [], ix = []
  P.forEach(([r, z, w], i) => { const p = P[Math.max(0, i - 1)], q = P[Math.min(P.length - 1, i + 1)], dr = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dr, dz) || 1; for (let j = 0; j <= M; j++) { const t = j / M * 6.2832; a.push(Math.cos(t) * r, Math.sin(t) * r, z, w); b.push(dz / l, -dr / l) } })
  for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < M; j++) { const k = i * (M + 1) + j; ix.push(k, k + 1, k + M + 2, k, k + M + 2, k + M + 1) } return mesh(gl, [[new Float32Array(a), 4], [new Float32Array(b), 2]], new Uint32Array(ix))
}
// 章面：四种样子各刻一样东西，亮的地方高
const px = 512 / S, R = .0112 * px
const CREST = {
  night(o) { o.fat(P2('M0 -74L20 -40H10L33 -6H18L45 34H7V56H-7V34H-45L-18 -6H-33L-10 -40H-20Z')); for (const [x, y, r] of [[-46, -34, 5], [46, -30, 5], [-52, 10, 4], [54, 8, 4], [0, -91, 0]]) if (r) o.fat(circle(x, y, r), 5) ; o.cut(P2('M-24 34H24M-13 -6H13'), 3) },
  plum(o) { for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * 1.2566; o.fat(ellipse(Math.cos(a) * 38, Math.sin(a) * 38, 30, 27, a), 12) } o.cut(circle(0, 0, 17), 5); for (let i = 0; i < 10; i++) { const a = i * .6283; o.line(P2(`M${Math.cos(a) * 12} ${Math.sin(a) * 12}L${Math.cos(a) * 32} ${Math.sin(a) * 32}`), 4, 40); o.fat(circle(Math.cos(a) * 34, Math.sin(a) * 34, 3.6), 2) } o.fat(circle(0, 0, 8), 4) },
  ivory(o) { o.line(P2('M-34 52C-14 30 8 2 26 -56'), 7, 100); for (const [x, y, a, l] of [[-22, 38, -2.75, 38], [-8, 20, .25, 40], [-2, 10, -2.6, 40], [9, -10, -.05, 38], [12, -18, -2.45, 38], [20, -38, -.45, 32], [22, -44, -2.2, 32], [26, -54, -1.25, 34]]) { o.fat(leaf(x, y, a, l, .26)); o.cut(P2(`M${x + Math.cos(a) * 4} ${y + Math.sin(a) * 4}L${x + Math.cos(a) * l * .8} ${y + Math.sin(a) * l * .8}`), 2) } },
  flower(o) { for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + .13; o.fat(ellipse(Math.cos(a) * 43, Math.sin(a) * 43, 27, 8.6, a), 6); o.cut(P2(`M${Math.cos(a) * 26} ${Math.sin(a) * 26}L${Math.cos(a) * 58} ${Math.sin(a) * 58}`), 1.8) } o.fat(circle(0, 0, 18), 12); for (let i = 0; i < 9; i++) { const a = i * .698; o.cut(circle(Math.cos(a) * 9, Math.sin(a) * 9, 1.4), 2) } },
}
const circle = (x, y, r) => { const p = new Path2D(); p.arc(x, y, r, 0, 7); return p }, ellipse = (x, y, a, b, t) => { const p = new Path2D(); p.ellipse(x, y, a, b, t, 0, 7); return p }
function crest(key) {
  const c = board(512, 512), x = c.getContext('2d'); x.fillStyle = '#808080'; x.fillRect(0, 0, 512, 512); x.translate(256, 256); x.lineCap = x.lineJoin = 'round'
  const grey = v => `rgb(${v | 0},${v | 0},${v | 0})`, o = {
    line(p, w, v) { for (let i = 0; i < 6; i++) { const k = i / 5; x.strokeStyle = grey(128 + v * k); x.lineWidth = w * (1.25 - k * .8); x.stroke(p) } },
    fat(p, w = 8) { x.save(); x.lineWidth = w + 3; x.strokeStyle = grey(150); x.stroke(p); x.clip(p); for (let i = 0; i < 7; i++) { const k = i / 6; if (!i) { x.fillStyle = grey(236); x.fill(p) } x.strokeStyle = grey(150 + 86 * k); x.lineWidth = w * 1.8 * (1 - k) + .5; x.stroke(p) } x.restore() },
    cut(p, w) { x.strokeStyle = grey(140); x.lineWidth = w; x.stroke(p) },
  }
  o.line(circle(0, 0, R * .90), 8, 95); CREST[key](o); return c
}
const tools = gl => ({ p: program(gl, VS, FS), q: program(gl, LVS, LFS), m: grid(gl, 103, 103), st: lathe(gl, STAMP), sp: lathe(gl, LADLE), tex: texture(gl, { w: N, h: N, format: 'rgba16f', data: new Float32Array(N * N * 4) }) })

export const FULL = 4.7                                       // 滴到这么多就够了
// 朋友那边收到的，数字不对就当没有
const fine = m => { const ok = (v, a) => Number.isFinite(v) && Math.abs(v) <= a; return m && Array.isArray(m.p) && m.p.length && m.p.length < 1200 && m.p.every(q => Array.isArray(q) && ok(q[0], .05) && ok(q[1], .05) && ok(q[2], 1) && q[2] >= 0) && Array.isArray(m.c) && ok(m.c[0], .05) && ok(m.c[1], .05) ? m : null }
export class Wax {
  // mark：寄信人怎么滴、章盖在哪（见 mark()），照着重做一遍
  constructor(skin, mark) {
    this.log = []; this.c = [0, 0]; this.box = [N, N, 0, 0]; this.old = fine(mark)
    this.skin = skin; this.h = new Float32Array(N * N); this.t = new Float32Array(N * N); this.o = new Float32Array(N * N * 4); this.g = new Float32Array(N * N); this.press = 0; this.crack = -2; this.reach = 0; this.from = [0, 0]; this.vol = 0; this.hot = 0; this.parts = null; this.dirty = 1
    const r = random(12); this.seed = Array.from({ length: K }, (_, i) => { const t = i * 2.4 + r() * .7, q = .0148 * Math.sqrt((i + .5) / K) * (.85 + r() * .3); return [Math.cos(t) * q, Math.sin(t) * q] })
  }
  // 收到的信已经封好了：照着滴蜡、盖章的过程在后台算一遍
  *cast() {
    let i = 0; const m = this.old
    if (m) {                                                                                     // 记的是落下去的总量，倒的时候按一圈 39.3 格摊开
      let a = null; for (const [x, y, v, s] of m.p) { const b = s && a || [x, y]; for (let k = 1; k <= 3; k++) { { const at = q => [b[0] + (x - b[0]) * q / 3, b[1] + (y - b[1]) * q / 3]; this.pour(...at(k), v / 3 / 39.3, ...at(k - 1)) }; this.step(1 / 60); yield } a = [x, y] }
      this.c = m.c
    } else while (this.vol < FULL) { this.pour(.0035 * Math.sin(i * .07), .003 * Math.sin(i * .11 + 1), .0016); this.step(1 / 40); i++; yield }
    for (i = 0; i < 16; i++) { this.step(1 / 40); yield } for (const z of [.0046, .0036, .0028, .0023, .0021]) { this.stamp(z - .0001); this.step(1 / 40); yield } this.press = 1; for (i = 0; i < 20 && this.hot > 0; i++) { this.step(1 / 30); yield } this.t.fill(0); this.hot = 0; this.dirty = 1
  }
  // 从上一处滴到这一处，中间不断开
  pour(x, y, v, x0 = x, y0 = y) { const l = Math.hypot(x - x0, y - y0), n = Math.max(1, Math.ceil(l / .0012)); for (let q = 1; q <= n; q++) this.drop(x0 + (x - x0) * q / n, y0 + (y - y0) * q / n, v / n) }
  grab(i0, j0, i1, j1) { const b = this.box; b[0] = Math.max(1, Math.min(b[0], i0 | 0)); b[1] = Math.max(1, Math.min(b[1], j0 | 0)); b[2] = Math.min(N - 2, Math.max(b[2], i1 | 0)); b[3] = Math.min(N - 2, Math.max(b[3], j1 | 0)) }
  // 记下来跟着信走：每 1/20 秒一笔 [x, y, 多少蜡, 是不是接着上一笔]
  note(x, y, v, on) { this.log.push([+x.toFixed(4), +y.toFixed(4), +v.toFixed(3), on ? 1 : 0]) }
  mark() { return this.log.length ? { p: this.log, c: this.c.map(v => +v.toFixed(4)) } : this.old }
  // 蜡最厚的那一团在哪、有多少：章盖在那里
  heap() { let best = [0, 0, 0]; for (const [x, y] of this.log) { let m = 0, X = 0, Y = 0; for (const [u, w, v] of this.log) if (Math.hypot(u - x, w - y) < .009) { m += v; X += u * v; Y += w * v } if (m > best[2]) best = [X / m, Y / m, m] } return best }
  drop(x, y, v) { const i0 = (x / S + .5) * N, j0 = (y / S + .5) * N, R = 5; for (let j = Math.max(1, j0 - R | 0); j < Math.min(N - 1, j0 + R); j++) for (let i = Math.max(1, i0 - R | 0); i < Math.min(N - 1, i0 + R); i++) { const d = Math.hypot(i - i0, j - j0) / R; if (d < 1) { const k = j * N + i, m = v * (1 - d * d); this.h[k] += m; this.t[k] = 1; this.vol += m } } this.grab(i0 - R, j0 - R, i0 + R, j0 + R); this.hot = 1; this.dirty = 1 }
  step(dt) {
    const { h, t, box: b } = this; if (this.hot <= 0) return; const a0 = Math.max(1, b[0] - 7), a1 = Math.max(1, b[1] - 7), b0 = Math.min(N - 2, b[2] + 8), b1 = Math.min(N - 2, b[3] + 8)
    for (let it = 0; it < 7; it++) for (let j = a1; j < b1; j++) for (let i = a0; i < b0; i++) { const k = j * N + i, a = h[k]; for (let e = 0; e < 2; e++) { const q = e ? k + N : k + 1, d = h[k] - h[q]; if (!d) continue; const hi = d > 0 ? k : q, lo = d > 0 ? q : k, A = h[hi], T = t[hi], u = Math.abs(d); if (T < .10 || h[lo] < .00012 && A < .00135 + (1 - T) * .0012) continue; const m = u * .23 * Math.min(1, T * T * 1.3 * Math.min(1, A / .0022) ** 2); h[hi] -= m; h[lo] += m; t[lo] += (T - t[lo]) * Math.min(1, m / (h[lo] + 1e-6)) } }
    this.hot = 0; this.dirty = 1; let x0 = N, y0 = N, x1 = 0, y1 = 0; for (let j = a1; j <= b1; j++) for (let i = a0, k = j * N + i; i <= b0; i++, k++) if (h[k] > 0) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; t[k] = Math.max(0, t[k] - dt * (.30 + .25 * Math.max(0, 1 - h[k] / .002))); if (t[k] > this.hot) this.hot = t[k] } if (x1) this.box = [x0, y0, x1, y1]
  }
  // 章压下去：底下压平，蜡往外挤成一圈
  stamp(depth) {
    const { h, t, c: [cx, cy] } = this, R = .0118, M = 520; let v = 0; const ci = ((cx - .022) / S + .5) * N, cj = ((cy - .022) / S + .5) * N, w = .044 / S * N; this.grab(ci, cj, ci + w, cj + w)
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; if (h[k] > depth && Math.hypot((i / (N - 1) - .5) * S - cx, (j / (N - 1) - .5) * S - cy) < R) { v += h[k] - depth; h[k] = depth; t[k] = Math.max(t[k], .2) } }
    // 先往章底下没蜡的地方填，填满了多出来的才挤到外面
    if (v > 0) { const low = []; let need = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; if (h[k] < depth && Math.hypot((i / (N - 1) - .5) * S - cx, (j / (N - 1) - .5) * S - cy) < R) { low.push(k); need += depth - h[k] } } const f = need ? Math.min(1, v / need) : 0; for (const k of low) { h[k] += (depth - h[k]) * f; t[k] = Math.max(t[k], .3) } v -= need * f }
    if (v > 0) for (let q = 0; q < M; q++) { const a = q / M * 6.283, wob = 1 + .06 * Math.sin(a * 3 + 1) + .05 * Math.sin(a * 5 + 2), r = R * (1.03 + .15 * ((q * 7) % 11) / 11) * wob, k = Math.round(((cy + Math.sin(a) * r) / S + .5) * (N - 1)) * N + Math.round(((cx + Math.cos(a) * r) / S + .5) * (N - 1)); h[k] += v / M; t[k] = Math.max(t[k], .75) } this.hot = 1; this.dirty = 1
  }
  upload(gl, T) {
    if (T.who === this && !this.dirty) return; T.who = this; this.dirty = 0; const { h, t, o, g, box: b } = this, a0 = Math.max(1, b[0] - 8), a1 = Math.max(1, b[1] - 8), b0 = Math.min(N - 1, b[2] + 9), b1 = Math.min(N - 1, b[3] + 9)
    for (let j = a1; j < b1; j++) for (let i = a0; i < b0; i++) { const k = j * N + i; g[k] = h[k] * .30 + (h[k - 1] + h[k + 1] + h[k - N] + h[k + N]) * .115 + (h[k - N - 1] + h[k - N + 1] + h[k + N - 1] + h[k + N + 1]) * .06 }
    for (let j = a1; j < b1; j++) for (let i = a0; i < b0; i++) { const k = j * N + i; let s = 0; if (i > 3 && j > 3 && i < N - 4 && j < N - 4) for (let e = -3; e <= 3; e += 3) for (let d = -3; d <= 3; d += 3) s += h[k + d + e * N]; o[k * 4] = g[k]; o[k * 4 + 1] = t[k]; o[k * 4 + 2] = s / 9 } update(gl, T.tex, o)
  }
  // list：只画这几片（掰开以后，留在封盖上、留在信封上、飞出去的分三次画）
  draw(w, F, at, Q, list) {
    const { gl } = w, T = w.tool('wax', tools), S = SKINS[this.skin], imp = w.tool('crest_' + this.skin, gl => texture(gl, { source: crest(this.skin), flip: true, mip: true })), key = w.art.scene.themes[w.s.theme].key, sun = inv(Q, key.pos.map((c, i) => c - at[i])), l = Math.hypot(sun[0], sun[1]); if (sun[2] <= 0 || l > .9 * sun[2]) { sun[0] /= l; sun[1] /= l; sun[2] = 1.1 }
    this.upload(gl, T); const b = this.box, all = [(b[0] - PAD) / N, (b[1] - PAD) / N, (b[2] - b[0] + PAD * 2) / N, (b[3] - b[1] + PAD * 2) / N], seal = [this.c[0] / WIDE + .5 - .19, this.c[1] / WIDE + .5 - .19, .38, .38], u = { uH: T.tex.t, uImp: imp.t, uR: Q, uPos: at, uK: F.k, uWax: S.wax, uMet: S.metal, uSun: sun, uSeed: new Float32Array(this.seed.flatMap(([x, y]) => [x + this.c[0], y + this.c[1]])), uC: this.c, uEdge: this.edge || [-9, 0, 0], uBox: all, uPress: this.press, uShd: 0, uCrk: [this.crack, this.reach, ...this.from] }
    if (!list) { gl.blendFunc(gl.DST_COLOR, gl.ZERO); w.use(T.p, at, { ...u, uShd: 1 }); T.m.draw(); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); w.use(T.p, at, u); T.m.draw(); return }
    for (const p of list) { if (p.gone) continue; const [Rp, P] = p.pose(F); if (p.on !== 'air' && Rp[6] * (EYE[0] - P[0]) + Rp[7] * (EYE[1] - P[1]) + Rp[8] * (EYE[2] - P[2]) <= 0) continue; w.use(T.p, P, { ...u, uR: Rp, uPos: P, uCrk: [p.i, 9, 0, 0], uBox: p.i > 99 ? all : seal }); T.m.draw() }
  }
  brass(w, at, Q) { this.turned(w, at, Q, 'st') }
  ladle(w, at, Q) { this.turned(w, at, Q, 'sp') }
  turned(w, at, Q, m) { const { gl } = w, T = w.tool('wax', tools); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT); w.use(T.q, at, { uR: Q, uPos: at, uWax: SKINS[this.skin].wax }); T[m].draw(); gl.disable(gl.DEPTH_TEST) }
}
