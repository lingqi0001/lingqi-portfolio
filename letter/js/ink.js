// 手写。笔画存成 [x, y, 时间] 的列表，x y 以纸宽为 1，所以能重放，也能很小地寄出去。
import { clamp, mix } from './water.js'

export class Ink {
  constructor(aspect, strokes = []) { this.aspect = aspect; this.strokes = strokes }          // aspect = 高 / 宽
  get empty() { return !this.strokes.length }
  begin(x, y, t) { this.strokes.push([[+x.toFixed(4), +y.toFixed(4), Math.round(t)]]) }
  move(x, y, t) {
    const s = this.strokes.at(-1), p = s?.at(-1)
    if (p && Math.hypot(x - p[0], y - p[1]) > .0035) s.push([+x.toFixed(4), +y.toFixed(4), Math.round(t)])
  }
  // 重放时压缩停顿：写的时候想多久都行，看的时候一气呵成
  timing(max = 2600) {
    let t = 0
    const list = this.strokes.map(s => { const a = t; for (let i = 1; i < s.length; i++) t += Math.min(26, Math.max(4, s[i][2] - s[i - 1][2])); const b = t; t += 60; return [a, Math.max(b, a + 30)] })
    const k = Math.min(1, max / Math.max(1, t))
    return { list: list.map(([a, b]) => [a * k, b * k]), total: t * k }
  }
  draw(c, w, color, width, time = Infinity, max) {
    c.save(); c.strokeStyle = c.fillStyle = color; c.lineCap = c.lineJoin = 'round'
    const tm = time === Infinity ? null : this.timing(max)
    this.strokes.forEach((s, i) => {
      let n = s.length
      if (tm) { const [a, b] = tm.list[i]; if (time < a) return; n = Math.max(1, Math.ceil(clamp((time - a) / (b - a)) * n)) }
      if (s.length === 1) { c.beginPath(); c.arc(s[0][0] * w, s[0][1] * w, width * .62, 0, 7); c.fill(); return }
      let lw = width
      for (let k = 1; k < n; k++) {
        const p = s[k - 1], q = s[k], o = s[k - 2] || p, v = Math.hypot(q[0] - p[0], q[1] - p[1]) / Math.max(6, q[2] - p[2]) * 1000
        const tail = k > s.length - 4 && s.length > 7 ? mix(.55, 1, (s.length - k) / 4) : 1
        lw = mix(lw, width * clamp(1.28 - v * .30, .62, 1.25) * tail, .4)                       // 快则细，慢则粗，收笔略尖
        c.lineWidth = lw; c.beginPath()
        c.moveTo((o[0] + p[0]) / 2 * w, (o[1] + p[1]) / 2 * w)
        c.quadraticCurveTo(p[0] * w, p[1] * w, (p[0] + q[0]) / 2 * w, (p[1] + q[1]) / 2 * w)
        if (k === s.length - 1) c.lineTo(q[0] * w, q[1] * w)
        c.stroke()
      }
    })
    c.restore()
  }
}
