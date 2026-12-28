// 一整套流程：拍 → 背面写句话 → 装信封 → 写名字寄出 → 朋友拆开 → 洗 → 挂起来 → 回寄。
// 人坐在桌前，眼睛不动，只转头和变焦（look）；手里的东西按弧线走（ph 照片，env 信封）。
import { context } from '/letter/js/gl.js'
import { World, loadArt, TRAY, LINE, LETTER, EYE, ASPECT, onLetter, onWater, facing, idle, pinned } from '/letter/js/world.js'
import { Sway, EMPTY, WAIT } from '/letter/js/hang.js'
import { Tray, Ripple, DEV, clamp, mix, smooth } from '/letter/js/water.js'
import { THEMES, SKINS, kindOf, EW, EH, front } from '/letter/js/letter.js'
import { gear, fits, OPENS } from '/letter/js/gear.js?v=1228g'
import { Card, NAME, letters } from '/letter/js/card.js?v=1227s'
import { Edit } from '/letter/js/edit.js?v=1227t'
import { onGlyphs } from '/letter/js/glyphs.js'
import { onStickers } from '/letter/js/stickers.js'
import { open, sheet, jpeg } from '/letter/js/photo.js'
import { save, load, keepDraft, dropDraft, findDraft } from '/letter/js/post.js?v=1227i'
import * as api from '/letter/js/api.js?v=1227zc'
import { need, why, el, tap, paper } from '/letter/js/account.js?v=1227zc'
import { showLetters, share, copyLink } from '/letter/js/letters.js?v=1227zc'
import { play, bed, tick, setAudioSession, prepareAudio, enableAudio, sweep } from '/letter/js/sound.js?v=1228g'
import { makeAll, hand, rad, lens, aim, spin, above, laid, lifted, inTray, lineView, toEye, fromEye } from '/letter/js/film.js'

setAudioSession('playback')
prepareAudio()
const $ = q => document.querySelector(q), stageEl = $('#stage'), canvas = $('#view'), tip = $('#tip'), mainB = $('#main'), sideB = $('#side'), pick = $('#pick'), out = $('#out'), kindsEl = $('#save'), hold = $('#hold'), boxB = $('#box'), backB = $('#back'), moreB = $('#more'), twinB = $('#twin')
const buzz = ms => { try { navigator.vibrate?.(ms) } catch {} }
const src = n => window.ART?.[n] || `assets/${/\.\w+$/.test(n) ? n : n + '.webp'}`
const PI = Math.PI, OPEN = 2.86, calm = matchMedia('(prefers-reduced-motion: reduce)').matches

let world, art = {}, now = 0, last = 0, stage = '', films = null, take = null, letter = null, run = 0, drag = null, rest = null, restH = 0
const S = () => world.sheet, land = () => S().w > S().h, short = () => Math.min(S().w, S().h)
const s = {
  time: 0, H: 2, cam: { yaw: 0, pitch: -.6, fov: .55 }, theme: season(), next: null, fade: 0, focus: .6, blur: 0, dim: 0, water: new Tray(ASPECT), ripple: new Ripple(ASPECT), dev: new Float32Array(DEV * DEV), tilt: [0, 0], drops: [], snowing: 0,
  env: { on: 0 }, env2: { on: 0 }, photo: { on: 0 }, hang: idle(),
}
// 下面三份是动画改的“本来的姿势”，画之前再加上呼吸、手抖、纸的惯性，写进 s
const look = { yaw: 0, pitch: rad(-14), fov: rad(33) }
// skin 样子，open 拆法，gear 机关；curl 封盖弯多少，shut 封着口（照片在里面但不画），fill paper 里面装得多满、纸的高低
const env = { on: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, turn: 0, flap: OPEN, curl: 0, scale: 1, bend: 0, grip: 0, skin: { xmas: 'night', spring: 'plum', plain: 'ivory' }[s.theme], open: '', gear: null, shut: 0, fill: 0, paper: 0 }
const ph = { on: 0, layer: 'air', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, turn: 0, scale: 1, bend: 0, axis: 0, wave: 0, done: 0, wet: 0, sink: 0, hung: 0, held: 0, twist: 0, alpha: 1, slide: 0, grip: 0 }
const hang = s.hang
function season(d = new Date()) { const m = d.getMonth() + 1, q = d.getDate(); return m === 12 ? 'xmas' : m === 1 && q > 8 || m === 2 ? 'spring' : 'plain' }

// 手机网络常断一下：图片没读到先自己再试两次
async function fetchArt(k) { for (let i = 1; ; i++) try { return await loadArt(src, k, art) } catch (e) { if (i > 2) throw e; await new Promise(r => setTimeout(r, 500 * i)) } }

// ---------- 动画 ----------
const E = {
  line: t => t, out: t => 1 - (1 - t) ** 3, in: t => t * t * t, soft: t => t * t * (3 - 2 * t), io: t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2,
  head: t => { t = t ** .86; return t * t * t * (t * (6 * t - 15) + 10) },                    // 转头：起得快一点，停得慢
  hand: t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2,
  land: t => { const q = 1 - (1 - t) ** 3; return q + .035 * Math.sin(clamp((t - .55) / .45) * PI) * (1 - t) * 2 },   // 放下时有一点点重量
  fric: t => 1 - (1 - t) ** 2,                                                                  // 摩擦：匀减速停下来
  back: t => 1 + 2.0 * (t - 1) ** 3 + 1.0 * (t - 1) ** 2,
}
const tweens = [], later = []
// 每个属性只能有一段动画。被新动画顶掉的那段永远不会“完成”，所以它后面的步骤也不会再跑。
function to(o, props, dur, ease = 'hand', delay = 0, arc = {}) {
  if ('x' in props) o.eye = 0
  for (let i = tweens.length; i--;) if (tweens[i].o === o && tweens[i].k in props) tweens.splice(i, 1)
  return Promise.all(Object.entries(props).map(([k, b]) => new Promise(r => tweens.push({ o, k, b, a: null, t0: now + delay, dur, f: E[ease], arc: arc[k] || 0, r }))))
}
// 一段自己算的动作：f 收到 0…1 的进度
const during = (dur, f) => to({ get t() { return 0 }, set t(v) { f(v) } }, { t: 1 }, dur, 'line')
const halt = o => { o.eye = 0; for (let i = tweens.length; i--;) if (tweens[i].o === o) tweens.splice(i, 1) }
const wait = t => new Promise(r => later.push([now + t, r]))
function tween() {
  const done = []
  for (const w of tweens) {
    if (now < w.t0) continue
    if (w.a === null) w.a = w.o[w.k] || 0
    const t = clamp((now - w.t0) / w.dur), q = w.f(t); w.o[w.k] = t >= 1 ? w.b : mix(w.a, w.b, q) + w.arc * 4 * t * (1 - t); if (t >= 1) done.push(w)
  }
  for (const w of done) { tweens.splice(tweens.indexOf(w), 1); w.r() }
  for (let i = 0; i < later.length;) if (now >= later[i][0]) later.splice(i, 1)[0][1](); else i++
}
// 换到新的一步。返回的 on() 包住每个 await：流程一旦走到别处，旧流程就停在原地，不会接着改东西。
function go(name) {
  stage = name; rest = null; restH = s.H; drag = null
  const me = ++run
  return p => new Promise((ok, no) => Promise.resolve(p).then(v => { if (me === run) ok(v) }, e => { if (me === run) no(e) }))
}
const settle = f => { rest = f; if (Math.abs(restH - s.H) > .01) f() }                         // 屏幕转了方向：把停着的东西重新摆好

// ---------- 底部的字和按钮 ----------
let said = '', shown = {}
function say(t) { if (t === said) return; said = t; tip.classList.remove('on'); setTimeout(() => { if (said === t) { tip.textContent = t; tip.classList.toggle('on', !!t) } }, tip.textContent ? 260 : 30) }
const show = (b, o) => { const on = !!o; if (on) { if (b.hidden || b.textContent !== o[0]) { b.hidden = true; b.offsetWidth; b.textContent = o[0] } b.onclick = o[1] } b.hidden = !on }
const gap = $('#gap'), keep = () => { gap.className = !pick.hidden || !kindsEl.hidden ? 'none' : mainB.hidden ? sideB.hidden ? 'tall' : 'mid' : sideB.hidden && !shown.deco ? 'one' : '' }
function ui(o = {}) {
  const { main, side, swatches, files, deco, save: kinds, box } = shown = o, bare = boxB.hidden
  $('#demo-link').hidden = true
  deco ? edit.open(ink[PAPER[stage][0]], PAPER[stage][1]) : edit.close(); $('#deco').hidden = !deco
  const t = deco ? edit.tip : o.tip || '', cls = deco ? `deco ${edit.mode}${edit.kb ? ' kb' : ''}` : '', relay = cls !== stageEl.className; stageEl.className = cls
  if (t !== said) tip.textContent = ''
  say(t); show(mainB, main); show(twinB, o.twin); show(sideB, side); show($('#copy'), o.copy); $('#actions').hidden = !side && !o.copy; show(boxB, box); show(backB, o.back && ['返回', o.back]); show(moreB, o.more && ['···', o.more]); pick.hidden = !swatches; out.hidden = !files; kindsEl.hidden = !kinds; keep()
  stageEl.style.setProperty('--main', THEMES[s.next || s.theme].main); const pair = stageEl.classList.toggle('two', !!swatches) !== two; if (pair) two = !two
  to(s, { dim: t || main || side || files || swatches || kinds ? 1 : 0 }, .5, 'soft')
  if (relay) { measure(); moved = 1 } else if (pair || bare !== boxB.hidden) measure()
}

// ---------- 画布和构图 ----------
let foot = .55, head = .06, moved = 0, two = false                                                           // moved：底部高矮变了，下一帧重新摆好
function measure() {                                                                           // 写字贴贴纸时底部有几排，照实际高度让位；键盘弹出来就让开键盘
  const W = canvas.clientWidth || 1, u = $('#ui'), deco = !!shown.deco, h = edit.kb ? edit.kb + 12 : deco ? u.offsetHeight : +getComputedStyle(stageEl).getPropertyValue('--foot') + (boxB.hidden ? 0 : boxB.offsetHeight - 8) + parseFloat(getComputedStyle(u).paddingBottom)
  foot = Math.min(h / W, s.H * (deco ? .62 : .40)); head = (10 + (parseFloat(getComputedStyle(canvas).scrollMarginTop) || 0) + (edit.kb ? edit.top : 0)) / W + .03
}
// iOS 浏览器的固定定位区域可能比可见区域短。键盘由编辑器和弹窗各自避让，不能重复缩小画面。
function fitScreen() {
  const v = window.visualViewport
  if (document.activeElement?.matches('input,textarea') || v?.scale > 1.01) return
  // iOS 主屏幕应用使用透明状态栏，画面要覆盖整个屏幕；可视视口可能不含底部区域。
  const height = navigator.standalone
    ? (innerWidth > innerHeight ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height))
    : v?.height || innerHeight
  if (height > 0) document.body.style.setProperty('--screen-height', height + 'px')
}
for (const event of ['resize', 'pageshow']) addEventListener(event, fitScreen)
window.visualViewport?.addEventListener('resize', fitScreen)
document.addEventListener('focusout', () => requestAnimationFrame(fitScreen))
fitScreen()

function resize() {
  const h = stageEl.clientHeight, W = Math.min(innerWidth, h / 1.5), d = Math.min(devicePixelRatio || 1, 2.5), w = Math.round(W * d), k = Math.round(h * d)
  if (!w || !k || canvas.width === w && canvas.height === k) return
  stageEl.style.width = W + 'px'; canvas.width = w; canvas.height = k; world.gl.viewport(0, 0, w, k); s.H = k / w
  measure(); rest?.()
}
const mid = () => (foot - head) / 2, room = () => s.H - foot - head                            // 字上面那块空处的中心和高度，以画面宽为 1
const V = {
  home: () => { const c = aim(0, rad(33), [0, .005, 0], -s.H / 2 + foot + .05); return { ...c, pitch: Math.min(rad(-38), c.pitch) } },
  table: () => aim(0, rad(27), [0, .165, 0], mid()),
  hand: () => ({ yaw: 0, pitch: rad(-26), fov: rad(30) }),
  tray: () => aim(-TRAY.yaw, rad(27.5), [TRAY.x, TRAY.y, TRAY.level], mid()),
  line: () => { const up = s.H < 1.6 ? .12 : .07; return lineView(S(), mid() + (up + .05) / 2, room() + .05 - up) },       // 下面让开提示的字，上面绳子可以贴近屏幕边
  window: () => ({ yaw: 0, pitch: rad(-9), fov: rad(31) }),
  near: () => aim(0, rad(24), [0, LETTER[1] - .004, 0], mid()),                                // 凑近桌上的信
  seal: () => { const [f, y, up] = { string: [18, -.030, 0], tear: [24, .020, 0] }[env.open] || [11.5, -.004, .02]; return aim(0, rad(f), [0, LETTER[1] + y, 0], mid() + up) },
  toss: () => ({ yaw: 0, pitch: rad(-14), fov: rad(31) }),
}
// 眼睛先动，手里的东西随后
const see = (c, dur = 1.1, { focus = .6, blur = 0, delay = 0 } = {}) => { to(s, { focus, blur }, dur * .8, 'soft', delay); return to(look, c, dur, 'head', delay) }
// 拿着东西转头：东西跟着视线走，落后一点点。位置按“相对眼睛”来算，转得再快也不会跑出画面
const follow = o => { Object.assign(o, fromEye([o.er, o.eu, o.ef], look)); o.yaw = o.ey - look.yaw }
async function glide(o, target, cam, dur, ease = 'io', delay = 0, lag = 0) {
  const a = toEye(o, look), b = toEye(target, cam); Object.assign(o, { er: a[0], eu: a[1], ef: a[2], ey: o.yaw + look.yaw })
  const { x, y, z, yaw, ...rest } = target, go = to(o, { er: b[0], eu: b[1], ef: b[2], ey: yaw + cam.yaw }, dur, ease, delay, { er: lag, eu: -.03 }); to(o, rest, dur, ease, delay); o.eye = 1; await go; o.eye = 0; Object.assign(o, { x, y, z, yaw })
}
// 拿在手里：正对镜头，宽高都放得下
function held(w, h, { wide = .86, dy = 0, far = 0 } = {}) {
  const c = V.hand(), F = lens(c.fov), d = clamp(Math.max(F * w / wide, F * h / (room() - .05)), .30, .56) + far
  return Object.assign(facing(c, d, { dx: 0, dy: mid() + dy }), { roll: 0 })
}
const near = p => Math.hypot(p.x - EYE[0], p.y - EYE[1], p.z - EYE[2])
const lie = (y = LETTER[1], o = {}) => ({ x: 0, y, z: .0015, yaw: 0, pitch: 0, roll: 0, ...o })
const aside = () => lie(.06, { x: -.36, yaw: .4 })
const inHand = (dur = 1.0, d = .4) => see(V.hand(), dur, { focus: d, blur: .75 })

// ---------- 写字和贴贴纸 ----------
const nameC = document.createElement('canvas'), noteC = document.createElement('canvas'), ink = { note: new Card(1), to: new Card(EH / EW, null, NAME) }
let dirty = {}, replay = null, posted = {}
function paintNote(time) {
  const w = 860; noteC.width = w; noteC.height = Math.round(w * S().h / S().w); ink.note.draw(noteC.getContext('2d'), w, '#27385c', land() ? 12 : 15.5, time); world.card('note', noteC)
}
const paintName = (o = {}) => { posted = o; world.card('name', front(nameC, env.skin, ink.to, o)) }
const PAPER = { write: ['note', () => [s.photo, S().w, S().h]], reply: ['note', () => [s.photo, S().w, S().h]], address: ['to', () => [s.env, EW, EH]] }
const unit = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width - .5, (.5 - (e.clientY - r.top) / r.height) * s.H] }
const edit = new Edit({ s, unit, say: t => say(t), buzz, drift: () => driftMode, theme: () => s.theme === 'plain' ? season() : s.theme, lay: () => { measure(); moved = 1 }, change: () => { if (stage === 'write') writing(); if (stage === 'reply') replying(); if (stage === 'address') addressing() }, paint: () => { dirty[edit.card === ink.to ? 'name' : 'note'] = 1; if (stage !== 'reply' && PAPER[stage]) jot() } })
for (const f of [onGlyphs, onStickers]) f(() => { dirty.note = 1; if (nameC.width > 300) dirty.name = 1 })      // 字形和贴纸到得晚，到了就补画
// 写背面时纸摆在哪。键盘弹出来地方很小：纸不缩小，跟着光标那一行上下挪
function desk() {
  const w = S().w, h = S().h, p = held(w, h); if (!edit.kb) return p
  const c = V.hand(), F = lens(c.fov), d = Math.max(.30, F * w / .90), H = F * h / d, y = ink.note.spot(ink.note.caret?.b ?? 1e9).y, up = s.H / 2 - head, low = foot - s.H / 2
  return Object.assign(facing(c, d, { dx: 0, dy: H > room() ? clamp(mid() - (h / 2 - y * w) * F / d, up - H / 2, low + H / 2) : mid() }), { roll: 0 })
}

// ---------- 存稿：每一步都记在手机里，刷新、切走、被系统收走都接得回来 ----------
// work 正在做的这封 { photo, step }；kept 手机里存着的那封，回到开头时问要不要接着做
let work = null, kept = null, jotting = 0
const STEPS = ['look', 'write', 'choose', 'address']
function jot(step) { if (!work) return; if (step) work.step = step; clearTimeout(jotting); jotting = setTimeout(flush, step ? 0 : 400) }
function flush() {
  clearTimeout(jotting); if (!work?.photo || !work.step) return
  kept = { photo: work.photo, step: work.step, theme: s.next || s.theme, skin: env.skin, open: env.open, wax: work.step === 'address' && env.gear.wax?.mark() || null, note: ink.note.data, to: ink.to.data, drift: driftMode, driftPlace, driftAgeOk }
  keepDraft(kept).catch(e => console.warn('存稿没存上', e))
}
const done = () => { clearTimeout(jotting); work = kept = null; dropDraft().catch(() => {}) }
document.addEventListener('visibilitychange', () => { if (document.hidden) flush() }); addEventListener('pagehide', flush)
const begin = async () => { const w = work = { photo: null, step: null }; w.photo = await jpeg(letter.canvas); if (work === w) jot() }

// ---------- 寄 ----------
let driftMode = false, driftPlace = '', driftAgeOk = false, replyOrig = null
const PLACES = ['来自一个下雪的地方', '来自靠海的小城', '来自刚停雨的窗口', '来自加班的夜晚']
const recipientKey = () => `letter_recent_to_${api.me()?.id || 'local'}`
function getRecentRecipients() {
  try {
    const raw = JSON.parse(localStorage.getItem(recipientKey()) || '[]')
    return Array.isArray(raw) ? raw.filter(x => typeof x === 'string' && x.trim()).slice(0, 12) : []
  } catch { return [] }
}
function rememberRecipient(name) {
  const clean = letters(String(name || '').trim()).slice(0, NAME.max).join('')
  if (!clean) return
  try {
    const list = [clean, ...getRecentRecipients().filter(x => x !== clean)].slice(0, 12)
    localStorage.setItem(recipientKey(), JSON.stringify(list))
  } catch {}
}
function openRecipientsSheet() {
  const list = getRecentRecipients()
  const body = el('div', 'acts')
  const chips = el('div', 'drift-chips', ...list.map(name => tap(name, () => {
    ink.to.text.s = letters(name).slice(0, NAME.max).join('')
    ink.to.fresh = null
    paintName()
    ink.to.ready().then(() => { dirty.name = 1 }).catch(() => {})
    jot()
    close()
    addressing()
  })))
  body.append(
    el('p', 'signup-hint', '点一下名字，就会直接写在信封上'),
    chips,
    tap('清空名单', () => {
      try { localStorage.removeItem(recipientKey()) } catch {}
      close(); addressing()
    }, 'danger'),
    tap('取消', () => close()),
  )
  const close = paper('寄过的朋友', body)
}
const mailbox = ['我的信', () => showLetters(peruse)]
const start = () => kept
  ? { tip: kept.drift ? '上次那封漂流信还没寄出去' : '上次那封信还没寄出去', main: ['接着做', () => resume(kept)], side: ['重新拍一张', () => { kept = null; driftMode = false; dropDraft().catch(() => {}); ui(start()) }], box: mailbox }
  : { tip: '拍张照片，寄给朋友洗出来', main: ['拍一张', () => { driftMode = false; $('#camera').click() }], twin: ['从相册选', () => { driftMode = false; $('#album').click() }], side: ['寄给陌生人', openDriftSheet], box: mailbox }
function askDriftPlace(defaultPlace, onDone) {
  const err = el('p', 'err'), body = el('div', 'acts')
  err.setAttribute('role', 'alert')
  const placeIn = Object.assign(el('input'), { type: 'text', maxLength: 24, value: defaultPlace || '', placeholder: '比如：来自一个下雪的地方' })
  placeIn.setAttribute('aria-label', '来自哪里')
  const chips = el('div', 'drift-chips', ...PLACES.map(t => tap(t, () => { placeIn.value = t })))
  const confirm = tap('继续', () => {
    const v = placeIn.value.trim()
    if (!v) { err.textContent = '写一句来自哪里吧'; return placeIn.focus() }
    driftPlace = v; close(); onDone(v)
  }, 'go')
  body.append(el('p', 'note', '写一句「来自哪里」'), el('p', 'signup-hint', '对方会看到您的昵称和这句话，不会看到定位和邮箱～'), placeIn, chips, err, confirm, tap('取消', () => close()))
  const close = paper('来自哪里', body)
}
function openDriftSheet() {
  let on = false, age = driftAgeOk
  const err = el('p', 'err'), body = el('div', 'acts'), inboxSlot = el('div')
  err.setAttribute('role', 'alert')
  const sw = Object.assign(el('input', 'drift-switch'), { type: 'checkbox', checked: on })
  sw.setAttribute('role', 'switch')
  const ageBox = Object.assign(el('input'), { type: 'checkbox', checked: age })
  const camBtn = tap('拍一张', () => { if (!on || !age) return; driftMode = true; driftAgeOk = true; close(); $('#camera').click() }, 'go')
  const albBtn = tap('从相册选', () => { if (!on || !age) return; driftMode = true; driftAgeOk = true; close(); $('#album').click() })
  const sync = () => { camBtn.disabled = albBtn.disabled = !(on && age) }
  sw.onchange = () => { on = sw.checked; sync() }
  ageBox.onchange = () => { age = ageBox.checked; sync() }
  sync()
  body.append(
    inboxSlot,
    el('label', 'drift-toggle', el('span', '', '开启寄给陌生人'), sw),
    el('div', 'drift-rules',
      el('div', '', '· 寄出一封，窗外才会飘来一封（每天限 1 封）'),
      el('div', '', '· 请记得给住址、车牌、证件等隐私信息打码；位置信息会自动去掉'),
      el('div', '', '· 照片和文字经审核通过后才会被寄出'),
    ),
    el('label', 'drift-toggle', el('span', '', '我已满 18 岁，了解内容会经审核'), ageBox),
    err, camBtn, albBtn, tap('我的漂流信', () => { close(); showLetters(peruse, 'drift') }), tap('取消', () => close()),
  )
  const close = paper('寄给陌生人', body)
  if (api.me()) api.driftInbox().then(items => {
    const waiting = items.find(x => !x.mine && x.status === 'delivered' && !x.opened_at)
    if (!waiting || !body.isConnected) return
    inboxSlot.replaceChildren(el('div', 'drift-inbox-card',
      el('span', '', `飘来一封信：${waiting.sender_name || '陌生人'} · ${waiting.from_place || '远方'}`),
      tap('拆开看看', () => { close(); knock(waiting.key, api.getDrift(waiting.key), false, true) }),
    ))
  }).catch(() => {})
}
const clear = () => history.replaceState(null, '', location.pathname + location.search)
const wear = (skin, open, sealed, mark) => Object.assign(env, { skin, open, gear: gear(skin, open, sealed, mark), shut: sealed ? 1 : 0, curl: 0 })
const blank = () => { const k = SKINS[env.skin].theme === s.theme ? env.skin : Object.keys(SKINS).find(k => SKINS[k].theme === s.theme); lid.goal = null; s.env2.on = 0; wear(k, SKINS[k].open); world.keep([k, env.gear.lid]); return Object.assign(env, lie(LETTER[1] - .015, { yaw: -.06 }), { on: 1, turn: 0, flap: 0, scale: 1, bend: 0, grip: 0 }) }
function home(first) {
  flush(); work = null; driftMode = false; replyOrig = null
  go('home'); films?.stop(); films = null; replay = null; take = null
  letter = null; ink.note = new Card(1); ink.to = new Card(EH / EW, null, NAME); s.dev = new Float32Array(DEV * DEV); s.water.paper = null; world.setPhoto(null, { w: .1573, h: .2028, m: .0088 }); world.card('note', Object.assign(noteC, { width: 8, height: 8 }))
  halt(env); halt(ph); empty(); s.drops = []; s.snowing = 0; mail = null
  blank(); to(env, { flap: OPEN }, .8, 'io', first ? 1.0 : .35)
  Object.assign(ph, { on: 1, layer: 'letter', slide: 0, roll: PI / 2 + .02, turn: 0, scale: 1, bend: 0, wave: 0, done: 0, wet: 0, hung: 0, sink: 0, alpha: 1, grip: 0 })
  to(ph, { slide: .062 }, .7, 'back', first ? 1.55 : .9); ui(start()); see(V.home(), first ? 1.9 : 1.3)
  settle(() => see(V.home(), .3))
}
async function chosen(file) {
  if (!file || stage !== 'home' && stage !== 'look') return
  const was = stage, before = shown, again = rest, on = go('open'); ui()
  let c; try { c = await on(open(file)) } catch { go(was); ui(before); settle(again); return say('这张照片打不开，换一张试试') }
  if (was === 'look') await on(to(ph, { z: ph.z - .34, y: ph.y - .10, roll: -.25 }, .38, 'in'))
  if (was === 'home') to(ph, { slide: 0 }, .4)                                                // 信封先推到左手边，等会儿再用
  if (was === 'home') { to(env, aside(), .85, 'io', .1); to(env, { flap: OPEN }, .4) }
  const show = () => { letter = { canvas: c }; world.setPhoto(c, sheet(c)); ink.note = new Card(S().h / S().w, ink.note.data); paintNote(); begin().catch(() => {}) }
  if (was === 'home') { inHand(1.1); await on(wait(.45)) }
  show(); await on(present()); looking()
}
// 照片从下面拿到眼前
async function present() {
  play('grab', .7); halt(ph); const p = held(S().w, S().h)
  Object.assign(ph, p, { on: 1, layer: 'air', x: p.x + .10, y: p.y - .13, z: p.z - .30, yaw: p.yaw + .5, pitch: p.pitch - .7, roll: -.35, turn: 0, scale: 1, bend: 5, axis: .8, wave: .003, done: 1, hung: 0, wet: 0, sink: 0, alpha: 1, grip: 1 })
  to(s, { focus: near(p) }, .6, 'soft'); to(ph, { bend: 0, wave: 0 }, 1.2, 'soft'); buzz(8)
  await to(ph, p, .95, 'land', 0, { y: .02 })
}
function looking() {
  go('look'); jot('look'); ui({ main: ['在背面写句话', write], back: () => home(), side: ['换一张', () => $('#album').click()] })
  settle(() => { see(V.hand(), .3, { focus: near(ph), blur: .75 }); to(ph, held(S().w, S().h), .3) })
}
const flipOver = (o, turn, dur = .85) => { const c = look; play('turn', .7, .8, .15); to(o, { x: o.x, y: o.y, z: o.z }, dur, 'line', 0, { y: Math.cos(c.pitch) * .055, z: Math.sin(c.pitch) * .055 + .012 }); to(o, { roll: 0 }, dur, 'line', 0, { roll: .07 }); return to(o, { turn }, dur, 'io') }
async function write() {
  const on = go('turning'); ui(); await on(flipOver(ph, PI)); buzz(8)
  go('write'); jot('write'); writing(); settle(() => { const p = desk(); see(V.hand(), .3, { focus: near(p), blur: .75 }); to(ph, p, .3) })
}
async function unwrite() { const on = go('turning'); ui(); await on(flipOver(ph, 0)); looking() }
function writing() { ui({ deco: 1, back: unwrite, main: [ink.note.empty ? '先不写' : '写好了', packUp] }) }
async function packUp() {
  const on = go('pack'); ui(); dirty.note = 1; await on(flipOver(ph, 0))
  say('影像先藏起来，等朋友洗出来'); s.dev = new Float32Array(DEV * DEV); await on(to(ph, { done: 0 }, 1.6, 'soft'))
  see(V.table(), 1.15); to(env, lie(LETTER[1]), 1.0, 'land'); Object.assign(env, { on: 1, flap: OPEN, shut: 0, turn: 0 })
  const y = LETTER[1] + EH / 2 + short() / 2 + .016
  to(ph, { bend: 1.6 }, .4, 'soft').then(() => to(ph, { bend: 0 }, .7, 'soft')); to(ph, { roll: land() ? 0 : PI / 2 }, 1.1, 'io', .15); to(ph, { grip: 0 }, .8)
  await on(to(ph, { x: 0, y, z: .012, yaw: 0, pitch: 0 }, 1.15, 'io', .15, { z: .05 }))
  Object.assign(ph, { layer: 'letter', slide: y - LETTER[1] }); play('slide', .8, .9); await on(to(ph, { slide: 0 }, .85, 'io')); buzz(8); play('thud', .15, 1.6)
  choose()
}
// 上排样子，下排拆法，随便配。自己点过拆法以后，换样子就不再动它
let wish = {}, mine = false, busy = 0, queued = false
const mark = () => { for (const b of pick.querySelectorAll('button')) b.classList.toggle('now', b.dataset.k === wish.skin || b.dataset.k === wish.open) }
function choose() {
  go('choose'); jot('choose'); queued = mine = false; busy = 0; wish = { skin: env.skin, open: env.open }
  const row = (list, tap) => { const d = document.createElement('div'); d.append(...list.map(([k, name, pic]) => { const b = document.createElement('button'); if (pic) b.append(document.createElement('i')); b.append(name); b.dataset.k = k; b.onclick = () => { if (stage === 'choose') { tap(k); mark(); change() } }; return b })); return d }
  pick.replaceChildren(row(Object.keys(SKINS).map(k => [k, SKINS[k].name, 1]), k => { wish.skin = k; if (!mine) wish.open = SKINS[k].open }), row(OPENS, k => { wish.open = k; mine = true })); mark()
  ui({ tip: '选个信封', swatches: 1, main: ['选好了', seal], back: unpack }); see(V.table(), .5); settle(() => see(V.table(), .3))
  for (const k in SKINS) { fetchArt(SKINS[k].theme).catch(() => {}); world.prep(k, SKINS[k].open !== 'tear') }      // 趁着挑的时候，把别的在后台备好
}
async function change() {
  if (busy) return; busy = 1; const me = run
  while (me === run && (wish.skin !== env.skin || wish.open !== env.open)) {
    const { skin, open } = wish, T = SKINS[skin].theme
    if (skin === env.skin && fits(open, env.open)) { if (env.gear.demo) { env.gear.pack(); await wait(.45) } wear(skin, open); buzz(8); await to(env, { z: .010, pitch: .05 }, .11, 'out'); await to(env, { z: .0015, pitch: 0 }, .13, 'in'); continue }
    try { await Promise.all([fetchArt(T), world.prep(skin, open !== 'tear', true)]) } catch { if (me === run) { wish = { skin: env.skin, open: env.open }; mark(); say('图片没加载出来，再点一次') } break }
    if (me === run && wish.skin === skin && wish.open === open) await deal(skin, open, T)
  }
  if (me !== run) return
  busy = 0; jot(); if (queued) seal()                                                                 // 信封正在换的时候点了选好了，换完马上接着封
}
// 照片从信封里抽回来，接着写背面
async function unpack() {
  if (busy) return
  const on = go('unpack'), y = LETTER[1] + EH / 2 + short() / 2 + .016; ui(); s.env2.on = 0; dirty.note = 1
  play('slide', .8, 1.1); await on(to(ph, { slide: y - LETTER[1] }, .6, 'io')); Object.assign(ph, { layer: 'air', x: 0, y, z: .012, yaw: 0, pitch: 0, axis: land() ? PI / 2 : 0 })
  const p = held(S().w, S().h); inHand(1.0, near(p)); to(env, aside(), .85, 'io', .1); to(ph, { grip: 1 }, .8); to(ph, { done: 1 }, .9, 'soft', .2); await on(to(ph, { ...p, turn: 0 }, 1.0, 'io', 0, { z: .05 }))
  s.dev.fill(1); write()
}
// 封好了又想换：把封盖掀开，滑一个新的进来，封坏的那个撞到一边去
async function unseal() {
  const on = go('unseal'), g = env.gear, used = g.closed || g.wax?.vol > 0 || g.wound > .004; ui(); see(V.table(), 1.0)
  Object.assign(ph, { on: 1, layer: 'letter', slide: 0, roll: land() ? 0 : PI / 2, turn: 0, bend: 0, axis: 0, wave: 0, scale: 1, done: 0, wet: 0, hung: 0, sink: 0, alpha: 1, grip: 0 }); env.shut = 0
  if (g.lid) await on(to(env, { flap: OPEN }, .6, 'io')); else env.flap = OPEN
  await on(world.prep(env.skin, g.lid)); if (used) await on(deal(env.skin, env.open, s.theme)); else wear(env.skin, env.open)
  choose()
}
// 从写名字那一步退回来：信封翻回背面放到桌上，重新封一次
async function reseal() {
  const on = go('reseal'), old = env.gear; ui(); see(V.seal(), 1.0, { focus: .6, blur: .3 }); to(env, { grip: 0 }, .6); to(env, { turn: 0 }, .85, 'io'); await on(to(env, lie(LETTER[1]), 1.0, 'io', 0, { z: .05 })); buzz(8)
  if (old.again) old.again(); else { wear(env.skin, env.open); env.gear.packed = 1; env.shut = 1; env.gear.begin() }
  jot('choose'); go('seal'); sealing(); settle(() => see(V.seal(), .3, { focus: .6, blur: .3 }))
}
// 接着做上次那封
async function resume(d) {
  const on = go('open'); ui(); const T = SKINS[d.skin]?.theme; let c
  driftMode = !!d.drift; driftPlace = d.driftPlace || ''; driftAgeOk = !!d.driftAgeOk
  try { [c] = await on(Promise.all([open(d.photo), T && fetchArt(T), T && world.prep(d.skin, d.open !== 'tear'), T && world.prep(d.skin, 'face')])) } catch { home(); return say('没接上，再点一次') }
  const step = STEPS.includes(d.step) && T ? d.step : 'look', far = step === 'choose' || step === 'address'
  if (T && T !== s.theme) { world.warm(T); s.next = T; stageEl.style.setProperty('--main', THEMES[T].main); await on(to(s, { fade: 1 }, .55, 'soft')); s.theme = T; s.next = null; s.fade = 0; world.tidy(T) }
  letter = { canvas: c }; ink.note = new Card(sheet(c).h / sheet(c).w, d.note); ink.to = new Card(EH / EW, d.to, NAME); to(ph, { slide: 0 }, .4); await on(wait(.35))
  if (!far) { to(env, aside(), .85, 'io', .1); inHand(1.1); await on(wait(.45)) }
  world.setPhoto(c, sheet(c)); paintNote(); work = { photo: d.photo, step }
  if (!far) { s.dev.fill(1); await on(present()); return step === 'write' ? write() : looking() }
  Object.assign(ph, { on: 1, layer: 'letter', slide: 0, roll: land() ? 0 : PI / 2, turn: 0, bend: 0, done: 0, grip: 0 }); see(V.table(), 1.0)
  if (step === 'choose') { await on(to(env, lie(LETTER[1]), .7, 'io')); if (d.skin !== env.skin || d.open !== env.open) await on(deal(d.skin, d.open, s.theme)); return choose() }
  await on(to(env, aside(), .8, 'io')); halt(env); ph.on = 0; wear(d.skin, d.open, true, d.wax); env.gear.closed = true; env.gear.snow = null; world.keep([d.skin, env.gear.lid], [d.skin, 'face'])
  const p = held(EW, EH, { wide: .92 }); Object.assign(env, p, { y: p.y - .20, z: p.z - .30, pitch: p.pitch - .6, on: 1, turn: PI, flap: 0, bend: 0, curl: 0, scale: 1, grip: 1, fill: 1, paper: 0 }); paintName(); inHand(.9, near(p)); await on(to(env, p, .95, 'land')); nameIt()
}
// 纸先提起来，新信封从右边滑进来，把旧的撞到一边去，纸再落进新的里
async function deal(skin, open, T) {
  const y = LETTER[1] + EH / 2 + short() / 2 + .014, old = s.env2; buzz(6); play('slide', .5, 1.3); await to(ph, { slide: y - LETTER[1] }, .22, 'soft')
  Object.assign(ph, { layer: 'air', x: 0, y, z: .012, yaw: 0, pitch: 0, axis: land() ? PI / 2 : 0 }); to(ph, { z: .045, pitch: .12, bend: 1.4 }, .22, 'out')
  Object.assign(old, env, { on: 1, v: 0, w: 0 }); wear(skin, open); Object.assign(env, { fill: 0, flap: OPEN })
  if (T !== s.theme) { world.warm(T); s.next = T; stageEl.style.setProperty('--main', THEMES[T].main); to(s, { fade: 1 }, .55, 'soft').then(() => { s.theme = T; s.next = null; s.fade = 0; world.tidy(T) }) }
  const slide = u => {
    const e = 1 - (1 - u) ** 2.6, x = .34 * (1 - e); Object.assign(env, { x, y: LETTER[1] + .145 * smooth(.02, .17, x), z: .0015 + .042 * smooth(.05, .22, x), yaw: -.42 * (1 - e) ** .8, pitch: .10 * smooth(.04, .2, x) })
    if (!old.v && old.on && x < .232) { old.v = -1.35; old.w = 1.5; buzz(14); play('thud', .3, 1.5); play('slide', .7, .8) }
  }
  slide(0); during(.62, slide).then(() => buzz(8)); await wait(.36)
  to(ph, { z: .012, pitch: 0, bend: 0 }, .20, 'soft'); await wait(.20); Object.assign(ph, { layer: 'letter', slide: y - LETTER[1] }); play('slide', .5, 1.5); await to(ph, { slide: 0 }, .34, 'io'); buzz(10)
}
// 被撞开的那个，在桌上滑出去
function coast(dt) { const o = s.env2; if (!o.on || !o.v) return; o.x += o.v * dt; o.y -= .05 * dt; o.yaw += o.w * dt; o.v = Math.min(-.3, o.v + 1.5 * dt); o.w *= Math.exp(-dt * 2); if (o.x < -.36) Object.assign(o, { on: 0, gear: null }) }
async function seal() {
  if (busy) { queued = true; return }
  const on = go('closing'), g = env.gear; ui(); s.env2.on = 0; world.keep([env.skin, g.lid], [env.skin, 'face']); world.prep(env.skin, 'face')
  if (g.demo) { g.pack(); await on(wait(.4)) } else if (g.show) g.packed = 1
  if (g.lid) { to(env, { curl: 1.2 }, .3, 'soft').then(() => to(env, { curl: 0 }, .5, 'soft')); play('turn', .6, .7, .2); await on(to(env, { flap: .10 }, .55, 'io')); buzz(6); play('thud', .15, 1.7); to(env, { flap: 0 }, .22, 'back') }
  env.shut = 1; ph.on = 0; if (g.demo) g.demo = null; see(V.seal(), .95, { focus: .6, blur: .3 }); await on(wait(.45)); g.begin()
  go('seal'); sealing(); settle(() => see(V.seal(), .3, { focus: .6, blur: .3 }))
}
const sealing = () => { const g = env.gear; ui(g.free || g.free1 ? {} : { back: unseal, tip: g.tip, main: ['封口', () => { g.auto(); sealing() }], side: g.redo && ['重新滴', () => { buzz(10); g.again(); sealing() }] }) }
async function sealed() {
  const on = go('sealed'); ui(); await on(wait(.35))
  paintName(); const p = held(EW, EH, { wide: .92 }); inHand(1.1, near(p)); to(env, { grip: 1 }, .9); to(env, { turn: PI }, .95, 'io', .3)
  await on(to(env, p, 1.15, 'io', .12, { z: .03 }))
  nameIt()
}
function nameIt() {
  go('address'); jot('address'); addressing(); settle(() => { see(V.hand(), .3, { focus: near(env), blur: .75 }); to(env, held(EW, EH, { wide: .92 }), .3) })
}
function addressing() {
  const recent = !driftMode ? getRecentRecipients() : []
  ui({
    deco: 1,
    back: reseal,
    main: [ink.to.empty ? '先不写' : '写好了', toSend],
    ...(recent.length ? { side: ['寄过的朋友', openRecipientsSheet] } : {}),
  })
}
async function toSend() {
  const me = run
  if (driftMode) {
    if (!await need() || me !== run) return
    return askDriftPlace(driftPlace, () => { if (me === run) send(true, true) })
  }
  const r = await need({ skip: '不登录，自己给自己寄' })
  if (r && me === run) send(r !== 'skip', false)
}
let mail = null, air = null
// net：登录了，真的寄出去；不登录就只存在这台手机上；isDrift：陌生人漂流信
async function send(net, isDrift = false) {
  const on = go('lift'); ui(); const date = new Date().toLocaleDateString('sv')
  if (!isDrift) rememberRecipient(ink.to.text.s)
  const L = { theme: s.theme, skin: env.skin, open: env.open, note: { ...ink.note.data, wax: env.gear.wax?.mark() || undefined }, to: ink.to.data, date, photo: null, ...(isDrift ? { from_place: driftPlace, age_confirmed: true } : {}) }
  L.photo = work?.photo || await on(jpeg(letter.canvas)); mail = { L, net, isDrift }; const c = V.toss(), p = hover(0, 0, c); see(c, 1.05, { focus: .9, blur: .30 }); await on(glide(env, p, c, 1.05)); buzz(6)
  air = { x: 0, y: 0, vx: 0, vy: 0 }; go('toss'); ui({ back: unsend, tip: isDrift ? '往上一甩，交去审核' : '往上一甩，寄出去', main: [isDrift ? '交去审核' : '寄出', () => fly(.25, 2.6)] }); settle(() => { see(V.toss(), .3, { focus: .9, blur: .30 }) })
}
async function unsend() { const on = go('unsend'), p = held(EW, EH, { wide: .92 }); ui(); inHand(.9, near(p)); await on(to(env, { ...p, bend: 0 }, .9, 'io')); nameIt() }
// 拿在窗前：dx dy 是被手指带开多少，以画面宽为 1
const FAR = .50, hover = (dx, dy, c = look) => ({ ...facing(c, FAR, { dx, dy: mid() - Math.min(.10, room() * .08) + dy }), roll: 0 })
function float(dt) {
  const a = air, tx = drag ? drag.q[0] - drag.p[0] : 0, ty = drag ? drag.q[1] - drag.p[1] : 0, [k, c] = drag ? [620, 40] : [95, 11]
  for (let i = 0; i < 4; i++) { a.vx += ((tx - a.x) * k - a.vx * c) * dt / 4; a.vy += ((ty - a.y) * k - a.vy * c) * dt / 4; a.x += a.vx * dt / 4; a.y += a.vy * dt / 4 }
  const h = hover(a.x, a.y); Object.assign(env, h, { roll: clamp(-a.vx * .11 - a.x * .25, -.5, .5), pitch: h.pitch + clamp(a.vy * .07, -.3, .3), bend: clamp(a.vy * .35, -1.2, 1.2) })
}
// 甩出去：接着手指的速度飞，转着穿过窗口，越飞越远。vx vy 是每秒几个画面宽
async function fly(vx, vy) {
  const on = go('fly'); ui(); buzz(18); play('slide', 1, .6); play('turn', .6, .6); if (mail.net) upload(mail); else mail.kept = save(mail.L).catch(e => { console.warn('没存下来', e); return '' }); const g = env.gear, c = V.window(), snowy = env.open === 'snow', w = 2 * FAR * Math.tan(look.fov / 2), up = facing(look, FAR, { dy: 1 / 1 }), o0 = facing(look, FAR), o1 = facing(look, FAR, { dx: 1 }), f = facing(look, FAR + w), D = k => ['x', 'y', 'z'].map(q => (k[q] - o0[q])), R = D(o1), U = D(up), N = D(f)
  vx = clamp(vx, -1.6, 1.6); vy = clamp(vy, 1.2, 5); const T = clamp(2.9 / vy, .95, 1.45), a = { ...env }, P0 = [a.x, a.y, a.z], V0 = [0, 1, 2].map(i => R[i] * vx + U[i] * vy * .75 + N[i] * (1.2 + vy * .5)), P1 = [.12 + vx * .5, 5.2, 1.45], V1 = [vx * .2, 3.2, -.5], spin = calm ? 0 : (vx < 0 ? 1 : -1) * PI * (vy > 3 ? 4 : 2)
  to(env, { grip: 0 }, .1); see(c, 1.1, { focus: 1.2, delay: .06 }); if (snowy) to(s, { snowing: 1 }, .6)
  await on(during(T, u => {
    const h = (i, p = P0[i], q = P1[i], m = V0[i] * T, n = V1[i] * T) => { const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * p + (u3 - 2 * u2 + u) * m + (3 * u2 - 2 * u3) * q + (u3 - u2) * n }, e = 1 - (1 - u) ** 1.7
    Object.assign(env, { x: h(0), y: h(1), z: h(2), roll: a.roll + spin * e, yaw: mix(a.yaw, -.14, u), pitch: mix(a.pitch, 1.05, u) + (calm ? 0 : .22 * Math.sin(u * 8) * (1 - u)), turn: PI + (calm ? 0 : .5 * Math.sin(u * 6.5) * (1 - u * .6)), bend: a.bend * (1 - e) + .9 * Math.sin(u * 11) * (1 - u), scale: 1 - .4 * u * u })
    if (snowy) g.cover(smooth(.10, .85, u))
  })); env.on = 0; env.bend = 0; if (mail.net) return posting(mail)
  const { L } = mail, id = await on(mail.kept); done()                                          // 无痕模式存不了，不影响接着玩
  if (id) history.replaceState(null, '', '#' + id)
  go('sent'); see({ ...V.window(), pitch: rad(-14) }, 1.4, { focus: 1.2 })
  // iPhone 只准在点按钮的那一下问「能不能感应晃动」，在这里问完再让信飞进来，弹窗不挡动画
  const visit = async () => { if (motion.ask) { const me = run; ui(); await motion.ask(); if (me !== run) return } receive(L) }
  ui({ tip: '寄给自己了', main: ['我来当朋友，拆开看看', visit], side: ['再寄一张', () => { clear(); home() }], box: mailbox })
}
// 信飞出去就开始传；飞完还没传完，原地等着看进度
const upload = m => {
  m.at = 0
  const fn = m.isDrift ? api.sendDrift : api.send
  try {
    if (typeof fn !== 'function') throw new Error('页面版本过旧，请刷新后再试')
    m.up = Promise.resolve(fn(m.L, p => { m.at = p; m.seen?.() })).then(r => r.key)
  } catch (e) { m.up = Promise.reject(e) }
  m.up.catch(() => {})
}
async function posting(m) {
  const on = go('posting'), t = () => `正在寄 ${Math.min(99, Math.round(m.at * 100))}%`; let key; see({ ...V.window(), pitch: rad(-14) }, 1.4, { focus: 1.2 })
  try {
    key = await on(Promise.race([m.up, wait(.15)]))                                             // 已经传完了就不闪一下进度
    if (!key) { ui({ tip: t() }); m.seen = () => { if (stage === 'posting' && mail === m) { said = shown.tip = t(); tip.textContent = said; tip.classList.add('on') } }; key = await on(m.up) }
  } catch (e) { return unsent(m, e) }
  done(); if (m.isDrift) { driftMode = false; go('sent'); return ui({ tip: '已交去审核，通过后会飘给陌生人', main: ['看我的漂流信', () => showLetters(peruse, 'drift')], side: ['回首页', () => { clear(); home() }] }) }
  history.replaceState(null, '', '#' + key); go('sent')
  const sendLink = action => async () => { const t = await action(key); if (t && stage === 'sent') say(t) }
  ui({ tip: '寄出去了', main: ['发给朋友', sendLink(share)], copy: ['复制网址', sendLink(copyLink)], side: ['再寄一张', () => { clear(); home() }], box: mailbox })
}
// 没寄成：信还在手里，可以再寄；存稿也还在，页面被系统收走了也能接着寄
function unsent(m, e) {
  go('unsent'); if (e.kind === 'login') api.logout()
  const again = async () => { const me = run; if (!await need() || me !== run) return; ui(); upload(m); posting(m) }
  ui({ tip: why(e, '没寄出去，再试一次'), main: ['再寄一次', again], side: e.kind === 'full' ? ['我的信', () => showLetters()] : ['回首页', () => { clear(); home() }] })
}

// ---------- 收 ----------
const fetchLetter = id => id.length === 6 ? load(id) : api.get(id).then(L => ({ ...L, key: id }))      // 6 位是以前只存在这台手机上的
const inbox = ['我的信', () => showLetters(peruse, 'received')]
const peruse = (key, opts) => {
  if (opts?.drift) return knock(key, api.getDrift(key), false, true)
  history.replaceState(null, '', '#' + key); knock(key)
}
function openSafetySheet(key, stageName) {
  const err = el('p', 'err'), body = el('div', 'acts')
  err.setAttribute('role', 'alert')
  const put = (...l) => { err.textContent = ''; body.replaceChildren(...l); body.parentNode.focus() }
  const reasons = [['inappropriate', '不适或违规内容'], ['ads', '广告、引流或二维码'], ['harassment', '骚扰或恶意文字'], ['privacy', '泄露住址、车牌或证件等隐私']]
  const showReasons = () => {
    let chosen = ''
    const submit = tap('提交举报', async () => {
      if (!chosen || submit.disabled) return
      submit.disabled = true
      try { await api.reportDrift(key, chosen, stageName); close(); say('已举报，这封信已停止流转'); clear(); home() }
      catch (x) { submit.disabled = false; err.textContent = why(x) }
    }, 'go')
    submit.disabled = true
    const btns = reasons.map(([code, label]) => {
      const b = tap(label, () => {
        chosen = code
        for (const q of btns) q.setAttribute('aria-pressed', String(q === b))
        submit.disabled = false
      }, 'reason')
      b.setAttribute('aria-pressed', 'false')
      return b
    })
    put(el('p', 'note', '选择举报原因'), el('p', 'signup-hint', '收到后会立刻停止这封信流转'), ...btns, err, submit, tap('取消', () => close()))
  }
  const blockIt = async () => {
    try { await api.blockDrift(key); close(); say('已拉黑，不会再收到对方的信'); clear(); home() }
    catch (x) { err.textContent = why(x) }
  }
  put(
    el('p', 'note', stageName === 'before_open' ? '这封信来自陌生人' : '对这封信有疑虑？'),
    err,
    tap('举报这封信', showReasons, 'danger'),
    tap('不再收这个人的信', blockIt),
    tap('取消', () => close()),
  )
  const close = paper('安全操作', body)
}
// 朋友打开网址：先停在桌前，信在后台取；点得快就等一下
async function knock(id, got = fetchLetter(id), first, isDrift = false) {
  let L, tapped, didTap = false; const tap = new Promise(r => { tapped = r })
  home(first); const on = go('knock'); halt(env); halt(ph); env.on = ph.on = 0
  const visit = async () => { didTap = true; const me = run; ui(); if (motion.ask) await motion.ask(); if (me !== run) return; if (!L) ui({ tip: '信还在路上，等一下' }); tapped() }      // 和 fly 里一样，权限要在点按钮的那一下问
  ui({ tip: isDrift ? '窗外飘来一封陌生人的信' : '你有一封信', main: ['拆开看看', visit], box: inbox, more: isDrift ? () => openSafetySheet(id, 'before_open') : null }); see(V.home(), first ? 1.9 : 1.3); settle(() => see(V.home(), .3))
  try { L = await on(got) } catch (e) { return missing(id, e) }
  if (!L) return missing(id)
  const fromText = [L.sender_name, isDrift ? L.from_place : ''].filter(Boolean).join(' · ')
  if (fromText) ui({ tip: `From ${fromText}`, main: ['拆开看看', visit], box: inbox, more: isDrift && !L.mine ? () => openSafetySheet(id, 'before_open') : null })
  const T = SKINS[kindOf(L).skin].theme
  if (T !== s.theme) try { await on(fetchArt(T)); world.warm(T); s.next = T; stageEl.style.setProperty('--main', THEMES[T].main); await on(to(s, { fade: 1 }, .55, 'soft')); s.theme = T; s.next = null; s.fade = 0; world.tidy(T) } catch {}      // 屋子换成寄信人选的样子；图没读到，receive 里会再读
  if (!isDrift && id.length > 6 && !api.me() && !didTap) await on(need({ skip: '先不登录，直接看信', note: '登录可以保存属于您的信件哦！' }))
  await on(tap); receive(L)
}
function missing(id, e) {
  if (e && e.kind !== 'gone' && id.length > 6) { go('lost'); return ui({ tip: e.kind === 'net' ? '没连上，再试一次' : why(e), main: ['重试', () => knock(id)], box: inbox }) }
  home(); const p = { x: env.x, y: env.y, yaw: env.yaw }; Object.assign(env, aside()); to(env, p, .9, 'land'); clear()
  ui({ ...start(), tip: id.length > 6 ? '这封信不见了，可能被寄信的人收回了' : '这封信不在这台手机上' })
}
const lost = (text, more) => { go('lost'); ui({ tip: text, main: more, side: ['再寄一张', () => { clear(); home() }] }) }
async function receive(L) {
  const on = go('arrive'), kind = kindOf(L), T = SKINS[kind.skin].theme; ui(); films?.stop(); films = null
  try { await on(fetchArt(T)) } catch { return lost('图片没加载出来，再点一次', [L.key ? '拆开看看' : '我来当朋友，拆开看看', () => receive(L)]) }
  let c; try { c = await on(open(L.photo)) } catch { return lost('这封信打不开了') }
  letter = { ...L, ...kind, theme: T, canvas: c }; s.theme = T; s.next = null; s.fade = 0; world.setPhoto(c, sheet(c)); s.dev = new Float32Array(DEV * DEV); s.water.reset(); s.water.paper = null; replay = null; dirty = {}; mail = null
  halt(ph); halt(env); lid.goal = null; s.env2.on = 0; Object.assign(ph, { on: 0, layer: 'air', done: 0, wet: 0, hung: 0, alpha: 1, bend: 0 }); empty(); s.drops = []
  wear(kind.skin, kind.open, true, L.note?.wax); Object.assign(env, { on: 0, flap: 0, fill: 1, paper: 0, grip: 0 }); const g = env.gear, snowy = !!g.snow; s.snowing = snowy ? 1 : 0; see(V.window(), .8, { focus: 1.2 })
  world.keep([kind.skin, g.lid], [kind.skin, 'face']); await on(Promise.all([world.prep(kind.skin, g.lid), world.prep(kind.skin, 'face'), wait(.35)]))
  ink.note = new Card(S().h / S().w, L.note); ink.to = new Card(EH / EW, L.to, NAME)
  await on(Promise.race([Promise.all([ink.note.ready(), ink.to.ready()]), wait(2.5)])); paintNote(); paintName({ post: L.date }); dirty = {}       // 字和贴纸等一等；等不到也接着走，到了会补画
  // 从窗口飞进来：近的一边先碰桌子，整个拍下去，再往前滑一段才停
  const P0 = [.16, 5.2, 1.5], P1 = [.030, .345, .010], V0 = [-.10, -3.4, .3], V1 = [-.05, -1.05, -.52], A = 1.45; see(V.home(), 1.45, { delay: .62 }); env.on = 1
  await on(during(A, u => {
    const u2 = u * u, u3 = u2 * u, h = i => (2 * u3 - 3 * u2 + 1) * P0[i] + (u3 - 2 * u2 + u) * V0[i] * A + (3 * u2 - 2 * u3) * P1[i] + (u3 - u2) * V1[i] * A, k = 1 - u
    Object.assign(env, { x: h(0), y: h(1), z: h(2), yaw: .16 + (calm ? 0 : 2.6 * k ** 1.6), pitch: .15 + .95 * k ** 1.2 + (calm ? 0 : .18 * Math.sin(u * 9) * k), roll: calm ? 0 : .30 * Math.sin(u * 7 + 1) * k, turn: PI + (calm ? 0 : .35 * Math.sin(u * 8) * k), bend: .9 * Math.sin(u * 10) * k, scale: .6 + .4 * smooth(0, .55, u) })
  }))
  buzz(18); play('thud', .5, 1.2); play('slide', .8, .8, .05); g.snow?.puff(calm ? 30 : 130); to(env, { pitch: 0, roll: 0, turn: PI }, .10, 'in').then(() => buzz(10)); to(env, { z: .0015 }, .09, 'in'); to(env, { bend: 1.1 }, .07, 'out').then(() => to(env, { bend: 0 }, .34, 'back')); if (!calm) to(look, { pitch: look.pitch - .006 }, .07, 'out').then(() => to(look, V.home(), .45, 'soft'))
  to(env, { yaw: .045 }, .62, 'out'); await on(to(env, { x: 0, y: LETTER[1] - .008 }, .50, 'fric')); if (snowy) { to(s, { snowing: 0 }, 2.5, 'soft', 1); see(V.near(), 1.0) }
  const fromText = [L.sender_name, L.drift ? L.from_place : ''].filter(Boolean).join(' · ')
  go('front'); ui({ tip: snowy ? '用手指把雪拨开' : (fromText ? `From ${fromText}` : '你有一封信'), more: L.drift && !L.mine ? () => openSafetySheet(L.key, 'before_open') : null }); settle(() => see(snowy ? V.near() : V.home(), .3))
}
async function pickUp() {
  const on = go('lifting'), g = env.gear; ui(); play('grab', .5); const p = held(EW, EH, { wide: .92 }); inHand(1.05, near(p)); to(env, { grip: 1 }, .8); if (g.snow) to(g.snow, { tilt: 3 }, .7, 'soft')      // 剩下的雪自己滑下去
  await on(to(env, p, 1.05, 'io', .1, { z: .03 })); buzz(8); if (g.snow) { await on(wait(.45)); g.snow = null }
  flip.goal = PI; flip.v = 0; go('reading'); ui({ tip: '划一下，翻到背面' }); settle(() => { see(V.hand(), .3, { focus: near(env), blur: .75 }); to(env, held(EW, EH, { wide: .92 }), .3) })
}
// 翻面：跟着手指转，松手看惯性翻过去还是弹回来
const flip = { goal: PI, v: 0 }, low = () => held(EW, EH, { wide: .92, dy: -Math.max(0, .30 - Math.max(0, s.H - 2)) })
function turning(dt) {
  const held = drag && flip.goal === PI, [k, c] = held ? [420, 34] : [58, 10.5], goal = held ? clamp(PI + (drag.q[0] - drag.p[0]) * 3.6, .2, 2 * PI - .2) : flip.goal; for (let i = 0; i < 4; i++) { flip.v += ((goal - env.turn) * k - flip.v * c) * dt / 4; env.turn += flip.v * dt / 4 }
  env.bend = clamp(flip.v * .10, -1, 1); if (flip.goal !== PI && Math.abs(env.turn - flip.goal) < .02 && Math.abs(flip.v) < .4) { env.turn = 0; env.bend = 0; behind() }
}
function behind() {
  const g = env.gear; buzz(10); play('turn', .7, .8); go(g.play ? 'play' : 'flap'); to(env, low(), .45, 'soft'); lid.v = 0; ui({ tip: g.play ? g.tip : '往上掰开' }); settle(() => { see(V.hand(), .3, { focus: near(env), blur: .75 }); to(env, low(), .3) })
}
// 封盖是一片有弹性的纸：手指拉着走，松手自己弹，快了会弯
const lid = { goal: null, v: 0, k: 60, c: 8, from: 0 }
const spring = (goal, k = 60, c = 8) => Object.assign(lid, { goal, k, c })
function flapping(dt) {
  if (lid.goal === null) return
  for (let i = 0; i < 4; i++) { lid.v += ((lid.goal - env.flap) * lid.k - lid.v * lid.c) * dt / 4; env.flap += lid.v * dt / 4; if (env.flap < 0) { env.flap = 0; lid.v *= -.3 } if (env.flap > 3.02) { env.flap = 3.02; lid.v *= -.3 } }
  env.curl = clamp(-lid.v * .16, -2.4, 2.4)
}
// 绳子解开了，或者口子撕完了
async function solved() {
  const g = env.gear, on = go('solved'); ui(); buzz(20)
  if (g.lid) { spring(.24, 70, 6); await on(wait(.4)); go('flap'); ui({ tip: '往上掀开' }); return settle(() => { see(V.hand(), .3, { focus: near(env), blur: .75 }); to(env, low(), .3) }) }
  g.off(); const { pitch } = env; to(env, { pitch: pitch - .30 }, .30, 'soft').then(() => to(env, { pitch }, .45, 'soft')); for (let i = 0; i < 5; i++) { g.spill(4); await on(wait(.11)) } await on(wait(.25)); peek(on, .030)
}
async function opened() {
  const on = go('opening'), g = env.gear; ui(); buzz(14); play('turn', .7, .7); if (g.hold) g.snap(buzz); spring(OPEN, 85, 11); await on(wait(.5)); peek(on, .045)
}
// 照片从口子里冒一点头
async function peek(on, slide) {
  Object.assign(ph, { on: 1, layer: 'letter', slide: 0, roll: land() ? 0 : PI / 2, turn: 0, bend: 0, axis: land() ? PI / 2 : 0, wave: 0, scale: 1, done: 0, wet: 0, hung: 0, sink: 0, alpha: 1, grip: 0 }); env.shut = 0
  await on(to(ph, { slide }, .5, 'back')); Object.assign(tug, { v: 0, rest: slide }); go('pull'); ui({ tip: '把照片抽出来' }); settle(() => { see(V.hand(), .3, { focus: near(env), blur: .75 }); to(env, low(), .3) })
}
// 抽照片：纸有一点惯性，抽快了会弯；没抽出来就滑回去一点
const tug = { v: 0, rest: 0 }, full = () => EH / 2 + short() / 2 + .006
function pulling(dt) {
  const goal = drag ? clamp(drag.from + (drag.q[1] - drag.p[1]) * .25, .02, full()) : tug.rest, [k, c] = drag ? [900, 52] : [46, 12]; for (let i = 0; i < 4; i++) { tug.v += ((goal - ph.slide) * k - tug.v * c) * dt / 4; ph.slide = Math.max(.012, ph.slide + tug.v * dt / 4) }
  ph.bend = mix(ph.bend, clamp(tug.v * 2.4, -1.5, 2.6), 1 - Math.exp(-dt * 18)); if (ph.slide > full() - .012) pulled()
}
async function pulled() {
  const on = go('move'), way = full() - ph.slide; ui(); buzz(10); play('slide', .8, 1.1); lid.goal = null; env.curl = 0; if (way > .004) await on(to(ph, { slide: full() }, clamp(way / Math.max(.32, tug.v), .08, .32), 'out'))
  Object.assign(ph, { x: s.photo.x, y: s.photo.y, z: s.photo.z, yaw: s.photo.yaw, pitch: s.photo.pitch, roll: s.photo.roll, layer: 'air' }); to(ph, { axis: .6 }, .4, 'soft')
  to(env, { grip: 0 }, .5); to(env, aside(), .95, 'io')                                          // 空信封放到左手边，白纸拿到眼前
  const p = held(S().w, S().h); say('还是一张白纸，放进水里洗一洗'); to(s, { dim: 1 }, .5, 'soft'); to(ph, { grip: 1 }, .25); to(ph, { bend: 0 }, .8, 'soft')
  await on(to(ph, p, .95, 'io', 0, { y: -.03 })); await on(wait(.75))
  // 捏着上边送到水面上：近的一边先碰到水，再整张铺下去
  const c = V.tray(), [x, y, z] = spin(ph, [0, S().h / 2, 0]), a = laid(S(), .62); Object.assign(ph, { hung: 1, x: ph.x + x, y: ph.y + y, z: ph.z + z }); see(c, 1.25); to(ph, { grip: .5 }, 1)
  await on(glide(ph, { ...a, z: a.z + .045 }, c, 1.3, 'head', .05, -.02)); env.on = 0; await on(wait(.12)); say('')
  to(ph, { grip: 0 }, .25); await on(to(ph, { z: a.z }, .26, 'in')); buzz(8); const [, , w, h] = bath().rect; s.ripple.slab(.5, .5 - h / 2, w, .05, .004); let far = 0
  await on(during(.72, u => { const e = u * u * (1.6 - .6 * u), k = .62 * (1 - e); Object.assign(ph, laid(S(), k)); if (e > far + .16) { far = e; s.ripple.slab(.5, .5 - h / 2 + h * e, w, .05, .0022) } }))
  Object.assign(ph, inTray(), { on: 1, sink: 1 }); to(ph, { sink: 0 }, 1.0); splash(.0045); s.water.splash(.6); buzz(18)
  s.water.paper = bath().rect; take = { theme: s.theme, devs: [s.dev.slice()], at: now, gap: .35 }
  go('wash'); await wait(.5); if (stage === 'wash') { ui({ tip: motion.ask || !motion.on ? '用手指拨一拨水' : '拨一拨水，或者晃晃手机', side: motion.ask ? ['也可以晃手机', motion.ask] : null }); settle(() => see(V.tray(), .3)) }
}
const bath = () => { const w = S().w / TRAY.a / 2, h = S().h / TRAY.b / 2; return { rect: [.5 - w / 2, .5 - h / 2, w, h] } }
const splash = a => { play('plop', clamp(Math.abs(a) * 90, .2, .7), a < 0 ? 1.15 : .85); if (Math.abs(a) > .006) play('splash', .3, .9); const [, , w, h] = bath().rect; s.ripple.slab(.5, .5, w, h, a) }
function washed() {
  return // 演示停留在水洗，直到重新选择信封
  s.dev = s.water.P.slice().fill(1); take.devs.push(s.dev.slice()); s.water.paper = null; ph.done = 1; buzz(22)
  go('ready'); ui({ tip: '洗好了，往上拎出来' }); settle(() => see(V.tray(), .3))
}
// 手指捏住上边，整张从水里拎起来。放回去的半路上再捏，就从那里接着拎
function grab() {
  halt(ph); if (ph.layer === 'water') { Object.assign(ph, lifted(S(), 0), { layer: 'air', wet: 1, axis: PI / 2, up: 0, sink: 0 }); splash(-.008); s.water.splash(-.6); buzz(10) }
  drag.up = ph.up
}
const raise = (u, dx = 0) => { ph.up = u; Object.assign(ph, lifted(S(), u, dx)) }
async function letDown() { const on = go('ready'), d = { u: ph.up }; settle(() => see(V.tray(), .3)); halt(ph); see(V.tray(), .5); drop.d = d; d.live = 1; await on(to(d, { u: 0 }, .34, 'in')); if (d.live) { d.live = 0; Object.assign(ph, inTray(), { wet: 0 }); splash(.007) } }
const drop = { d: null }
async function hangUp() {
  const on = go('fly'); ui(); drop.d = null; const v = V.line(); see(v, 1.4, { focus: .64, blur: .35 })
  to(ph, { bend: 2.2 }, .5, 'soft').then(() => to(ph, { bend: 0 }, .9, 'soft')); to(ph, { pitch: PI / 2 - .30 }, .5, 'soft').then(() => to(ph, { pitch: PI / 2 }, 1.0, 'soft'))
  // 夹子早就吊在绳上：先停住，张开口，照片从下面送进去，合上
  to(hang, { still: 1 }, .8, 'soft'); to(hang, { grip: 0 }, .28, 'soft', 1.05); const { x, y, z, turn } = pinned(idle())
  await on(glide(ph, { x, y, z: z - .016, yaw: 0, roll: 0, turn }, v, 1.45, 'head', .05, .016)); await on(to(ph, { z }, .24, 'out')); ph.held = 1; await on(to(hang, { grip: 1 }, .07, 'in')); buzz(24); play('peg', .7)
  // 先记下拆信，打开收件箱时再等它完成，不挡照片动画。
  if (letter.key) {
    letter.openedBy = api.me()?.id
    letter.recording = letter.drift ? api.openDrift(letter.key) : api.opened(letter.key)
  }
  sway.start(); replay = ink.note.timing().total ? { wait: 1 } : null; if (replay) paintNote(-1)      // 背面的字等真的转过来再写
  const me = go('hung'); settle(() => see(V.line(), .3, { focus: .64, blur: .35 })); await me(wait(1.1))
  shelf(); develop()
}
async function viewReceived() {
  const photo = letter
  if (!await need() || photo !== letter || stage !== 'hung') return
  // 游客洗好后才登录，需要带上登录信息再记一次。
  if (!photo.openedBy) {
    photo.openedBy = api.me()?.id
    photo.recording = api.opened(photo.key)
  }
  await photo.recording
  if (photo === letter && stage === 'hung') showLetters(peruse, 'received')
}
const viewReplies = () => {
  const list = letter.replies || []
  const body = el('div', 'acts', el('div', 'reply-view', ...list.map(r => {
    const d = typeof r.data === 'string' ? (() => { try { return JSON.parse(r.data) } catch { return {} } })() : (r.data || {})
    const text = d?.text?.s || d?.note?.text?.s || '（手写或贴纸回信）'
    const who = [r.sender_name || (r.mine ? '我' : (letter.drift ? '陌生人' : '朋友')), r.from_place].filter(Boolean).join(' · ')
    return el('div', 'reply-item', el('em', '', who), text)
  })), tap('关闭', () => close()))
  const close = paper('回信', body)
}
async function startReply() {
  if (!await need() || !letter?.key || stage !== 'hung') return
  replyOrig = ink.note
  ink.note = new Card(S().h / S().w)
  paintNote()
  const on = go('turning'); ui()
  await on(to(ph, { turn: PI }, .75, 'io'))
  go('reply'); replying()
}
function replying() {
  ui({ deco: 1, back: cancelReply, main: [ink.note.empty ? '先不写' : '寄出回信', submitReply] })
}
async function cancelReply() {
  const on = go('turning'); ui()
  if (replyOrig) { ink.note = replyOrig; replyOrig = null; paintNote() }
  await on(to(ph, { turn: 0 }, .6, 'io'))
  go('hung'); shelf()
}
async function sendReplyNow(wantContinue = false, fromPlace = '') {
  const cur = letter, data = ink.note.data
  if (!cur?.key || ink.note.empty) return cancelReply()
  ui({ tip: '正在寄出回信…' })
  try {
    if (cur.drift) {
      const place = String(fromPlace || driftPlace || '来自远方').trim()
      await api.replyDrift(cur.key, { data, from_place: place, skin: cur.skin, open: cur.open, want_continue: wantContinue })
      cur.can_reply = false
      cur.replies = [...(cur.replies || []), { mine: true, sender_name: api.me()?.name || '我', from_place: place, data }]
      say('回信已交去审核，通过后会寄到对方「收到的」')
    } else {
      await api.replyLetter(cur.key, { data, skin: cur.skin, open: cur.open })
      cur.replies = [...(cur.replies || []), { mine: true, sender_name: api.me()?.name || '我', data }]
      say('回信寄出去了')
    }
  } catch (e) {
    say(why(e, '回信没寄出去'))
    return replying()
  }
  if (replyOrig) { ink.note = replyOrig; replyOrig = null; paintNote() }
  await to(ph, { turn: 0 }, .6, 'io')
  go('hung'); shelf()
}
function submitReply() {
  if (ink.note.empty) return cancelReply()
  if (!letter?.drift) return sendReplyNow()
  let want = false
  const body = el('div', 'acts')
  const place = Object.assign(el('input'), { type: 'text', placeholder: '署名来自哪里（可留空）', value: driftPlace || '', maxLength: 24 })
  place.setAttribute('aria-label', '署名来自哪里')
  const sw = Object.assign(el('input', 'drift-switch'), { type: 'checkbox', checked: false })
  sw.setAttribute('role', 'switch')
  sw.onchange = () => { want = sw.checked }
  body.append(
    el('p', 'signup-hint', '审核通过后，会显示在对方「收到的」里'),
    place,
    el('label', 'drift-toggle', el('span', '', '愿意继续慢寄吗？（双方都同意才可再写）'), sw),
    tap('送审并寄出', () => { const p = place.value.trim(); if (p) driftPlace = p; close(); sendReplyNow(want, p) }, 'go'),
    tap('再改改', () => close()),
  )
  const close = paper('回一封漂流信', body)
}
const shelf = () => {
  if (letter.drift) {
    const label = [letter.sender_name, letter.from_place].filter(Boolean).join(' · ')
    const canReply = !letter.mine && (letter.can_reply || letter.mutual_continue)
    const sideBtn = letter.replies?.length ? ['看回信', viewReplies] : (canReply ? ['再寄一张', reply] : null)
    return ui({
      tip: label || (letter.is_reply ? '陌生人的回信' : '陌生人的信'),
      files: 1,
      main: canReply ? ['回一封信', startReply] : ['再寄一张', reply],
      side: sideBtn,
      box: ['我的信', () => showLetters(peruse, letter.is_reply ? 'received' : 'drift')],
      more: !letter.mine ? () => openSafetySheet(letter.key, 'after_open') : null,
    })
  }
  const hasKey = !!letter.key
  const fromLabel = letter.sender_name ? `From ${letter.sender_name}` : ''
  const tipText = ink.note.empty ? fromLabel : (fromLabel ? `${fromLabel} · 点一下照片，看背面` : '点一下照片，看背面')
  const sideBtn = letter.replies?.length ? ['看回信', viewReplies] : hasKey ? ['回寄一张新照片', reply] : null
  ui({
    tip: tipText,
    files: 1,
    main: hasKey ? ['写回信', startReply] : ['回寄一张', reply],
    side: sideBtn,
    box: hasKey && !letter.mine ? ['我的信', viewReceived] : mailbox,
  })
}
// 先问要哪种，小图就是存下来的样子；背面写了字就两张一起存
function saving([kinds, name]) {
  for (const i of kindsEl.querySelectorAll('img')) URL.revokeObjectURL(i.src)
  kindsEl.replaceChildren(...[['white', '带白边'], ['bare', '不带白边'], ['scene', '带背景']].map(([k, label]) => {
    const b = document.createElement('button'), pair = document.createElement('i'), l = kinds[k]; pair.append(...l.map(f => Object.assign(new Image(), { src: URL.createObjectURL(f), alt: '' }))); b.append(pair, label)
    b.onclick = () => give(l.map((f, i) => [f, `${name}${i ? '-背面' : ''}.jpg`])); return b
  }))
  ui({ tip: kinds.white[1] ? '存哪一种？正面背面一起存' : '存哪一种？', save: 1, side: ['返回', shelf] })
}
async function give(list) { const r = await hand(list); if (r) { $('#hold div').replaceChildren(...r.map(src => Object.assign(new Image(), { src, alt: '洗好的照片' }))); hold.hidden = false } }
function develop() {
  films?.stop(); for (const b of out.children) { b.disabled = true; b.hidden = false; b.style.setProperty('--p', 0) }
  films = makeAll(world, take, (k, p) => { const b = out.querySelector(`[data-k=${k}]`); b.hidden = p < 0; b.disabled = p !== 1; b.style.setProperty('--p', p) }, ink.note.empty ? null : {
    whole(draw) { paintNote(); draw(); if (replay?.wait) paintNote(-1); else dirty.note = 1 },
    flat(w, h) {
      const c = document.createElement('canvas'), x = c.getContext('2d'), t = document.createElement('canvas'), y = t.getContext('2d'); c.width = w; c.height = h; t.width = t.height = 160; x.fillStyle = '#f4efe5'; x.fillRect(0, 0, w, h)
      const d = y.createImageData(160, 160); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = 90; d.data[i + 1] = 70; d.data[i + 2] = 45; d.data[i + 3] = Math.random() * 13 } y.putImageData(d, 0, 0); x.fillStyle = x.createPattern(t, 'repeat'); x.fillRect(0, 0, w, h)
      ink.note.draw(x, w, '#27385c', (land() ? 12 : 15.5) * w / 860); return c
    } })
}
async function reply() { const on = go('leave'); films?.stop(); films = null; ui(); clear(); halt(env); blank(); await on(see(V.home(), 1.25)); home() }

// ---------- 晾绳上的夹子和照片 ----------
const sway = new Sway(), empty = () => { halt(hang); Object.assign(hang, idle(), { still: 0 }); Object.assign(ph, { held: 0, twist: 0, shine: 0 }) }
const reachX = u => u * 2 * Math.tan(s.cam.fov / 2) * (LINE.y - EYE[1])                        // 画面上的横向距离换成挂照片那里的米
function dangle(dt) {
  if (!ph.held) { const k = 1 - (hang.still || 0); Object.assign(hang, { sag: EMPTY, turn: WAIT + k * .14 * Math.sin(now * .61), pitch: k * .02 * Math.sin(now * 1.1 + 1), roll: k * .02 * Math.sin(now * .83) }); return }      // 空夹子自己晃着等
  if (!drag) sway.hold = null
  sway.step(dt); Object.assign(hang, { sag: sway.sag, turn: sway.y, pitch: sway.p, roll: sway.r }); Object.assign(ph, pinned(hang), { twist: sway.lag, axis: 0, bend: 1.2 * smooth(0, .7, sway.time), shine: smooth(0, .5, sway.time) }); ph.wet = Math.max(0, ph.wet - dt * .45)
  if (stage !== 'hung' || Math.cos(sway.y) > 0) return
  if (said) say('')
  if (replay?.wait && sway.back) replay = { t: now + .12 }
}

// ---------- 手 ----------
const spot = p => onLetter(s, ...p, s.env, stage === 'front' ? .006 : .003, stage === 'front')     // 手指按在信封的哪里（米）
let paperSoundAt = 0
canvas.addEventListener('pointerdown', e => {
  if (e.button > 0) return
  if (PAPER[stage]) { try { canvas.setPointerCapture(e.pointerId) } catch {} return edit.down(e) }
  if (drag) { if (!e.isPrimary && drag.id !== e.pointerId) return; release(false) }            // 上一次的抬手事件丢了（切后台、来电）：先收尾，这次照常算
  const p = unit(e); drag = { id: e.pointerId, p, q: p, t: now, far: 0, v: 0, last: p, vel: [0, 0] }; try { canvas.setPointerCapture(e.pointerId) } catch {}
  if (stage === 'wash') { const [x, y] = drag.at = onWater(s, ...p); s.ripple.drop(x, y, -.0046, 3.4) }
  if (stage === 'ready') grab()
  if (stage === 'pull') drag.from = ph.slide
  if (stage === 'flap') drag.from = lid.from = env.flap
  if (stage === 'front') drag.at = spot(p)
  if (stage === 'seal' || stage === 'play') { drag.at = spot(p); env.gear.press(drag.at) }
  if (stage === 'hung') sway.touch(reachX(p[0]), S().w / 2)
})
canvas.addEventListener('pointermove', e => {
  if (PAPER[stage] && edit.mode === 'pen' && edit.pts.size === 1) { const p = unit(e); if (heard.pen) heard.ink += Math.hypot(p[0] - heard.pen[0], p[1] - heard.pen[1]); heard.pen = p }
  if (PAPER[stage]) return e.pointerType === 'mouse' && !e.buttons ? edit.up(e, false) : edit.move(e)
  if (!drag || e.pointerId !== drag.id) return
  if (e.pointerType === 'mouse' && !e.buttons) return release(false)
  const p = unit(e), dx = p[0] - drag.p[0], dy = p[1] - drag.p[1], mx = p[0] - drag.q[0], my = p[1] - drag.q[1]; drag.far = Math.max(drag.far, Math.hypot(dx, dy)); drag.q = p; drag.v = mix(drag.v, my, .5)
  if (Math.hypot(mx, my) > .001) {
    if (stage === 'wash') { bed('water', .75); tick() }
    if ((stage === 'pull' || stage === 'flap' || stage === 'reading') && now - paperSoundAt > .3) { paperSoundAt = now; play('slide', .5, 1.1) }
  }
  if (stage === 'wash') {
    const a = drag.at, b = onWater(s, ...p); drag.mx = (drag.mx || 0) + (b[0] - a[0]) * TRAY.a * 2; drag.my = (drag.my || 0) + (b[1] - a[1]) * TRAY.b * 2; drag.at = b
    if ((drag.run = (drag.run || 0) + Math.hypot(mx, my)) > .045) { drag.run = 0; s.ripple.drop(...b, -.0036, 3.1) }
  }
  if (stage === 'flap') { const q = clamp(drag.from + dy * 3.1, 0, OPEN); spring(env.gear.hold ? env.gear.hold(q, buzz) : q, 700, 38) }
  if (stage === 'choose') { const b = spot(p); env.gear.play1?.(drag.at, b); drag.at = b }
  if (stage === 'front') {
    const b = spot(p)
    if (env.gear.brush?.(drag.at, b)) sweep()
    drag.at = b
    if (drag.far > .3 && said) say('')
  }
  if (stage === 'seal' || stage === 'play') { const b = spot(p); env.gear.drag(drag.at, b, buzz); drag.at = b; if (stage === 'play' && drag.far > .25 && said) say('') }
  if (stage === 'ready' && ph.layer === 'air') { raise(clamp(drag.up + dy * 1.9, 0, 1.25), dx * .06); to(look, { pitch: V.tray().pitch + Math.min(1, ph.up) * .10 }, .25, 'out') }
  if (stage === 'hung') sway.move(reachX(p[0]), reachX(dy))
})
// ok=false：不是正常抬手（被系统打断），东西回原位，不算点按
function release(ok) {
  const d = drag; if (!d) return
  const dy = d.q[1] - d.p[1], fast = ok && d.v > .012, tap = ok && d.far < .06 && dy < .05; drag = null
  if (stage === 'front') return ok && (!env.gear.snow || env.gear.swept) && pickUp()
  if (stage === 'reading') { if (flip.goal !== PI) return; const u = env.turn + flip.v * .16 - PI; flip.goal = ok && d.far < .03 ? d.p[0] < 0 ? 0 : 2 * PI : ok && Math.abs(u) > .95 ? u < 0 ? 0 : 2 * PI : PI; if (d.far < .03 && ok) flip.v += d.p[0] < 0 ? -3 : 3; return }
  if (stage === 'seal') return env.gear.lift()
  if (stage === 'play') { env.gear.lift(); if (ok && d.far < .03) env.gear.nudge(buzz); return }
  if (stage === 'flap') {                                                                       // 火漆点一下裂一截，点几下也能开
    const g = env.gear; if (ok && d.far < .03 && g.hold) return g.nudge(buzz) ? opened() : (lid.v = 3, spring(0, 120, 9))
    return ok && (env.flap > .85 || fast || tap) ? opened() : spring(0, 60, 7)
  }
  if (stage === 'pull') { if (ok && (ph.slide + tug.v * .10 > EH * .58 || tap && d.far < .03)) return pulled(); tug.rest = clamp(ph.slide - .016, .040, EH * .55); return }
  if (stage === 'toss') return ok && d.vel[1] > 1.05 && d.vel[1] > Math.abs(d.vel[0]) * .5 ? fly(...d.vel) : buzz(6)
  if (stage === 'ready' && ph.layer === 'air') return ph.up > .42 && ok || fast || tap ? hangUp() : letDown()
  if (stage === 'hung') return ok && d.far < .035 && now - d.t < .5 ? (sway.tap(d.p[0] < 0 ? -1 : 1), buzz(8)) : sway.free(ok)
}
canvas.addEventListener('pointerup', e => { edit.up(e, true); if (drag?.id === e.pointerId) release(true) })
canvas.addEventListener('pointercancel', e => { edit.up(e, false); if (drag?.id === e.pointerId) release(false) })
document.addEventListener('visibilitychange', () => { if (document.hidden) { edit.stop(); release(false) } }); addEventListener('blur', () => { edit.stop(); release(false) })

// 晃手机：安卓直接能用；iPhone 要先点一下允许
const motion = { f: [0, 0], lean: [0, 0], ask: null }
{
  let sign = window.DeviceMotionEvent?.requestPermission ? 1 : 0                                 // 要问权限的就是 iOS，方向是定的；别的等拿平了再认
  const feel = e => {
    const a = e.accelerationIncludingGravity; if (a?.x == null || a.z == null) return
    if (!sign && Math.abs(a.z) > 5) sign = a.z < 0 ? 1 : -1; if (!sign) return                  // iOS 和安卓的正负号相反，屏幕朝上时重力一定朝里
    const c = [a.x * sign / 9.81, a.y * sign / 9.81]; motion.on = 1; motion.base ||= c.slice(); motion.base = motion.base.map((v, i) => mix(v, c[i], .01)); motion.f = motion.f.map((v, i) => mix(v, c[i] - motion.base[i], .5))   // 只看晃动，不管拿着的角度
  }
  if (navigator.maxTouchPoints && window.DeviceMotionEvent?.requestPermission) motion.ask = async () => {
    const b = shown.side; try { if (await DeviceMotionEvent.requestPermission() === 'granted') addEventListener('devicemotion', feel) } catch {}
    motion.ask = null; if (b && shown.side === b) ui({ ...shown, side: null })                  // 等的时候可能已经走到下一步，别把别的按钮藏了
  }
  else if (window.DeviceMotionEvent) addEventListener('devicemotion', feel)
}

// ---------- 声音跟着手和东西走 ----------
const heard = { drip: 0, ink: 0, pen: null, v: 0, st: '', wound: 0, edge: 0, stuck: 0, reach: 0, parts: null, gear: null, stickers: 0 }
function noises(dt) {
  const h = heard, g = env.on && env.gear || null, ease = 1 - Math.exp(-dt * 22), v = drag ? Math.hypot(...drag.vel) : 0
  h.v = mix(h.v, h.ink / dt, ease); h.ink = 0; if (!edit.pts.size) h.pen = null; if (PAPER[stage]) bed('pen', Math.min(.30, h.v * .5), clamp(.85 + h.v * .15, .85, 1.25))
  if (PAPER[stage] && edit.card) { const n = edit.card.stick.length; if (n > h.stickers && h.card === edit.card) play('pop', .25, 1.3); h.stickers = n; h.card = edit.card }
  if (stage === 'wash') bed('water', Math.min(.9, v * .55 + clamp(Math.hypot(...motion.f) * 1.2 - .06, 0, .7)), clamp(.85 + v * .12, .85, 1.2))
  if (g) {
    if (h.gear !== g) Object.assign(h, { gear: g, st: g.st, wound: g.wound || 0, edge: g.edge || 0, stuck: g.stuck || 0, reach: g.wax?.reach || 0, parts: g.wax?.parts })
    if (g.snow?.tilt) bed('snow', .22, .75)
    if (g.st === 'press' && g.sunk > .5 && (g.touch || g.free)) bed('ooze', .20, 1 - .3 * (g.sunk - .5))
    if (g.st !== h.st) { if (g.st === 'stuck') play('thud', .8); if (g.st === 'lift') { play('pop', .5, .75); play('goo', .25, 1.1) } if (g.st === 'peel') play('pop', .4, .6); h.st = g.st }
    const d = (k, s, n, top) => { const x = Math.abs((g[k] || 0) - h[k]); h[k] = g[k] || 0; if (x > 1e-6) bed(n, Math.min(top, x / dt * s)) }; d('wound', 1.6, 'rope', .45); d('edge', 2.4, 'tear', .7); d('stuck', .5, 'rope', .15)
    if (g.wax) { if (g.wax.reach > h.reach + .004) { h.reach = g.wax.reach; play('crack', .18, 1.5) } if (g.wax.parts && !h.parts) play('crack', .8, .9); h.parts = g.wax.parts }
  }
  tick()
}

// ---------- 每一帧 ----------
let dripAt = 0
function drips(dt) {
  const p = s.photo, wetting = p.on && p.layer === 'air' && p.hung && ph.wet > .25 && (stage !== 'ready' || ph.up > .15)
  if (wetting && now > dripAt) {
    dripAt = now + mix(.55, .06, ph.wet ** 2) * (.6 + Math.random()); const [x, y, z] = spin({ ...p, turn: p.turn + (p.twist || 0) }, [(Math.random() - .5) * S().w * .92, -S().h, 0])
    s.drops.push({ x: p.x + x, y: p.y + y, z: p.z + z, r: .0012 + .0010 * Math.random(), v: 0, a: 1 })
  }
  for (const d of s.drops) {
    d.v -= 9.8 * dt; d.z += d.v * dt
    if (d.z < TRAY.level) { const X = d.x - TRAY.x, Y = d.y - TRAY.y, c = Math.cos(TRAY.yaw), n = Math.sin(TRAY.yaw), x = (X * c + Y * n) / TRAY.a / 2 + .5, y = (Y * c - X * n) / TRAY.b / 2 + .5; if (x > .02 && x < .98 && y > .02 && y < .98) { s.ripple.drop(x, y, .0032, 2); d.dead = 1; if (now - heard.drip > .07) { heard.drip = now; play('drip', .12 + Math.random() * .2, .9 + Math.random() * .7) } } else if (d.z < .002) d.dead = 1 }
  }
  s.drops = s.drops.filter(d => !d.dead).slice(-40)
}
// 手里的东西：手会轻轻动，纸走得快时往后弯
const drift = { env: { v: [0, 0, 0], b: 0, w: 0 }, photo: { v: [0, 0, 0], b: 0, w: 0 } }
function carry(k, o, dt) {
  const q = Object.assign(s[k], o), g = drift[k], P = [q.x, q.y, q.z], quiet = stage === 'write' || stage === 'address' ? .25 : 1, a = o.grip * quiet * (calm ? 0 : 1), t = now + (k === 'env' ? 3 : 0)
  if (g.p && dt) g.v = g.v.map((v, i) => mix(v, clamp((P[i] - g.p[i]) / dt, -1.5, 1.5), 1 - Math.exp(-dt * 14))); g.p = P
  // 纸是有弹性的：停下来以后还会来回甩两下
  const T = clamp((g.v[1] - g.v[2]) * 1.6, -2.4, 2.4); for (let i = 0; i < 3; i++) { g.w += ((T - g.b) * 230 - g.w * 9) * dt / 3; g.b += g.w * dt / 3 }
  if (!o.on || q.layer === 'letter' || q.layer === 'water' || !o.grip) return q
  q.z += a * .0016 * Math.sin(t * 1.27); q.x += a * .0012 * Math.sin(t * .83 + 1); q.roll += a * .007 * Math.sin(t * .71) + clamp(g.v[0] * .10, -.12, .12) * o.grip; q.pitch += a * .010 * Math.sin(t * 1.03 + 2) - clamp(g.v[2] * .12, -.16, .16) * o.grip; q.bend = (q.bend || 0) + g.b * o.grip * (k === 'env' ? .15 : 1)
  return q
}
function pose(dt) {
  const f = motion.f, b = calm ? 0 : stage === 'write' || stage === 'address' ? .35 : 1; motion.lean = motion.lean.map((v, i) => mix(v, clamp(f[i], -.6, .6), 1 - Math.exp(-dt * 3)))
  Object.assign(s.cam, { yaw: look.yaw + b * (.0019 * Math.sin(now * .53) + .0008 * Math.sin(now * 1.31 + 1)) - motion.lean[0] * .05, pitch: look.pitch + b * (.0026 * Math.sin(now * .92) + .0008 * Math.sin(now * 1.71)) + motion.lean[1] * .05, fov: look.fov * (1 - .10 * (stage === 'seal' && env.gear?.near || 0)) })
  if (env.eye) follow(env); if (ph.eye) follow(ph)
  { const inside = ph.on && ph.layer === 'letter'; if (inside) env.paper = ph.slide; else if (env.shut) env.paper = 0; env.fill = mix(env.fill, env.shut || inside && ph.slide < EH ? 1 : 0, 1 - Math.exp(-dt * 10)) }
  carry('env', env, dt); const p = carry('photo', ph, dt); p.phase = now * 7
  if (ph.layer === 'letter') { const [x, y, z] = spin(s.env, [0, ph.slide, 0]); Object.assign(p, { x: s.env.x + x, y: s.env.y + y, z: s.env.z + z, yaw: s.env.yaw, pitch: s.env.pitch, roll: ph.roll + s.env.roll }) }
  if (ph.layer === 'water') { p.yaw = .018 * Math.sin(now * .9); p.x = .0016 * Math.sin(now * .7); p.y = .0016 * Math.sin(now * .53) }
}
function frame(ms) {
  requestAnimationFrame(frame)
  const dt = clamp(ms / 1000 - last, 0, .05); last = ms / 1000; if (!world || !dt) return
  now += dt; s.time = now; resize(); tween()
  if (drop.d?.live) { if (drag || stage !== 'ready') drop.d.live = 0; else raise(drop.d.u) }
  if (moved) { moved = 0; rest?.() }
  if (dirty.note) { dirty.note = 0; paintNote(replay && !replay.end ? replay.t ? (now - replay.t) * 1000 : -1 : undefined) }
  if (dirty.name) { dirty.name = 0; paintName(posted) }
  if (Math.abs(look.yaw + TRAY.yaw) < .9) {                                                    // 看得见水盘时才算水
    const f = motion.f; s.water.force(.012 * Math.sin(now * 1.7) + f[0] * 1.3, .010 * Math.sin(now * 1.2) + f[1] * 1.3); s.tilt = [mix(s.tilt[0], f[0] * .25, .1), mix(s.tilt[1], f[1] * .25, .1)]
    if (stage === 'wash' && drag?.at && (drag.mx || drag.my)) { s.water.poke(...drag.at, drag.mx / dt, drag.my / dt); drag.mx = drag.my = 0 }
    s.water.step(dt); s.ripple.step(dt)
  }
  if (stage === 'wash') {
    s.dev = s.water.P
    if (now > take.at) { take.at = now + take.gap; take.devs.push(s.dev.slice()); if (take.devs.length > 80) { take.devs = take.devs.filter((_, i) => !(i % 2)); take.gap *= 2 } }
    if (drag?.far > .1 && said && !mainB.offsetParent) say('')
    if (s.water.mean() > .985) washed()
  }
  if (drag && dt) { const k = 1 - Math.exp(-dt * 28); drag.vel = drag.vel.map((v, i) => mix(v, (drag.q[i] - drag.last[i]) / dt, k)); drag.last = drag.q }
  if (stage === 'toss') float(dt); if (stage === 'reading') turning(dt); if (stage === 'pull') pulling(dt); flapping(dt); coast(dt)
  const g = env.on && env.gear; if (g) {
    g.step(dt, { env, buzz, lying: env.z < .01, pick: stage === 'choose' })
    if (stage === 'seal') { if (g.closed) sealed(); else if (!g.free && !g.free1 && (g.tip !== shown.tip || !!g.redo !== !!shown.side)) sealing() }
    if (stage === 'play' && g.ready) solved(); if (stage === 'front' && !drag && g.snow && g.swept) pickUp()
  }
  world.work(stage === 'arrive' && !env.on ? 9 : 4)
  noises(dt); dangle(dt)
  pose(dt); drips(dt); edit.tick(dt)
  if (replay?.t && !replay.end && now > replay.t) { const t = (now - replay.t) * 1000; paintNote(t); if (t > ink.note.timing().total) { replay.end = 1; paintNote() } }
  world.draw(s)
}

for (const id of ['camera', 'album']) $('#' + id).onchange = e => { const f = e.target.files[0]; e.target.value = ''; chosen(f) }
out.onclick = async e => { const f = films?.files[e.target.dataset.k]; if (!f) return; e.target.dataset.k === 'still' ? saving(f) : give([f]) }
$('#hold button').onclick = () => { hold.hidden = true; $('#hold div').replaceChildren() }
document.addEventListener('gesturestart', e => e.preventDefault())

// 切到后台太久，手机可能收走显存，回来时重建一遍
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); films?.stop() })
canvas.addEventListener('webglcontextrestored', () => {
  const sh = S(), { jobs } = world; world = new World(world.gl, art); for (const j of jobs) j.ok(); world.setPhoto(letter?.canvas || null, sh); if (letter) { paintNote(replay && !replay.end ? -1 : undefined); if (nameC.width > 300) paintName(letter.date ? { post: letter.date } : undefined) }
  canvas.width = 0; resize(); if (stage === 'hung' && films) develop()
})

const code = () => { const id = location.hash.slice(1); return /^(\w{6}|[A-Za-z0-9]{22})$/.test(id) ? id : '' }
addEventListener('hashchange', () => { const id = code(); if (id && world) knock(id) })

async function checkNewLetters() {
  if (!api.me()) return
  const [histRes, driftRes] = await Promise.allSettled([api.history('received'), api.driftInbox()])
  if (stage !== 'home' || document.querySelector('dialog[open]')) return
  const list = [], seen = new Set()
  const add = (o, isDrift) => {
    if (!o?.key || seen.has(o.key)) return
    seen.add(o.key)
    list.push({ ...o, drift: isDrift })
  }
  if (histRes.status === 'fulfilled') {
    for (const o of (histRes.value?.items || [])) {
      if (o.drift) {
        if (!o.mine && (o.status === 'delivered' || o.is_reply) && !o.opened_at) add(o, true)
      } else if (!o.opened) add(o, false)
    }
  }
  if (driftRes.status === 'fulfilled') {
    for (const o of (driftRes.value || [])) {
      if (!o.mine && (o.status === 'delivered' || o.is_reply) && !o.opened_at) add(o, true)
    }
  }
  if (!list.length) return
  list.sort((a, b) => String(b.created || b.date || '').localeCompare(String(a.created || a.date || '')))
  const body = el('div', 'acts')
  body.append(el('p', 'note', `你有 ${list.length} 封还没拆的新信`))
  for (const o of list.slice(0, 5)) {
    const who = o.drift
      ? `From ${[o.sender_name || '陌生人', o.from_place].filter(Boolean).join(' · ')}${o.is_reply ? '（回信）' : ''}`
      : `From ${o.sender_name || '朋友'}`
    body.append(el('div', 'drift-inbox-card',
      el('span', '', who),
      tap('拆开看看', () => { close(); peruse(o.key, o.drift ? { drift: true } : undefined) }),
    ))
  }
  if (list.length > 5) body.append(el('p', 'signup-hint', `还有 ${list.length - 5} 封未拆，去「我的信」查看`))
  body.append(
    tap('去我的信看看', () => { close(); showLetters(peruse, 'received') }, 'go'),
    tap('先不拆', () => close()),
  )
  const close = paper('收到新信了', body)
}
function waitForSound() {
  const listen = $('#listen'), skip = $('#skip-audio')
  listen.hidden = false
  return new Promise(resolve => {
    function finish() {
      listen.remove(); skip.remove(); resolve()
    }
    skip.onclick = finish
    listen.onclick = async () => {
      listen.disabled = true; skip.hidden = true
      listen.textContent = '正在准备声音…'
      let timer
      const timeout = new Promise(done => { timer = setTimeout(() => done(false), 5000) })
      const ready = await Promise.race([enableAudio('snow'), timeout])
      clearTimeout(timer)
      if (ready) return finish()
      listen.textContent = '声音未能启动，轻点重试'
      listen.disabled = false; skip.hidden = false
    }
  })
}
async function boot() {
  s.theme = SKINS.night.theme
  try { await fetchArt(s.theme) } catch { return say('图片没加载出来，请刷新重试') }
  world = new World(context(canvas, { alpha: false, antialias: true }), art); resize(); requestAnimationFrame(frame)
  const blankPhoto = document.createElement('canvas'); blankPhoto.width = 600; blankPhoto.height = 800
  const ctx = blankPhoto.getContext('2d'); ctx.fillStyle = '#f6f1e8'; ctx.fillRect(0, 0, 600, 800)
  const photo = await new Promise(resolve => blankPhoto.toBlob(resolve, 'image/jpeg', .9))
  await waitForSound()
  let skin = 'night', opening = 'snow', taps = 0, lastTap = 0
  const panel = document.createElement('dialog'); panel.className = 'demo-panel'
  panel.innerHTML = `<form method="dialog"><h2>切换信封</h2><label>信封 <select name="skin"><option value="night">雪夜</option><option value="plum">梅枝</option><option value="ivory">素白</option><option value="flower">压花</option></select></label><label>拆封方式 <select name="opening"><option value="snow">拨雪</option><option value="string">绕绳</option><option value="wax">火漆</option><option value="tear">撕口</option></select></label><div><button value="cancel">取消</button><button value="start">开始体验</button></div></form>`
  document.body.append(panel)
  const start = () => receive({ skin, open: opening, photo, note: null, to: null })
  panel.addEventListener('close', () => { if (panel.returnValue !== 'start') return; skin = panel.querySelector('[name=skin]').value; opening = panel.querySelector('[name=opening]').value; start() })
  document.addEventListener('pointerup', e => { if (panel.open || e.clientX < innerWidth * .65 || e.clientY > innerHeight * .28) { taps = 0; return } const t = performance.now(); taps = t - lastTap < 1500 ? taps + 1 : 1; lastTap = t; if (taps >= 8) { taps = 0; panel.querySelector('[name=skin]').value = skin; panel.querySelector('[name=opening]').value = opening; panel.showModal() } })
  start()
}
boot().catch(e => { console.error(e); say('没能打开：' + e.message) })
