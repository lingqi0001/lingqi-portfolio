// 手写体。整套字体有好几兆，所以切成小块，只下载用到的：0.bin 是标点和拉丁字，之后每 8 个汉字一块，按国标码顺序。
// 每个字：码点、字宽、命令数，再是命令和差分坐标（变长整数，1 em = 256）。
export const HANDS = { pen: '钢笔', brush: '毛笔' }
const BASE = new Set([...Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)), ...'，。、！？：；“”‘’（）《》…—～·「」【】￥°×'])
const SAME = { '•': '·', '―': '—', '─': '—', '〜': '～', '﹏': '～', '¥': '￥', '⋯': '…', '『': '「', '』': '」', '　': ' ' }      // 两种笔都没有、但长得一样的
const where = new Map()                                       // 汉字 → 第几块。国标码表浏览器自己就有，不用另外下载
{
  const b = []; for (let h = 0xB0; h < 0xF8; h++) for (let l = 0xA1; l < 0xFF; l++) b.push(h, l)
  let n = 0; for (const c of new TextDecoder('gb18030').decode(new Uint8Array(b))) if (c >= '一' && c < '\uA000') where.set(c, 1 + (n++ >> 3))
}
const plain = c => { c = SAME[c] || c; const u = c.codePointAt(0); return u > 0xFF00 && u < 0xFF5F && !BASE.has(c) ? String.fromCharCode(u - 0xFEE0) : c }
const block = c => c === '·' || BASE.has(c) ? 0 : where.get(c) ?? -1
const both = f => f === 'pen' ? ['pen', 'brush'] : ['brush', 'pen']

const got = {}, going = {}, tell = new Set()
export let version = 0                                        // 有新字到了就加一，排版据此重算
export const onGlyphs = f => tell.add(f)
const nap = ms => new Promise(r => setTimeout(r, ms))
export async function fetchTwice(url, how) { for (let i = 1; ; i++) try { const r = await fetch(url); if (!r.ok) throw Error(r.status); return await r[how]() } catch (e) { if (i > 2) throw e; await nap(400 * i) } }
function load(f, k) {
  const id = f + k; if (got[id]) return got[id]
  return going[id] ||= fetchTwice(`assets/hand/${f}/${k}.bin`, 'arrayBuffer').then(b => { got[id] = parse(new Uint8Array(b), f); version++; for (const t of tell) t() })
    .catch(() => { setTimeout(() => { delete going[id]; if (navigator.onLine !== false) load(f, k) }, 6000) })                               // 没下到就先用系统字，过一会儿再试，到了补上
}
addEventListener('online', () => { for (const id in going) if (!got[id]) { delete going[id]; load(...id.match(/\D+|\d+/g)) } })

// 量一量字身，把间距调得像人写的：窄的字少占一点，标点收窄、靠左下
const END = '，。、！？：；）」》】”’', START = '（「《【“‘'
function parse(b, f) {
  const G = new Map(); let i = 0
  const u = () => { let v = 0, s = 0, c; do { c = b[i++]; v |= (c & 127) << s; s += 7 } while (c > 127); return v }, z = () => { const v = u(); return v >>> 1 ^ -(v & 1) }
  while (i < b.length) {
    const c = String.fromCodePoint(u()); let a = u(), x = 0, y = 0, x0 = 1e4, x1 = -1e4, y0 = 1e4, y1 = -1e4; const n = u(), p = new Path2D()
    const q = m => { const r = []; for (; m--;) { x += z(); y += z(); r.push(x, -y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) } return r }
    for (let k = 0; k < n; k++) { const t = u(); t === 0 ? (k && p.closePath(), p.moveTo(...q(1))) : t === 1 ? p.lineTo(...q(1)) : t === 2 ? p.quadraticCurveTo(...q(2)) : p.bezierCurveTo(...q(3)) }
    p.closePath(); const w = x1 - x0; let dx = 0, dy = 0
    if (where.has(c)) { a = .5 * (f === 'pen' ? 226 : 214) + .5 * (w + 24); dx = (a - w) / 2 - x0 }
    else if (END.includes(c)) { a = w + ('，。、'.includes(c) ? 78 : 60); dx = 16 - x0; if ('，。、'.includes(c) && y0 > 30) dy = -y0 - (c === '。' ? 6 : 20) }
    else if (START.includes(c)) { a = w + 60; dx = a - 14 - x1 }
    G.set(c, { p, a: a / 256, dx: dx / 256, dy: -dy / 256 })
    if (c === '.') G.set('·', { p, a: .42, dx: .11, dy: -.30 })                                 // 人名里的间隔点：把句点抬高
  }
  return G
}
// 一个字的字形。null：两种笔都没有，用系统字；undefined：还没下载到
export function glyph(c, f) {
  c = plain(c); const k = block(c); if (k < 0) return null
  for (const g of both(f)) { const b = got[g + k]; if (!b) { load(g, k); return } if (b.has(c)) return b.get(c) }
  return null
}
// 把一段话要用的字都下载好；下不到也会有结果，不会一直等
export const need = (text, f) => Promise.all([...new Set(Array.from(text, plain))].map(async c => { const k = block(c); if (k >= 0) for (const g of both(f)) { await load(g, k); if (!got[g + k] || got[g + k].has(c)) return } }))
