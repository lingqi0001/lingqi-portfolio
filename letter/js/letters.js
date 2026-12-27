// 我的信：寄出的和收到的，一张张小照片。点一张：看看、发给朋友、删掉。
import { thumbnails, clearThumbs } from './thumbs.js?v=1227rank1'
import * as api from './api.js?v=1227zb'
import { el, tap, need, paper, why } from './account.js?v=1227zb'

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

const NONE = { sent: '寄出去的信会放在这里', received: '朋友寄来的信，洗好以后会放在这里', drift: '还没有漂流信，回首页点「寄给陌生人」试试' }
const DRIFT_STATUS = { pending_review: '待审核', queued: '等待匹配', delivered: '已送达', rejected: '未通过审核', stopped: '已停止流转' }
const grid = el('div', 'grid'), line = el('p', 'line'), roll = el('div', 'roll', grid, line), who = el('span')
const tabs = [['sent', '寄出的'], ['received', '收到的'], ['drift', '漂流']].map(([k, name]) => Object.assign(tap(name, () => k !== box && flip(k)), { value: k }))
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
function openPasswordSheet() {
  let busy = false
  const form = el('form', 'login'), err = el('p', 'err'), go = Object.assign(el('button', 'go', '修改密码'), { type: 'submit' })
  err.setAttribute('role', 'alert'); form.noValidate = true
  const pw = (name, ph, ac) => {
    const i = Object.assign(el('input'), { name, type: 'password', placeholder: ph, autocomplete: ac, spellcheck: false })
    i.setAttribute('aria-label', ph); i.setAttribute('autocapitalize', 'off'); return i
  }
  const curPw = pw('oldPassword', '当前密码', 'current-password')
  const newPw = pw('password', '新密码（至少 8 位）', 'new-password')
  const repPw = pw('passwordConfirm', '再输一次新密码', 'new-password')
  const cancel = tap('取消', () => { if (!busy) close() })
  const sync = () => { go.disabled = cancel.disabled = curPw.readOnly = newPw.readOnly = repPw.readOnly = busy; go.textContent = busy ? '请稍候' : '修改密码' }
  form.append(el('p', 'note', '修改密码'), curPw, newPw, repPw, err, go, el('div', 'alt', cancel))
  form.onsubmit = async e => {
    e.preventDefault(); if (busy) return
    const oldP = curPw.value, nextP = newPw.value, repP = repPw.value
    if (!oldP) { err.textContent = '还没填当前密码'; return curPw.focus() }
    if (nextP.length < 8) { err.textContent = '新密码至少 8 位'; return newPw.focus() }
    if (nextP !== repP) { err.textContent = '两次输入的新密码不一样'; return repPw.focus() }
    if (nextP === oldP) { err.textContent = '新密码不能和当前密码相同'; return newPw.focus() }
    busy = true; err.textContent = ''; sync()
    try { await api.changePassword(oldP, nextP) } catch (x) { busy = false; sync(); err.textContent = why(x); return }
    close()
    const doneClose = paper('提示', el('div', 'acts', el('p', 'note', '密码已修改'), tap('好', () => doneClose(), 'go')))
  }
  const close = paper('修改密码', form)
}
function openDeleteAccountSheet() {
  let busy = false
  const form = el('form', 'login'), err = el('p', 'err'), go = Object.assign(el('button', 'go', '确认注销'), { type: 'submit' })
  err.setAttribute('role', 'alert'); form.noValidate = true
  const pw = Object.assign(el('input'), { name: 'password', type: 'password', placeholder: '输入密码确认', autocomplete: 'current-password', spellcheck: false })
  pw.setAttribute('aria-label', '输入密码确认'); pw.setAttribute('autocapitalize', 'off')
  const cancel = tap('取消', () => { if (!busy) close() })
  const sync = () => { go.disabled = cancel.disabled = pw.readOnly = busy; go.textContent = busy ? '请稍候' : '确认注销' }
  form.append(
    el('p', 'note', '注销账号'),
    el('p', 'signup-hint', '提交后 7 天内彻底删除账号及所有信件，期间所有设备都会退出登录'),
    pw, err, go, el('div', 'alt', cancel),
  )
  form.onsubmit = async e => {
    e.preventDefault(); if (busy) return
    if (!pw.value) { err.textContent = '还没填密码'; return pw.focus() }
    busy = true; err.textContent = ''; sync()
    let after = ''
    try { after = await api.deleteAccount(pw.value) } catch (x) { busy = false; sync(); err.textContent = why(x); return }
    close()
    const msg = after ? `已申请注销，将于 ${String(after).slice(0, 10)} 后彻底删除` : '已申请注销，账号已退出登录'
    leave(() => {
      const doneClose = paper('已申请注销', el('div', 'acts', el('p', 'note', msg), tap('好', () => doneClose(), 'go')))
    })
  }
  const close = paper('注销账号', form)
}
const page = el('dialog', '',
  el('header', '', tap('返回', () => leave()), el('nav', '', ...tabs)),
  roll, status,
  el('footer', '',
    who,
    el('div', 'foot-acts',
      tap('修改密码', openPasswordSheet),
      tap('注销账号', openDeleteAccountSheet, 'danger'),
      tap('退出登录', () => { api.logout(); leave() }),
    ),
  ),
)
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
  try {
    if (box === 'drift') {
      const items = await api.driftInbox()
      r = { items: items.map(o => ({ ...o, drift: true })), next: '' }
    } else {
      r = await api.history(box, next)
      if (box === 'received' && !next) {
        try {
          const driftItems = (await api.driftInbox()).filter(o => !o.mine && (o.status === 'delivered' || o.is_reply)).map(o => ({ ...o, drift: true }))
          if (driftItems.length) {
            const seen = new Set(r.items.map(x => x.key))
            r = { ...r, items: [...driftItems.filter(x => !seen.has(x.key)), ...r.items].sort((a, b) => String(b.created || b.date || '').localeCompare(String(a.created || a.date || ''))) }
          }
        } catch {}
      }
    }
  } catch (e) {
    if (me !== turn) return; busy = false; end = true; const again = () => { end = false; tell(); more() }
    if (e.kind !== 'login') return tell(why(e), again)
    api.logout(); const ok = await need(); if (me !== turn) return; if (!ok) return leave(); const u = api.me(); who.textContent = u.name ? `${u.name} · ${u.email}` : u.email; return flip(box)
  } finally { clearTimeout(slow) }
  if (me !== turn) return
  busy = false; next = r.next; end = !next; grid.append(...r.items.map(print)); tell(grid.firstChild || !end ? '' : NONE[box]); fill()
}
const day = d => { const [y, m, q] = String(d || '').slice(0, 10).split('-').map(Number); return y ? `${y === new Date().getFullYear() ? '' : y + '年'}${m}月${q}日` : '' }
function print(o) {
  const img = Object.assign(new Image(), { alt: '', decoding: 'async' }), b = tap('', () => choose(o, b))
  if (o.drift) {
    const mineDrift = !!o.mine
    const pendingSt = ['pending_review', 'queued', 'rejected', 'stopped'].includes(o.status) ? DRIFT_STATUS[o.status] : ''
    const label = !mineDrift && o.sender_name ? `From ${o.sender_name}` : (o.from_place || day(o.created) || (o.is_reply ? '陌生人回信' : '漂流信'))
    const baseSt = pendingSt || (o.mutual_continue ? '可继续慢寄' : (o.is_reply ? (mineDrift ? '已回信' : '陌生人回信') : (o.has_reply ? '已回信' : (mineDrift && o.status === 'delivered' ? '已寄出' : (DRIFT_STATUS[o.status] || '')))))
    const st = (!mineDrift && o.sender_name && o.from_place) ? [o.from_place, baseSt].filter(Boolean).join(' · ') : baseSt
    const tag = pendingSt || (mineDrift ? baseSt : (!o.opened_at ? (o.is_reply ? '新回信' : '待拆开') : (o.is_reply ? '陌生人回信' : '')))
    const when = el('span', '', label, ...(st ? [el('em', '', st)] : []))
    b.className = 'on blank'
    if (!mineDrift && (o.status === 'delivered' || o.is_reply) && (!o.opened_at || o.has_reply)) b.classList.add('has-reply')
    const slot = el('i', '', img)
    if (tag) slot.dataset.label = tag
    b.append(slot, when)
    return b
  }
  const when = el('span', '', day(o.date || o.created))
  if (box === 'sent') when.append(el('em', '', o.has_reply ? '已回信' : o.opened ? '拆开了' : '还没拆'))
  else if (o.sender_name) when.append(el('em', '', `From ${o.sender_name}`))
  if (o.has_reply) b.classList.add('has-reply')
  b.append(el('i', '', img), when)
  thumbs.add(b, img, o.thumb, owner)
  return b
}
function choose(o, b) {
  const sent = box === 'sent', isDrift = !!o.drift, err = el('p', 'err'), body = el('div', 'acts'), close = paper(isDrift ? (o.is_reply ? '陌生人回信' : '漂流信') : '这封信', body); err.setAttribute('role', 'alert')
  const put = (...l) => { err.textContent = ''; body.replaceChildren(...l); body.parentNode.focus() }
  if (isDrift) {
    const mineDrift = !!o.mine
    const statusLabel = o.mutual_continue ? '可继续慢寄' : (mineDrift && o.status === 'delivered' ? '已寄出' : (DRIFT_STATUS[o.status] || ''))
    const statusNote = o.status === 'pending_review' ? '正在等待审核，通过后就会飘给一位陌生人'
      : o.status === 'queued' ? '已通过审核，正在等待另一封信配对'
      : o.status === 'rejected' ? '未通过审核，不会寄出'
      : o.status === 'stopped' ? '这封信已停止流转'
      : ''
    const dropDrift = async e => {
      const k = e.currentTarget; if (k.disabled) return; k.disabled = true; err.textContent = ''
      try { await api.removeDrift(o.key) } catch (x) { k.disabled = false; err.textContent = why(x); return }
      close(); b.remove(); if (!grid.firstChild && end) tell(NONE[box]); fill()
    }
    const list = [
      el('p', 'note', [mineDrift ? '我寄出的' : o.sender_name, o.from_place, statusLabel].filter(Boolean).join(' · ') || '漂流信'),
      ...(statusNote ? [el('p', 'signup-hint', statusNote)] : []),
      err,
    ]
    if (visit && o.status === 'delivered') list.push(tap(mineDrift ? '看看' : '拆开 / 看看', () => { const f = visit; close(); leave(() => f(o.key, { drift: true })) }, 'go'))
    if (!mineDrift && !['stopped', 'pending_review', 'queued', 'rejected'].includes(o.status)) list.push(tap('举报这封信', async () => {
      try { await api.reportDrift(o.key, 'inappropriate', o.opened_at ? 'after_open' : 'before_open'); close(); b.remove(); if (!grid.firstChild && end) tell(NONE[box]) }
      catch (x) { err.textContent = why(x) }
    }, 'danger'))
    list.push(tap('删除', () => put(el('p', 'note', mineDrift ? '删除这封漂流信？删除后今日寄信次数不会重置' : '删除这封漂流信？'), err, tap('删除', dropDrift, 'go'), tap('留着', close))))
    put(...list)
    return
  }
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
