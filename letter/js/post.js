// 本机存信（浏览器里，6 位编号）。寄给朋友、从别的手机打开走服务器，在 api.js。
// 一封信：{ theme, photo: JPEG 的 ArrayBuffer, note: 照片背面, to: 信封正面, date }。note 和 to 的样子见 card.js；旧信里它们只是笔画数组
const soon = (p, ms = 2500) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error('数据库没有回应')), ms))])      // iPhone 上偶尔一直不回话，不能让流程干等
const db = () => new Promise((ok, no) => { const r = indexedDB.open('photo-letter', 1); r.onupgradeneeded = () => r.result.createObjectStore('letters'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(Error('数据库被占用')) })
const run = (mode, f) => soon((async () => { const d = await db(); try { return await new Promise((ok, no) => { const t = d.transaction('letters', mode), r = f(t.objectStore('letters')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error) }) } finally { d.close() } })())
export async function save(letter) {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('')
  await run('readwrite', s => s.put(letter, id)); return id
}
export const load = id => run('readonly', s => s.get(id))
// 没寄出去的那一封，只留最近一封。编号和信不会撞：信都是 6 位
export const keepDraft = d => run('readwrite', s => s.put(d, 'draft'))
export const dropDraft = () => run('readwrite', s => s.delete('draft'))
export const findDraft = () => load('draft')
