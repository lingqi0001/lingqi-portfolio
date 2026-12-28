// 盖在信封正面的雪，真的会堆、会塌。高度场算在 CPU 上：拨开的雪推到手指前面和两边，太陡就滑下来，出了信封就掉到桌上。
// 坐标是信封正面朝人时的米：x 右，y 上，z 朝人。
import { BASE, LIT, CAM, EYES, EYE } from './world.js'
import { grid, program, texture, update, swarm } from './gl.js'
import { EW, EH } from './letter.js'
import { random, clamp, mix } from './water.js'
const NX = 132, NY = 104, W = .285, H = .2245, DX = W / NX, LIFT = .0030, MAX = 420, f = x => x.toFixed(5)
const VS = `layout(location=0) in vec2 a; uniform sampler2D uH; uniform mat3 uR; uniform vec3 uPos; uniform float uK; out vec2 vUv; out vec3 vPos;\n` + CAM + `void main(){ vUv = a; vec4 h = textureLod(uH, a, 0.); vPos = uPos + uR * (vec3((a - .5) * vec2(${f(W)}, ${f(H)}), h.r + h.b) * uK); gl_Position = seen(vPos); }`
const FS = BASE + LIT + EYES + `in vec2 vUv; in vec3 vPos; out vec4 o; uniform sampler2D uH; uniform mat3 uR; uniform float uShade, uAir; uniform vec3 uSun;
float fluff(vec2 p){ return cloud(p * 22.) * .5 + cloud(p * 61.) * .32 + cloud(p * 150.) * .18; }
float top(vec2 p){ vec4 h = texture(uH, p); return h.r + h.b + ((fluff(p) - .5) * .0015 + (cloud(p * 330.) - .5) * .00030) * smoothstep(.0002, .0022, h.r); }
void main(){ vec4 h = texture(uH, vUv); float d = h.r + (fluff(vUv) - .55) * .0016 * smoothstep(.004, .0006, h.r);
  if (uShade > .5) { if (uAir > .5 && h.b < .001) discard; float s = 0.; vec2 q = uSun.xy / uSun.z / vec2(${f(W)}, ${f(H)}); for (int i = 1; i < 9; i++) { float t = float(i) * .0011; vec4 k = texture(uH, vUv + q * t); s = max(s, k.r + (uAir > .5 ? 0. : k.b - h.b) - t - .0002); } float near = smoothstep(.0001, .0022, h.g) * .34; float sh = 1. - max(.50 * smoothstep(0., .0014, s), near); o = vec4(mix(vec3(sh), vec3(1.), .12 * vec3(0., .3, 1.)), 1.); return; }
  float al = smoothstep(.00006, .00125, d); if (al < .01) discard;
  vec2 e = vec2(.9 / ${f(NX)}, .9 / ${f(NY)}) * .5; float hx = top(vUv + vec2(e.x, 0.)) - top(vUv - vec2(e.x, 0.)), hy = top(vUv + vec2(0., e.y)) - top(vUv - vec2(0., e.y));
  vec3 nl = normalize(vec3(-hx / (2. * e.x * ${f(W)}), -hy / (2. * e.y * ${f(H)}), 1.)), N = uR[2], n = normalize(uR * nl), V = normalize(EYE - vPos);
  float s = 0.; vec2 q = uSun.xy / uSun.z / vec2(${f(W)}, ${f(H)}); for (int i = 1; i < 8; i++) { float t = float(i) * .0009; vec4 k = texture(uH, vUv + q * t); s = max(s, k.r + k.b - h.r - h.b - t); } s = 1. - .62 * smoothstep(0., .0012, s);
  float hole = clamp((h.g - h.r) * 210., 0., .55); vec3 sun = normalize(uR * uSun), li = mix(shade(n), shade(normalize(n + N * 1.2)), .55);
  li = mix(vec3(dot(li, vec3(.33))), li, .52); float lit = max(0., dot(n, sun)) * s; vec3 c = vec3(.86, .92, 1.0) * li * mix(vec3(1.), spot(vPos), .8) * (1. - hole * .7) * mix(vec3(.42, .56, .86), vec3(1.), .25 + .75 * s) * (.52 + .72 * lit);
  vec2 g = vUv * vec2(${f(W / .00042)}, ${f(H / .00042)}), id = floor(g); float r = hash(id); vec3 m = normalize(n + (vec3(hash(id + 3.1), hash(id + 7.7), hash(id + 13.3)) - .5) * 1.5);
  if (r > .82) c += pow(max(0., dot(reflect(-V, m), sun)), 40.) * 5. * vec3(1., .95, .85) * smoothstep(.5, .15, length(fract(g) - .5)) * s;
  o = vec4(finish(c), 1.) * al; }`
// 飞起来的雪粉
const PVS = `layout(location=0) in vec2 a; layout(location=1) in vec4 i; layout(location=2) in vec4 j; out vec2 vQ; out vec3 vP; out float vA;\n` + CAM + `void main(){ vQ = a; vA = j.x; vP = i.xyz + (uX * a.x + uU * a.y) * i.w; gl_Position = seen(vP); }`
const PFS = BASE + LIT + EYES + `in vec2 vQ; in vec3 vP; in float vA; out vec4 o; uniform vec3 uX, uU, uF; void main(){ float r = length(vQ); if (r > 1.) discard; r += (cloud(vP.xz * 900.) - .5) * .7; vec3 n = normalize(uX * vQ.x + uU * vQ.y - uF * sqrt(max(.05, 1. - r*r))); o = vec4(finish(vec3(.86, .92, 1.) * vec3(dot(mix(shade(n), shade(vec3(0,0,1)), .4), vec3(.33))) * (.7 + .4 * n.z)), 1.) * vA * (1. - smoothstep(.45, 1., r)); }`
const tools = gl => ({ p: program(gl, VS, FS), q: program(gl, PVS, PFS), mesh: grid(gl, NX - 1, NY - 1), dots: swarm(gl, 2, MAX), tex: texture(gl, { w: NX, h: NY, format: 'rgba16f', data: new Float32Array(NX * NY * 4) }) })
const X = i => (i / (NX - 1) - .5) * W, Y = j => (j / (NY - 1) - .5) * H, inside = (x, y) => Math.min(EW / 2 - Math.abs(x), EH / 2 - Math.abs(y))

export class Snow {
  // k：盖了多少，0 还没下，1 盖满
  constructor(k = 1) {
    const n = NX * NY; this.h = new Float32Array(n); this.b = new Float32Array(n); this.out = new Float32Array(n * 4); this.data = new Float32Array(MAX * 8); this.bits = []; this.tilt = 0
    const r = random(5), N = Array.from({ length: 9 }, (_, i) => [33 * 1.5 ** i, .62 ** i, r() * 9]), wave = (x, y) => { let v = 0; for (const [f, a, p] of N) v += a * Math.sin(x * f + p) * Math.cos(y * f * 1.13 + p * 2.1); return v }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const x = X(i), y = Y(j), q = j * NX + i, d = inside(x, y) + wave(x * 3, y * 3) * .0012; this.b[q] = inside(x, y) > 0 ? LIFT : 0
      const drift = 1.16 - 1.02 * Math.hypot((x - .004) / .128, (y - .004) / .097) ** 2.7 + wave(x * .8 + .3, y * .8) * .20; this.h[q] = d > -.0005 ? Math.max(0, Math.min(1, drift) * (.0060 + wave(x, y) * .0013) * Math.min(1, Math.max(0, d) / .012) ** .6) : 0
    }
    for (let q = 0; q < 900; q++) { const a = r() * 6.283, z = .6 + r() * .75; this.add(Math.cos(a) * z * EW / 2, Math.sin(a) * z * EH / 2, r() ** 4 * .0022) }
    this.start = this.sum(); this.full = this.h.slice(); this.seed = Float32Array.from({ length: n }, (_, q) => clamp(.5 + .5 * wave(X(q % NX) * 1.7, Y(q / NX | 0) * 1.7))); if (k < 1) this.grow(k); this.dirty = 1
  }
  // 一点点落满：先这里一块那里一块，再连成片
  grow(k) { for (let q = 0; q < this.h.length; q++) this.h[q] = this.b[q] ? this.full[q] * clamp(k * 1.7 - this.seed[q] * .7) : 0; this.dirty = 1 }
  sum() { let s = 0; for (let q = 0; q < this.h.length; q++) if (this.b[q] > 0) s += this.h[q]; return s }
  get left() { return this.sum() / this.start }
  add(x, y, v) { const i = (x / W + .5) * (NX - 1), j = (y / H + .5) * (NY - 1), a = i | 0, b = j | 0; if (a < 0 || b < 0 || a >= NX - 1 || b >= NY - 1) return; const u = i - a, w = j - b, k = b * NX + a, { h } = this; h[k] += v * (1 - u) * (1 - w); h[k + 1] += v * u * (1 - w); h[k + NX] += v * (1 - u) * w; h[k + NX + 1] += v * u * w }
  toss(x, y, a, sp, up, r) { if (this.bits.length < MAX - 40) this.bits.push({ x, y, z: LIFT + .004, u: Math.cos(a) * sp, v: Math.sin(a) * sp, w: up, r }) }
  // 落到桌上那一下，边上扬起一圈雪粉
  puff(n = 120) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, c = Math.cos(a), s = Math.sin(a), k = Math.min(EW / 2 / Math.abs(c || 1e-3), EH / 2 / Math.abs(s || 1e-3)) * (.80 + Math.random() * .16); this.toss(c * k, s * k, a + (Math.random() - .5), .08 + Math.random() * .34, .06 + Math.random() * .30, .0004 + Math.random() ** 3 * .0013) } }
  push(x0, y0, x1, y1, R = .0150) {
    let pushed = false
    const { h } = this, len = Math.hypot(x1 - x0, y1 - y0), n = Math.min(60, Math.max(1, Math.ceil(len / (R * .3)))), ux = len ? (x1 - x0) / len : 0, uy = len ? (y1 - y0) / len : 0
    for (let s = 1; s <= n; s++) {
      const cx = x0 + (x1 - x0) * s / n, cy = y0 + (y1 - y0) * s / n, at = (v, S, M) => clamp((v / S + .5) * M, 0, M - 1), i0 = Math.floor(at(cx - R, W, NX)), i1 = Math.ceil(at(cx + R, W, NX)), j0 = Math.floor(at(cy - R, H, NY)), j1 = Math.ceil(at(cy + R, H, NY)); let v = 0
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(X(i) - cx, Y(j) - cy) / R; if (d > 1) continue; const k = j * NX + i, keep = .00002 + .0070 * Math.max(0, d - .70) ** 1.5, t = Math.max(0, h[k] - keep) * .82; h[k] -= t; v += t }
      if (v <= 0) continue; pushed = true; const m = 26
      for (let q = 0; q < m; q++) { const a = Math.random() * 6.283, c = Math.cos(a), z = Math.sin(a), w = Math.max(0, c * ux + z * uy), g = R * (1.02 + Math.random() * .42); if (Math.random() > .18 + w) { q -= .55; continue } this.add(cx + c * g, cy + z * g, v * .66 / m) }
      if (len > .001) for (let q = 0; q < Math.min(5, 1 + v * 60); q++) { const a = Math.atan2(uy, ux) + (Math.random() - .5) * 2.2; this.toss(cx + Math.cos(a) * R, cy + Math.sin(a) * R, a, .05 + Math.random() * .22, .10 + Math.random() * .34, .0003 + Math.random() ** 3 * .0012) }
    }
    this.dirty = 1
    return pushed && len > 0
  }
  // 太陡就滑：一格一格和邻居比，超过安息角就往低处挪。tilt 是信封被拿起来时往下滑的力
  step(dt) {
    const { h, b, tilt } = this; let moved = 0
    if (this.dirty || tilt) for (let it = 0; it < 3; it++) { const T = DX * .95, slide = -tilt * DX * 2.6; for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) { const k = j * NX + i; for (let e = 0; e < 2; e++) { const q = e ? k + NX : k + 1, d = h[k] + b[k] - h[q] - b[q] + (e ? slide : 0); if (d > T && h[k] > 0) { const m = Math.min(h[k], (d - T) * .27); h[k] -= m; h[q] += m; if (m > moved) moved = m } else if (d < -T && h[q] > 0) { const m = Math.min(h[q], (-d - T) * .27); h[q] -= m; h[k] += m; if (m > moved) moved = m } } } }
    if (tilt) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, off = b[k] === 0; if (!off && j >= 13) { h[k] *= 1 - Math.min(.5, dt * tilt * .55); continue }
      if (h[k] > .0004 && Math.random() < .11 && this.bits.length < MAX - 40) this.bits.push({ x: X(i), y: Y(j), z: off ? 0 : LIFT, u: (Math.random() - .5) * .08, v: -.1 - Math.random() * .25, w: .02, r: .0005 + Math.random() ** 2 * .0014, fall: 1 }); h[k] *= off ? 0 : .5
    }
    this.moving = tilt > 0 || moved > 0; if (moved < 2e-6) this.dirty = 0
    for (const p of this.bits) { p[p.fall ? 'v' : 'w'] -= (p.fall ? 5 : 3.2) * dt; p.x += p.u * dt; p.y += p.v * dt; p.z += p.w * dt; if (!p.fall && p.w < 0 && p.z < (inside(p.x, p.y) > 0 ? LIFT : 0) + .0008) { this.add(p.x, p.y, p.r * .16); p.dead = 1; this.dirty = 1 } if (p.y < -.8) p.dead = 1 }
    this.bits = this.bits.filter(p => !p.dead)
  }
  upload(gl, T) {
    if (T.who === this && !this.dirty && !this.moving) return; T.who = this; const { h, b, out } = this
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; let s = 0, n = 0; for (let v = -4; v <= 4; v += 2) { const y = j + v; if (y < 0 || y >= NY) continue; for (let u = -4; u <= 4; u += 2) { const x = i + u; if (x < 0 || x >= NX) continue; s += h[y * NX + x]; n++ } } out[k * 4] = h[k]; out[k * 4 + 1] = s / n; out[k * 4 + 2] = b[k]; out[k * 4 + 3] = 1 }
    update(gl, T.tex, out)
  }
  // Q P k：信封正面朝人的朝向、位置、大小
  draw(world, Q, P, k) {
    const { gl } = world, T = world.tool('snow', tools), key = world.art.scene.themes[world.s.theme].key, v = key.pos.map((c, i) => c - P[i]), sun = [0, 1, 2].map(c => Q[c * 3] * v[0] + Q[c * 3 + 1] * v[1] + Q[c * 3 + 2] * v[2]); if (sun[2] < .1) sun[2] = .1
    this.upload(gl, T); const o = { uH: T.tex.t, uR: Q, uPos: P, uK: k, uSun: sun }
    gl.blendFunc(gl.DST_COLOR, gl.ZERO); world.use(T.p, P, { ...o, uShade: 1, uAir: P[2] > .008 ? 1 : 0 }); T.mesh.draw(); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT); world.use(T.p, P, { ...o, uShade: 0 }); T.mesh.draw(); gl.disable(gl.DEPTH_TEST)
    if (!this.bits.length) return
    let n = 0; for (const p of this.bits) { if (n >= MAX) break; const o = n++ * 8, d = this.data; for (let c = 0; c < 3; c++) d[o + c] = P[c] + (Q[c] * p.x + Q[3 + c] * p.y + Q[6 + c] * p.z) * k; d[o + 3] = p.r * k; d[o + 4] = 1 } world.use(T.q, P, {}); T.dots.draw(this.data, n)
  }
}
