// 贴纸。选的时候只下载每组一张的小图拼图，点了哪张才下载那张的原图。
import { image } from './gl.js'
import { fetchTwice } from './glyphs.js'
export const SETS = { xmas: '圣诞', spring: '春节', doodle: '彩铅手绘', vintage: '复古水彩', labels: '手账标签', folk: '复古民艺', line: '简笔线稿' }
export const order = theme => { const m = ['doodle', 'vintage', 'labels', 'folk', 'line']; return theme === 'spring' ? ['spring', ...m, 'xmas'] : theme === 'xmas' ? ['xmas', ...m, 'spring'] : [...m, 'xmas', 'spring'] }
export const CELL = 128, COLS = 8                              // 拼图每格多大、一行几格，和 list.json 的顺序一致
const url = n => `assets/stickers/${n}.webp`, got = {}, going = {}, tell = new Set()
export const onStickers = f => tell.add(f)
const twice = async u => { for (let i = 1; ; i++) try { return await image(u) } catch (e) { if (i > 2) throw e; await new Promise(r => setTimeout(r, 400 * i)) } }
// 深浅和实不实：字写到贴纸上时，要不要换一种墨色
function weigh(i) {
  const c = document.createElement('canvas'); c.width = c.height = 12; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0, 12, 12)
  const d = x.getImageData(0, 0, 12, 12).data; let l = 0, a = 0; for (let k = 0; k < d.length; k += 4) { a += d[k + 3]; l += d[k + 3] * (.3 * d[k] + .59 * d[k + 1] + .11 * d[k + 2]) }
  return { light: l / Math.max(1, a) / 255, cover: a / 144 / 255 }
}
export const loadSticker = n => got[n] ? Promise.resolve(got[n]) : going[n] ||= twice(url(n)).then(i => { got[n] = Object.assign(i, weigh(i)); for (const t of tell) t(); return i })
  .catch(() => { setTimeout(() => { delete going[n]; if (navigator.onLine !== false) loadSticker(n) }, 6000) })
export const picture = n => got[n] || (loadSticker(n), null)
let list
export const catalog = () => list ||= fetchTwice('assets/stickers/list.json', 'json').catch(e => { list = null; throw e })
export const sheetUrl = set => url('_' + set)
const sheets = {}
export const sprites = set => sheets[set] ||= twice(sheetUrl(set)).catch(e => { delete sheets[set]; throw e })
