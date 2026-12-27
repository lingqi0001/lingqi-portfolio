// 登录：从底部升起的一张纸。和晨序清单是同一个账户。
import * as api from './api.js?v=1227za'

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

let asking = null
export function need({ skip = '', note: tipText = '' } = {}) {
  if (api.me()) return Promise.resolve(true)
  return asking ||= new Promise(ok => {
    let busy = false, mode = 'login', dlg = null
    const form = el('form', 'login'), err = el('p', 'err'), go = Object.assign(el('button', 'go'), { type: 'submit' })
    const tabs = el('div', 'auth-tabs')
    const switchMode = next => {
      if (busy || mode === next) return
      mode = next; err.textContent = ''; face()
    }
    const tabLogin = tap('登录', () => switchMode('login'))
    const tabSignup = tap('注册', () => switchMode('signup'))
    tabs.setAttribute('role', 'tablist'); tabLogin.setAttribute('role', 'tab'); tabSignup.setAttribute('role', 'tab')
    tabs.onkeydown = e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      e.preventDefault()
      const next = mode === 'login' ? 'signup' : 'login'
      switchMode(next); (next === 'login' ? tabLogin : tabSignup).focus()
    }
    tabs.append(tabLogin, tabSignup)
    const field = (name, type, more) => { const i = Object.assign(el('input'), { name, type, spellcheck: false, ...more }); i.setAttribute('autocapitalize', 'off'); return i }
    const nick = field('name', 'text', { placeholder: '你的昵称', autocomplete: 'nickname', enterKeyHint: 'next', maxLength: 24 }); nick.setAttribute('aria-label', '你的昵称')
    const email = field('email', 'email', { placeholder: '邮箱', autocomplete: 'username', enterKeyHint: 'next' }); email.setAttribute('aria-label', '邮箱')
    const pass = field('password', 'password', { enterKeyHint: 'go', placeholder: '密码', autocomplete: 'current-password' }); pass.setAttribute('aria-label', '密码')
    const hint = Object.assign(el('p', 'signup-hint', '昵称用于传信，对方会看到你的昵称'), { id: 'signup-nick-hint' })
    nick.setAttribute('aria-describedby', hint.id)
    const note = tipText
      ? el('p', 'note', ...[].concat(tipText))
      : skip
        ? el('p', 'note', '登录有助于防止恶意群发', el('br'), '登录后即可把照片寄给朋友')
        : el('p', 'note', '登录后查看我的信')
    const guest = tap(skip, () => { if (!busy) { ok('skip'); close() } })
    const clearInvalid = () => { for (const f of [nick, email, pass]) f.removeAttribute('aria-invalid') }
    for (const f of [nick, email, pass]) f.addEventListener('input', () => f.removeAttribute('aria-invalid'))
    const face = () => {
      const up = mode === 'signup'
      nick.hidden = !up; hint.hidden = !up
      pass.placeholder = up ? '密码（至少 8 位）' : '密码'
      pass.autocomplete = up ? 'new-password' : 'current-password'
      tabLogin.classList.toggle('now', !up); tabLogin.setAttribute('aria-selected', String(!up)); tabLogin.tabIndex = up ? -1 : 0
      tabSignup.classList.toggle('now', up); tabSignup.setAttribute('aria-selected', String(up)); tabSignup.tabIndex = up ? 0 : -1
      go.disabled = guest.disabled = tabLogin.disabled = tabSignup.disabled = nick.readOnly = email.readOnly = pass.readOnly = busy
      go.textContent = busy ? '请稍候' : up ? '注册并继续' : '登录'
      dlg?.setAttribute('aria-label', up ? '注册' : '登录')
      if (up) clearInvalid()
    }
    err.setAttribute('role', 'alert'); err.id = 'auth-err'; form.noValidate = true
    form.append(tabs, note, nick, hint, email, pass, err, go)
    if (skip) form.append(el('div', 'alt', guest))
    face()
    form.onsubmit = async e => {
      e.preventDefault(); if (busy) return
      clearInvalid(); err.textContent = ''
      const n = nick.value.trim(), m = email.value.trim(), p = pass.value, up = mode === 'signup'
      if (up && !n) { err.textContent = '还没填你的昵称'; nick.setAttribute('aria-invalid', 'true'); return nick.focus() }
      if (!m || !p) {
        const bad = m ? pass : email
        err.textContent = m ? '还没填密码' : '还没填邮箱'; bad.setAttribute('aria-invalid', 'true'); return bad.focus()
      }
      busy = true; face()
      try {
        if (up) await api.signup(m, p, n)
        else await api.login(m, p)
      } catch (x) {
        busy = false; face()
        if (!up && x.kind === 'bad' && x.status === 400) err.textContent = '邮箱或密码不对；新账号请切到「注册」'
        else err.textContent = why(x)
        return
      }
      ok(true); close()
    }
    const close = paper('登录', form, () => ok(false))
    dlg = form.closest('dialog')
  }).finally(() => { asking = null })
}
