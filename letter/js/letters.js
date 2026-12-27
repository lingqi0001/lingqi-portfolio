// 我的信：寄出的和收到的，一张张小照片。点一张：看看、发给朋友、删掉。
import { thumbnails, clearThumbs } from './thumbs.js?v=1227rank1'
import * as api from './api.js'
import { el, tap, need, paper, why } from './account.js?v=1227o'

// 发给朋友：能分享就分享，不能就复制网址。返回要告诉人的话
export async function share(key) {
  const url = api.link(key)
  // 手机分享面板的「拷贝」可能只取 text，网址和文案一起传。
  if (navigator.share) try { await navigator.share({ text: `寄给你一张照片，要自己洗出来才看得见\n${url}` }); return '' } catch (e) { if (e.name === 'AbortError' || e.name === 'InvalidStateError') return '' }
  return copyLink(key)
}
export async function copyLink(key) {
  const url = api.link(key)
  const status = el('p', 'note', '正在复制网址…')
  status.setAttribute('role', 'status')
  const field = Object.assign(el('textarea'), { value: url, readOnly: true, rows: 3 })
  field.setAttribute('aria-label', '照片网址')
  field.onclick = () => field.select()
  const body = el('div', 'copy-link', status, field, el('p', '', '也可以长按上方网址复制'), tap('关闭', () => close(), 'go'))
  const close = paper('复制网址', body)
  // 保持在点击事件内调用剪贴板，失败时仍保留可选中的完整网址。
  try {
    await navigator.clipboard.writeText(url)
    status.textContent = '网址已复制'
  } catch {
    status.textContent = '未能自动复制'
    field.select()
  }
  return ''
}

const NONE = { sent: '寄出去的信会放在这里', received: '朋友寄来的信，洗好以后会放在这里' }
const grid = el('div', 'grid'), line = el('p', 'line'), roll = el('div', 'roll', grid, line), who = el('span')
const tabs = [['sent', '寄出的'], ['received', '收到的']].map(([k, name]) => Object.assign(tap(name, () => k !== box && flip(k)), { value: k }))
const status = el('div', 'thumb-status'), position = el('div', 'thumb-status')
status.setAttribute('role', 'status')
position.setAttribute('role', 'status')
const thumbs = thumbnails(roll, (text, retry, first) => {
  if (first) {
    // 两列共用一条提示，插到这一行的左图前，不能把右图挤到下一行。
    let start = first.matches(':nth-of-type(even)') ? first.previousElementSibling : first
    if (start === position) start = position.previousElementSibling
    if (position.nextElementSibling !== start) {
      position.remove()
      // 屏幕下方预取的照片先不插提示，避免把它挤出预取范围，反复取消又入队。
      if (start.getBoundingClientRect().top < roll.getBoundingClientRect().bottom) grid.insertBefore(position, start)
    }
    if (position.textContent !== text) position.textContent = text
    text = ''
  } else position.remove()
  if (!retry && status.textContent === (text || '')) return
  status.replaceChildren(...text ? [text] : [], ...retry ? [tap('重试', retry)] : [])
})
const page = el('dialog', '', el('header', '', tap('返回', () => leave()), el('nav', '', ...tabs)), roll, status, el('footer', '', who, tap('退出登录', () => { api.logout(); leave() })))
// 让信箱本身接收初始焦点，避免浏览器默认选中第一个按钮「返回」。
page.autofocus = true
page.id = 'letters'; page.setAttribute('aria-label', '我的信'); line.setAttribute('role', 'status')
let box = 'sent', next = '', busy = false, end = false, turn = 0, visit = null, after = null

let owner = api.me()?.id
api.onAuth(() => {
  const id = api.me()?.id
  if (owner && owner !== id) {
    if (page.open) wipe()
    clearThumbs(owner)
  }
  owner = id
})
// 另一标签页退出或更换账号时，丢弃当前页尚未返回的列表。
addEventListener('storage', () => {
  if (page.open && (!owner || owner !== activeOwner)) { turn++; leave() }
})
let activeOwner

// look(key)：像朋友那样打开这封信；手里还有没寄出的信时不给，免得把它顶掉
export async function showLetters(look = null, initialBox = 'sent') {
  if (page.open || !await need() || page.open) return
  const u = api.me(); visit = look; who.textContent = u.name ? `${u.name} · ${u.email}` : u.email; if (!page.isConnected) document.querySelector('#stage').append(page)
  window.history.pushState({ letters: 1 }, ''); page.showModal(); page.focus({ preventScroll: true }); flip(initialBox)
}
// 用浏览器的返回键也走这里：先退一步历史，退到了再收起来
const leave = then => { after = then; window.history.state?.letters ? window.history.back() : shut() }
function shut() { if (!page.open) return; turn++; page.close(); wipe(); const f = after; after = null; f?.() }
addEventListener('popstate', shut); page.addEventListener('cancel', e => { if (e.target === page) { e.preventDefault(); leave() } })

const wipe = () => { thumbs.reset(); grid.replaceChildren() }
const tell = (text = '', again) => { line.replaceChildren(text, ...again ? [tap('再试一次', again)] : []) }
function flip(k) { activeOwner = owner; box = k; next = ''; end = busy = false; turn++; for (const b of tabs) { b.classList.toggle('now', b.value === k); b.setAttribute('aria-pressed', b.value === k) } wipe(); tell(); roll.scrollTop = 0; more() }
const fill = () => { if (page.open && !end && !busy && roll.scrollTop + roll.clientHeight * 1.8 > roll.scrollHeight) more() }
roll.addEventListener('scroll', fill, { passive: true })
async function more() {
  if (busy || end) return; busy = true; const me = turn, slow = setTimeout(() => { if (me === turn) tell('正在取信') }, 500); let r
  try { r = await api.history(box, next) } catch (e) {
    if (me !== turn) return; busy = false; end = true; const again = () => { end = false; tell(); more() }
    if (e.kind !== 'login') return tell(why(e), again)
    api.logout(); const ok = await need(); if (me !== turn) return; if (!ok) return leave(); const u = api.me(); who.textContent = u.name ? `${u.name} · ${u.email}` : u.email; return flip(box)
  } finally { clearTimeout(slow) }
  if (me !== turn) return
  busy = false; next = r.next; end = !next; grid.append(...r.items.map(print)); tell(grid.firstChild || !end ? '' : NONE[box]); fill()
}
const day = d => { const [y, m, q] = d.slice(0, 10).split('-').map(Number); return `${y === new Date().getFullYear() ? '' : y + '年'}${m}月${q}日` }
function print(o) {
  const img = Object.assign(new Image(), { alt: '', decoding: 'async' }), b = tap('', () => choose(o, b)), when = el('span', '', day(o.date || o.created)); if (box === 'sent') when.append(el('em', '', o.opened ? '拆开了' : '还没拆'))
  b.append(el('i', '', img), when)
  thumbs.add(b, img, o.thumb, owner)
  return b
}
function choose(o, b) {
  const sent = box === 'sent', err = el('p', 'err'), body = el('div', 'acts'), close = paper('这封信', body); err.setAttribute('role', 'alert')
  const put = (...l) => { err.textContent = ''; body.replaceChildren(...l); body.parentNode.focus() }
  const drop = async e => {
    const k = e.currentTarget; if (k.disabled) return; k.disabled = true; err.textContent = ''
    try { await api.remove(o.key) } catch (x) { k.disabled = false; err.textContent = why(x); return }
    close(); b.remove(); thumbs.remove(b); if (!grid.firstChild && end) tell(NONE[box]); fill()
  }
  const list = [err, tap('删除', () => put(el('p', 'note', sent ? '删了就找不回来，朋友也打不开这封信了' : '只从你这里拿掉，寄信的人那里还在'), err, tap(sent ? '删除' : '拿掉', drop, 'go'), tap('留着', close)))]
  if (sent) list.splice(1, 0, tap('发给朋友', async () => { err.textContent = await share(o.key) }), tap('复制网址', async () => { err.textContent = await copyLink(o.key) }))
  if (visit) list.splice(1, 0, tap('看看', () => { const f = visit; close(); leave(() => f(o.key)) }, 'go'))
  put(...list)
}
