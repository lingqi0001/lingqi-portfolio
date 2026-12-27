// 在纸上写字、贴贴纸时，底部的三排控件和手指的动作。内容本身在 card.js；画面由 main.js 每帧画。
import { onSheet, project } from './world.js'
import { spin } from './film.js'
import { clamp, mix } from './water.js'
import { letters } from './card.js?v=1227s'
import { HANDS, need, onGlyphs } from './glyphs.js'
import { SETS, CELL, COLS, order, catalog, sprites, sheetUrl, loadSticker, picture } from './stickers.js'

const $ = q => document.querySelector(q), el = (tag, cls = '', text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text })
const stage = $('#stage'), canvas = $('#view'), box = $('#deco'), ta = $('#type'), [modes, opts, tray] = box.children
const NAMES = { type: '打字', pen: '手写', stick: '贴纸' }, EMPTY = { type: '点一下纸，开始打字', pen: '用手指写', stick: '点一张贴上去' }
const W_MIN = .07, W_MAX = 1.3, LOG_MIN = Math.log(W_MIN), LOG_MAX = Math.log(W_MAX)
const K_MIN = .35, K_MAX = 4, K_LOG_MIN = Math.log(K_MIN), K_LOG_MAX = Math.log(K_MAX)
const normDeg = r => Math.round(((r * 180 / Math.PI + 180) % 360 + 360) % 360 - 180) || 0

// host：unit(事件) → 画面坐标，s 画面状态，paint() 重画这面纸，change() 按钮文字要变，lay() 重新摆纸，say(字)，buzz(毫秒)，theme()
export class Edit {
  constructor(host) {
    Object.assign(this, { host, card: null, mode: 'type', pts: new Map(), bits: [], gone: [], kb: 0, top: 0, guess: 0, last: null, set: null, turn: 0, overTrash: false })
    for (const m in NAMES) { const b = el('button', '', NAMES[m]); b.dataset.k = m; b.onclick = () => this.pick(m); modes.append(b) }
    this.layers = el('div', 'layers')
    this.layers.hidden = true
    this.layers.setAttribute('role', 'group')
    this.layers.setAttribute('aria-label', '旋转、大小与删除控制')
    this.layerBtns = el('div', 'layer-btns')
    for (const above of [false, true]) {
      const b = el('button', '', above ? '在文字上方' : '在文字下方')
      b.onclick = () => {
        if (!this.last || this.mode !== 'stick' || this.hold) return
        this.last.above = above
        this.updateLayers(); host.paint(); host.buzz(6)
      }
      this.layerBtns.append(b)
    }
    this.tune = el('div', 'tune')
    const makeBar = (label, cls, opts) => {
      const id = 'tune-' + cls
      const row = el('div', 'tune-row'), lbl = Object.assign(el('label', 'lbl', label), { htmlFor: id }), { reset, aria, ...props } = opts
      const input = Object.assign(el('input', cls), { id, type: 'range', ...props })
      input.setAttribute('aria-label', aria)
      const val = reset ? el('button', 'val', '0°') : el('span', 'val', '')
      if (reset) { val.type = 'button'; val.setAttribute('aria-label', '重置旋转角度') }
      row.append(lbl, input, val); this.tune.append(row)
      return [input, val]
    }
    ;[this.rotIn, this.rotVal] = makeBar('旋转', 'rot', { min: -180, max: 180, step: 1, value: 0, reset: 1, aria: '旋转角度' })
    ;[this.sizeIn, this.sizeVal] = makeBar('大小', 'size', { min: 0, max: 1, step: .005, value: .5, aria: '大小' })
    this.rotIn.oninput = () => {
      const o = this.target(); if (!o) return
      const was = normDeg(o.r), deg = +this.rotIn.value, r = deg * Math.PI / 180
      o.r = r
      if (o === this.last) { const b = this.bits.find(q => q.o === o); if (b?.go) b.go.b[3] = r }
      this.syncBars(); host.paint()
      if (deg === 0 && was !== 0) host.buzz(4)
    }
    this.rotVal.onclick = () => {
      const o = this.target(); if (!o || !normDeg(o.r)) return
      o.r = 0
      if (o === this.last) { const b = this.bits.find(q => q.o === o); if (b?.go) b.go.b[3] = 0 }
      this.syncBars(); host.paint(); host.buzz(6)
    }
    this.sizeIn.oninput = () => {
      const o = this.target(); if (!o) return
      const isText = this.mode === 'type'
      const v = Math.exp(mix(isText ? K_LOG_MIN : LOG_MIN, isText ? K_LOG_MAX : LOG_MAX, +this.sizeIn.value))
      if (isText) o.k = v
      else { o.w = v; const b = this.bits.find(q => q.o === o); if (b?.go) b.go.b[2] = v }
      this.syncBars(); host.paint()
    }
    this.trash = el('div', 'layers-trash', '拖动到这里可以删除')
    this.trash.hidden = true
    this.layers.append(this.layerBtns, this.tune, this.trash)
    $('#tip').before(this.layers)
    tray.addEventListener('pointerdown', e => this.lift(e)); tray.addEventListener('pointermove', e => this.carry(e))
    for (const t of ['pointerup', 'pointercancel']) tray.addEventListener(t, e => this.leave(e, t === 'pointerup'))
    tray.onclick = e => { const b = e.target.closest('button'); if (b && !this.lifted) this.put(b); this.lifted = 0 }
    canvas.addEventListener('mousedown', e => { if (this.card) e.preventDefault() })
    canvas.addEventListener('click', () => { const q = this.want; this.want = null; if (q && this.card && this.mode === 'type') this.focus(q) })
    ta.oninput = () => { if (!this.mid) this.typed() ; else this.read() }
    ta.addEventListener('compositionstart', () => { this.mid = [ta.selectionStart, ta.selectionStart] })
    ta.addEventListener('compositionupdate', e => { if (this.mid) this.mid[1] = this.mid[0] + e.data.length })
    ta.addEventListener('compositionend', () => { this.mid = null; this.typed() })
    ta.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && this.card?.kind.one) { e.preventDefault(); ta.blur() } }
    ta.onfocus = () => { this.wide = innerWidth; stage.style.height = stage.clientHeight + 'px'; this.kb = this.guess; this.fit(); setTimeout(() => this.fit(1), 700) }       // 有的浏览器弹键盘会把页面压矮，先把高度定住
    ta.onblur = () => { this.mid = null; if (this.card) { this.card.caret = null; this.host.paint(); this.host.change() } this.fit(1); setTimeout(() => { if (!this.typing) stage.style.height = '' }, 400); scrollTo(0, 0) }
    for (const t of ['resize', 'scroll']) window.visualViewport?.addEventListener(t, () => this.fit(1))
    addEventListener('resize', () => { if (this.typing && innerWidth !== this.wide) { ta.blur(); stage.style.height = '' } })
  }
  get typing() { return document.activeElement === ta }
  get dragging() { return !!this.hold || (this.grip === 'text' && !!this.base0?.moved) }
  target() { return this.mode === 'stick' ? this.last : this.mode === 'type' && this.card?.has ? this.card.text : null }
  inTrash(x, y) {
    if (this.layers.hidden) return false
    const r = this.layers.getBoundingClientRect()
    return x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 10 && y <= r.bottom + 14
  }
  get tip() {
    const c = this.card; if (!c) return ''
    if (this.dragging || this.off) return ''
    const drift = !!this.host.drift?.()
    return this.mode === 'type' ? c.has ? '' : c.kind.one ? (drift ? '在封面上写一句话' : '点一下信封，写朋友的名字') : EMPTY.type : this.mode === 'pen' ? c.ink.empty ? c.kind.one ? (drift ? '在封面上写一句话' : '用手指写朋友的名字') : EMPTY.pen : '' : c.stick.length ? '' : EMPTY.stick
  }
  // 换到这面纸上。paper() 返回 [物体, 宽, 高]（米）
  open(card, paper) {
    if (this.card === card) return this.menu()
    this.close(); Object.assign(this, { card, paper, mode: 'type', last: null }); ta.hidden = false; ta.value = card.text.s; ta.enterKeyHint = card.kind.one ? 'done' : 'enter'; if (!card.has && this.host.theme() === 'spring') card.text.f = 'brush'
    need('，。', card.text.f); this.menu()
  }
  close() {
    if (!this.card) return
    const c = this.card; this.drop(); this.layers.hidden = true; c.caret = c.fresh = null; c.air.clear(); this.host.paint(); this.card = null; if (this.typing) ta.blur(); ta.hidden = true; this.fit(); for (const b of this.bits) b.el.remove(); this.bits = []; this.off = 0
  }
  drop() { if (this.hold) { this.hold.to = 0; this.release(false) } this.pts.clear(); this.from = this.hold = this.grip = null; this.overTrash = false }
  stop() { if (this.card) this.drop() }

  // ---------- 底部 ----------
  pick(m) { if (this.typing) ta.blur(); this.drop(); if (m === 'pen' || m === 'stick' || m === 'type') this.mode = m; this.want = null; this.host.change(); this.host.lay(); if (m === 'type' && this.card) this.focus([-9, -9]) }
  menu() {
    const { mode, card } = this; for (const b of modes.children) b.className = b.dataset.k === mode ? 'now' : ''
    const key = mode + (mode === 'stick' ? this.host.theme() : ''); if (this.shown !== key) { this.shown = key; opts.replaceChildren(...this.options()); opts.scrollLeft = 0 }
    for (const b of opts.children) { const k = b.dataset.k; if (mode === 'pen') b.disabled = card.ink.empty; else b.className = k === (mode === 'type' ? card.text.f : this.set) ? 'now' : '' }
    tray.hidden = mode !== 'stick'
    this.updateLayers()
  }
  updateLayers() {
    const drag = this.dragging, o = this.target(), hide = !drag && !o, changed = this.layers.hidden !== hide
    this.layers.hidden = hide
    this.layers.classList.toggle('is-trash', drag)
    this.layerBtns.hidden = drag || this.mode !== 'stick'
    this.tune.hidden = drag
    this.trash.hidden = !drag
    if (drag) {
      const hot = !!this.overTrash || !!this.off
      this.trash.classList.toggle('hot', hot)
      this.trash.textContent = hot ? '松手删除' : '拖动到这里可以删除'
    } else {
      this.overTrash = false
      for (const [i, b] of Array.from(this.layerBtns.children).entries()) {
        b.setAttribute('aria-pressed', !!this.last?.above === (i === 1))
      }
      if (o) this.syncBars()
    }
    if (changed) this.host.lay()
  }
  syncBars() {
    const o = this.target(); if (!o) return
    const isText = this.mode === 'type', d = normDeg(o.r)
    const val = isText ? o.k : o.w, lo = isText ? K_LOG_MIN : LOG_MIN, hi = isText ? K_LOG_MAX : LOG_MAX
    const pct = Math.round(val * 100)
    this.rotIn.value = d
    this.rotIn.setAttribute('aria-valuetext', d + '度')
    this.rotVal.textContent = d + '°'
    this.rotVal.disabled = !d
    this.sizeIn.value = clamp((Math.log(Math.max(val, .001)) - lo) / (hi - lo), 0, 1)
    this.sizeIn.setAttribute('aria-valuetext', pct + '%')
    this.sizeVal.textContent = pct + '%'
  }
  options() {
    const make = (k, text, f) => { const b = el('button', '', text); b.dataset.k = k; b.onclick = f; return b }, { host } = this
    if (this.mode === 'type') return Object.keys(HANDS).map(k => make(k, HANDS[k], async () => { const c = this.card; await Promise.race([need(c.text.s, k), new Promise(r => setTimeout(r, 1500))]); if (this.card !== c) return; c.text.f = k; this.anew(0, c.text.s.length); host.paint(); host.change() }))
    if (this.mode === 'pen') return [make('undo', '撤销', () => { this.card.ink.strokes.pop(); host.paint(); host.change() }), make('wipe', '擦掉', () => { this.card.ink.strokes = []; host.paint(); host.change() })]
    const sets = order(host.theme()); if (!sets.includes(this.set) || this.first !== sets[0]) this.set = this.first = sets[0]
    this.fill(this.set); return sets.map(k => make(k, SETS[k], e => { this.set = k; this.menu(); this.fill(k); const b = e.currentTarget; opts.scrollTo({ left: b.offsetLeft - (opts.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }) }))
  }
  async fill(set) {
    tray.replaceChildren(); tray.scrollLeft = 0
    try {
      const [all] = await Promise.all([catalog(), sprites(set)]); if (this.set !== set) return
      const n = all[set].length, rows = Math.ceil(n / COLS)
      tray.replaceChildren(...all[set].map(([name, w, h], i) => { const b = el('button'), p = el('i'); b.setAttribute('aria-label', '贴纸 ' + (i + 1)); Object.assign(b.dataset, { n: name, w, h, i }); Object.assign(p.style, { backgroundImage: `url(${sheetUrl(set)})`, backgroundSize: `${COLS * 100}% ${rows * 100}%`, backgroundPosition: `${i % COLS / (COLS - 1) * 100}% ${rows > 1 ? Math.floor(i / COLS) / (rows - 1) * 100 : 0}%` }); b.append(p); return b }))
    } catch { if (this.set === set && this.mode === 'stick' && this.card) { const b = el('span', '', '没加载出来，点上面的名字再试一次'); tray.replaceChildren(b) } }
  }

  // ---------- 键盘 ----------
  // 键盘挡住多高：用能看见的那一块去量。sure 是真的量，不是猜
  fit(sure) {
    const v = window.visualViewport, r = stage.getBoundingClientRect(), was = this.kb + this.top; this.top = 0
    if (!this.typing) this.kb = 0
    else if (v) { const h = r.bottom - v.offsetTop - v.height; if (h > 90) { this.kb = this.guess = h; this.top = Math.max(0, v.offsetTop - r.top) } else if (sure) this.kb = 0 }
    if (was !== this.kb + this.top || this.high !== !!this.kb) { this.high = !!this.kb; this.host.change(); this.host.lay() }
  }
  read() { this.card.text.s = ta.value; this.host.paint() }
  // 打进来一段：掐掉超出的字，新的字一笔笔写出来
  typed() {
    const c = this.card; if (!c) return
    const was = c.text.s, at = ta.selectionStart, v = ta.value.replace(/\r/g, ''), over = letters(v).length - c.kind.max
    if (over > 0) { const a = letters(v.slice(0, at)); a.splice(Math.max(0, a.length - over)); const h = a.join(''), all = letters(h + v.slice(at)).slice(0, c.kind.max).join(''); ta.value = all; ta.setSelectionRange(h.length, h.length); this.host.buzz(20) } else if (v !== ta.value) ta.value = v
    const now = ta.value; let a = 0, b = 0; while (a < was.length && was[a] === now[a]) a++; while (b < was.length - a && b < now.length - a && was.at(-1 - b) === now.at(-1 - b)) b++
    c.text.s = now; if (now.length - b > a) this.anew(a, now.length - b); if (!was.trim() !== !now.trim()) this.host.change(); this.updateLayers(); this.host.paint()
  }
  anew(a, b) { this.card.fresh = { a, b, t: 0, gap: Math.min(60, 700 / Math.max(1, b - a)) } }

  // ---------- 手指 ----------
  at(u) { const [o, w, h] = this.paper(); return onSheet(this.host.s, ...u, o, w, h) || [-1, -1] }
  px([x, y]) {                                                                                 // 纸上一点在屏幕上的位置
    const [o, w, h] = this.paper(), k = o.scale ?? 1, d = spin(o, [(Math.cos(o.turn) < 0 ? -1 : 1) * (x - .5) * w * k, (h / 2 - y * w) * k, 0]), [u, v] = project(this.host.s, [o.x + d[0], o.y + d[1], o.z + d[2]]), W = canvas.clientWidth
    return [(u + .5) * W, canvas.clientHeight / 2 - v * W]
  }
  inside(x, y) { return x > 0 && x < 1 && y > 0 && y < this.card.aspect }
  down(e) {
    this.want = null; const u = this.host.unit(e), p = { u, q: this.at(u), t: e.timeStamp, far: 0 }; p.q0 = p.q
    if (this.from?.o) return; if (e.isPrimary) this.drop(); if (this.pts.size > 1) return
    this.pts.set(e.pointerId, p); if (this.mode === 'pen') { if (this.pts.size === 1) this.draw(p, e.timeStamp); return }
    if (this.mode === 'stick') {
      if (this.pts.size === 1) { const o = this.card.hit(...p.q); if (o) this.take(o) } else if (!this.hold && this.last) this.take(this.last)
    } else if (this.pts.size === 1) this.grip = this.card.over(...p.q, .05) ? 'text' : null; else if (this.card.has) this.grip = 'text'
    this.base()
  }
  move(e) {
    const p = this.pts.get(e.pointerId); if (!p) return
    if (this.mode === 'pen') { if (p !== [...this.pts.values()][0]) return; const l = e.getCoalescedEvents?.() || []; for (const m of l.length ? l : [e]) { p.q = this.at(this.host.unit(m)); this.draw(p, m.timeStamp) } return }
    const u = this.host.unit(e); p.q = this.at(u); p.far = Math.max(p.far, Math.hypot(u[0] - p.u[0], u[1] - p.u[1])); this.overTrash = this.inTrash(e.clientX, e.clientY); this.shift()
  }
  up(e, ok) {
    const p = this.pts.get(e.pointerId); if (!p) return
    const n = this.pts.size; this.pts.delete(e.pointerId); if (this.mode === 'pen') { if (!this.pts.size) this.host.change(); return }
    if (this.pts.size) return this.base()
    if (this.mode === 'stick') { if (this.hold) this.release(ok) ; return }
    if (ok && n === 1 && p.far < .025) { if (!this.inside(...p.q)) { if (this.typing) ta.blur() } else this.want = p.q }
    if (this.grip === 'text' && this.base0?.moved) {
      const c = this.card
      if (ok && this.inTrash(e.clientX, e.clientY)) {
        Object.assign(c.text, { s: '', r: 0, k: 1 }); ta.value = ''; this.host.paint(); this.host.buzz(14); this.host.change()
      } else {
        const b = c.lay(); Object.assign(c.text, { x: b.x, y: b.y, k: b.em / c.em })
      }
    }
    this.grip = null; this.overTrash = false; this.updateLayers()
  }
  // 键盘要在 click 里叫：iPhone 抬手以后还会补一次 mousedown，早叫出来的会被它关掉；隔一会儿再叫系统又不让
  focus(q) { const c = this.card, i = c.has && c.over(...q, .08) ? c.index(...q) : c.text.s.length; if (this.typing && !this.kb) ta.blur()                       // 安卓按返回键只收键盘，不算离开输入框：先离开再进来，键盘才会再弹
    ta.focus({ preventScroll: true }); ta.setSelectionRange(i, i); this.beat = 0; this.host.paint() }
  draw(p, t) { const k = this.card.ink, ok = this.inside(...p.q); if (ok) { p.on ? k.move(...p.q, t) : k.begin(...p.q, t); this.host.paint() } p.on = ok }          // 画出纸边就断开，画回来另起一笔
  // 一根手指挪，两根手指转和缩放。手指数目一变就从眼前的样子重新算起
  base() {
    const l = [...this.pts.values()], o = this.hold?.o || (this.grip ? this.card.text : null); if (!o || !l.length) return this.base0 = null
    const c = l.reduce((a, p) => [a[0] + p.q[0] / l.length, a[1] + p.q[1] / l.length], [0, 0]), d = l[1] && [l[1].q[0] - l[0].q[0], l[1].q[1] - l[0].q[1]], z = this.grip ? this.card.lay() : o, on = Math.hypot(c[0] - z.x, c[1] - z.y) < z.w * .6
    this.base0 = { c, d, m: on ? c : [z.x, z.y],                                                // 手指在它上面就绕着手指转，离得远就让它原地转
      x: z.x, y: z.y, w: o.w, r: o.r, k: this.grip ? z.em / this.card.em : 1, moved: this.base0?.moved }
  }
  shift() {
    const b = this.base0, l = [...this.pts.values()]; if (!b) return
    if (!b.moved && !this.hold && Math.max(...l.map(p => p.far)) < .02) return; b.moved = 1
    const c = l.reduce((a, p) => [a[0] + p.q[0] / l.length, a[1] + p.q[1] / l.length], [0, 0]); let k = 1, a = 0
    if (l[1] && b.d) { const d = [l[1].q[0] - l[0].q[0], l[1].q[1] - l[0].q[1]]; k = Math.hypot(...d) / Math.max(.02, Math.hypot(...b.d)); a = Math.atan2(b.d[0] * d[1] - b.d[1] * d[0], b.d[0] * d[0] + b.d[1] * d[1]) }
    if (this.hold) {
      const o = this.hold.o, w = clamp(b.w * k, W_MIN, W_MAX); k = w / b.w; const X = b.x - b.m[0], Y = b.y - b.m[1], C = Math.cos(a), S = Math.sin(a)
      o.x = c[0] - b.c[0] + b.m[0] + (X * C - Y * S) * k; o.y = c[1] - b.c[1] + b.m[1] + (X * S + Y * C) * k; o.w = w; o.r = b.r + a; this.syncBars(); this.edge(); return
    }
    const t = this.card.text, z = this.card; t.k = clamp(b.k * k, K_MIN, K_MAX); k = t.k / b.k; t.r = b.r + a; t.x = clamp(c[0] - b.c[0] + b.m[0] + (b.x - b.m[0]) * k, 0, 1); t.y = clamp(c[1] - b.c[1] + b.m[1] + (b.y - b.m[1]) * k, 0, z.aspect); this.updateLayers(); this.host.paint()
  }

  // ---------- 贴纸 ----------
  // 拿在手里、飞过来、掉下去的贴纸都画在最上面一层，落定了才印到纸上
  bit(o, thumb) {
    let b = this.bits.find(b => b.o === o); if (b) { b.go = null; return b }
    const c = el('canvas', 'bit'), draw = i => { c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0) }, i = picture(o.n)
    if (i) draw(i); else { c.width = thumb.w; c.height = thumb.h; if (thumb.img) { const k = Math.min(1, (CELL - 6) / Math.max(thumb.w, thumb.h)), w = Math.round(thumb.w * k), h = Math.round(thumb.h * k); c.getContext('2d').drawImage(thumb.img, thumb.i % COLS * CELL + (CELL - w >> 1), Math.floor(thumb.i / COLS) * CELL + (CELL - h >> 1), w, h, 0, 0, c.width, c.height) } loadSticker(o.n).then(i => i && draw(i)) }
    b = { o, el: c, up: 0, vu: 0, to: 1, tilt: 0, px: null, v: [0, 0] }; this.bits.push(b); c.style.transform = 'translate(-999px,0)'; stage.append(c); return b
  }
  take(o) {
    const c = this.card, i = c.stick.indexOf(o); if (i >= 0) c.stick.push(...c.stick.splice(i, 1)); this.last = o; this.hold = this.bit(o); this.hold.to = 1; this.updateLayers(); c.air.add(o); this.host.paint(); this.host.buzz(6)
  }
  edge() {
    const o = this.hold?.o, off = !!o && !this.inside(o.x, o.y) && !this.hold.new
    this.off = off
    this.updateLayers()
  }
  release(ok) {
    const b = this.hold, o = b.o, trash = this.overTrash && !b.new; this.hold = null; this.off = 0; this.overTrash = false
    if (!trash && this.inside(o.x, o.y)) { b.to = 0; b.new = 0 }
    else if (!ok && !b.new) { o.x = clamp(o.x, .1, .9); o.y = clamp(o.y, .1, this.card.aspect - .1); b.to = 0 }                                    // 被来电之类打断，不算撕
    else { const c = this.card; c.stick = c.stick.filter(q => q !== o); if (this.last === o) this.last = c.stick.at(-1) || null; b.fall = { v: b.v.map(v => clamp(v, -900, 900)), w: clamp(b.v[0] * .004, -3, 3) || .8, a: 0, p: this.px([o.x, o.y]), s: 1 }; if (!b.new) this.host.buzz(14) }
    this.host.change()
  }
  size(b) { const q = b.w / b.h, m = Math.min(1, this.card.aspect); return Math.min(clamp(.29 * m * Math.sqrt(q), .06, .52), .62 * m * q) }        // 不管长的扁的，看上去差不多大
  make(b, x, y) { const { n, w, h, i } = b.dataset, set = this.set, t = { w: +w, h: +h, i: +i }, o = { n, x, y, w: this.size(t), r: ((this.turn = (this.turn + .618) % 1) - .5) * .26 }; return [o, sprites(set).then(img => ({ ...t, img }), () => t)] }
  room() { const ok = !this.card.full; if (!ok) this.host.say('这面贴满了'); return ok }
  // 点一下：从底下飞过去，找一处空的地方贴上
  async put(b) {
    if (!this.room()) return
    const c = this.card, r = b.getBoundingClientRect(), u = this.host.unit({ clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }), [o, wait] = this.make(b, ...this.at(u)), w = o.w, t = await wait; if (this.card !== c || !this.room()) return
    const h = w * t.h / t.w, H = c.aspect, box = c.has ? c.lay() : null; let best = -9, to
    for (let i = 0; i < 40; i++) {
      const x = mix(w / 2 + .03, .97 - w / 2, (i * .618 + this.turn) % 1), y = mix(h / 2 + .03, H - .03 - h / 2, (i * .414 + this.turn * 1.7) % 1); let m = .5 - .25 * Math.hypot(x - .5, y - H / 2)
      for (const q of c.stick) m = Math.min(m, Math.hypot(x - q.x, y - q.y) - (w + q.w) * .42); if (box) m = Math.min(m, Math.max(Math.abs(x - box.x) - (box.w + w) / 2, Math.abs(y - box.y) - (box.h + h) / 2))
      for (const l of c.ink.strokes) for (let k = 0; k < l.length; k += 6) m = Math.min(m, Math.hypot(x - l[k][0], y - l[k][1]) - Math.max(w, h) * .5)
      if (c.kind.one && x + w / 2 > .56 && y - h / 2 < .25) m -= .4                             // 让开邮票和邮戳
      if (m > best) { best = m; to = [x, y] }
    }
    c.stick.push(o); c.air.add(o); this.last = o; const f = this.bit(o, t); f.go = { a: [o.x, o.y, .42, o.r - .5], b: [...to, w, o.r], t: 0 }; o.w = w * .42; this.host.change()
  }
  // 按住往上拖：贴纸浮在手指上，放到哪就贴到哪
  lift(e) { const b = e.target.closest('button'); this.lifted = 0; this.from = b && { b, id: e.pointerId, x: e.clientX, y: e.clientY } }
  carry(e) {
    const f = this.from; if (!f || f.id !== e.pointerId || !this.card) return
    const u = this.host.unit(e), q = this.at([u[0], u[1] + .09])                                 // 比手指高一点，不会被手挡住
    if (!f.o) {
      const dx = e.clientX - f.x, dy = e.clientY - f.y; if (dy > -9 || -dy < Math.abs(dx) * .8 || !this.room()) return
      const [o, wait] = this.make(f.b, ...q), c = this.card; f.o = o; this.lifted = 1; try { tray.setPointerCapture(e.pointerId) } catch {}
      wait.then(t => { if (this.from !== f || this.card !== c) return; c.stick.push(o); c.air.add(o); this.last = o; this.hold = this.bit(o, t); this.hold.new = 1; this.updateLayers(); this.host.buzz(6) })
    }
    f.o.x = q[0]; f.o.y = q[1]; if (this.hold && this.inside(...q)) this.hold.new = 0; this.overTrash = !!this.hold && !this.hold.new && this.inTrash(e.clientX, e.clientY); this.edge()
  }
  leave(e, ok) { const f = this.from; if (!f || f.id !== e.pointerId) return; this.from = null; if (f.o && this.hold) this.release(ok) }

  // ---------- 每一帧 ----------
  tick(dt) {
    for (const e of this.gone.splice(0)) e.remove()                                              // 纸上那张这一帧已经画好，才拿走上面这层
    const c = this.card; if (!c) return
    if (c.fresh) { c.fresh.t += dt * 1000; if (c.fresh.t > (c.fresh.b - c.fresh.a) * c.fresh.gap + 200) c.fresh = null; this.host.paint() }
    if (this.typing) {
      const a = Math.min(ta.selectionStart, ta.selectionEnd), b = Math.max(ta.selectionStart, ta.selectionEnd), k = c.caret || {}; if (k.a !== a || k.b !== b) this.beat = 0
      this.beat = (this.beat || 0) + dt; const on = this.beat % 1.06 < .56 ? 1 : 0; if (k.a !== a || k.b !== b || k.on !== on || k.m !== this.mid) { c.caret = { a, b, on, m: this.mid }; this.host.paint() }
      if (this.kb) { const y = c.spot(b).y; if (Math.abs(y - (this.line ?? 9)) > .004) { this.line = y; this.host.lay() } }
    }
    for (const b of this.bits) {
      const { o, go } = b; if (go) { go.t = Math.min(1, go.t + dt / .46); const t = go.t, q = t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2, [x, y, k, r] = go.a, [X, Y, W, R] = go.b; o.x = mix(x, X, q) + Math.sin(t * Math.PI) * .05 * (X < .5 ? 1 : -1); o.y = mix(y, Y, q); o.w = W * mix(k, 1, q); o.r = mix(r, R, q); if (t === 1) { b.go = null; b.to = 0; this.host.buzz(8) } }
      b.vu += (520 * (b.to - b.up) - (b.to ? 38 : 25) * b.vu) * dt; b.up += b.vu * dt; let W, ang, s = 1
      if (b.fall) {
        const f = b.fall; f.v[1] += 2600 * dt; f.v[0] *= 1 - dt * .8; f.p = [f.p[0] + f.v[0] * dt, f.p[1] + f.v[1] * dt]; f.a += f.w * dt; f.s = Math.max(.6, f.s - dt * .25); b.px = f.p; W = b.wide * f.s; ang = b.ang + f.a; if (f.p[1] > canvas.clientHeight + W) { b.dead = 1; b.el.remove() }
      } else {
        const p = this.px([o.x, o.y]), e = this.px([o.x + Math.cos(o.r) * .1, o.y + Math.sin(o.r) * .1]), d = [e[0] - p[0], e[1] - p[1]]; W = b.wide = Math.hypot(...d) * 10 * o.w
        if (b.px && dt) b.v = b.v.map((v, i) => mix(v, (p[i] - b.px[i]) / dt, .35)); b.px = p; b.tilt = mix(b.tilt, b.to && !go ? clamp(b.v[0] * .00022, -.16, .16) : 0, 1 - Math.exp(-dt * 12)); ang = b.ang = Math.atan2(d[1], d[0]) + b.tilt; s = 1 + .07 * b.up
        if (!b.to && Math.abs(b.up) < .01 && Math.abs(b.vu) < .4 && Math.abs(b.tilt) < .004 && picture(o.n)) { b.dead = 1; c.air.delete(o); this.host.paint(); this.gone.push(b.el) }
      }
      const h = clamp(b.up, 0, 1.2); b.el.style.width = W + 'px'; b.el.style.transform = `translate(${b.px[0]}px,${b.px[1] - h * 3}px) translate(-50%,-50%) rotate(${ang}rad) scale(${s})`; b.el.style.filter = `brightness(.92) sepia(.08) drop-shadow(${1 + h * 4}px ${1.5 + h * 9}px ${1.5 + h * 7}px rgba(30,16,6,${.34 + h * .04}))`
    }
    this.bits = this.bits.filter(b => !b.dead)
  }
}
