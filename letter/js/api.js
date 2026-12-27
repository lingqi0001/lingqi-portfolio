// 和服务器说话：登录、寄信、取信、历史记录。接口约定见 server/接口.md。本机只存 token、id、email、name，绝不存密码。
import { letters } from './card.js?v=1227s'
const KEY = 'photo-login', WEEK = 7 * 86400e3
// 正式网站直接连服务器；本机试玩用相对路径，由 serve.py 转给模拟服务器
const HOST = /(^|\.)lmo2027\.xyz$/.test(location.hostname) ? 'https://todo.lmo2027.xyz/' : ''
const USERS = HOST + 'api/collections/users/', PHOTO = HOST + 'api/photo/'

export class ApiError extends Error {
  constructor(kind, message, status = 0) { super(message); this.name = 'ApiError'; this.kind = kind; this.status = status }
}
const TEXT = { login: '请先登录', net: '网络不太好，再试一次', gone: '没有这封信', busy: '操作太频繁，过一会儿再试', full: '存满了，删几封旧信再寄', server: '服务器出了点问题，过一会儿再试' }
const err = (kind, message = TEXT[kind], status) => new ApiError(kind, message, status)

// ---- 登录状态 ----
const clean = v => v && typeof v.token === 'string' && v.token && typeof v.id === 'string' ? { token: v.token, id: v.id, email: String(v.email || ''), name: String(v.name || '') } : null
const read = () => { try { return clean(JSON.parse(localStorage.getItem(KEY))) } catch { return null } }
let cur = read()                      // 内存里这份说了算；无痕模式写不进去也照样能用
const heard = new Set()
const tell = () => { for (const f of heard) try { f() } catch (e) { console.warn(e) } }
function keep(v) {
  cur = clean(v)
  try { cur ? localStorage.setItem(KEY, JSON.stringify(cur)) : localStorage.removeItem(KEY) } catch {}
  tell()
}
addEventListener('storage', e => { if (e.key === KEY || e.key === null) { cur = read(); tell() } })      // 别的标签页登录或退出了

export const me = () => cur && { id: cur.id, email: cur.email, name: cur.name }
export const onAuth = f => { heard.add(f) }
export function logout() { keep(null) }
export const link = key => location.origin + location.pathname + '#' + check(key)

function check(key) {
  if (typeof key !== 'string' || !/^[A-Za-z0-9]{1,64}$/.test(key)) throw err('gone')
  return key
}
const expiry = token => { try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 || 0 } catch { return 0 } }

let renewing = null, renewed = 0
function renew() {                    // 快到期了就在后台续；过没过期以服务器说的为准（手机时间可能不准）
  const token = cur?.token, exp = token ? expiry(token) : 0
  if (!exp || exp - Date.now() > WEEK || renewing || Date.now() - renewed < 60e3) return
  renewed = Date.now()
  renewing = request(USERS + 'auth-refresh', { method: 'POST', token })
    .then(r => { if (cur?.token === token) keep(session(r, cur.email)) })
    .catch(() => {})                  // 401 在 request 里已经清掉登录；断网下次再试
    .finally(() => { renewing = null })
}

// ---- 请求 ----
function failure(status, body, token, path) {
  if (status === 401) { if (token && cur?.token === token) keep(null); return err('login', token ? '登录过期了，请重新登录' : TEXT.login, status) }
  if (status === 404) {
    const isItem = /\/(?:letters|drift\/letters)\/[^/]+/.test(path)
    return isItem ? err('gone', undefined, status) : err('server', path.startsWith(PHOTO + 'drift') ? '漂流信服务还没开通，请确认服务器已重启生效' : path.startsWith(PHOTO) ? '寄信的服务还没开通，过些时候再试' : undefined, status)
  }
  if (status === 409) return err('conflict', '已经回过这一封了', status)
  if (status === 413) return err('server', '照片或内容太大，寄不出去', status)
  if (status === 429) return err('busy', path.endsWith('drift/letters') ? '今天已经寄过 1 封漂流信了，明天再来' : undefined, status)
  if (status === 507) return err('full', undefined, status)
  if (status === 502 || status === 503 || status === 504) return err('server', '服务器暂时连不上，过一会儿再试', status)
  if (status === 400) {
    const detail = body?.message && String(body.message).trim()
    console.warn('API 400:', path, body)
    return err('server', detail ? `服务器未接收：${detail}` : '内容不对，服务器没收', status)
  }
  console.warn('API error:', status, path, body)
  return err('server', `服务器出了点问题（${status}），过一会儿再试`, status)
}
const parse = text => { try { return JSON.parse(text) } catch { return null } }

async function request(path, { method = 'GET', token, json, as = 'json' } = {}) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15e3), headers = {}
  if (token) headers.Authorization = token
  if (json) headers['Content-Type'] = 'application/json'
  let r, out
  try {
    r = await fetch(path, { method, headers, body: json && JSON.stringify(json), signal: stop.signal, cache: 'no-store' })
    out = !r.ok ? parse(await r.text()) : r.status === 204 ? null : as === 'bytes' ? await r.arrayBuffer() : parse(await r.text())
  } catch { throw err('net') } finally { clearTimeout(timer) }      // 超时包括读内容的时间
  if (!r.ok) { const e = failure(r.status, out, token, path); e.body = out; throw e }
  if (r.status !== 204 && !out) throw err('server', undefined, r.status)
  return out
}
function authed(path, opt) {          // 一定要登录的请求
  if (!cur) return Promise.reject(err('login'))
  renew()
  return request(path, { ...opt, token: cur.token })
}

// ---- 账户 ----
function session(r, email) {
  if (!r?.token || !r.record?.id) throw err('server')
  return { token: r.token, id: r.record.id, email: r.record.email || email, name: r.record.name || '' }
}
export async function login(email, password) {
  email = String(email || '').trim()
  try { keep(session(await request(USERS + 'auth-with-password', { method: 'POST', json: { identity: email, password } }), email)) }
  catch (e) { throw e.status === 400 ? err('bad', '邮箱或密码不对', 400) : e }
  return me()
}
export async function signup(email, password, name = '') {
  email = String(email || '').trim()
  name = letters(String(name || '').trim()).slice(0, 24).join('')
  const payload = { email, password, passwordConfirm: password, ...(name ? { name } : {}) }
  try { await request(USERS + 'records', { method: 'POST', json: payload }) }
  catch (e) {
    if (e.status !== 400) throw e
    const d = e.body?.data || {}, code = d.email?.code, looks = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    // 新版重复邮箱报 validation_not_unique；旧版“格式不对”和“注册过了”都报 validation_invalid_email，靠格式区分
    if (code === 'validation_not_unique' || (code === 'validation_invalid_email' && (looks || /in use/i.test(d.email.message)))) throw err('exists', '这个邮箱注册过了，直接登录吧', 400)
    if (d.email) throw err('bad', '邮箱格式不对', 400)
    if (d.password || d.passwordConfirm) {
      if (String(password || '').length < 72) throw err('weak', '密码太短，至少 8 位', 400)
      throw err('bad', '密码太长了', 400)
    }
    if (d.name) throw err('bad', '昵称不太合适，换一个试试', 400)
    throw e
  }
  return login(email, password)
}

// ---- 寄信 ----
const LIMIT = 600 * 1024
async function shrink(photo) {        // 重新画一遍：顺带去掉定位等信息，并按 EXIF 摆正竖拍方向
  const blob = new Blob([photo], { type: 'image/jpeg' })
  const url = URL.createObjectURL(blob)
  let bmp = null
  try {
    let src, W, H
    if (typeof createImageBitmap === 'function') {
      try { bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }); src = bmp; W = bmp.width; H = bmp.height } catch {}
    }
    if (!src) {
      const i = new Image()
      await new Promise((ok, no) => { i.onload = ok; i.onerror = no; i.src = url })
      src = i; W = i.naturalWidth; H = i.naturalHeight
    }
    const c = document.createElement('canvas')
    for (let side = Math.min(1400, Math.max(W, H)); ; side *= .85) {
      const k = side / Math.max(W, H)
      c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k))
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height)
      for (const q of [.88, .82, .76, .7, .65, .6]) {
        const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', q))
        if (!b) throw Error('toBlob')
        if (b.size <= LIMIT) return b
      }
      if (side < 64) throw Error('压不下去')
    }
  } catch { throw err('server', '这张照片处理不了') } finally { bmp?.close?.(); URL.revokeObjectURL(url) }
}
const random = n => { const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'; let s = ''; while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n))) if (b < 248 && s.length < n) s += a[b % 62]; return s }

const upload = (form, token, progress, path = PHOTO + 'letters') => new Promise((ok, no) => {
  const x = new XMLHttpRequest(), lost = () => no(err('net'))
  x.open('POST', path); x.timeout = 60e3; x.setRequestHeader('Authorization', token)
  x.upload.onprogress = e => { if (e.lengthComputable) progress(e.loaded / e.total) }
  x.onerror = x.onabort = x.ontimeout = lost
  x.onload = () => {
    const body = parse(x.responseText)
    if (x.status < 200 || x.status > 299) return no(failure(x.status, body, token, path))
    body ? ok(body) : no(err('server'))
  }
  x.send(form)
})

export async function send(L, onProgress) {
  if (!cur) throw err('login')
  renew()
  const token = cur.token
  const data = JSON.stringify({ v: 1, theme: L.theme, skin: L.skin, open: L.open, note: L.note, to: L.to, date: L.date })
  if (new TextEncoder().encode(data).length > 256 * 1024) throw err('server', '字和贴纸太多了，删掉一些再寄')
  const photo = await shrink(L.photo)
  L.client_id ||= random(24)          // 这封信只有这一个号，重发多少次都是同一封
  let done = 0
  const progress = p => { if (p > done) { done = p; try { onProgress?.(p) } catch (e) { console.warn(e) } } }
  for (let n = 0; ; n++) {
    const form = new FormData()
    form.append('client_id', L.client_id); form.append('data', data); form.append('photo', photo, 'photo.jpg')
    try {
      const r = await upload(form, token, p => progress(p * .99))
      const key = check(r.key)
      progress(1)
      return { key }
    } catch (e) {
      if (n >= 2 || !(e.kind === 'net' || [502, 503, 504].includes(e.status))) throw e
      await new Promise(ok => setTimeout(ok, [1000, 3000][n]))
    }
  }
}

// ---- 取信、记录、删除 ----
// 不登录也能用的请求：手机里留着过期的登录时，当没登录再来一次，不能因此看不了信
const open = (path, opt) => request(path, { ...opt, token: cur?.token }).catch(e => { if (e.kind === 'login') return request(path, opt); throw e })
export async function get(key) {
  const path = PHOTO + 'letters/' + check(key)
  renew()
  const [r, photo] = await Promise.all([open(path), request(path + '/photo', { as: 'bytes' })])
  const d = (typeof r.data === 'string' ? parse(r.data) : r.data) || {}
  return { theme: d.theme, skin: d.skin, open: d.open, photo, note: d.note, to: d.to, date: d.date, mine: !!r.mine, sender_name: r.sender_name || '', replies: Array.isArray(r.replies) ? r.replies : [] }
}
export async function replyLetter(key, { data, skin, open: op }) {
  return authed(PHOTO + 'letters/' + check(key) + '/reply', { method: 'POST', json: { data, skin, open: op } })
}
export async function opened(key) {
  try { await open(PHOTO + 'letters/' + check(key) + '/open', { method: 'POST' }) } catch (e) { console.warn('没记上拆开', e.message) }
}
export async function history(box, before = '') {
  const r = await authed(PHOTO + 'history?' + new URLSearchParams({ box, limit: 30, ...(before && { before }) }))
  const items = (r.items || []).filter(o => /^[A-Za-z0-9]{1,64}$/.test(o?.key)).map(o => ({ key: o.key, created: o.created, opened: o.opened, opened_at: o.opened_at || '', theme: o.theme, skin: o.skin, open: o.open, date: o.date, sender_name: o.sender_name || '', has_reply: !!o.has_reply, drift: !!o.drift, is_reply: !!o.is_reply, mine: !!o.mine, from_place: o.from_place || '', status: o.status || '', mutual_continue: !!o.mutual_continue, can_reply: !!o.can_reply, thumb: PHOTO + 'letters/' + o.key + '/thumb' }))
  return { items, next: r.next || '' }
}
export async function remove(key) {
  await authed(PHOTO + 'letters/' + check(key), { method: 'DELETE' })
}

// ---- 陌生人漂流信 ----
export async function sendDrift(L, onProgress) {
  if (!cur) throw err('login')
  renew()
  const token = cur.token
  const data = JSON.stringify({ v: 1, theme: L.theme, skin: L.skin, open: L.open, note: L.note, to: L.to, date: L.date })
  if (new TextEncoder().encode(data).length > 256 * 1024) throw err('server', '字和贴纸太多了，删掉一些再寄')
  const photo = await shrink(L.photo)
  L.client_id ||= random(24)
  let done = 0
  const progress = p => { if (p > done) { done = p; try { onProgress?.(p) } catch (e) { console.warn(e) } } }
  const form = new FormData()
  form.append('client_id', L.client_id)
  form.append('data', data)
  form.append('from_place', letters(String(L.from_place || '').trim()).slice(0, 24).join(''))
  form.append('skin', L.skin)
  form.append('open', L.open)
  form.append('age_confirmed', L.age_confirmed ? 'true' : 'false')
  form.append('photo', photo, 'photo.jpg')
  const r = await upload(form, token, p => progress(p * .99), PHOTO + 'drift/letters')
  progress(1)
  return { key: check(r.key), status: r.status }
}
export async function driftInbox() {
  const r = await authed(PHOTO + 'drift/inbox')
  const list = [], seen = new Set()
  const push = (arr, mineDefault) => {
    if (!Array.isArray(arr)) return
    for (const o of arr) {
      if (!o || !/^[A-Za-z0-9]{1,64}$/.test(o.key) || seen.has(o.key)) continue
      seen.add(o.key)
      list.push(mineDefault !== undefined && o.mine === undefined ? { ...o, mine: mineDefault } : o)
    }
  }
  if (Array.isArray(r)) push(r)
  else if (r) {
    push(r.received, false)
    push(r.sent, true)
    push(r.items)
  }
  if (r && !Array.isArray(r) && (Array.isArray(r.sent) || Array.isArray(r.received))) {
    list.sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')))
  }
  return list
}
export async function getDrift(key) {
  if (!cur) throw err('login')
  const path = PHOTO + 'drift/letters/' + check(key)
  renew()
  const [r, photo] = await Promise.all([
    authed(path),
    request(path + '/photo', { as: 'bytes', token: cur.token }),
  ])
  const d = (typeof r.data === 'string' ? parse(r.data) : r.data) || {}
  return {
    key, drift: true, theme: d.theme, skin: r.skin || d.skin, open: r.open || d.open,
    photo, note: d.note, to: d.to, date: d.date, mine: !!r.mine,
    sender_name: r.sender_name || '', from_place: r.from_place || '',
    status: r.status, can_reply: !!r.can_reply, mutual_continue: !!r.mutual_continue,
    is_reply: !!r.is_reply, has_reply: !!r.has_reply,
    replies: Array.isArray(r.replies) ? r.replies : [],
  }
}
export async function openDrift(key) {
  try { await authed(PHOTO + 'drift/letters/' + check(key) + '/open', { method: 'POST' }) } catch (e) { console.warn('没记上拆开漂流信', e.message) }
}
export async function replyDrift(key, { data, from_place, skin, open: op, want_continue }) {
  return authed(PHOTO + 'drift/letters/' + check(key) + '/reply', { method: 'POST', json: { data, from_place, skin, open: op, want_continue: !!want_continue } })
}
export async function reportDrift(key, reason, stage) {
  return authed(PHOTO + 'drift/letters/' + check(key) + '/report', { method: 'POST', json: { reason, stage } })
}
export async function blockDrift(key) {
  return authed(PHOTO + 'drift/letters/' + check(key) + '/block', { method: 'POST' })
}
export async function removeDrift(key) {
  await authed(PHOTO + 'drift/letters/' + check(key), { method: 'DELETE' })
}
export async function changePassword(oldPassword, newPassword) {
  if (!cur) throw err('login')
  const email = cur.email
  try {
    await authed(USERS + 'records/' + encodeURIComponent(cur.id), {
      method: 'PATCH',
      json: { oldPassword, password: newPassword, passwordConfirm: newPassword },
    })
  } catch (e) {
    if (e.status === 400 && (e.body?.data?.oldPassword || /oldPassword/i.test(JSON.stringify(e.body || '')))) {
      throw err('bad', '当前密码不对', 400)
    }
    throw e
  }
  return login(email, newPassword)
}
export async function deleteAccount(password) {
  if (!cur) throw err('login')
  let r
  try {
    r = await authed(HOST + 'api/todo/account/delete', {
      method: 'POST',
      json: { password },
    })
  } catch (e) {
    if (e.status === 400 && /wrong_password/i.test(JSON.stringify(e.body || ''))) {
      throw err('bad', '密码不对', 400)
    }
    throw e
  }
  logout()
  return r?.delete_after || ''
}

renew()
