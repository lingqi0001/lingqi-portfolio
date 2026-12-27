// 印刷台：一张画布管颜色，一张管烫金（R）和凹凸（G，128 为平）。画的时候都用 1800 宽的坐标，实际多大由 px 定。
import { random } from './water.js'
export { random }
export const board = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = Math.round(h); return c }
export class Press {
  constructor(px, w, h, base, gold) {
    this.k = px / w; this.w = w; this.h = h; this.gold = gold; this.al = board(px, h * this.k); this.fo = board(px, h * this.k); this.a = this.al.getContext('2d'); this.f = this.fo.getContext('2d')
    for (const [c, col] of [[this.a, base], [this.f, 'rgb(0,128,0)']]) { c.fillStyle = col; c.fillRect(0, 0, px, c.canvas.height); c.scale(this.k, this.k); c.lineCap = c.lineJoin = 'round' }
  }
  both(fn) { fn(this.a); fn(this.f) }
  save(fn) { this.both(c => c.save()); fn(); this.both(c => c.restore()) }
  copy(y, h, to) { const { k } = this; this.both(c => { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(c.canvas, 0, Math.round(y * k), c.canvas.width, Math.round(h * k), 0, Math.round(to * k), c.canvas.width, Math.round(h * k)); c.restore() }) }
  // 烫金：压进去一点点，边上有一道坎
  foil(p, w = 0) { const { a, f } = this; a.fillStyle = a.strokeStyle = this.gold; f.fillStyle = f.strokeStyle = 'rgb(255,104,0)'; for (const c of [a, f]) { c.lineWidth = w; w ? c.stroke(p) : c.fill(p) } }
  ink(p, col, w = 0) { const { a } = this; a.fillStyle = a.strokeStyle = col; a.lineWidth = w; w ? a.stroke(p) : a.fill(p) }
  // 压凸：由外到里一层层抬高，边缘是圆的
  raise(p, h = 60, r = 9) { const { f } = this; f.save(); f.clip(p); f.fillStyle = `rgb(0,${128 + h | 0},0)`; f.fill(p); for (let i = 0; i <= 6; i++) { const k = i / 6; f.lineWidth = r * 2 * (1 - k) + .5; f.strokeStyle = `rgb(0,${128 + h * Math.sin(k * 1.57) | 0},0)`; f.stroke(p) } f.restore() }
  // 一条压凸（或压凹）的线：几笔叠起来，由宽到窄
  line(p, ...steps) { const { f } = this; for (const [w, g] of steps) { f.strokeStyle = `rgb(0,${g},0)`; f.lineWidth = w; f.stroke(p) } }
}
export const P2 = d => new Path2D(d)
export const circle = (x, y, r) => { const p = new Path2D(); p.arc(x, y, r, 0, 7); return p }
export const star4 = (x, y, r, k = .16) => { const p = new Path2D(); for (let i = 0; i < 8; i++) { const q = i * Math.PI / 4, s = i % 2 ? r * k : r; p[i ? 'lineTo' : 'moveTo'](x + Math.sin(q) * s, y - Math.cos(q) * s) } p.closePath(); return p }
// ---------- 几样花草，信封、邮票、火漆章、掉出来的小东西都用这几个画 ----------
export function pine(x, y, h, r, tiers = 5) { let d = `M${x} ${y - h}`, L = [], R = []; for (let i = 0; i < tiers; i++) { const t = (i + 1) / tiers, w = h * .30 * t * (.9 + r() * .2), v = y - h + h * t * .94; R.push(`Q${x + w * .35} ${v - h * .07} ${x + w} ${v}L${x + w * .42} ${v - h * .015}`); L.unshift(`L${x - w * .42} ${v - h * .015}L${x - w} ${v}Q${x - w * .35} ${v - h * .07} ${i ? x - h * .30 * (i / tiers) * .42 : x} ${i ? y - h + h * (i / tiers) * .94 - h * .015 : y - h}`) } return P2(d + R.join('') + L.join('') + 'Z') }
export const plum = (x, y, r, a) => { const p = new Path2D(); for (let i = 0; i < 5; i++) { const b = a + i * 1.2566, c = Math.cos(b), s = Math.sin(b), q = (u, v) => [x + (u * c - v * s) * r, y + (u * s + v * c) * r]; p.moveTo(...q(.10, 0)); p.bezierCurveTo(...q(.30, -.52), ...q(.92, -.56), ...q(.98, -.06)); p.bezierCurveTo(...q(1.0, .02), ...q(.99, .04), ...q(.97, .08)); p.bezierCurveTo(...q(.90, .56), ...q(.30, .52), ...q(.10, 0)) } return p }
export const leaf = (x, y, a, l, w = .32) => { const u = Math.cos(a), v = Math.sin(a), q = (s, t) => `${(x + u * s - v * t).toFixed(1)} ${(y + v * s + u * t).toFixed(1)}`; return P2(`M${q(0, 0)}C${q(l * .25, -l * w)} ${q(l * .75, -l * w * .8)} ${q(l, 0)}C${q(l * .75, l * w * .8)} ${q(l * .25, l * w)} ${q(0, 0)}Z`) }
export function petal(c, x, y, a, l, w, col, vein, tip = .5) {
  c.save(); c.translate(x, y); c.rotate(a); const g = c.createLinearGradient(0, 0, l, 0); col.forEach((k, i) => g.addColorStop(i / (col.length - 1), k)); c.fillStyle = g
  c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(l * .25, -w * .9, l * .78, -w * 1.05, l, -w * tip * .3); c.quadraticCurveTo(l * 1.02, 0, l, w * tip * .3); c.bezierCurveTo(l * .78, w * 1.05, l * .25, w * .9, 0, 0); c.fill()
  c.strokeStyle = vein; c.lineWidth = Math.max(1, w * .035); for (const k of [-.55, -.28, 0, .28, .55]) { c.beginPath(); c.moveTo(l * .06, 0); c.quadraticCurveTo(l * .5, w * k * 1.05, l * (.93 - Math.abs(k) * .12), w * k * .62); c.stroke() } c.restore()
}
export function daisy(c, x, y, r, a, rnd) {
  for (let i = 0; i < 15; i++) petal(c, x, y, a + i * Math.PI * 2 / 15 + (rnd() - .5) * .16, r * (.92 + rnd() * .16), r * .15, ['#e4d7b4', '#fbf7ec', '#f4ecd9'], 'rgba(150,130,90,.30)'); c.fillStyle = '#c08a2a'; c.fill(circle(x, y, r * .24))
  for (let i = 0; i < 60; i++) { const q = rnd() * 6.283, l = Math.sqrt(rnd()) * r * .22; c.fillStyle = i % 3 ? '#8f5f1a' : '#e3b551'; c.fill(circle(x + Math.cos(q) * l, y + Math.sin(q) * l, r * .022)) }
}
