// 登录：从底部升起的一张纸。和晨序清单是同一个账户。
import * as api from './api.js'

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
export const el = (tag, cls = '', ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids); return n }
export const tap = (text, onclick, cls = '') => Object.assign(el('button', cls, text), { type: 'button', onclick })
export const why = (e, other = '出错了，再试一次') => e instanceof api.ApiError ? e.message : (console.warn(e), other)

// 一张纸：点外面、按 Esc 或返回键收起；键盘弹出来就停在键盘上面，放不下时先收掉次要的字。返回收起它的函数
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
let asking = null
export function need({ skip = '' } = {}) {
  if (api.me()) return Promise.resolve(true)
  return asking ||= new Promise(ok => {
    let join = false, busy = false
    const form = el('form', 'login'), err = el('p', 'err'), go = Object.assign(el('button', 'go'), { type: 'submit' })
    const field = (name, type, more) => { const i = Object.assign(el('input'), { name, type, spellcheck: false, ...more }); i.setAttribute('autocapitalize', 'off'); return i }
    const email = field('email', 'email', { placeholder: '邮箱', autocomplete: 'username', enterKeyHint: 'next' }), pass = field('password', 'password', { enterKeyHint: 'go' }); email.setAttribute('aria-label', '邮箱')
    const turn = tap('', () => { if (busy) return; join = !join; err.textContent = ''; face() })
    const face = () => { go.disabled = busy; go.textContent = busy ? join ? '正在注册' : '正在登录' : join ? '注册' : '登录'; turn.textContent = join ? '有账户了，去登录' : '还没有账户，注册一个'; pass.autocomplete = join ? 'new-password' : 'current-password'; pass.placeholder = join ? '设一个密码' : '密码'; pass.setAttribute('aria-label', pass.placeholder) }
    const alt = el('div', 'alt', turn); if (skip) alt.append(tap(skip, () => { ok('skip'); close() }))
    err.setAttribute('role', 'alert'); form.noValidate = true; form.append(el('p', 'note', '和晨序清单是同一个账户'), email, pass, err, go, alt); face()
    form.onsubmit = async e => {
      e.preventDefault(); if (busy) return; const m = email.value.trim(), p = pass.value
      if (!m || !p) { err.textContent = m ? '还没填密码' : '还没填邮箱'; return (m ? pass : email).focus() }
      busy = true; err.textContent = ''; face()
      try { await (join ? api.signup : api.login)(m, p) } catch (x) { busy = false; face(); err.textContent = why(x); return }
      ok(true); close()
    }
    const close = paper('登录', form, () => ok(false))
  }).finally(() => { asking = null })
}
