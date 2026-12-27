// 挂在绳上的照片：手指怎么带着它转、松手以后怎么停、纸怎么跟着扭。只算角度，不碰画面，主画面和导出共用。
import { clamp, mix, smooth } from './water.js'

const { PI, abs, acos, cos, sin, exp, tanh, round, sign, min, max } = Math
export const REST = .157, WAIT = .52, EMPTY = .0010, LOADED = .0055      // 静止时偏一点点，看得出夹子的厚度；空夹子侧着等，看得见它张口；空着和挂上照片时绳子坠多少（米）
const W = 15, Z = .46                                        // 夹子跟着走的紧和松，决定过头多少
// 从 (x, v, a) 出发，T 秒后平平顺顺停在 to
const way = (x, v, a, to, T) => { const d = to - x, b = v * T, c = a * T * T / 2; return { T, t: 0, k: [x, b, c, 10 * d - 6 * b - 3 * c, 8 * b + 3 * c - 15 * d, 6 * d - 3 * b - c] } }
const along = ({ T, t, k: [a, b, c, d, e, f] }) => { const u = min(1, t / T); return u < 1 ? [a + u * (b + u * (c + u * (d + u * (e + u * f)))), (b + u * (2 * c + u * (3 * d + u * (4 * e + u * 5 * f)))) / T, (2 * c + u * (6 * d + u * (12 * e + u * 20 * f))) / T / T] : [a + b + c + d + e + f, 0, 0] }
// 手指横着走到哪，抓住的那个点就转到哪：u 是手指位置 ÷ 抓的地方离轴多远。刚起步时放软，免得一碰就跳
const exact = u => acos(clamp(u, -1, 1)) - (u - clamp(u, -1, 1)), eased = u => acos(clamp(u, -.95, .95)) - 1.3 * (u - clamp(u, -.95, .95))
const reach = (u, from) => mix(eased(u) - eased(from), exact(u) - exact(from), smooth(.05, .6, abs(u - from)))
// 纸只有上边被夹住，下边慢半拍。o 记下边的角度和速度，返回下边落后多少（弧度，最多 14°）
export function trail(o, y, v, h) { o.lv += (210 * (y - o.ly) - 6.8 * o.lv + 2.2 * (v - o.lv)) * h; o.ly += o.lv * h; return .25 * tanh((o.ly - y) / .25) }

export class Sway {
  constructor() { this.start() }
  // 刚夹住：整个往下一沉，转正，轻轻晃两下
  start() { Object.assign(this, { time: 0, y: WAIT, v: 0, goal: 0, way: null, air: 0, hold: null, speed: 0, ly: WAIT, lv: 0, lag: 0, p: 0, dp: -.42, r: 0, dr: .10, sag: EMPTY, ds: .10 }); this.go(0) }
  get back() { return cos(this.y) < -.93 && abs(this.v) < 2.5 }                                 // 背面真的朝着人，而且快停了
  get rest() { return this.goal * PI + REST }
  // x：手指离转轴多远（米，右为正），half：照片半宽
  touch(x, half) { this.hold = { x, x0: x, y0: 0, up: 0, t: this.time, r: clamp(abs(x), .5 * half, half), on: 0 } }
  move(x, up) { const h = this.hold; if (!h) return; h.x = x; h.up = up; if (!h.on && abs(x - h.x0) > .0045) this.grab() }
  grab() { const h = this.hold; h.on = 1; h.from = h.want = this.y; h.u = h.x0 / h.r; this.way = null; this.speed = this.v }
  go(v, a = 0, x = this.y) {
    const D = this.rest - x, d = abs(D) / PI; let T = d < 1 ? 1.16 * max(.38, d ** .45) : 1.16 + .26 * (d - 1)
    if (v * D > 0) T = clamp(3 * D / v, .42, T); this.way = way(x, clamp(v, -3 * abs(D) / T, 3 * abs(D) / T), a, this.rest, T); this.air = 0
  }
  // 松手：按速度估一下能滑到哪，停在最近的一面。live=false 是被系统打断，不带惯性
  free(live = true) {
    const h = this.hold; this.hold = null; if (!h?.on) return
    const v = live ? clamp(this.speed, -26, 26) : 0, far = v * (.14 + .32 * smooth(10, 25, abs(v)))
    this.goal = round((this.y - REST + far) / PI); this.go(v)
  }
  // 点一下：点哪边，哪边就往后让。连着点就一直往那边转
  tap(dir) {
    this.hold = null; if (abs(this.goal + dir - (this.y - REST) / PI) > 2.6) return
    const [x, v, a] = this.way ? along(this.way) : [this.y, this.v, 0]; this.goal += dir; this.go(v, a, x); this.dp -= .10; this.dr -= .05 * dir
  }
  step(dt) {
    const n = max(1, Math.ceil(dt / .004)), h = dt / n
    for (let i = 0; i < n; i++) {
      this.time += h; const o = this.hold, t = this.time; if (o && !o.on && t - o.t > .11) this.grab()              // 按住不放：转着的也停下来
      if (o?.on) {
        const want = o.from - reach(o.x / o.r, o.u), was = this.y; this.speed += ((want - o.want) / h - this.speed) * (1 - exp(-h * 22)); o.want = want
        this.y += (want - this.y) * (1 - exp(-h * 30)); this.v = (this.y - was) / h
      } else {
        let r = this.rest, v = 0; if (this.way) { this.way.t += h;[r, v] = along(this.way); if (this.way.t >= this.way.T) this.way = null } else this.air += (1 - this.air) * h * .7
        r += this.air * (.034 * sin(t * .83) + .012 * sin(t * 1.9 + 1)); this.v += (W * W * (r - this.y) + 2 * Z * W * (v - this.v)) * h; this.y += this.v * h
      }
      this.lag = trail(this, this.y, this.v, h)
      const lift = o ? clamp(-o.up * 1.4, -.14, .14) : 0, side = o ? clamp((o.x - o.x0) * .5, -.045, .045) : 0
      this.dp += ((lift + .010 * sin(t * .71 + 2) - this.p) * 24 - this.dp * 2.6) * h; this.p += this.dp * h; this.dr += ((side + .006 * sin(t * .53) - this.r) * 17 - this.dr * 2.6) * h; this.r += this.dr * h
      this.ds += ((LOADED - this.sag) * 190 - this.ds * 8) * h; this.sag += this.ds * h
    }
    if (!this.way && !this.hold && abs(this.goal) > 1) { const k = sign(this.goal) * 2; this.goal -= k; this.y -= k * PI; this.ly -= k * PI }      // 转了很多圈以后把数字收回来
  }
}
