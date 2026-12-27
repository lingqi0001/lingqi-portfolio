// 登录：从底部升起的一张纸。和晨序清单是同一个账户。
import * as api from './api.js'

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
export const el = (tag, cls = '', ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids); return n }
export const tap = (text, onclick, cls = '') => Object.assign(el('button', cls, text), { type: 'button', onclick })
export const why = (e, other = '出错了，再试一次') => e instanceof api.ApiError ? e.message : (console.warn(e), other)

// 一张纸：点外面、按 Esc 或返回键收起；键盘弹出来就停在键盘上面，放不下时优先收起说明，保留操作入口。返回收起它的函数
export function paper(name, body, done) {
  const d = el('dialog', 'paper', body), v = window.visualViewport; d.tabIndex = -1; d.setAttribute('aria-label', name)
  const fit = () => {
    if (!v) return; const k = Math.max(0, document.body.getBoundingClientRect().bottom - v.offsetTop - v.height), kb = k > 90
    d.style.setProperty('--kb', kb ? k + 'px' : '0px'); d.style.setProperty('--room', kb ? v.height + 'px' : '100%'); d.classList.toggle('kb', kb); d.classList.remove('tight')
    if (kb) { d.classList.toggle('tight', d.scrollHeight > d.clientHeight); d.querySelector('.go')?.scrollIntoView({ block: 'nearest' }) }
  }
  const close = () => { if (!d.open || d.classList.contains('off')) return; d.classList.add('off'); setTimeout(() => d.close(), calm ? 0 : 200) }
  d.onclick = e => { if (e.target === d) d.classList.contains('kb') ? document.activeElement?.blur() : close() }      // 键盘开着时点外面，先只收键盘
  d.onclose = () => { for (const t of ['resize', 'scroll']) v?.removeEventListener(t, fit); removeEventListener('popstate', close); d.remove(); scrollTo(0, 0); done?.() }
  for (const t of ['resize', 'scroll']) v?.addEventListener(t, fit)
  addEventListener('popstate', close); document.querySelector('#stage').append(d); d.showModal(); d.focus(); fit(); return close
}

// 要登录才能做的事先问一声：登录了返回 true，关掉返回 false。给了 skip 就多一行字，选它返回 'skip'
// 登录接口对邮箱不存在和密码错误统一返回 400。已有邮箱由注册接口拒绝。
async function continueWithEmail(email, password) {
  try { return await api.login(email, password) }
  catch (e) {
    if (e.kind !== 'bad' || e.status !== 400) throw e
    try { return await api.signup(email, password) }
    catch (x) { throw x.kind === 'exists' ? e : x }
  }
}

let asking = null
export function need({ skip = '' } = {}) {
  if (api.me()) return Promise.resolve(true)
  return asking ||= new Promise(ok => {
    let busy = false
    const form = el('form', 'login'), err = el('p', 'err'), go = Object.assign(el('button', 'go'), { type: 'submit' })
    const field = (name, type, more) => { const i = Object.assign(el('input'), { name, type, spellcheck: false, ...more }); i.setAttribute('autocapitalize', 'off'); return i }
    const email = field('email', 'email', { placeholder: '邮箱', autocomplete: 'username', enterKeyHint: 'next' }), pass = field('password', 'password', { enterKeyHint: 'go' }); email.setAttribute('aria-label', '邮箱')
    pass.placeholder = '密码'; pass.autocomplete = 'current-password'; pass.setAttribute('aria-label', '密码')
    const note = skip
      ? el('p', 'note', '登录有助于防止恶意群发', el('br'), '登录后即可把照片寄给朋友')
      : el('p', 'note', '登录后查看我的信')
    const hint = el('p', 'signup-hint', '未注册的邮箱将自动注册')
    const guest = tap(skip, () => { if (!busy) { ok('skip'); close() } })
    const face = () => {
      go.disabled = guest.disabled = email.readOnly = pass.readOnly = busy
      go.textContent = busy ? '请稍候' : '继续'
    }
    err.setAttribute('role', 'alert'); form.noValidate = true
    form.append(note, email, pass, err, hint, go)
    if (skip) form.append(el('div', 'alt', guest))
    face()
    form.onsubmit = async e => {
      e.preventDefault(); if (busy) return; const m = email.value.trim(), p = pass.value
      if (!m || !p) { err.textContent = m ? '还没填密码' : '还没填邮箱'; return (m ? pass : email).focus() }
      busy = true; err.textContent = ''; face()
      try { await continueWithEmail(m, p) } catch (x) { busy = false; face(); err.textContent = why(x); return }
      ok(true); close()
    }
    const close = paper('登录', form, () => ok(false))
  }).finally(() => { asking = null })
}
