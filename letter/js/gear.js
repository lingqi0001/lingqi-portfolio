// 信封的四种拆法：拨雪、绕绳、火漆、撕口。每种管自己怎么封、怎么拆，只算自己的东西，颜色跟着样子（SKINS）走。
// 坐标是信封背面朝人时的米：x 右，y 上，z 朝人，原点在信封正中。world.envelope 在几个地方叫它们画：behind mid onLid over front。
// 封口：begin → 手指 press / drag / lift → closed；不想动手就 auto()。拆：同样的手势，ready 以后才能掀封盖；nudge() 是点一下，帮着走一截。
import { BASE, LIT, SURF, CAM, EYES, SHEET_VS, FLATBEND, mul, rx, ry, rz, add, inv, orient, rgb } from './world.js'
import { program, texture, swarm, grid } from './gl.js'
import { EW, EH, FLAP, SKINS, PINK, BLUSH, flake } from './letter.js'
import { board, random, petal, daisy, leaf, plum, star4, circle, P2 } from './press.js'
import { Tube, smoothPts } from './tube.js'
import { Wax, FULL } from './wax.js?v=1227i'
import { Snow } from './snow.js?v=1228g'
import { clamp, mix, smooth } from './water.js'
const { PI, sin, cos, abs, min, max, hypot, random: any } = Math, tubes = w => w.tool('tube', gl => new Tube(gl))
export const OPENS = [['snow', '拨雪'], ['string', '绕绳'], ['wax', '火漆'], ['tear', '撕口']]

// ---------- 火漆 ----------
const TIP = -FLAP + .0125, MID = [0, EH / 2 + TIP], REST = .0021, HOVER = .030, LIP = .030, BRASS = [.62, .40, .15], WOOD = [.16, .07, .032], RING = [.90, .84, .70]
class WaxGear {
  constructor(skin, sealed, mark) { Object.assign(this, { skin, lid: true, wax: new Wax(skin, mark), full: 0, st: sealed ? 'done' : 'idle', closed: sealed, t: 0, z: .2, tw: .5, fall: 0, at: [0, 0], drip: null, touch: 0, sunk: 0, lean: 0, spoon: 0, y0: 0, y1: 0 }); this.wax.edge = [-.0125, FLAP / (EW / 2), 0]; if (sealed) this.cast = this.wax.cast() }
  get tip() { return { pour: this.full > .05 ? '停在一处，攒够一团蜡' : '按住勺子，拖到哪滴到哪', hover: '按住章，一直压到底', press: '按住章，一直压到底', stuck: '往上提，把章拿起来' }[this.st] || '' }
  begin() { this.st = 'pour' }
  auto() { this.free = 1 }
  // 不满意：把这块蜡整个揭掉，从头滴
  get redo() { return !this.free && (this.wax.vol > 0 && this.st === 'pour' || this.st === 'wait' || this.st === 'come' || this.st === 'hover') }
  again() { this.done(); this.closed = false; this.st = 'peel'; this.t = 0; this.drip = null; this.touch = 0; this.full = 0; this.free = 0; this.wax.hot = 0 }
  fresh0() { const wax = new Wax(this.skin); wax.edge = this.wax.edge; Object.assign(this, { wax, st: 'pour', t: 0, z: .2, tw: .5, fall: 0, lean: 0, sunk: 0, at: [0, 0], from: null, run: 0, got: 0, beat: 0, c0: null }) }
  press(p) { if (this.st === 'peel') return; this.touch = 1; if (this.st === 'pour') { this.drip = p; this.fresh = this.lean < .3 } if (p) { this.y0 = this.y1 = p[1]; this.x0 = this.x1 = p[0]; this.c0 = [...this.wax.c] } if (this.st === 'hover') this.st = 'press' }
  drag(a, b) { if (!b) return; if (this.drip) this.drip = b; this.y1 = b[1]; this.x1 = b[0] }
  lift() { this.drip = null; this.touch = 0 }
  // near：镜头凑近多少；章压得越深越近
  get near() { return this.st === 'press' || this.st === 'stuck' ? this.sunk : 0 }
  step(dt, { buzz }) {
    if (this.cast) { for (let i = 0; i < 2 && this.cast; i++) if (this.cast.next().done) this.cast = null; return }
    const w = this.wax; let { st } = this; this.t += dt; const ease = k => 1 - Math.exp(-dt * k)
    if (st === 'peel') { this.fall = this.lean = 0; if (this.t > .5) this.fresh0(); return }
    if (st === 'pour') {
      const p = this.drip || this.free && [MID[0] + .004 * sin(this.t * 5), MID[1] + .003 * cos(this.t * 4)]
      if (p) {                                                                                   // 在正中附近往中间收一收，好看；拖远了就完全听手指的
        const q = [p[0] - MID[0], p[1] - MID[1] + (this.free ? 0 : .010)], r = hypot(...q), k = .35 + .65 * smooth(.009, .022, r), to = [clamp(q[0] * k, -.046, .046), clamp(q[1] * k, -.044, .040)], d = to.map((v, i) => (v - this.at[i]) * ease(10)), l = hypot(...d), m = min(1, .075 * dt / max(1e-6, l)); if (this.fresh) { this.at = to; this.fresh = 0 } else this.at = this.at.map((v, i) => v + d[i] * m)
      }
      this.lean += ((p ? 1 : 0) - this.lean) * ease(p ? 5 : 8)                                   // 勺子先歪过来，歪够了蜡才流
      const run = smooth(.62, .98, this.lean); this.fall = run > 0 ? min(1, this.fall + dt * 6) : max(0, this.fall - dt * 6)
      if (run > 0 && this.fall >= 1) {
        const v = w.vol; w.pour(...this.at, (this.free ? .12 : .050) * (.3 + .7 * run) * dt, ...this.from || this.at); this.got = (this.got || 0) + w.vol - v; this.from = this.at; this.beat = (this.beat || 0) + dt
        if (this.beat >= .05) { this.beat = 0; w.note(...this.at, this.got, this.run); this.got = 0; this.run = 1; const [x, y, m] = w.heap(); this.full = min(1, m / FULL); w.c = [x, y]; buzz(3) }
      } else { this.from = null; this.run = 0 }
      if (this.full >= 1 || w.vol > FULL * 3.2) { this.st = 'wait'; this.drip = null; this.t = 0; this.hub = [...w.c] }                   // 一处攒够了盖章的量，或者整勺倒完
    } else { this.fall = max(0, this.fall - dt * 6); this.lean += (0 - this.lean) * ease(8) }
    this.spoon = clamp(this.spoon + (this.st === 'pour' ? 1 : this.t > .25 ? -1 : 0) * dt / .5)
    if (st === 'wait' && this.t > .7) { this.st = 'come'; this.t = 0 }
    if (st === 'come') { const v = min(1, this.t / .55), e = 1 - (1 - v) ** 3; this.z = mix(.2, HOVER, e); this.tw = mix(.5, .10, e); if (v >= 1) { this.st = 'hover'; this.t = 0 } }
    if (st === 'hover') { this.z += (HOVER + .0016 * sin(this.t * 2.4) - this.z) * ease(8); this.tw = .10 + .03 * sin(this.t * 1.7); if (this.free) this.st = 'press' }
    if (st === 'press') {                                                                       // 按着才往下走；碰到蜡就慢下来，松手会退回去
      const on = this.touch || this.free, soft = this.sunk > .5; this.sunk = clamp(this.sunk + (on ? soft ? .55 : 1.5 : -1.8) * dt)
      if (this.touch && !soft && this.c0) { const m = this.hub, d = [this.c0[0] + this.x1 - this.x0 - m[0], this.c0[1] + this.y1 - this.y0 - m[1]], r = hypot(...d), k = smooth(.002, .007, r) * min(1, .009 / max(.009, r)); w.c = [m[0] + d[0] * k, m[1] + d[1] * k] }          // 落下去之前还能挪一挪，离正中不远就自己对准
      this.z = this.sunk < .5 ? mix(HOVER, .0056, smooth(0, .5, this.sunk)) : mix(.0056, REST, (this.sunk - .5) * 2); this.tw = .10 * (1 - this.sunk) + (soft && on ? .012 * sin(this.t * 31) * (1 - this.sunk) : 0)
      if (this.z < .0058 && on) w.stamp(this.z - .0001); if (soft && on && (this.tick = (this.tick || 0) + dt) > .09) { this.tick = 0; buzz(5) }
      if (this.sunk >= 1) { w.press = 1; buzz(30); this.st = 'stuck'; this.t = 0; this.y0 = this.y1 } else if (!on && this.sunk <= 0) { this.st = 'hover'; this.t = 0 }
    }
    if (st === 'stuck') {                                                                       // 蜡粘着章：先扯不动，过了劲才「啵」一下松开
      const pull = this.free ? max(0, this.t - .4) * .04 : this.touch ? max(0, this.y1 - this.y0) : 0; this.z += (REST + min(.0016, pull * .11) - this.z) * ease(20); this.tw = pull * 6 * sin(this.t * 40) * .12
      if (pull > .014) { this.st = 'lift'; this.t = 0; this.z0 = this.z; buzz(22) }
    }
    if (st === 'lift') { const v = min(1, this.t / .7); this.z = this.z0 + .2 * v * v; this.tw = -.3 * v; if (v >= 1) { this.st = 'rest'; this.t = 0 } }
    if (st === 'rest' && this.t > .8) { w.t.fill(0); w.hot = 0; w.dirty = 1; this.st = 'done'; this.closed = true }
    w.step(dt); for (const p of w.parts || []) p.step?.(dt)
  }
  // 掰：先只是裂纹往外爬，到头才断开。返回封盖这时候能到的角度
  hold(q, buzz) { const w = this.wax; if (w.parts) return q; this.done(); w.crack = -1; w.from = [w.c[0] + .002, w.c[1] + .0125]; const r = min(.034, q * .040); if (Math.floor(r / .005) > Math.floor(w.reach / .005)) buzz(5); w.reach = max(w.reach, r); if (w.reach >= .033) { this.snap(buzz); return q } return q * .16 }
  nudge(buzz) { const w = this.wax; this.hold(min(1, w.reach / .040 + .32), buzz); return !!w.parts }
  done() { while (this.cast) if (this.cast.next().done) this.cast = null }
  snap(buzz) {
    if (this.wax.parts) return; this.done(); buzz(35); const { wax } = this, r = random(8), line = x => -.0025 + abs(x) * .9; wax.crack = -1
    wax.parts = wax.seed.map(([sx, sy], i) => {
      const x = sx + wax.c[0], y = sy + wax.c[1]
      const on = i % 3 === 1 && hypot(sx, sy) > .004 ? 'air' : y > line(x) - .004 ? 'lid' : 'bag', v = [sx * 9 + (r() - .5) * .12, .10 + r() * .28, .12 + r() * .3], w = [(r() - .5) * 22, (r() - .5) * 22, (r() - .5) * 16], a = [0, 0, 0], p = { i, on }
      p.pose = F => {
        if (on === 'lid') return [F.Rf, lidAt(F)]; if (on === 'bag') return [F.Q, bagAt(F)]; const off = (R, o, k) => add(o, [R[0] * x + R[3] * y, R[1] * x + R[4] * y, R[2] * x + R[5] * y], k)
        if (!p.pos) { p.pos = off(F.Q, bagAt(F), 1); p.R = F.Q; p.u = [v[0], -.25 - .2 * v[2], v[1] * 1.6] } const R = mul(p.R, mul(rz(a[2]), mul(rx(a[0]), ry(a[1])))); return [R, off(R, p.pos, -1)]
      }
      p.step = dt => { if (on !== 'air' || !p.pos || p.gone) return; p.u[2] -= 5.5 * dt; for (let q = 0; q < 3; q++) { p.pos[q] += p.u[q] * dt; a[q] += w[q] * dt } if (p.pos[2] < -.4) p.gone = 1 }
      return p
    })
    wax.parts.push({ i: 100, on: 'lid', pose: F => [F.Rf, lidAt(F)] }, { i: 101, on: 'bag', pose: F => [F.Q, bagAt(F)] })        // 章外面拖出去的蜡
  }
  part(w, F, on) { const { wax } = this; if (wax.parts) wax.draw(w, F, lidAt(F), F.Rf, wax.parts.filter(p => p.on === on)) }
  onLid(w, F) { this.part(w, F, 'lid') }
  mid(w, F) { this.part(w, F, 'bag') }
  over(w, F) {
    const { wax, st, at, fall } = this, n = [F.Rf[6], F.Rf[7], F.Rf[8]], c = (x, y) => F.tip([x, TIP + y, .0002]); this.closed && this.done()
    if (wax.parts) this.part(w, F, 'air'); else if (st === 'peel') { const u = this.t / .5, e = u * u; wax.draw(w, F, add(lidAt(F), n, .003 + .10 * e).map((v, i) => v + F.Rf[i] * .22 * e), mul(F.Rf, mul(rz(-.5 * e), ry(.9 * e)))) } else if (wax.vol > 0 && F.flap < 1.5) wax.draw(w, F, lidAt(F), F.Rf)
    if (fall > 0 && st !== 'idle') { const on = st === 'pour' && this.lean > .62, lo = on ? LIP - (LIP - .003) * fall : .003, hi = on ? LIP : .003 + (LIP - .003) * fall, pts = [], col = SKINS[this.skin].wax.map(v => v * 1.5); for (let i = 0; i <= 24; i++) { const z = lo + (hi - lo) * i / 24; pts.push(add(c(at[0] + .0010 * sin(z * 90 + w.s.time * 4) * i / 24, at[1]), n, z)) } tubes(w).draw(w, F.P, pts, .00125, col, col, { twist: 0 }) }
    const show = st === 'pour' && (this.drip || this.full > 0) ? this.full : st === 'press' ? this.sunk : st === 'hover' ? 0 : null
    if (show != null && !this.free) {                                                             // 绕一圈的线：走满就够了
      const tint = SKINS[this.skin].wax.map(v => v * 1.3), o = st === 'pour' ? at : this.hub, arc = (k, r) => Array.from({ length: 2 + Math.ceil(62 * k) }, (_, i, a) => { const t = PI / 2 - 2 * PI * k * i / (1 + Math.ceil(62 * k)); return add(c(o[0] + r * cos(t), o[1] + r * sin(t)), n, .0012) }), T = tubes(w)
      T.draw(w, F.P, arc(1, .0225), .00016, RING, RING, { twist: 0 }); if (show > .01) T.draw(w, F.P, arc(show, .0225), .00085, tint, tint, { twist: 0 })
    }
    if (this.spoon > 0) {                                                                        // 铜勺：勺口对着手指，歪过来才倒得出
      const e = 1 - smooth(0, 1, this.spoon), R = mul(F.Rf, mul(rz(.55), ry(-.12 - 1.0 * this.lean))), v = (x, y, z) => [0, 1, 2].map(i => R[i] * x + R[3 + i] * y + R[6 + i] * z), lip = v(-.0108, 0, .0098), o = add(c(at[0] + .10 * e, at[1] + .07 * e), n, LIP + .05 * e), p = o.map((q, i) => q - lip[i]), h = (x, z) => p.map((q, i) => q + v(x, 0, z)[i])
      w.shadow(w.corners(F.Rf, p, .003, .003), { o: c(0, 0), R: F.Rf }, .5, .0100); wax.ladle(w, p, R); tubes(w).draw(w, F.P, [h(.0098, .0092), h(.016, .0108), h(.026, .0125), h(.05, .0150)], .0013, BRASS, BRASS, { twist: 0 }); tubes(w).draw(w, F.P, [h(.036, .0136), h(.06, .0160), h(.13, .0200)], .0036, WOOD, WOOD, { twist: 0 })
    }
    if (st === 'come' || st === 'hover' || st === 'press' || st === 'stuck' || st === 'lift') { const p = add(c(...wax.c), n, this.z + .0016), R = mul(F.Rf, mul(rz(this.tw), rx(st === 'lift' ? -.25 * min(1, this.t) : 0))); w.shadow(w.corners(F.Rf, p, .003, .003), { o: c(0, 0), R: F.Rf }, .8, .0110); wax.brass(w, p, R) }
  }
}
const lidAt = F => F.tip([0, TIP, .0004]), bagAt = F => F.at([0, EH / 2 + TIP, .0013 + .0006])

// ---------- 拨雪：正面盖着雪，背面是同色的火漆 ----------
class SnowGear extends WaxGear {
  constructor(skin, sealed, mark) { super(skin, sealed, mark); if (sealed) this.snow = new Snow(1) }
  // 挑信封时先落一场给人看，还能拨着玩；装信之前滑掉。口子里露着信纸，那块不落
  show(dt) {
    if (!this.demo) { const s = this.demo = new Snow(0); this.age = 0; for (let j = 0, q = 0; j < 104; j++) for (let i = 0; i < 132; i++, q++) { const x = (i / 131 - .5) * .285, y = (j / 103 - .5) * .2245; s.full[q] *= smooth(.004, .016, EH / 2 - FLAP * (1 - abs(x) / (EW / 2)) - y) } }
    const s = this.demo; this.age += dt; const k = smooth(.25, 2.0, this.age)
    if (!this.played && this.age < 2.1) s.grow(k * .9)
    if (this.age < 2.0) for (let i = 0; i < 4; i++) s.bits.push({ x: (any() - .5) * EW, y: (any() - .62) * EH, z: .05 + any() * .05, u: (any() - .5) * .03, v: (any() - .5) * .03, w: -.12, r: .0004 + any() ** 3 * .0012 })
    s.step(dt)
  }
  play1(a, b) { if (a && b && this.demo && !this.demo.tilt) { this.played = 1; this.demo.push(...a, ...b) } }
  pack() { if (this.demo) this.demo.tilt = 8; this.packed = 1 }
  over(w, F) { super.over(w, F); this.demo?.draw(w, F.Q, F.P, F.k) }
  cover(k) { this.snow ||= new Snow(0); this.snow.grow(k) }                                     // 寄出去的路上慢慢落满
  brush(a, b) { if (a && b) return this.snow?.push(...a, ...b) }
  get swept() { return !this.snow || this.snow.left < .42 }
  step(dt, hand) { super.step(dt, hand); if (this.st === 'idle' && !this.packed && !this.snow && (hand.pick || this.demo && !this.demo.tilt)) this.show(dt); else if (this.demo) { this.demo.step(dt); if (this.demo.left < .03 && !this.demo.bits.length) this.demo = null }
    const s = this.snow; if (!s) return; s.step(dt); if (s.tilt && !s.bits.length && s.left < .02) this.snow = null }
  front(w, F) { this.snow?.draw(w, mul(F.Q, ry(PI)), F.P, F.k) }
}

// ---------- 绕绳：两颗纸扣，绳子一头拴在下面那颗，8 字形绕 ----------
const A = [0, EH / 2 - FLAP + .0165], B = [0, A[1] - .0420], RB = .0108, MY = (A[1] + B[1]) / 2, N = 34, TURNS = 2, GIVE = .08, RAD = .00115, FREE = .054, STEP = 150
const WOUND = Array.from({ length: STEP * TURNS + 1 }, (_, i) => { const t = PI + i / STEP * 2 * PI, k = i / STEP; return [(.0166 + k * .0010) * sin(t) * cos(t), MY + (.0282 + (k % 1) * .0004) * cos(t), .0026 + k * .0011 + .0006 * sin(t * 2)] })
const LEN = [0]; for (let i = 1; i < WOUND.length; i++) LEN[i] = LEN[i - 1] + hypot(...WOUND[i].map((v, q) => v - WOUND[i - 1][q])); const TOTAL = LEN.at(-1)
const DISK = BASE + LIT + SURF + `uniform vec3 uGoldC, uBody; void main(){ vec2 p = (vUv - .5) * 2.; float r = length(p), al = 1. - smoothstep(.955, 1., r); if (al < .01) discard; vec3 V = normalize(EYE - vPos), N = normalize(vN), T = normalize(vTan), B = cross(N, T); vec2 d = p / max(r, .001);
  float riv = 1. - smoothstep(.335, .365, r); vec4 pm = texture(uPaper, vUv * .4); vec2 f = d * (.9 * smoothstep(.86, 1., r) - .28 * exp(-pow((r - .72) / .03, 2.)) + .28 * exp(-pow((r - .66) / .03, 2.))) + (pm.rg * 2. - 1.) * .5; vec2 g = p / .35 * .95; vec3 n = normalize(N + T * mix(f.x, g.x, riv) + B * mix(f.y, g.y, riv)), R = reflect(-V, n);
  float ao = 1. - .5 * exp(-pow((r - .38) / .05, 2.)) * (1. - riv); vec3 c = uBody * (.8 + .3 * pm.b) * shade(n) * spot(vPos) * ao + glow(uEnvC, R) * schlick(.04, dot(n, V)) * .4; vec3 m = around(uEnvA, R) * .5 + around(uEnvB, R) * .5; m = mix(vec3(dot(m, vec3(.33))), m, .4) * uGoldC * 1.4 + uGoldC * shade(n) * .3; o = vec4(finish(mix(c, m, riv)), 1.) * al * uAlpha; }`
class StringGear {
  constructor(skin, sealed) {
    Object.assign(this, { skin, lid: true, play: sealed, closed: sealed, wound: sealed ? TOTAL : 0, flip: 1, off: 0, gone: 0, grab: null, spin: 0, turned: 0, tug: 0 }); const S = SKINS[skin]; this.col = S.rope.map(rgb); this.disk = rgb(S.disk); this.gold = rgb(S.gold)
    const e = this.end(), L = this.slack; this.P = Array.from({ length: N }, (_, i) => { const t = i / (N - 1); return sealed ? [e[0] + .012 * sin(t * 3), e[1] - t * L, .0035] : [e[0] + L * .72 * sin(t * 1.5), e[1] - L * .50 * t * (1.25 - t * .55) + .010 * sin(t * 5), .0032] }); this.V = this.P.map(p => [...p])
  }
  get tip() { return this.closed ? '捏住穗子，往外拉' : '捏住穗子，绕着纸扣画圈' }
  get slack() { return FREE + (TOTAL - this.wound) * GIVE }
  get ready() { return this.off && !this.grab }
  // 已经绕上去的那截到哪了
  walk(l) { let a = 1, b = LEN.length - 1; while (a < b) { const m = a + b >> 1; LEN[m] < l ? a = m + 1 : b = m } const k = clamp((l - LEN[a - 1]) / (LEN[a] - LEN[a - 1])), p = WOUND[a - 1], q = WOUND[a]; return [a, [(p[0] + (q[0] - p[0]) * k) * this.flip, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]] }
  end() { return this.walk(this.wound)[1] }
  begin() { this.on = 1 }
  auto() { this.free1 = 1 }
  press(p) { if (p && !this.off) { this.grab = p; this.a = null; this.tug = 0 } }
  drag(a, b) { if (this.grab && b) this.grab = b }
  lift() { this.grab = null }
  nudge() { this.tug = .42 }
  snap() { this.off = 1; this.gone = 9 }
  // 手指绕着两颗扣子转了多少，绳子就缠上去多少；倒着转会松开
  wind(p, dt, buzz) {
    const a = Math.atan2(p[1] - MY, p[0]), r = hypot(p[0], p[1] - MY); if (r < .008) return; if (this.a == null) { this.a = a; return } let d = a - this.a; d -= Math.round(d / 2 / PI) * 2 * PI; this.a = a
    if (abs(this.spin) < .5) { this.spin += d; if (abs(this.spin) >= .5) this.flip = this.spin > 0 ? 1 : -1; if (this.wound < .004) this.wound = clamp(abs(this.spin) * .004, 0, .004); return }
    const was = this.wound; this.wound = clamp(was + d * this.flip / (2 * PI) * TOTAL / TURNS * 1.08, .002, TOTAL); this.turned += abs(this.wound - was); if (this.turned > .055) { this.turned = 0; buzz(6) }
    if (this.wound > TOTAL * .985) { this.wound = TOTAL; this.closed = true; this.grab = null; this.free1 = 0; buzz(24) }
  }
  step(dt, { env, buzz, lying }) {
    if (this.gone > 2) return; const Q = orient(env), g = inv(Q, [0, 0, -9.8]), sub = 4, h = dt / sub, { P, V } = this, face = Q[8] > .9 && lying, under = Q[8] < -.5 && lying, low = face ? -env.z + .0014 : -9
    if (this.off) this.gone += dt
    let hand = this.grab; if (this.on && !this.closed && this.free1) { this.go = (this.go || 0) + dt * 9; hand = [.046 * sin(this.go) * this.flip, MY - .046 * cos(this.go)] }
    if (this.tug > 0) { this.tug -= dt; const e = this.end(); hand = [e[0] + (this.slack + .05) * .93, e[1] - .04] }
    if (hand && this.on && !this.closed) this.wind(hand, dt, buzz); if (this.closed && !this.play) hand = null
    const T = hand && [...hand, .010]; if (T && !this.play) { const e = this.end(), d = hypot(T[0] - e[0], T[1] - e[1]), m = this.slack * .97; if (d > m) { T[0] = e[0] + (T[0] - e[0]) * m / d; T[1] = e[1] + (T[1] - e[1]) * m / d } }
    for (let k = 0; k < sub; k++) {
      const seg = this.slack / (N - 1), damp = this.off ? .999 : face ? .975 : .9965, pin = this.off ? null : this.end()
      for (let i = pin ? 1 : 0; i < N; i++) { const p = P[i], v = V[i]; for (let q = 0; q < 3; q++) { const n = p[q] + (p[q] - v[q]) * damp + g[q] * h * h * .55; v[q] = p[q]; p[q] = n } }
      if (T) { const e = P[N - 1]; for (let q = 0; q < 3; q++) e[q] += (T[q] - e[q]) * .42 }
      for (let it = 0; it < 14; it++) {
        if (pin) { P[0][0] = pin[0]; P[0][1] = pin[1]; P[0][2] = pin[2] }
        for (let i = 1; i < N; i++) { const a = P[i - 1], b = P[i], x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6, e = (l - seg) / l * .5, wa = i === 1 && pin ? 0 : 1, wb = T && i === N - 1 ? 0 : 1, ka = wa ? wb ? e : 2 * e : 0, kb = wb ? wa ? e : 2 * e : 0; a[0] += x * ka; a[1] += y * ka; a[2] += z * ka; b[0] -= x * kb; b[1] -= y * kb; b[2] -= z * kb }
        for (let i = 2; i < N; i++) { const a = P[i - 2], b = P[i], x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6; if (l < seg * 1.86) { const e = (l - seg * 1.86) / l * .16; if (i > 2 || !pin) { a[0] += x * e; a[1] += y * e; a[2] += z * e } b[0] -= x * e; b[1] -= y * e; b[2] -= z * e } }      // 绳子有点硬，不会折成一团
        if (under) for (const p of P) p[2] = .0030; else if (!this.off || this.gone < .12) for (const p of P) { const f = abs(p[0]) < EW / 2 && abs(p[1]) < EH / 2 ? .0030 : low; if (p[2] < f) p[2] = f }
      }
      if (T && this.play && !this.off) { const e = this.end(), pull = hypot(T[0] - e[0], T[1] - e[1]) - this.slack * .985; if (pull > 0) { const u = min(pull * 2.5 + .0004, .72 * h); this.wound = max(0, this.wound - u); this.spin += u; if (this.spin > .055) { this.spin = 0; buzz(6) } if (this.wound <= .012) { this.off = 1; this.tug = 0; buzz(22) } } }
    }
  }
  button(w, F, c, lid, cap) {
    const S = lid ? c[1] - EH / 2 : c[1], z = cap ? .0058 : .0028, p = lid ? F.tip([c[0], S, z - .0013]) : F.at([c[0], S, z]), R = lid ? F.Rf : F.Q, r = RB * 2 * F.k; if (!cap) w.shadow(w.corners(R, p, .004, .004), { o: lid ? F.tip([0, S, .0006]) : F.at([0, S, .0020]), R }, .8, .0092)
    w.use(w.tool('disk', gl => program(gl, SHEET_VS, DISK)), p, { uSize: [r, r], uPivot: [0, 0], uR: R, uPos: p, uBend: FLATBEND, uPuff: 0, uAlpha: 1, uPaper: w.img('paper'), uGoldC: this.gold, uBody: this.disk }); w.quad.draw()
  }
  mid(w, F) { this.button(w, F, B, 0, 0) }
  onLid(w, F) { if (F.flap < 1.5) this.button(w, F, A, 1, 0) }
  over(w, F) {
    const [ca, cb] = this.col, T = tubes(w), key = w.art.scene.themes[w.s.theme].key, L = inv(F.Q, key.pos.map((c, i) => c - F.P[i])), on = p => abs(p[0]) < EW / 2 && abs(p[1]) < EH / 2, k = F.k, cap = () => { this.button(w, F, B, 0, 1); if (F.flap < 1.5) this.button(w, F, A, 1, 1) }
    // 绳子的影子：沿着灯的方向落在信封上
    const drop = p => { const z = clamp(p[2] - .0022, 0, .022); return F.at([p[0] - L[0] / max(.2, L[2]) * z, p[1] - L[1] / max(.2, L[2]) * z - z * .35, .0026]) }
    if (this.gone > 1.4) return cap(); const [i, e] = this.walk(this.wound), w0 = this.off || this.wound < .001 ? [] : [...WOUND.slice(0, i).map(p => [p[0] * this.flip, p[1], p[2]]), e], fr = smoothPts(this.P, 4)
    if (w0.length > 2) { T.draw(w, F.P, w0.map(drop), .0024 * k, ca, ca, { soft: .42 }); T.draw(w, F.P, w0.map(p => F.at(p)), RAD * k, ca, cb) } if (!this.off) cap()
    const out = fr.findIndex(p => !on(p)), near = out < 0 ? fr : fr.slice(0, out); if (this.gone < .3 && near.length > 2) T.draw(w, F.P, near.map(drop), .0028 * k, ca, ca, { soft: .38 }); this.tail(w, F, fr); if (this.off) cap()
  }
  behind(w, F) { if (this.gone < 1.4) this.tail(w, F, smoothPts(this.P, 4)) }                  // 从正面看：垂在信封下边的那截
  tail(w, F, fr) {
    const [ca, cb] = this.col, T = tubes(w), k = F.k, P = this.P, a = P[N - 3], b = P[N - 1], d = [0, 1, 2].map(q => b[q] - a[q]), l = hypot(...d) || 1, g = inv(F.Q, [0, 0, -1]), u = d.map((v, q) => v / l * .55 + g[q] * (q < 2 || F.Q[8] < .9 ? .75 : 0)), L = hypot(...u) || 1; u.forEach((v, q) => u[q] = v / L); const s = [u[1], -u[0], 0], to = (t, e, z) => F.at([0, 1, 2].map(q => b[q] + u[q] * t + s[q] * e + (q === 2 ? z : 0)))
    T.draw(w, F.P, fr.map(p => F.at(p)), RAD * k, ca, cb, { s0: this.wound }); T.draw(w, F.P, [0, .25, .5, .75, 1].map(t => to(t * .0050, 0, 0)), .0024 * k, cb, cb.map(v => v * 1.2), { twist: 1.1 }); const dark = ca.map(v => v * .55)
    for (let i = 0; i < 13; i++) { const e = (i - 6) / 6, pts = []; for (let j = 0; j <= 7; j++) { const t = j / 7; pts.push(to(.0045 + t * (.0235 - abs(e) * .002), e * (.0019 + .0042 * t * t + .0008 * sin(t * 5 + i)), (i % 2 ? .0012 : 0) + .0006)) } T.draw(w, F.P, pts, .00052 * k, ca, dark, { twist: .22 }) }
    T.draw(w, F.P, [-1, -.5, 0, .5, 1].map(t => to(.0062, t * .0022, .0016)), .0010 * k, cb, cb, { twist: 1 })
  }
}

// ---------- 撕口：上边一排针孔，撕下来的纸条越早撕开的地方卷得越紧 ----------
const SVS = `layout(location=0) in vec2 a; uniform vec4 uTear; uniform vec2 uPull; uniform mat3 uR; uniform vec3 uPos; uniform sampler2D uFog; out vec2 vUv; out vec3 vPos, vN;\n` + CAM + `
vec3 roll(float s, float y){ float u = max(0., uTear.x - s), R = uTear.z, th = u / R, rr = R * (1. + .10 * th / 6.28); vec3 q = u > 0. ? vec3(uTear.x - rr * sin(th), y + u * uTear.w, rr * (1. - cos(th))) : vec3(s, y, 0.); float g = u / max(uTear.x + ${(EW / 2).toFixed(4)}, .001); q.xy += uPull * g * g; return q; }
void main(){ vUv = vec2(a.x, 1. - .098 * (1. - a.y)); float s = (a.x - .5) * ${EW.toFixed(4)}, y = (vUv.y - .5) * ${EH.toFixed(4)}; vec3 q = roll(s, y), x = roll(s + .0008, y) - q, z = roll(s, y + .0008) - q; vN = uR * normalize(cross(x, z)); vPos = uPos + uR * (q + vec3(0., 0., .0004)); gl_Position = seen(vPos); }`
const SFS = BASE + LIT + EYES + `in vec2 vUv; in vec3 vPos, vN; out vec4 o; uniform sampler2D uA, uPaper; uniform vec4 uTear; uniform vec3 uBack;
float ripAt(float x){ return 1. - .078 - .016 * (cloud(vec2(x * 21., 3.)) - .5) - .010 * (cloud(vec2(x * 74., 9.)) - .5) - .0055 * (cloud(vec2(x * 290., 5.)) - .5); }
void main(){ float s = (vUv.x - .5) * ${EW.toFixed(4)}, d = vUv.y - ripAt(vUv.x) + .004 * cloud(vec2(vUv.x * 600., 1.)); if (s > uTear.x + .0025 || d < 0.) discard; vec3 V = normalize(EYE - vPos), n = normalize(vN); bool f = dot(n, V) > 0.; if (!f) n = -n; vec4 pm = texture(uPaper, vUv * vec2(3.7, 2.8)); n = normalize(n + (pm.rgb - .5) * .25);
  vec4 t = texture(uA, vUv); if (t.a < .3) discard; vec3 al = (f ? lin(t.rgb / t.a) : uBack) * (.85 + .25 * pm.b); al = mix(al, vec3(.94, .92, .87), smoothstep(.012 + .008 * cloud(vec2(vUv.x * 520., vUv.y * 90.)), .003, d)); vec3 c = al * mix(shade(n), shade(-n), .28) * spot(vPos) + glow(uEnvC, reflect(-V, n)) * schlick(.035, dot(n, V)) * .4; o = vec4(finish(c), 1.); }`
// 从口子里掉出来的小东西
const PVS = `layout(location=0) in vec2 a; layout(location=1) in vec4 i; layout(location=2) in vec4 j; out vec2 vUv; out vec3 vP, vN;\n` + CAM + `mat3 ax(vec3 r){ vec3 c = cos(r), s = sin(r); return mat3(c.z, s.z, 0., -s.z, c.z, 0., 0., 0., 1.) * mat3(1., 0., 0., 0., c.x, s.x, 0., -s.x, c.x) * mat3(c.y, 0., -s.y, 0., 1., 0., s.y, 0., c.y); }
void main(){ mat3 R = ax(j.xyz); vec3 q = vec3(a, .28 * a.x * a.x - .12 * a.y) * i.w; vUv = vec2((a.x * .5 + .5 + j.w) / 6., a.y * .5 + .5); vP = i.xyz + R * q; vN = R * normalize(vec3(-.56 * a.x, .12, 1.)); gl_Position = seen(vP); }`
const PFS = BASE + LIT + EYES + `in vec2 vUv; in vec3 vP, vN; out vec4 o; uniform sampler2D uAt; uniform float uFoilK; void main(){ vec4 t = texture(uAt, vUv); if (t.a < .05) discard; vec3 V = normalize(EYE - vP), n = normalize(vN); if (dot(n, V) < 0.) n = -n; vec3 al = lin(t.rgb / t.a), c = al * mix(shade(n), shade(-n), .35) * spot(vP); if (uFoilK > 0.) c = mix(c, c * .5 + around(uEnvB, reflect(-V, n)) * al * 1.6, smoothstep(.10, .34, al.r - al.b) * uFoilK); o = vec4(finish(c), 1.) * t.a; }`
const CELL = 128, BITS = {
  night(x) { x.fillStyle = '#d8a955'; for (const [i, r, k] of [[0, 54, .20], [1, 42, .24], [5, 34, .30]]) x.fill(star4(i * CELL + 64, 64, r, k)); x.lineCap = 'round'; x.strokeStyle = '#f4f1e8'; for (const [i, s, w] of [[2, 54, 8], [3, 46, 9], [4, 38, 8]]) { x.save(); x.translate(i * CELL + 64, 64); flake(x, s, w); x.restore() } },
  plum(x) { for (const [i, w, col] of [[0, .42, ['#8f1a16', '#cf4034', '#e8786a']], [1, .46, ['#a3231b', '#d9564a', '#f0a090']], [2, .40, ['#c9862e', '#e8bb62', '#f3d791']], [3, .45, ['#a3231b', '#d24a3e', '#ec8b7c']]]) petal(x, i * CELL + 10, 64, 0, 106, 106 * w, col, 'rgba(90,10,10,.24)', 1.9); for (const [i, r] of [[4, 56], [5, 44]]) { x.fillStyle = '#d04a3c'; x.fill(plum(i * CELL + 64, 64, r, .3)); x.fillStyle = '#f0c666'; x.fill(circle(i * CELL + 64, 64, r * .2)) } },
  ivory(x) { for (const [i, w, col] of [[0, .16, ['#5f6f45', '#8b9a68', '#a5b283']], [1, .18, ['#6d7a50', '#97a474', '#b3bd92']], [2, .15, ['#55663f', '#7f8f5d', '#9aa878']], [3, .19, ['#7a8560', '#a9b38c', '#c3caa9']], [4, .15, ['#5f6f45', '#8b9a68', '#a5b283']]]) petal(x, i * CELL + 6, 64, 0, 116, 116 * w * 1.3, col, 'rgba(50,60,30,.30)', .15); x.strokeStyle = '#6d7a50'; x.lineWidth = 4; x.stroke(P2(`M${5 * CELL + 16} 78Q${5 * CELL + 60} 70 ${5 * CELL + 112} 50`)); for (const [a, b, r, l] of [[30, 74, -.9, 40], [52, 71, .7, 40], [70, 66, -1.0, 38], [90, 59, .5, 32]]) petal(x, 5 * CELL + a, b, r, l, 11, ['#6d7a50', '#97a474'], 'rgba(50,60,30,.3)', .15) },
  flower(x) { [[PINK, .30, 1.5], [BLUSH, .32, 1.5], [['#e4d7b4', '#fbf7ec', '#f4ecd9'], .17, .5], [['#3e2a6a', '#6a52a4', '#8a74bd'], .42, 1.8], [['#5d7350', '#8a9a6c'], .15, .2]].forEach(([c, w, t], i) => petal(x, i * CELL + 8, 64, 0, 112, 112 * w, c, 'rgba(70,30,50,.22)', t)); daisy(x, 5 * CELL + 64, 64, 56, .2, random(4)) },
}
const atlas = key => { const c = board(CELL * 6, CELL); BITS[key](c.getContext('2d')); return c }
const X0 = -EW / 2 - .004, X1 = EW / 2 + .004, MAXB = 56, strips = gl => ({ s: program(gl, SVS, SFS), m: grid(gl, 150, 5), p: program(gl, PVS, PFS), dots: swarm(gl, 2, MAXB) })
class TearGear {
  constructor(skin, sealed) { Object.assign(this, { skin, lid: false, play: sealed, closed: sealed, edge: X0, tearing: 0, bits: [], pull: [0, 0], vel: [0, 0], gone: 0, lip: sealed ? null : [X0, .0085, .024, 1], stuck: X0, tug: 0, data: new Float32Array(MAXB * 8) }) }
  get tip() { return this.closed ? '沿着上边，从左往右撕开' : '手指沿着上边抹过去' }
  get ready() { return this.play && this.edge >= X1 - .002 }
  get cut() { return this.edge > X0 ? [this.edge / EW + .5, 1, 0, 0] : null }
  begin() { this.on = 1 }
  auto() { this.free = 1 }
  nudge() { this.tug = .30 }
  snap() { this.edge = X1; this.gone = 9 }
  press(p) { this.finger = p; if (this.play) this.tearing = p && p[1] > EH / 2 - .042 && p[0] < this.edge + .038; else if (p && this.stuck === X0) this.lip[3] = p[0] > .03 ? -1 : 1 }
  drag(a, b, buzz) { if (!b) return; this.finger = b; if (this.tearing) this.rip(min(b[0], this.edge + .012), buzz); else if (this.on && !this.closed && b[1] > EH / 2 - .055) this.stick(b[0] * this.lip[3] + .006, buzz) }
  lift() { this.finger = null; this.tearing = 0 }
  // 抹到哪粘到哪；从右边开始抹就反过来算
  stick(x, buzz) { const was = this.stuck; if (x <= was) return; this.stuck = min(x, was + .030, X1 + .03); this.lip[0] = this.stuck * this.lip[3]; if (Math.floor(this.stuck / .02) > Math.floor(was / .02)) buzz(4); if (this.stuck > X1 + .004) { this.closed = true; this.free = 0; this.lip = null; buzz(20) } }
  rip(x, buzz) { const was = this.edge, t = min(x, X1 + .001); if (t <= was) return; this.edge = t; if (Math.floor(t / .006) > Math.floor(was / .006)) buzz(4); if (any() < .5) this.spill(1, t) }
  step(dt, { buzz }) {
    if (this.free && !this.closed) this.stick(this.stuck + dt * .42, buzz); if (this.tug > 0 && !this.ready) { this.tug -= dt; this.rip(this.edge + dt * .30, buzz) }
    const { pull, vel } = this; if (this.tearing && this.finger) { pull[0] += (0 - pull[0]) * dt * 5; pull[1] += (clamp(this.finger[1] - EH / 2 + .012, -.01, .05) - pull[1]) * min(1, dt * 9) } else if (!this.gone) pull[1] += ((this.tug > 0 ? .02 : 0) - pull[1]) * min(1, dt * 5)
    if (this.gone && this.gone < 3) { this.gone += dt; vel[1] -= 2.6 * dt; pull[0] += vel[0] * dt; pull[1] += vel[1] * dt }
    for (const b of this.bits) { b.t += dt; const k = sin(b.t * b.f + b.s); b.v[2] += (-1.5 - b.v[2] * 3.4) * dt; b.v[0] += (k * .9 - b.v[0] * 2.2) * dt; b.v[1] += (-.10 - b.v[1] * 2.) * dt; for (let q = 0; q < 3; q++) { b.p[q] += b.v[q] * dt; b.a[q] += b.w[q] * dt * (.6 + .6 * abs(k)) } b.a[1] += k * dt * 3 } this.bits = this.bits.filter(b => b.p[2] > -.05)
  }
  off() { this.gone = .001; this.vel = [.25, .55]; this.tearing = 0 }                           // 整条撕下来，往旁边一扔
  spill(n, x) { const F = this.F; if (F) for (let i = 0; i < n && this.bits.length < MAXB; i++) this.bits.push({ p: F.at([x ?? (any() - .5) * EW * .85, EH / 2 - .006, .004]), v: [(any() - .5) * .35, -.12 - any() * .22, .25 + any() * .40], a: [any() * 6, any() * 6, any() * 6], w: [2 + any() * 4, 1 + any() * 3, (any() - .5) * 5], r: .0065 + any() * .006, k: any() * 6 | 0, t: 0, f: 4 + any() * 3, s: any() * 6 }) }
  over(w, F) {
    this.F = F; const { gl } = w, { edge, gone, pull } = this
    if (edge > X0 && gone < 1.2) {
      const T = w.tool('strip', strips), D = w.dress(this.skin, false), m = min(1, (edge - X0) / EW), Q = F.Q, P = F.at([gone ? pull[0] : 0, gone ? pull[1] : 0, .0013 + (gone ? min(.05, gone * .12) : 0)]); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT)
      w.use(T.s, P, { uA: D.body, uBack: D.col, uPaper: w.img('paper'), uTear: [edge, 0, .0155 + .006 * (1 - m), .06], uPull: gone ? [0, 0] : [-.012 * m, pull[1]], uR: Q, uPos: P }); T.m.draw(); gl.disable(gl.DEPTH_TEST)
    }
    if (!this.bits.length) return
    const T = w.tool('strip', strips), at = w.tool('bits_' + this.skin, gl => texture(gl, { source: atlas(this.skin), flip: true, mip: true, pre: true })); let n = 0; for (const b of this.bits) this.data.set([...b.p, b.r, ...b.a, b.k], n++ * 8); w.use(T.p, F.P, { uAt: at.t, uFoilK: this.skin === 'night' ? 1 : 0 }); T.dots.draw(this.data, n)
  }
}

export const gear = (skin, open, sealed = false, mark = null) => new { snow: SnowGear, string: StringGear, wax: WaxGear, tear: TearGear }[open](skin, sealed, mark)
export const fits = (a, b) => (a === 'tear') === (b === 'tear') && (a === 'string') === (b === 'string')      // 两种拆法用的是不是同一个信封
