// 成品照片、动图、视频，都在手机里做，不上传。主画面和这里共用的几个姿势也放在这里。
import { TRAY, LINE, EYE, ASPECT, CLIP, idle, pinned } from './world.js'
import { LOADED, EMPTY, REST, WAIT, trail } from './hang.js'
import { Tray, Ripple, DEV, clamp, mix, smooth } from './water.js'

// ---------- 镜头和姿势 ----------
const PI = Math.PI
export const rad = d => d * PI / 180, lens = fov => .5 / Math.tan(fov / 2)
const tilt = P => Math.atan2(P[2] - EYE[2], Math.hypot(P[0] - EYE[0], P[1] - EYE[1]))
export const aim = (yaw, fov, P, v = 0) => ({ yaw, fov, pitch: tilt(P) - Math.atan(v / lens(fov)) })      // 让 P 点出现在画面高 v 的地方
export function spin(o, [x, y, z]) {                                                            // 物体自身坐标里的一点，转到桌面坐标的方向
  const r = (a, p, q) => [p * Math.cos(a) - q * Math.sin(a), p * Math.sin(a) + q * Math.cos(a)]
  let k = o.scale || 1; x *= k; y *= k; z *= k
  ;[z, x] = r(o.turn || 0, z, x); [x, y] = r(o.roll || 0, x, y); [y, z] = r(o.pitch || 0, y, z); [x, y] = r(o.yaw || 0, x, y); return [x, y, z]
}
// 换算成“相对眼睛”的位置（右、上、前），拿着东西转头时用它插值，东西才不会跑出画面
const axes = c => { const n = Math.sin(c.yaw), k = Math.cos(c.yaw), p = Math.sin(c.pitch), q = Math.cos(c.pitch); return [[k, -n, 0], [-n * p, -k * p, q], [n * q, k * q, p]] }
export const toEye = (o, c) => axes(c).map(a => a[0] * (o.x - EYE[0]) + a[1] * (o.y - EYE[1]) + a[2] * (o.z - EYE[2]))
export const fromEye = (e, c) => { const [r, u, f] = axes(c); return { x: EYE[0] + r[0] * e[0] + u[0] * e[1] + f[0] * e[2], y: EYE[1] + r[1] * e[0] + u[1] * e[1] + f[1] * e[2], z: EYE[2] + r[2] * e[0] + u[2] * e[1] + f[2] * e[2] } }
export const above = h => ({ x: TRAY.x - h * .25, y: TRAY.y - h * .25, z: TRAY.level + h, yaw: TRAY.yaw, pitch: Math.min(.5, h * 4), roll: 0, turn: 0 })      // 白纸在水面上方，近的一边稍低
export const inTray = () => ({ layer: 'water', hung: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, turn: 0, bend: 0, wave: 0, scale: 1, twist: 0, held: 0, shine: 0 })
// 捏住上边往上拎：u=0 平躺在水面，u=1 刚好整张离水
export function lifted(S, u, dx = 0) {
  const a = Math.asin(clamp(u)), y = S.h / 2 * Math.cos(a), c = Math.cos(TRAY.yaw), n = Math.sin(TRAY.yaw)
  return { hung: 1, x: TRAY.x + dx * c - y * n, y: TRAY.y + dx * n + y * c, z: TRAY.level + S.h * Math.max(0, u), yaw: TRAY.yaw, pitch: a, roll: 0, turn: 0, bend: 2.6 * Math.sin(Math.min(1, u) * PI) }
}
// 把纸铺到水面上：近的一边先碰到水，不动，远的一边放下来。纸捏在手里会往下垂一点，所以是弯的
export function laid(S, u) {
  const a = Math.asin(clamp(u)), k = -2.2 * Math.sin(Math.min(1, u) * PI) - 1e-4, l = Math.sin(k * S.h) / k, d = (1 - Math.cos(k * S.h)) / k, n = Math.sin(a), c = Math.cos(a), y = -S.h / 2 + c * l + n * d, C = Math.cos(TRAY.yaw), N = Math.sin(TRAY.yaw)
  return { hung: 1, x: TRAY.x - y * N, y: TRAY.y + y * C, z: TRAY.level + n * l - c * d, yaw: TRAY.yaw, pitch: a, roll: 0, turn: 0, axis: PI / 2, bend: k }
}
export function lineView(S, mid, room) {
  // 晾绳、麻绳环、夹子、照片要一整串都看得见，照片不压到下面的字。普通手机照片大小不变，屏幕矮的才缩一点
  const D = LINE.y - EYE[1], full = S.h - CLIP.paper + .004, big = Math.min(.80 * D / S.w, (room - .06) * D / S.h), F = clamp(room * D / full, .76 * big, big), fov = clamp(2 * Math.atan(.5 / F), rad(17), rad(32))
  return aim(0, fov, [0, LINE.y, LINE.z + .004 - full / 2], mid + Math.max(0, full * lens(fov) / D - room) / 2)
}

const frame = () => new Promise(r => { let done = 0; const go = () => done++ || r(); requestAnimationFrame(go); setTimeout(go, 60) })   // 每帧画面只做一格，不拖慢动画
export const LENGTH = 7.2
const DIP = .75, WASH = 2.75, UP = DIP + WASH, OFF = UP + .60, HANG = OFF + 1.15

// 屏幕外的一块画布，带抗锯齿。读像素走缓冲区，不让主画面等显卡
class Board {
  constructor(gl, w, h) {
    Object.assign(this, { gl, w, h }); const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)); this.f = [gl.createFramebuffer(), gl.createFramebuffer()]; this.r = [gl.createRenderbuffer(), gl.createRenderbuffer(), gl.createRenderbuffer()]
    const set = (f, r, at, kind, n) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, kind, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r) }
    set(this.f[0], this.r[0], gl.COLOR_ATTACHMENT0, gl.RGBA8, n); set(this.f[0], this.r[1], gl.DEPTH_STENCIL_ATTACHMENT, gl.DEPTH24_STENCIL8, n); set(this.f[1], this.r[2], gl.COLOR_ATTACHMENT0, gl.RGBA8, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindRenderbuffer(gl.RENDERBUFFER, null); this.px = new Uint8Array(w * h * 4)
    this.pack = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pack); gl.bufferData(gl.PIXEL_PACK_BUFFER, this.px.length, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
  }
  async shoot(draw) {
    const { gl, w, h } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.f[0]); gl.viewport(0, 0, w, h)
    try {
      draw(); gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.f[0]); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.f[1]); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.f[1]); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pack); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    } finally { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight) }
    const k = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush()
    do { await frame(); if (gl.isContextLost()) throw Error('显卡被系统收走了') } while (gl.clientWaitSync(k, 0, 0) === gl.TIMEOUT_EXPIRED)
    gl.deleteSync(k); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pack); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.px); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); return this.px
  }
  free() { const { gl } = this; this.f.forEach(f => gl.deleteFramebuffer(f)); this.r.forEach(r => gl.deleteRenderbuffer(r)); gl.deleteBuffer(this.pack) }
}

// 按时间排好的一小段：白纸入水 → 显影 → 拎起来 → 转头抬眼 → 挂到窗边
class Film {
  constructor(world, take) {
    this.S = { ...world.sheet }; this.take = take; const wet = take.devs.findIndex(d => d.some(v => v > .02)); this.devs = take.devs.slice(Math.max(0, Math.min(wet - 1, take.devs.length - 2)))      // 还没动手的那段不要
    this.t = 0; const H = 4 / 3
    this.a = aim(-TRAY.yaw, rad(27.5), [TRAY.x, TRAY.y, TRAY.level], .02); this.b = lineView(this.S, .008, H - .11)
    this.s = { time: 40, H, cam: { ...this.a }, theme: take.theme, next: null, fade: 0, focus: .56, blur: 0, dim: 0, water: new Tray(ASPECT), ripple: new Ripple(ASPECT), dev: new Float32Array(DEV * DEV), env: { on: 0, theme: take.theme }, hang: idle(), drops: [], tilt: [0, 0],
      photo: { on: 1, layer: 'air', scale: 1, bend: 0, axis: .6, wave: 0, phase: 0, done: 0, wet: 0, sink: 0, hung: 0, alpha: 1, ...above(.13) } }
  }
  at(t) { const n = Math.max(1, Math.round((t - this.t) * 60)), d = (t - this.t) / n; for (let i = 0; i < n && d > 0; i++) this.tick(this.t += d, d); if (!d) this.tick(t, 0); return this.s }
  tick(t, dt) {
    const { s, S, a, b } = this, p = s.photo, rect = [S.w / TRAY.a / 2, S.h / TRAY.b / 2]; s.time = 40 + t
    // 眼睛先动，照片随后
    const q = smooth(0, 1, smooth(OFF - .42, HANG - .12, t)), n = .0022 * Math.sin(t * 1.9)
    Object.assign(s.cam, { yaw: mix(a.yaw, b.yaw, q) + n, pitch: mix(a.pitch + .13 * smooth(UP, OFF, t) * (1 - q) - .025 * (1 - smooth(0, 2.4, t)), b.pitch, q) + .003 * Math.sin(t * 1.3), fov: mix(a.fov * (1 - .05 * smooth(DIP, UP, t)), b.fov, q) }); s.focus = mix(.56, .64, q); s.blur = .35 * q
    if (t < DIP) { const k = 1 - smooth(.05, DIP, t); Object.assign(p, above(.13 * k)); p.bend = 1.8 * k; p.x -= .09 * k; p.y -= .09 * k }
    else if (t < UP) {
      if (p.layer === 'air') { Object.assign(p, inTray(), { sink: 1 }); s.ripple.slab(.5, .5, ...rect, .006); s.water.splash(.8) }
      const w = t - DIP, c = w * 4.6, d = this.devs, x = clamp(w / (WASH - .15)) * (d.length - 1), i = Math.min(d.length - 2, x | 0)
      for (let k = 0; k < s.dev.length; k++) s.dev[k] = d.length > 1 ? mix(d[i][k], d[i + 1][k], x - i) : 1
      if (w > .25 && w < WASH - .5) { const X = .5 + .26 * Math.cos(c), Y = .5 + .24 * Math.sin(c * .7); s.water.poke(X, Y, -.30 * Math.sin(c), .30 * Math.cos(c * .7), .028); if (Math.floor(t * 9) !== Math.floor((t - dt) * 9)) s.ripple.drop(X, Y, -.0020, 3.6) }
      p.sink = 1 - smooth(DIP, DIP + 1, t); p.yaw = .02 * Math.sin(t * 1.7)
    } else {
      if (p.layer === 'water') { p.layer = 'air'; Object.assign(p, { wet: 1, done: 1, axis: PI / 2, sink: 0 }); s.dev.fill(1); s.ripple.slab(.5, .5, ...rect, -.008) }
      // 夹子一直吊在绳上等着：先张开口，照片从下面送进去，合上，整个往下沉一点、晃两下
      const h = s.hang, k = smooth(0, 1, smooth(OFF - .36, HANG - .20, t)), u = Math.max(0, t - HANG), e = Math.exp(-u * 1.1), A = lifted(S, 1.02 * smooth(UP, OFF, t)), arc = 4 * k * (1 - k)
      h.grip = 1 - smooth(HANG - .62, HANG - .36, t) + smooth(HANG - .05, HANG, t); h.sag = EMPTY + (LOADED - EMPTY) * (1 - Math.exp(-u * 4) * Math.cos(u * 13)); p.wet = 1 - smooth(HANG, HANG + 1.6, t)
      Object.assign(h, { pitch: -.12 * Math.sin(u * 4.9) * e, roll: .025 * Math.sin(u * 3.6) * e, turn: REST + ((WAIT - REST) * Math.cos(u * 3.1) - .10 * Math.sin(u * 3.1)) * Math.exp(-u * 1.25) })
      if (!k) this.from = { ...s.cam }
      const L = pinned(h), e0 = toEye(A, this.from || a), e1 = toEye({ ...L, z: L.z - .016 }, b), at = k < 1 ? fromEye(e0.map((v, i) => mix(v, e1[i], k) + [.014, -.02, 0][i] * arc), s.cam) : { ...L, z: L.z - .016 * (1 - smooth(HANG - .22, HANG - .06, t)) }
      Object.assign(p, { hung: 1, held: t > HANG - .05 ? 1 : 0, x: at.x, y: at.y, z: at.z, yaw: k < 1 ? mix(A.yaw + (this.from || a).yaw, b.yaw, k) - s.cam.yaw : 0, shine: smooth(0, .5, u), axis: t > HANG ? 0 : PI / 2, bend: t > HANG ? 1.2 * smooth(0, .7, u) : A.bend * (1 - k) + 1.6 * arc,
        pitch: mix(A.pitch, L.pitch, k) - .28 * arc, roll: L.roll * k, turn: L.turn * k })
      const w = this.lag ||= { ly: 0, lv: 0, y: 0 }, v = dt ? (p.turn - w.y) / dt : 0; for (let i = 0; i < 4; i++) p.twist = trail(w, mix(w.y, p.turn, (i + 1) / 4), v, dt / 4); w.y = p.turn
    }
    if (t < HANG) { s.water.step(dt); s.ripple.step(dt) }
  }
}

// 存照片的三种样子，每种都是正面加背面两张；背面没写东西（back 是空的）就只有正面。back.flat(宽) 画好的一张纸，back.whole(画) 让背面的字写全了再画
const jpeg = c => new Promise((ok, no) => c.toBlob(r => r ? ok(r) : no(Error('照片没存成')), 'image/jpeg', .93))
async function still(world, take, _, dead, back) {
  const S = world.sheet, k = 1800 / Math.max(S.w, S.h), w = Math.round(S.w * k), h = Math.round(S.h * k), m = Math.ceil(S.m * k) + 2, f = new Film(world, take), a = new Board(world.gl, w, h), scene = []; let full
  try { full = board(await a.shoot(() => world.still({ ...f.s, H: h / w })), w, h) } finally { a.free() }
  const cut = document.createElement('canvas'); cut.width = w - m * 2; cut.height = h - m * 2; cut.getContext('2d').drawImage(full, -m, -m)
  const page = back && await jpeg(back.flat(w, h)), both = b => page ? [b, page] : [b]; if (dead()) return
  const W = 1440, H = 1920, b = new Board(world.gl, W, H), p = f.s.photo, g = f.s.hang; f.s.dev.fill(1); p.done = 1; f.tick(LENGTH, 0)
  const pose = turn => { Object.assign(g, { turn, pitch: 0, roll: 0 }); const L = pinned(g); Object.assign(p, { x: L.x, y: L.y, z: L.z, yaw: 0, pitch: L.pitch, roll: L.roll, turn: L.turn, twist: 0, wet: 0 }); world.draw(f.s) }
  try { for (const t of back ? [0, Math.PI] : [0]) scene.push(await jpeg(board(await b.shoot(() => t ? back.whole(() => pose(REST + t)) : pose(REST)), W, H))) } finally { b.free() }
  return { white: both(await jpeg(full)), bare: both(await jpeg(cut)), scene }
}
function board(px, w, h, c = document.createElement('canvas')) {
  if (c.width !== w) { c.width = w; c.height = h }
  const x = c.getContext('2d'), d = x.createImageData(w, h); for (let y = 0; y < h; y++) d.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4)
  x.putImageData(d, 0, 0); return c
}
export async function gif(world, take, progress, dead) {
  const w = 330, h = 440, fps = 10, f = new Film(world, take), b = new Board(world.gl, w, h), g = new Gif(w, h), n = Math.floor(LENGTH * fps)
  try { for (let i = 0; i <= n && !dead(); i++) { g.add(await b.shoot(() => world.draw(f.at(i / fps))), i === n ? 200 : 10); progress(i / n) } } finally { b.free() }
  return new Blob([g.end()], { type: 'image/gif' })
}
// 用 realtime：quality 在 Safari 上可能一帧都不吐，还可能打乱帧的顺序
const setup = (width, height) => ({ codec: 'avc1.640028', width, height, bitrate: 9e6, framerate: 30, avc: { format: 'avc' }, latencyMode: 'realtime' })
// 编码器有时会一直不回应。按画面帧数算时间（切到后台就停表），等太久就放弃，不能一直转下去
const within = async (p, n = 480) => { let done = 0, v; p = Promise.resolve(p).then(x => { done = 1; v = x }, e => { done = 2; v = e }); while (!done && n--) await frame(); if (done === 1) return v; throw done ? v : Error('视频编码没有回应') }
export const canVideo = async () => { try { return 'VideoEncoder' in window && !!(await within(VideoEncoder.isConfigSupported(setup(1080, 1440)))).supported } catch { return false } }
export async function video(world, take, progress, dead) {
  const w = 1080, h = 1440, fps = 30, n = Math.round(LENGTH * fps), f = new Film(world, take), b = new Board(world.gl, w, h), c = document.createElement('canvas'), packets = []; let desc, bad
  const enc = new VideoEncoder({ output(p, m) { const q = m?.decoderConfig?.description; if (q) desc = ArrayBuffer.isView(q) ? new Uint8Array(q.buffer, q.byteOffset, q.byteLength).slice() : new Uint8Array(q.slice(0)); const d = new Uint8Array(p.byteLength); p.copyTo(d); packets.push({ d, key: p.type === 'key', t: p.timestamp }) }, error(e) { bad = e } })
  try {
    enc.configure(setup(w, h))
    for (let i = 0; i < n && !bad && !dead(); i++) {
      board(await b.shoot(() => world.draw(f.at(i / fps))), w, h, c); if (dead()) break
      const v = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) }); enc.encode(v, { keyFrame: i % 60 === 0 }); v.close(); progress(i / n)
      for (let k = 0, m = packets.length; enc.encodeQueueSize > 4 && !bad; k++) { if (packets.length > m) { m = packets.length; k = 0 } if (k > 480) throw Error('视频编码没有回应'); await frame() }
    }
    if (dead()) return null
    if (!bad) await within(enc.flush())
    if (bad || !desc || !packets.length) throw bad || Error('视频没编出来')
  } finally { b.free(); try { enc.close() } catch {} }
  return new Blob([mp4(packets, desc, w, h, fps)], { type: 'video/mp4' })
}

// ---------- GIF：每帧自己挑 128 种颜色，再用很轻的网点过渡 ----------
const BAYER = Float32Array.from([0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21], v => v / 64 - .5)
export class Gif {
  constructor(w, h) {
    this.w = w; this.h = h; this.o = []; this.idx = new Uint8Array(w * h); this.str('GIF89a'); this.u16(w); this.u16(h); this.o.push(0x70, 0, 0, 0x21, 0xff, 11); this.str('NETSCAPE2.0'); this.o.push(3, 1, 0, 0, 0); this.parts = [Uint8Array.from(this.o)]
  }
  str(s) { for (const c of s) this.o.push(c.charCodeAt(0)) }
  u16(v) { this.o.push(v & 255, v >> 8) }
  add(px, delay) {
    const { w, h, idx } = this, N = 128, bits = 7, cnt = new Uint32Array(32768)
    for (let i = 0; i < px.length; i += 4) cnt[(px[i] >> 3) << 10 | (px[i + 1] >> 3) << 5 | px[i + 2] >> 3]++
    const all = []; for (let i = 0; i < 32768; i++) if (cnt[i]) all.push(i)
    const ch = (c, k) => c >> (10 - 5 * k) & 31, W = [.9, 1.2, .7]
    const make = a => { let n = 0, best = 0, axis = 0; const m = [0, 0, 0], v = [0, 0, 0]; for (const c of a) { const q = cnt[c]; n += q; for (let k = 0; k < 3; k++) { const x = ch(c, k); m[k] += x * q; v[k] += x * x * q } } for (let k = 0; k < 3; k++) { const e = (v[k] - m[k] * m[k] / n) * W[k]; if (e > best) { best = e; axis = k } } return { a, n, m, axis, e: best } }
    const list = [make(all)]
    while (list.length < N) {
      let i = 0; for (let k = 1; k < list.length; k++) if (list[k].e > list[i].e) i = k
      const b = list[i]; if (b.a.length < 2 || b.e <= 0) break
      const cut = b.m[b.axis] / b.n, l = b.a.filter(c => ch(c, b.axis) <= cut), r = b.a.filter(c => ch(c, b.axis) > cut); if (!l.length || !r.length) { b.e = 0; continue }
      list[i] = make(l); list.push(make(r))
    }
    const pal = list.map(b => b.m.map(v => Math.min(255, (v / b.n + .5) * 8))), lut = new Int16Array(32768).fill(-1); list.forEach((b, i) => { for (const c of b.a) lut[c] = i })
    const near = c => { const r = ch(c, 0) * 8 + 4, g = ch(c, 1) * 8 + 4, b = ch(c, 2) * 8 + 4; let k = 0, d = 1e9; pal.forEach((p, i) => { const e = (p[0] - r) ** 2 * .9 + (p[1] - g) ** 2 * 1.2 + (p[2] - b) ** 2 * .7; if (e < d) { d = e; k = i } }); return lut[c] = k }
    const q8 = v => v < 0 ? 0 : v > 255 ? 31 : v >> 3
    for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k++) { const i = ((h - 1 - y) * w + x) * 4, d = BAYER[(y & 7) << 3 | x & 7] * 11, c = q8(px[i] + d) << 10 | q8(px[i + 1] + d) << 5 | q8(px[i + 2] + d); idx[k] = lut[c] < 0 ? near(c) : lut[c] }
    this.o = [0x21, 0xf9, 4, 4]; this.u16(delay); this.o.push(0, 0, 0x2c); this.u16(0); this.u16(0); this.u16(w); this.u16(h); this.o.push(0x80 | bits - 1)
    for (let i = 0; i < N; i++) this.o.push(...(pal[i] || [0, 0, 0]).map(Math.round)); this.o.push(bits)
    this.parts.push(Uint8Array.from(this.o), lzw(idx, bits), Uint8Array.of(0))
  }
  end() { return new Blob([...this.parts, Uint8Array.of(0x3b)]) }
}
export function lzw(data, bits) {
  let out = new Uint8Array(data.length + 1024), n = 0, block = 0, acc = 0, have = 0
  const byte = b => { if (n + 2 > out.length) { const t = new Uint8Array(out.length * 2); t.set(out); out = t } if (block === 0) out[n++] = 0; out[n++] = b; if (++block === 255) { out[n - 256] = 255; block = 0 } }
  const put = (c, s) => { acc |= c << have; have += s; while (have >= 8) { byte(acc & 255); acc >>>= 8; have -= 8 } }
  const clear = 1 << bits, eoi = clear + 1, keys = new Int32Array(8192), vals = new Uint16Array(8192)
  let next = eoi + 1, size = bits + 1
  keys.fill(-1); put(clear, size)
  let cur = data[0]
  for (let i = 1; i < data.length; i++) {
    const c = data[i], key = cur << 8 | c; let s = (key * 2654435761 >>> 0) >>> 19
    while (keys[s] !== -1 && keys[s] !== key) s = s + 1 & 8191
    if (keys[s] === key) { cur = vals[s]; continue }
    put(cur, size)
    if (next < 4096) { if (next === 1 << size) size++; keys[s] = key; vals[s] = next++ }
    else { put(clear, size); keys.fill(-1); next = eoi + 1; size = bits + 1 }
    cur = c
  }
  put(cur, size); put(eoi, size); if (have) byte(acc & 255)
  if (block) out[n - block - 1] = block
  return out.slice(0, n)
}

// ---------- MP4 ----------
export function mp4(packets, avcc, w, h, fps) {
  const te = new TextEncoder(), cat = a => { const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length } return o }
  const u32 = (...v) => { const o = new Uint8Array(v.length * 4), d = new DataView(o.buffer); v.forEach((x, i) => d.setUint32(i * 4, x)); return o }
  const u16 = (...v) => { const o = new Uint8Array(v.length * 2), d = new DataView(o.buffer); v.forEach((x, i) => d.setUint16(i * 2, x)); return o }
  const box = (t, ...c) => { const b = cat(c); return cat([u32(b.length + 8), te.encode(t), b]) }
  const ts = fps * 100, tick = packets.map(p => Math.round((p.t - packets[0].t) * ts / 1e6)), len = tick.map((v, i) => Math.max(1, (tick[i + 1] ?? v + 100) - v)), dur = len.reduce((a, b) => a + b), M = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)
  const entry = box('avc1', new Uint8Array(6), u16(1), new Uint8Array(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff), box('avcC', avcc), box('colr', te.encode('nclx'), u16(1, 1, 1), Uint8Array.of(0)))
  const table = at => box('stbl', box('stsd', u32(0, 1), entry), box('stts', u32(0, len.length, ...len.flatMap(v => [1, v]))),
    box('stss', u32(0, packets.filter(p => p.key).length), u32(...packets.flatMap((p, i) => p.key ? [i + 1] : []))),
    box('stsc', u32(0, 1, 1, packets.length, 1)), box('stsz', u32(0, 0, packets.length), u32(...packets.map(p => p.d.length))), box('stco', u32(0, 1, at)))
  const moov = at => box('moov', box('mvhd', u32(0, 0, 0, ts, dur, 0x10000), u16(0x100, 0), u32(0, 0), M, new Uint8Array(24), u32(2)),
    box('trak', box('tkhd', u32(3, 0, 0, 1, 0, dur, 0, 0), u16(0, 0, 0, 0), M, u32(w << 16 >>> 0, h << 16 >>> 0)),
      box('mdia', box('mdhd', u32(0, 0, 0, ts, dur), u16(0x55c4, 0)), box('hdlr', u32(0, 0), te.encode('vide'), new Uint8Array(12), te.encode('Video\0')),
        box('minf', box('vmhd', u32(1), u16(0, 0, 0, 0)), box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))), table(at)))))
  const ftyp = box('ftyp', te.encode('isom'), u32(512), te.encode('isomiso2avc1mp41')), at = ftyp.length + moov(0).length + 8
  return cat([ftyp, moov(at), box('mdat', ...packets.map(p => p.d))])
}

// 有系统分享面板就用它。没有的话：电脑直接下载；手机把图片放大让人长按保存，返回图片网址
const canShare = files => { try { return !!navigator.canShare?.({ files }) } catch { return false } }
let sharing = false
// list：[[文件, 名字], …]，几张一起交出去
export async function hand(list) {
  const files = list.map(([b, n]) => new File([b], n, { type: b.type })), touch = navigator.maxTouchPoints > 0
  if (sharing) return ''
  if (touch && canShare(files)) {
    sharing = true
    try { await navigator.share({ files }); return '' } catch (e) { if (e.name === 'AbortError') return '' } finally { sharing = false }
  }
  if (touch && files.every(f => f.type.startsWith('image/'))) return Promise.all(files.map(f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(f) })))   // 微信里长按 blob: 网址的图存不下来，用 data:
  for (const f of files) { const url = URL.createObjectURL(f), a = document.createElement('a'); a.href = url; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); await new Promise(r => setTimeout(r, 250)) }
  return ''
}
// 微信里既不能分享文件也不能下载，视频拿不出来，就不做
const stuck = () => /MicroMessenger/i.test(navigator.userAgent) && !canShare([new File([new Uint8Array(8)], 'a.mp4', { type: 'video/mp4' })])

// 挂好以后在后台做，点按钮时马上就能分享
export function makeAll(world, take, on, back) {
  const files = {}; let dead = false
  const stamp = new Date().toLocaleDateString('sv').replaceAll('-', '')
  const run = async (key, fn, name) => {
    if (dead) return
    try { on(key, 0); const b = await fn(world, take, p => !dead && on(key, Math.min(.99, p)), () => dead, back); if (!dead && b) { files[key] = [b, name]; on(key, 1) } } catch (e) { if (!dead) { console.error(key, e); on(key, -1) } }
  }
  const work = (async () => { await run('still', still, `照片-${stamp}`); await run('gif', gif, `照片-${stamp}.gif`); if (dead) return; if (!stuck() && await canVideo()) await run('video', video, `照片-${stamp}.mp4`); else if (!dead) on('video', -1) })()
  return { files, work, stop() { dead = true } }
}
