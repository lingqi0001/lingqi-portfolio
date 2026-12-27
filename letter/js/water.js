// 盘里的水，和照片在水里慢慢显出来的过程。
//
// Tray：浅水方程，负责整盘水的晃荡和手指带起的水流。
// Ripple：细网格上的波动方程，负责手指、水滴落下时的一圈圈涟漪。
// P：照片显影程度，48×48 格，0 是白纸，1 是洗好。水流过哪里，哪里就先显出来。洗好就停，不会洗坏。

export const DEV = 48
const G = 9.81, DEPTH = .0125

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const mix = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export function random(seed) {
  let s = seed >>> 0
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}

export class Tray {
  constructor(aspect, { width = .215, cells = 30 } = {}) {
    this.nx = cells; this.ny = Math.round(cells * aspect); this.dx = width / cells
    const n = this.nx * this.ny
    this.h = new Float32Array(n).fill(DEPTH)
    this.u = new Float32Array((this.nx + 1) * this.ny); this.v = new Float32Array(this.nx * (this.ny + 1))
    this.out = new Float32Array(n); this.d = new Float32Array(n)
    this.volume = DEPTH * n; this.fx = this.fy = 0
    this.tex = new Float32Array(n * 4); this.stir = new Float32Array(n); this.rough = 0
    this.P = new Float32Array(DEV * DEV); this.paper = null
  }
  reset() { this.P = new Float32Array(DEV * DEV); this.stir.fill(0) }
  force(fx, fy) { this.fx = clamp(fx, -.9, .9); this.fy = clamp(fy, -.9, .9) }
  // 手指划过：x y 是盘内 0…1，vx vy 是米每秒
  poke(x, y, vx, vy, r = .024) {
    const { nx, ny, dx, u, v } = this, cx = x * nx, cy = y * ny, R = r / dx, s = Math.hypot(vx, vy), k = s > .62 ? .62 / s : 1
    for (let j = Math.max(1, cy - 2 * R | 0); j < Math.min(ny - 1, cy + 2 * R); j++) for (let i = Math.max(1, cx - 2 * R | 0); i < Math.min(nx - 1, cx + 2 * R); i++) {
      const w = Math.exp(-((i + .5 - cx) ** 2 + (j + .5 - cy) ** 2) / (R * R)) * .55
      u[j * (nx + 1) + i] += (vx * k - u[j * (nx + 1) + i]) * w; v[j * nx + i] += (vy * k - v[j * nx + i]) * w
    }
  }
  // 照片落进来，水往四周让开
  splash(k = 1) {
    const { nx, ny, u, v } = this
    for (let y = 0; y < ny; y++) for (let x = 1; x < nx; x++) u[y * (nx + 1) + x] += Math.sin((x / nx - .5) * Math.PI) * .16 * k
    for (let y = 1; y < ny; y++) for (let x = 0; x < nx; x++) v[y * nx + x] += Math.sin((y / ny - .5) * Math.PI) * .20 * k
  }
  step(dt) {
    dt = Math.min(dt, .05)
    if (!(dt > 0)) return
    const n = Math.max(1, Math.ceil(dt / .0042))
    for (let i = 0; i < n; i++) this.flow(dt / n)
    if (this.paper) this.develop(dt)
    this.pack()
  }
  flow(dt) {
    const { nx, ny, h, u, v, dx, out, d } = this, W = nx + 1
    const ax = this.fx * G * .30, ay = this.fy * G * .30, k = G * dt / dx, damp = Math.exp(-dt * .80)
    for (let y = 0; y < ny; y++) for (let x = 1; x < nx; x++) {
      const i = y * W + x, c = y * nx + x, wet = Math.min(1, (h[c] + h[c - 1]) * 260)
      u[i] = clamp((u[i] - k * (h[c] - h[c - 1]) + ax * dt) * damp * mix(.9, 1, wet), -.9, .9)
    }
    for (let y = 1; y < ny; y++) for (let x = 0; x < nx; x++) {
      const i = y * nx + x, wet = Math.min(1, (h[i] + h[i - nx]) * 260)
      v[i] = clamp((v[i] - k * (h[i] - h[i - nx]) + ay * dt) * damp * mix(.9, 1, wet), -.9, .9)
    }
    for (let y = 0; y < ny; y++) for (let x = 1; x < nx; x++) {
      const i = y * W + x, a = y + 1 < ny ? u[i + W] : u[i], b = y ? u[i - W] : u[i]
      u[i] += .055 * ((u[i - 1] + u[i + 1] + a + b) * .25 - u[i])
    }
    for (let y = 1; y < ny; y++) for (let x = 0; x < nx; x++) {
      const i = y * nx + x, r = x + 1 < nx ? v[i + 1] : v[i], l = x ? v[i - 1] : v[i]
      v[i] += .055 * ((v[i - nx] + v[i + nx] + r + l) * .25 - v[i])
    }
    const c = dt / dx
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const i = y * nx + x, j = y * W + x
      const o = (Math.max(0, u[j + 1]) + Math.max(0, -u[j]) + Math.max(0, v[i + nx]) + Math.max(0, -v[i])) * c
      out[i] = o > .92 ? .92 / o : 1
    }
    d.fill(0)
    for (let y = 0; y < ny; y++) for (let x = 1; x < nx; x++) {
      const i = y * nx + x, q = u[y * W + x], s = q > 0 ? i - 1 : i, f = q * h[s] * out[s] * c + .012 * (h[i - 1] - h[i])
      d[i - 1] -= f; d[i] += f
    }
    for (let y = 1; y < ny; y++) for (let x = 0; x < nx; x++) {
      const i = y * nx + x, q = v[i], s = q > 0 ? i - nx : i, f = q * h[s] * out[s] * c + .012 * (h[i - nx] - h[i])
      d[i - nx] -= f; d[i] += f
    }
    let sum = 0
    for (let i = 0; i < h.length; i++) { h[i] = Math.max(0, h[i] + d[i]); sum += h[i] }
    const fix = this.volume / Math.max(sum, 1e-6)
    if (Math.abs(fix - 1) > 1e-4) for (let i = 0; i < h.length; i++) h[i] *= fix
  }
  sample(a, x, y) {
    const { nx, ny } = this, fx = clamp(x * nx - .5, 0, nx - 1.001), fy = clamp(y * ny - .5, 0, ny - 1.001)
    const i = fx | 0, j = fy | 0, s = fx - i, t = fy - j, k = j * nx + i
    return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + nx] * (1 - s) + a[k + nx + 1] * s) * t
  }
  develop(dt) {
    const [px, py, pw, ph] = this.paper, { nx, ny, u, v, stir, P } = this
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const i = y * nx + x, j = y * (nx + 1) + x
      stir[i] += (Math.hypot(u[j] + u[j + 1], v[i] + v[i + nx]) * .5 - stir[i]) * Math.min(1, dt * 8)
    }
    // 快洗完时剩下的角落自己跟上，不用一格一格去找
    const m = this.mean(), rush = .020 + .55 * smooth(.72, .95, m)
    for (let j = 0; j < DEV; j++) for (let i = 0; i < DEV; i++) {
      const k = j * DEV + i, s = this.sample(stir, px + pw * (i + .5) / DEV, py + ph * (j + .5) / DEV)
      P[k] = Math.min(1, P[k] + dt * (rush + 1.5 * Math.max(0, Math.min(s, .30) - .012)))
    }
  }
  pack() {
    const { nx, ny, h, u, v, tex } = this
    let r = 0
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const i = y * nx + x, j = y * (nx + 1) + x, a = (u[j] + u[j + 1]) * .5, b = (v[i] + v[i + nx]) * .5, s = Math.hypot(a, b)
      tex[i * 4] = h[i]; tex[i * 4 + 1] = a; tex[i * 4 + 2] = b; tex[i * 4 + 3] += (Math.min(1, s * 4.2) - tex[i * 4 + 3]) * .07
      r += s
    }
    this.rough = r / (nx * ny)
  }
  mean() { let s = 0; for (const p of this.P) s += p; return s / this.P.length }
}

// 细网格上的涟漪。幅度沿用旧单位（以 26 厘米为 1），surface() 里换算成米。
export class Ripple {
  constructor(aspect, nx = 112) {
    this.nx = nx; this.ny = Math.round(nx * aspect)
    const n = this.nx * this.ny
    this.a = new Float32Array(n); this.b = new Float32Array(n); this.rest = 0
  }
  drop(x, y, amp, r = 2.4) {
    const { nx, ny, a } = this, cx = x * nx, cy = y * ny, R = Math.ceil(r * 2.4)
    for (let j = Math.max(1, cy - R | 0); j < Math.min(ny - 1, cy + R); j++) for (let i = Math.max(1, cx - R | 0); i < Math.min(nx - 1, cx + R); i++)
      a[j * nx + i] += amp * Math.exp(-((i + .5 - cx) ** 2 + (j + .5 - cy) ** 2) / (r * r))
  }
  // 一整块矩形碰到水面。四边不会真的同时着水：力道从一角往对角递减，纸底下也不起波，免得波纹在纸中央拼出一张脸
  slab(x, y, w, h, amp) {
    const { nx, ny, a } = this, W = w * nx / 2, H = h * ny / 2, r = 14
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const X = i + .5 - x * nx, Y = j + .5 - y * ny, p = Math.abs(X) - W + r, q = Math.abs(Y) - H + r, t = Math.atan2(Y, X)
      const d = Math.hypot(Math.max(p, 0), Math.max(q, 0)) + Math.min(Math.max(p, q), 0) - r + 2.4 * Math.sin(t * 3 + 1) + 1.6 * Math.sin(t * 7)
      a[j * nx + i] += amp * Math.exp(-((d / (d < 0 ? 2.2 : 4)) ** 2)) * (.34 + .30 * Math.sin(t + .8)) * (.7 + .3 * Math.sin(t * 5 + 2))
    }
  }
  step(dt) {
    this.rest += Math.min(dt, .05)
    const { nx, ny } = this, h = 1 / 90
    while (this.rest >= h) {
      this.rest -= h
      const { a, b } = this
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, c = a[k]
        const l = i ? a[k - 1] : c, r = i < nx - 1 ? a[k + 1] : c, d = j ? a[k - nx] : c, u = j < ny - 1 ? a[k + nx] : c
        b[k] = (c + (c - b[k]) * .982 + .26 * (l + r + d + u - 4 * c)) * .9965
      }
      this.a = b; this.b = a
    }
  }
}

// 把整盘水和涟漪合成一张水面：高度起伏（米）、两个方向的坡度、曲率（1/米）。着色器取一次就够。
const UNIT = .26
export function surface(tray, ripple, width) {
  const { nx, ny, a } = ripple, n = nx * ny, o = ripple.out ||= { eta: new Float32Array(n), tex: new Float32Array(n * 4) }, { eta, tex } = o
  const cx = tray.nx, cy = tray.ny, h = tray.h, e = width / nx
  // 粗网格按 B 样条放大，看不出格子
  const bs = (N, n) => Array.from({ length: n }, (_, i) => { const p = (i + .5) / n * N - .5, k = Math.floor(p), f = p - k; return [[k - 1, (1 - f) ** 3 / 6], [k, (4 - 6 * f * f + 3 * f ** 3) / 6], [k + 1, (1 + 3 * f + 3 * f * f - 3 * f ** 3) / 6], [k + 2, f ** 3 / 6]].map(([j, w]) => [clamp(j, 0, N - 1), w]) })
  const X = o.x ||= bs(cx, nx), Y = o.y ||= bs(cy, ny), row = o.row ||= new Float32Array(cy * nx)
  for (let j = 0; j < cy; j++) for (let i = 0; i < nx; i++) { const q = X[i], r = j * cx; row[j * nx + i] = h[r + q[0][0]] * q[0][1] + h[r + q[1][0]] * q[1][1] + h[r + q[2][0]] * q[2][1] + h[r + q[3][0]] * q[3][1] }
  for (let j = 0; j < ny; j++) { const [[a0, w0], [a1, w1], [a2, w2], [a3, w3]] = Y[j]; for (let i = 0; i < nx; i++) eta[j * nx + i] = row[a0 * nx + i] * w0 + row[a1 * nx + i] * w1 + row[a2 * nx + i] * w2 + row[a3 * nx + i] * w3 - DEPTH + a[j * nx + i] * UNIT }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, l = eta[i ? k - 1 : k], r = eta[i < nx - 1 ? k + 1 : k], d = eta[j ? k - nx : k], u = eta[j < ny - 1 ? k + nx : k]
    tex[k * 4] = eta[k]; tex[k * 4 + 1] = (r - l) / (2 * e); tex[k * 4 + 2] = (u - d) / (2 * e); tex[k * 4 + 3] = (l + r + u + d - 4 * eta[k]) / (e * e)
  }
  return tex
}
