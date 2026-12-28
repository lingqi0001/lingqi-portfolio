// 声音：都是真录音（Freesound，CC0，出处见项目里的 server/声音来源.md），放在 assets/sound/。
// play 响一下；bed 是一直在响的底子（拨水、拨雪），每帧说一次要多响，不说就慢慢静下来。
const ONCE = ['slide', 'turn', 'grab', 'thud', 'pop', 'goo', 'drip', 'plop', 'splash', 'peg', 'crack']
const LOOP = { ooze: 1.8, water: 3.2, snow: 1.8, rope: 1.56, tear: 1.6, pen: 2.0 }      // 底子一圈多长，秒
const raw = {}, buf = {}, decoding = {}, on = {}, want = {}
let ctx = null, out = null
let sessionType = 'ambient'
export function setAudioSession(type) { sessionType = type }
const fetchAll = () => { for (const n of [...ONCE, ...Object.keys(LOOP)]) raw[n] ||= fetch(`assets/sound/${n}.m4a`).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null) }
'requestIdleCallback' in window ? requestIdleCallback(fetchAll, { timeout: 3000 }) : setTimeout(fetchAll, 1200)
function decodeAll() {
  fetchAll()
  for (const n in raw) {
    if (buf[n] || decoding[n]) continue
    decoding[n] = raw[n].then(b => {
      if (!b) { delete raw[n]; return null }
      return new Promise((ok, no) => { const p = ctx.decodeAudioData(b.slice(0), ok, no); p?.then?.(ok, no) })
    }).then(b => { if (b) buf[n] = b }).catch(() => { delete raw[n] }).finally(() => { delete decoding[n] })
  }
}
// 手机只准在手指碰屏幕时开声音；来电之后也要再开一次
export function prepareAudio() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return
    try { ctx = new C() } catch { return } out = ctx.createGain(); out.gain.value = .8; out.connect(ctx.destination)
  }
  decodeAll()
}
function wake() {
  try { if (navigator.audioSession) navigator.audioSession.type = sessionType } catch {}
  prepareAudio()
  if (!ctx) return
  if (ctx.state !== 'running' && !document.hidden) return ctx.resume().catch(() => {})
}
// 在一次完整的轻点里唤醒声音，不能等到第一笔扫雪松手时才开始。
export async function enableAudio(name) {
  const resumed = wake()
  if (!ctx) return false
  await Promise.all([resumed, decoding[name]])
  return ready() && !!buf[name]
}
for (const t of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(t, wake, { capture: true, passive: true })
document.addEventListener('visibilitychange', () => { if (!ctx) return; document.hidden ? ctx.suspend().catch(() => {}) : ctx.resume().catch(() => {}) })
const ready = () => ctx?.state === 'running'
export function play(n, gain = 1, rate = 1, delay = 0) {
  if (!ready() || !buf[n] || gain < .01) return
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf[n]; s.playbackRate.value = rate * (.96 + Math.random() * .08); g.gain.value = gain * (.88 + Math.random() * .12)      // 每次都差一点点，不像同一条录音
  s.connect(g).connect(out); s.start(ctx.currentTime + delay)
}
export const bed = (n, level, rate = 1) => { if (level > (want[n]?.[0] || 0)) want[n] = [Math.min(1, level), rate] }
function startLoop(n) {
  const s = ctx.createBufferSource(), g = ctx.createGain()
  s.buffer = buf[n]; s.loop = true; s.loopStart = .15; s.loopEnd = .15 + LOOP[n]
  g.gain.value = 0; s.connect(g).connect(out)
  s.start(ctx.currentTime, .15 + Math.random() * LOOP[n] * .9)
  return on[n] = { s, g }
}
// 推动雪时立刻起音。用音频时钟保持短划的声音，避免下一帧或松手把它清掉。
let snowUntil = 0
export function sweep() {
  if (!ready() || !buf.snow) return
  snowUntil = ctx.currentTime + .085
  const o = on.snow || startLoop('snow')
  o.g.gain.setTargetAtTime(.85, ctx.currentTime, .006)
  o.quiet = 0
}
export function tick() {
  if (ready()) for (const n in LOOP) {
    if (n === 'snow' && ctx.currentTime < snowUntil) continue
    const [level, rate] = want[n] || [0, 0]; let o = on[n]
    if (level > .01 && !o && buf[n]) o = startLoop(n)
    if (!o) continue
    o.g.gain.setTargetAtTime(level, ctx.currentTime, level > .01 ? .035 : .09); if (level > .01) { o.s.playbackRate.setTargetAtTime(rate, ctx.currentTime, .08); o.quiet = 0 }
    else { o.quiet ||= ctx.currentTime; if (ctx.currentTime - o.quiet > 1) { o.s.stop(); o.g.disconnect(); delete on[n] } }
  }
  for (const n in want) delete want[n]
}
