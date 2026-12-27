// 一面纸上的东西：贴纸可放在打字和手写的上方或下方。照片背面和信封正面都用它。
// 存成 { ink: 笔画, text: { s 内容, f 笔, x y 中心, k 大小 }, stick: [{ n 名字, x y 中心, w 宽, r 角度, above 在字上方 }] }，长度都以纸宽为 1。
import { clamp } from './water.js'
import { Ink } from './ink.js'
import { glyph, need, version, HANDS } from './glyphs.js'
import { picture, loadSticker } from './stickers.js'

export const NOTE = { max: 120, em: .086, wide: .84, x: .5, y: .5, round: 0, bold: 2.5 }, NAME = { max: 20, em: .118, wide: .74, x: .46, y: .60, round: .0117, bold: 5, one: 1 }
const LEAD = 1.40, FULL = 30                                   // 行距；一面最多贴几张
const cut = window.Intl?.Segmenter && new Intl.Segmenter('zh', { granularity: 'grapheme' })
export const letters = s => cut ? Array.from(cut.segment(s), x => x.segment) : Array.from(s)     // 一个表情由好几个字符拼成，不能从中间切开
const num = (v, d, a = -9, b = 9) => Number.isFinite(+v) ? clamp(+v, a, b) : d
const hash = i => { const v = Math.sin(i * 127.1 + 31.7) * 43758.5453; return v - Math.floor(v) - .5 }
const SYS = '"Kaiti SC",STKaiti,KaiTi,"PingFang SC","Noto Sans SC",system-ui,sans-serif', rule = document.createElement('canvas').getContext('2d'), sizes = new Map()
const sysWide = s => { if (!sizes.has(s)) { rule.font = `100px ${SYS}`; sizes.set(s, rule.measureText(s).width / 100) } return sizes.get(s) }
const board = [], sheet = (i, w, h) => { const c = board[i] ||= document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h } const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); return x }
const light = s => { const m = /^#(..)(..)(..)$/.exec(s); return m ? (.3 * parseInt(m[1], 16) + .59 * parseInt(m[2], 16) + .11 * parseInt(m[3], 16)) / 255 : null }

export class Card {
  constructor(aspect, data, kind = NOTE) {
    const d = Array.isArray(data) ? { ink: data } : data || {}, t = d.text || {}                 // 旧信只有笔画
    Object.assign(this, { aspect, kind, air: new Set(), caret: null, fresh: null })              // air：正拿在手里、画在外面的贴纸；fresh：刚打进来的字，写给人看
    this.ink = new Ink(aspect, Array.isArray(d.ink) ? d.ink : [])
    this.text = { s: letters(String(t.s || '').replace(/\r/g, '')).slice(0, kind.max).join(''), f: HANDS[t.f] ? t.f : 'pen', x: num(t.x, kind.x, 0, 1), y: num(t.y, kind.y * aspect, 0, aspect), k: num(t.k, 1, .3, 4), r: num(t.r, 0, -99, 99) }
    this.stick = (Array.isArray(d.stick) ? d.stick : []).filter(o => /^\w{1,16}$/.test(o?.n)).slice(0, FULL).map(o => ({ n: o.n, x: num(o.x, .5), y: num(o.y, .5), w: num(o.w, .3, .02, 1.6), r: num(o.r, 0, -99, 99), above: o.above === true }))
  }
  get data() { const r = v => +v.toFixed(4), t = this.text; return { ink: this.ink.strokes, text: this.has ? { s: t.s, f: t.f, x: r(t.x), y: r(t.y), k: r(t.k), ...(t.r ? { r: r(t.r) } : {}) } : null, stick: this.stick.map(o => ({ n: o.n, x: r(o.x), y: r(o.y), w: r(o.w), r: r(o.r), ...(o.above ? { above: true } : {}) })) } }
  get has() { return !!this.text.s.trim() }
  get empty() { return !this.has && this.ink.empty && !this.stick.length }
  get full() { return this.stick.length >= FULL }
  ready() { return Promise.all([need(this.text.s, this.text.f), ...this.stick.map(o => loadSticker(o.n))]) }

  // ---------- 排版 ----------
  get em() { return this.kind.em * (this.kind === NOTE ? .45 + .43 * Math.min(1.29, this.aspect) : 1) }      // 横着的照片背面，字小一点
  // 每个字：s 内容，i n 在原文里的位置和长度，g 字形，a 占多宽，p 标点属于前一个（1）还是后一个（2）
  cells() {
    let i = 0
    return letters(this.text.s).map(s => {
      const g = s === '\n' ? null : s === ' ' || s === '\t' ? null : glyph(s, this.text.f), o = { s, i, n: s.length, g, a: s === '\n' ? 0 : s === ' ' ? .30 : g ? g.a : g === undefined && s > '\u2E80' ? .84 : sysWide(s) * .92, p: /^[，。、！？：；）」》】”’…—～,.!?:;)\]}%]$/.test(s) ? 1 : /^[（「《【“‘(\[{]$/.test(s) ? 2 : 0, w: /^[\u0021-\u024F]+$/.test(s) }; i += s.length; return o
    })
  }
  wrap(cells, em) {
    const lim = this.kind.wide / em, rows = []; let row = [], x = 0
    const end = hard => { rows.push({ cells: row, w: x, hard }); row = []; x = 0 }
    for (let k = 0; k < cells.length;) {
      const c = cells[k]; if (c.s === '\n') { end(c); k++; continue }
      let m = k + 1; if (c.w) while (cells[m]?.w) m++; else if (c.p === 2) while (cells[m] && cells[m - 1].p === 2 && cells[m].s !== '\n') m++        // 英文单词不拆开；开口的引号括号跟着后面的字走
      while (cells[m]?.p === 1) m++                                                             // 句读不落在行首
      const run = cells.slice(k, m), w = run.reduce((a, o) => a + o.a, 0), tail = run.at(-1).p === 1 && !c.w ? run.at(-1).a * .8 : 0
      if (row.length && x + w - tail > lim && c.s !== ' ') end()
      for (const o of run) { if (row.length && x + o.a - (o.p === 1 ? o.a * .8 : 0) > lim && o.s !== ' ') end(); o.x = x; row.push(o); x += o.a }
      k = m
    }
    end(); return rows
  }
  lay() {
    const t = this.text, key = [t.s, t.f, t.x, t.y, t.k, version, this.aspect].join('|'); if (this.key === key) return this.box
    const cells = this.cells(), H = this.aspect; let em = this.em * t.k, rows, w
    for (; ; em *= .96) { rows = this.wrap(cells, em); w = Math.max(...rows.map(r => r.w)) * em; if (em < .012 || rows.length * LEAD * em <= H * .93 && w <= .95) break }
    const h = rows.length * LEAD * em, m = Math.min(.03, H * .035), x = clamp(t.x, w / 2 + m, 1 - w / 2 - m), y = clamp(t.y, h / 2 + m, H - h / 2 - m)
    rows.forEach((r, j) => { r.x = x - w / 2; r.y = y - h / 2 + (j + .5) * LEAD * em; r.i = r.cells[0]?.i ?? r.hard?.i ?? t.s.length })
    this.key = key; return this.box = { rows, em, w, h, x, y, n: cells.length }
  }
  // 光标可以停的位置
  stops() {
    const { rows, em } = this.lay(), out = []
    rows.forEach((r, j) => { for (const c of r.cells) out.push({ i: c.i, x: r.x + c.x * em, y: r.y, j }); const last = j === rows.length - 1; if (r.hard || last) out.push({ i: r.hard ? r.hard.i : this.text.s.length, x: r.x + r.w * em, y: r.y, j }); else out.push({ i: rows[j + 1].i, x: r.x + r.w * em, y: r.y, j, soft: 1 }) })
    return out
  }
  spot(i) { const a = this.stops().filter(o => !o.soft); return a.find(o => o.i >= i) || a.at(-1) }
  local(x, y) {
    const b = this.lay(), r = this.text.r
    if (!r) return [x, y]
    const c = Math.cos(r), s = Math.sin(r), dx = x - b.x, dy = y - b.y
    return [b.x + dx * c + dy * s, b.y + dy * c - dx * s]
  }
  index(x, y) {
    const [lx, ly] = this.local(x, y), { rows, em } = this.lay(), j = clamp(Math.round((ly - rows[0].y) / em / LEAD), 0, rows.length - 1)
    return this.stops().filter(o => o.j === j).reduce((a, b) => Math.abs(b.x - lx) < Math.abs(a.x - lx) ? b : a).i
  }
  over(x, y, pad = .03) { const [lx, ly] = this.local(x, y), b = this.lay(); return this.text.s && Math.abs(lx - b.x) < b.w / 2 + pad && Math.abs(ly - b.y) < b.h / 2 + pad }
  hit(x, y) {                                                                                  // 点到的最上面一张贴纸；小的也好点中
    const contains = o => { const i = picture(o.n), q = i ? i.naturalHeight / i.naturalWidth : 1, c = Math.cos(o.r), s = Math.sin(o.r), dx = x - o.x, dy = y - o.y, pad = .02; return Math.abs(dx * c + dy * s) < o.w / 2 + pad && Math.abs(dy * c - dx * s) < o.w * q / 2 + pad }
    return this.stick.findLast(o => o.above && contains(o)) || this.stick.findLast(contains)
  }

  // ---------- 重放 ----------
  pace() {                                                                                     // 每个字从第几毫秒开始写；句号后面歇一下
    const at = []; let u = 0; for (const c of this.cells()) { at.push(u); u += /\s/.test(c.s) ? .3 : c.w ? .45 : c.p ? .6 : 1; if (/^[。！？….!?\n]$/.test(c.s)) u += .8 }
    const k = Math.min(96, (this.ink.empty ? 2700 : 1650) / Math.max(1, u)); return { at: at.map(v => v * k), k, total: this.has ? u * k + k : 0 }
  }
  timing() { const text = this.pace().total, ink = this.ink.empty ? 0 : this.ink.timing(2850 - text).total; return { text, ink, total: text + ink } }

  // ---------- 画 ----------
  words(c, w, color, time) {
    if (!this.text.s) return
    const b = this.lay(), { rows, em } = b, E = em * w, p = time < Infinity ? this.pace() : null, f = this.fresh, tr = this.text.r
    if (tr) { c.save(); c.translate(b.x * w, b.y * w); c.rotate(tr); c.translate(-b.x * w, -b.y * w) }
    for (const r of rows) for (const o of r.cells) {
      let u = 1; const n = Math.round(o.i)
      if (p) { const k = this.order(o.i); u = (time - p.at[k]) / (p.k * 1.5) } else if (f && o.i >= f.a && o.i < f.b) u = (f.t - (o.i - f.a) * f.gap) / 170
      if (u <= 0 || /\s/.test(o.s)) continue
      c.save(); c.fillStyle = color; c.translate((r.x + (o.x + o.a / 2) * em) * w, (r.y + (.012 * Math.sin(o.x * .7 + r.i) + hash(n) * .045) * em) * w)
      const word = o.w || o.p; c.rotate(word ? hash(r.i + 9) * .02 : hash(n + 71) * .062); const z = 1 + (word ? 0 : hash(n + 137) * .06); c.scale(E * z, E * z); c.translate(-o.a / 2, .30)      // 每个字高低、歪斜、大小差一点点
      if (u < 1) { const q = u * (o.a + 1.5); c.beginPath(); c.moveTo(-.25, -1.0); c.lineTo(-.25 + q * 1.15, -1.0); c.lineTo(-.25, -1.0 + q * 1.15); c.closePath(); c.clip() }           // 从左上往右下写出来
      if (o.g) { c.translate(o.g.dx, o.g.dy); c.scale(1 / 256, 1 / 256); c.fill(o.g.p); if (this.kind.bold && this.text.f === 'pen') { c.strokeStyle = color; c.lineWidth = this.kind.bold + (o.w ? 5 : 0); c.lineJoin = 'round'; c.stroke(o.g.p) } }
      else { c.scale(1 / 100, 1 / 100); c.font = `92px ${SYS}`; c.textBaseline = 'alphabetic'; c.fillText(o.s, 0, 0) }
      c.restore()
    }
    if (tr) c.restore()
  }
  order(i) { const b = this.lay(); b.nth ||= new Map(b.rows.flatMap(r => r.cells.concat(r.hard || [])).map((o, k) => [o.i, k])); return b.nth.get(i) }
  write(c, w, color, width, time) {
    const t = time < Infinity ? this.timing() : null
    this.words(c, w, color, time); if (!t || time > t.text) this.ink.draw(c, w, color, width, t ? time - t.text : Infinity, t ? 2850 - t.text : undefined)
  }
  stickers(c, w, list, shade = 1) {
    for (const o of list) {
      const i = picture(o.n); if (!i || this.air.has(o)) continue
      const W = o.w * w, h = W * i.naturalHeight / i.naturalWidth; c.save(); c.translate(o.x * w, o.y * w); c.rotate(o.r)
      if (shade) { c.shadowColor = 'rgba(38,22,8,.36)'; c.shadowBlur = w * .0065; c.shadowOffsetX = w * .0012; c.shadowOffsetY = w * .0032 } else if (!o.clash) c.globalCompositeOperation = 'destination-out'
      c.drawImage(i, -W / 2, -h / 2, W, h); c.restore()
    }
  }
  draw(c, w, color, width, time = Infinity) {
    const H = this.aspect * w, r = this.kind.round * w; c.save(); c.beginPath(); r && c.roundRect ? c.roundRect(0, 0, w, H, r) : c.rect(0, 0, w, H); c.clip()
    const below = this.stick.filter(o => !o.above)
    this.stickers(c, w, below); this.select(c, w, color)
    // 墨色和下面的贴纸太接近就看不清：在那张贴纸上换一种墨
    const L = light(color), M = L > .5 ? '#2b3352' : '#fff4e0', away = light(M)
    let clash = 0; if (L !== null && (this.has || !this.ink.empty)) for (const o of below) { const i = picture(o.n); o.clash = !!i && i.cover > .42 && Math.abs(i.light - L) < .34 && Math.abs(i.light - away) > Math.abs(i.light - L); if (o.clash && !this.air.has(o)) clash = 1 }
    if (!clash) this.write(c, w, color, width, time)
    else {
      const W = Math.round(w), h = Math.round(H), m = sheet(0, W, h); this.stickers(m, w, below, 0)
      for (const [q, op] of [[color, 'destination-out'], [M, 'destination-in']]) { const x = sheet(1, W, h); this.write(x, w, q, width, time); x.globalCompositeOperation = op; x.drawImage(m.canvas, 0, 0); c.drawImage(x.canvas, 0, 0) }
    }
    this.stickers(c, w, this.stick.filter(o => o.above))
    c.restore()
  }
  // 打字时的光标、选中的字、拼音下面的线
  select(c, w, color) {
    const k = this.caret; if (!k) return
    const b = this.lay(), { em, rows } = b, h = em * 1.08 * w, tr = this.text.r; c.save()
    if (tr) { c.translate(b.x * w, b.y * w); c.rotate(tr); c.translate(-b.x * w, -b.y * w) }
    c.fillStyle = color
    const band = (a, b, f) => { for (const r of rows) { const q = r.cells.filter(o => o.i >= a && o.i < b); if (q.length) f((r.x + q[0].x * em) * w, r.y * w, (q.at(-1).x + q.at(-1).a - q[0].x) * em * w) } }
    if (k.b > k.a) { c.globalAlpha = .16; band(k.a, k.b, (x, y, l) => c.fillRect(x, y - h / 2, l, h)) }
    if (k.m) { c.globalAlpha = .5; band(...k.m, (x, y, l) => c.fillRect(x, y + h * .52, l, w * .0028)) }
    if (k.on && k.a === k.b) { const o = this.spot(k.a); c.globalAlpha = .9; c.fillRect(o.x * w - w * .002, o.y * w - h / 2, w * .0042, h) }
    c.restore()
  }
}
