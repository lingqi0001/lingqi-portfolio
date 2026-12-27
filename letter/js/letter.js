// 信封的样子：四种皮肤的颜色和花样。形状、折痕、纸厚由 Blender 烘焙的 pocket / flap 贴图给，这里画固有色、烫金和压凸。
// 每种都有两版：有封盖的、没封盖的（撕口用，上边一排针孔）。画得久的地方中间 yield，好分到很多帧里做。
import { Press, board, random, P2, circle, star4, pine, plum, leaf, petal, daisy } from './press.js'

export const EW = .2236, EH = .1664, FLAP = .1001            // 信封宽、高、封盖长，米
const W = 1800, H = Math.round(W * EH / EW), F = Math.round(H * FLAP / EH), SEAM = H * .078, T = Math.PI * 2

export const THEMES = { plain: { main: '#b8513a' }, xmas: { main: '#a92f2b' }, spring: { main: '#bf2d28' } }
// paper 纸色，print 印的金色，gold 反光的金色，relief 压凸多深，clear 半透明；ink post 写字和邮戳；rope disk 绳子两股、纸扣；wax 蜡（线性光）和金属感
export const SKINS = {
  night: { name: '雪夜', theme: 'xmas', open: 'snow', paper: '#1c3454', print: '#d2a55a', gold: '#eebf72', relief: 3, ink: '#f4e4bf', post: 'rgba(236,224,196,.58)', rope: ['#2d4f80', '#e0b060'], disk: '#14263f', wax: [.33, .175, .036], metal: .8, art: night, face: nightFace, lining: flakes },
  plum: { name: '梅枝', theme: 'spring', open: 'string', paper: '#b3261c', print: '#d9a648', gold: '#f2c265', relief: 3, ink: '#ffdf9f', post: 'rgba(255,226,170,.60)', rope: ['#c22a20', '#e2ad4e'], disk: '#8a1a14', wax: [.17, .078, .013], metal: .7, art: plums, face: plumFace, trim: goldTrim, lining: waves },
  ivory: { name: '素白', theme: 'plain', open: 'wax', paper: '#ecdcbc', print: '#c9973f', gold: '#f0c67a', relief: 7.5, ink: '#27385c', post: 'rgba(52,60,88,.62)', rope: ['#a98a5c', '#d6bd8e'], disk: '#d3bd92', wax: [.30, .022, .020], metal: 0, art: olive, face: oliveFace, trim: blindTrim, lining: marble },
  flower: { name: '压花', theme: 'plain', open: 'tear', paper: '#f0e7d0', print: '#c8a14e', gold: '#f0c67a', relief: 2, clear: 1, ink: '#3d4a45', post: 'rgba(70,74,66,.58)', rope: ['#bfae8c', '#e6dabd'], disk: '#e2d5b6', wax: [.135, .185, .125], metal: 0, art: pressed, face: pressedFace, lining: null },
}
// 旧信没有 skin / open，按房间猜
export const kindOf = L => { const skin = SKINS[L.skin] ? L.skin : { xmas: 'night', spring: 'plum' }[L.theme] || 'ivory'; return { skin, open: ['snow', 'string', 'wax', 'tear'].includes(L.open) ? L.open : SKINS[skin].open } }

const paint = (px, w, h) => { const b = board(px, h * px / w), c = b.getContext('2d'); c.scale(px / w, px / w); c.lineCap = c.lineJoin = 'round'; return [b, c] }
const round = (c, w, h, r = 21) => { c.save(); c.fillStyle = '#000'; c.globalCompositeOperation = 'destination-in'; c.beginPath(); c.roundRect(0, 0, w, h, r); c.fill(); c.restore() }

// ---------- 雪夜：远山、松林、小屋，天上烫金的星月 ----------
const hill = (y, a, f, q) => { let d = `M0 ${H}L0 ${y}`; for (let x = 0; x <= W; x += 20) d += `L${x} ${(y + Math.sin(x * f + q) * a + Math.sin(x * f * 2.3 + q * 2) * a * .35).toFixed(1)}`; return P2(d + `L${W} ${H}Z`) }
const moon = (x, y, s = 1) => P2(`M${x} ${y}a${62 * s} ${62 * s} 0 1 0 ${60 * s} ${84 * s}a${50 * s} ${50 * s} 0 1 1 ${-60 * s} ${-84 * s}Z`)
function wood(p, r, n, lo, more) {
  for (let i = 0; i < n; i++) { const x = W * (.02 + .96 * i / (n - 1)) + (r() - .5) * 44, y = H * .985 - r() * 34, h = lo + r() * more - lo * .46 * Math.cos((x / W - .5) * 3.1), t = pine(x, y, h, r); if (i % 4 === 1) p.foil(t); else { p.ink(t, i % 3 ? '#12263f' : '#2f5573'); p.raise(t, 46, 6) } }
}
function* night(p, lid) {
  const r = random(12), up = lid ? 0 : 118, h1 = hill(H * .66, 46, .0040, 1), h2 = hill(H * .78, 40, .0052, 3.3)
  p.ink(h1, '#27466b'); p.raise(h1, 26, 10); yield; p.ink(h2, '#1a3150'); p.raise(h2, 30, 10); yield
  wood(p, r, 25, 150, 150); yield
  const x = W * .735, y = H * .845, roof = P2(`M${x - 100} ${y - 70}L${x} ${y - 150}L${x + 100} ${y - 70}Z`)
  p.ink(P2(`M${x - 74} ${y}v-76h148v76Z`), '#10223a'); p.ink(roof, '#d9dfe2'); p.raise(roof, 50, 8); for (const q of [-36, 10]) p.foil(P2(`M${x + q} ${y - 52}h26v32h-26Z`)); p.ink(P2(`M${x + 46} ${y - 160}h22v50h-22Z`), '#10223a')
  p.foil(moon(W * .355, H * .085 + up)); yield
  for (let i = 0; i < 74; i++) { const x = 60 + r() * (W - 120), y = 56 + r() * H * .56, k = r(); if (lid && Math.hypot(x - W / 2, y - F * .84) < 150 || Math.hypot(x - W * .37, y - H * .12 - up) < 120) continue; p.foil(k > .80 ? star4(x, y, 20 + r() * 20) : circle(x, y, 2.4 + k * 3.4)) }
}
function* nightFace(p) {
  const r = random(31), h1 = hill(H * .80, 30, .0044, 2.2), h2 = hill(H * .875, 26, .0056, .6)
  p.ink(h1, '#27466b'); p.raise(h1, 26, 10); yield; p.ink(h2, '#1a3150'); p.raise(h2, 30, 10); yield; wood(p, r, 27, 92, 104); yield
  p.foil(P2(`M46 ${H * .80}V66A20 20 0 0 1 66 46H${W - 66}A20 20 0 0 1 ${W - 46} 66V${H * .80}`), 3.4); p.foil(moon(W * .115, H * .115, .86))
  for (let i = 0; i < 60; i++) { const x = 90 + r() * (W - 180), y = 86 + r() * H * .62, k = r(), q = Math.hypot((x - W * .47) / 620, (y - H * .5) / 300); if (q < 1 || x > W * .66 && y < H * .34 || Math.hypot(x - W * .13, y - H * .15) < 120) continue; p.foil(k > .72 ? star4(x, y, 14 + r() * 18) : circle(x, y, 2.2 + k * 3)) }
}
function* flakes(c, w, h) {
  c.fillStyle = '#ece0c8'; c.fillRect(0, 0, w, h); const r = random(3), g = 128; c.strokeStyle = '#5f7f9c'
  for (let j = 0; j * g * .87 < h + g; j++) for (let i = 0; i * g < w + g; i++) { const s = (i + j) % 2 ? 34 : 20; c.save(); c.translate(i * g + j % 2 * g / 2, j * g * .87); c.rotate(r()); flake(c, s, s > 30 ? 3.2 : 2.6); c.restore() }
}
export function flake(c, s, w) { c.lineWidth = w; for (let q = 0; q < 6; q++) { c.rotate(Math.PI / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -s); c.moveTo(-s * .24, -s * .84); c.lineTo(0, -s * .58); c.lineTo(s * .24, -s * .84); c.stroke() } }

// ---------- 梅枝：压凸的如意云，烫金的枝和花 ----------
function bloom(p, x, y, r, a, full) {
  const f = plum(x, y, r, a), ray = (b, u, v) => P2(`M${x + Math.cos(b) * r * u} ${y + Math.sin(b) * r * u}L${x + Math.cos(b) * r * v} ${y + Math.sin(b) * r * v}`)
  if (full) { p.foil(f); for (let i = 0; i < 5; i++) for (const d of [-.26, 0, .26]) p.ink(ray(a + i * 1.2566 + d, .20, .50), '#a3231b', 3); p.ink(circle(x, y, r * .13), '#a3231b'); return }
  p.ink(f, '#c43a2c'); p.raise(f, 44, 8); p.foil(f, 4.2); for (let i = 0; i < 15; i++) { const b = a + i * .4189, l = .34 + .16 * (i % 3) / 2; p.foil(ray(b, .12, l), 2.6); p.foil(circle(x + Math.cos(b) * r * l, y + Math.sin(b) * r * l, 4.2)) } p.foil(circle(x, y, r * .10))
}
const branch = (p, w0, w1, ...q) => { const n = q.length; for (let i = 0; i < n - 1; i++) { const [a, b, c] = [q[i], q[i + 1], q[Math.max(0, i - 1)]].map(([x, y]) => [x * W, y * H]); p.foil(P2(`M${a}Q${a[0] + (a[0] - c[0]) * .18} ${a[1] + (a[1] - c[1]) * .18} ${b}`), w0 + (w1 - w0) * i / (n - 1)) } }
const blooms = (p, l) => { for (const [x, y, s, a, f] of l) bloom(p, W * x, H * y, s, a, f) }, buds = (p, l) => { for (const [x, y, s] of l) p.foil(circle(W * x, H * y, s)) }
function* clouds(p) {                                        // 整面铺开，不上色，只在光里看得见
  const curl = (x, y, s) => { const q = new Path2D(); for (const [a, b, c] of [[0, 0, 1], [-1.15, .28, .72], [1.15, .28, .72]]) for (let t = 0; t <= 40; t++) { const k = t / 40, g = Math.PI * (.9 + k * 2.6) * (a < 0 ? 1 : -1) + (a < 0 ? 0 : Math.PI), l = s * c * (1 - k * .74); q[t ? 'lineTo' : 'moveTo'](x + a * s + Math.cos(g) * l, y + b * s + Math.sin(g) * l) } return q }
  for (let j = 0; j < 9; j++) { for (let i = 0; i < 9; i++) { const q = curl(i * 236 + j % 2 * 118 - 40, j * 172 + 30, 50); p.line(q, [9, 158], [4, 178]); p.ink(q, 'rgba(120,16,12,.20)', 7) } if (j % 3 === 2) yield }
}
function* plums(p, lid) {
  yield* clouds(p); const r = random(9)
  branch(p, 25, 7, [1.011, .80], [.93, .765], [.865, .775], [.80, .715], [.735, .72], [.665, .665]); branch(p, 13, 4, [.865, .775], [.84, .66], [.865, .56], [.835, .47]); branch(p, 12, 4, [.80, .715], [.75, .80], [.69, .835], [.64, .90]); branch(p, 9, 4, [.93, .765], [.945, .66], [.925, .60])
  branch(p, 20, 5, [-.011, .93], [.07, .885], [.13, .90], [.205, .84], [.27, .85]); branch(p, 9, 3.5, [.13, .90], [.135, .79], [.17, .72]); yield
  blooms(p, [[.862, .755, 92, .3, 0], [.80, .665, 66, 1.1, 1], [.838, .545, 60, .6, 0], [.742, .735, 78, .2, 0], [.672, .668, 48, .9, 1], [.705, .845, 62, 1.4, 1], [.935, .635, 52, .1, 1], [.648, .90, 40, .5, 0]]); yield
  blooms(p, [[.128, .885, 80, .7, 0], [.205, .835, 56, .1, 1], [.165, .722, 44, 1.2, 0], [.055, .845, 48, .4, 1]])
  buds(p, [[.832, .465, 17], [.862, .60, 15], [.63, .655, 14], [.275, .853, 17], [.19, .69, 12], [.915, .585, 14], [.615, .93, 13], [.78, .80, 15], [.89, .85, 16]]); for (let i = 0; i < 16; i++) { const x = W * r(), y = H * (.5 + r() * .5); if (x < W * .35 || x > W * .60) p.foil(circle(x, y, 2.5 + r() * 3)) }
  if (lid) return
  // 没有封盖时上半截空着，左上角再探下来一枝
  yield; branch(p, 16, 4, [-.011, .20], [.06, .235], [.12, .225], [.19, .285], [.255, .28]); branch(p, 8, 3.5, [.12, .225], [.15, .33], [.135, .40]); blooms(p, [[.062, .24, 62, .5, 0], [.178, .28, 54, .9, 1], [.148, .355, 40, .2, 0]]); buds(p, [[.262, .278, 14], [.134, .415, 12], [.225, .262, 11]])
}
function* plumFace(p) {
  yield* clouds(p)
  // 回纹角的细金框
  for (const [q, w] of [[44, 5], [62, 2.2]]) { const n = 96 - q * .4, a = q, b = W - q, d = H - q; p.foil(P2(`M${a + n} ${a}H${b - n}V${a + n}H${b}V${d - n}H${b - n}V${d}H${a + n}V${d - n}H${a}V${a + n}H${a + n}Z`), w) } yield
  branch(p, 18, 5, [-.011, .80], [.07, .775], [.125, .80], [.195, .755], [.262, .775]); branch(p, 9, 3.5, [.125, .80], [.118, .69], [.15, .61]); branch(p, 9, 3.5, [.195, .755], [.232, .86], [.29, .885])
  blooms(p, [[.12, .79, 78, .7, 0], [.20, .75, 54, .1, 1], [.144, .625, 46, 1.2, 0], [.045, .745, 48, .4, 1], [.236, .868, 48, .3, 1]]); buds(p, [[.27, .775, 14], [.156, .585, 12], [.10, .68, 12], [.30, .887, 13]])
}
function goldTrim(p) { for (const [q, w] of [[34, 6], [50, 2.4]]) p.foil(P2(`M${q * 2.3} ${q * .6}L${W / 2 - 30} ${F - q * 1.42}Q${W / 2} ${F - q * 1.42 + 18} ${W / 2 + 30} ${F - q * 1.42}L${W - q * 2.3} ${q * .6}`), w) }
function* waves(c, w, h) {
  c.fillStyle = '#d8ad5e'; c.fillRect(0, 0, w, h); const g = 118; c.lineWidth = 3; c.strokeStyle = '#b3261c'
  for (let j = 0; j * g * .5 < h + g; j++) for (let i = 0; i * g < w + g; i++) for (const R of [54, 40, 26, 12]) { c.beginPath(); c.fillStyle = '#d8ad5e'; c.arc(i * g + j % 2 * g / 2, j * g * .5 + 30, R, Math.PI, 0); c.fill(); c.stroke() }
}

// ---------- 素白：不上色，只压出枝叶；里衬是浮水染 ----------
function sprig(p, x, y, a, n, l, side = 1) {
  let d = `M${x} ${y}`; const L = []; for (let i = 0; i < n; i++) { const s = l * (.74 - i / n * .28), k = l * (1.12 - i / n * .55); x += Math.cos(a) * s; y += Math.sin(a) * s; a += .075 * side; d += `L${x.toFixed(1)} ${y.toFixed(1)}`; L.push([x, y, a + .85, k], [x, y, a - .85, k]) } L.push([x, y, a, l * .7])
  p.line(P2(d), [13, 160], [8, 196], [4, 214]); for (const [X, Y, b, k] of L) { p.raise(leaf(X, Y, b, k), 84, k * .17); p.line(P2(`M${X} ${Y}L${X + Math.cos(b) * k * .82} ${Y + Math.sin(b) * k * .82}`), [3.4, 150]) }
}
function* sprigs(p, y, s = 1) { for (const q of [1, -1]) { const X = x => q > 0 ? W * x : W * (1 - x), A = a => q > 0 ? a : -Math.PI - a; sprig(p, X(.035), H * y, A(-1.12), 8, 104 * s, q); sprig(p, X(.05), H * (y + .025), A(-.60), 9, 112 * s, q); yield; sprig(p, X(.07), H * (y + .045), A(-.10), 9, 96 * s, -q * .35); yield } }
function* olive(p, lid) {
  yield* sprigs(p, .90); if (lid) return
  // 没有封盖：中间压一个小花环
  for (const q of [1, -1]) sprig(p, W / 2 + q * 14, H * .640, q > 0 ? -.10 : -Math.PI + .10, 9, 54, -q * 3.6), yield
}
function* oliveFace(p) {
  for (const [q, s] of [[52, [[13, 96], [6, 70]]], [78, [[5, 160]]]]) p.line(P2(`M${q} ${q}H${W - q}V${H - q}H${q}Z`), ...s); yield
  for (const q of [1, -1]) { const X = x => q > 0 ? W * x : W * (1 - x), A = a => q > 0 ? a : -Math.PI - a; sprig(p, X(.075), H * .865, A(-1.20), 5, 78, q); sprig(p, X(.085), H * .885, A(-.18), 6, 78, -q * .4); yield }
}
function blindTrim(p) { for (const [w, g] of [[11, 84], [5, 60]]) p.line(P2(`M78 21L${W / 2 - 34} ${F - 51}Q${W / 2} ${F - 31} ${W / 2 + 34} ${F - 51}L${W - 78} 21`), [w, g]) }
function* marble(c, w, h) {                                  // 一圈圈墨在水面推开，再被风吹弯
  const n = 900, m = Math.round(n * h / w), b = board(n, m), x = b.getContext('2d'), id = x.createImageData(n, m), r = random(21), G = Float32Array.from({ length: 4096 }, r), P = [[232, 222, 200], [74, 112, 116], [220, 206, 176], [44, 80, 90], [172, 188, 178], [112, 146, 146]], C = [[.2, .3], [.72, .16], [.52, .8], [.95, .7], [.05, .9]], K = [0, 1, 0, 3, 2, 5, 0, 4, 2, 1]
  const at = (X, Y) => { const i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), a = i & 63, d = i + 1 & 63, e = (j & 63) * 64, f = (j + 1 & 63) * 64; return (G[a + e] * (1 - s) + G[d + e] * s) * (1 - t) + (G[a + f] * (1 - s) + G[d + f] * s) * t }
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < n; i++) {
      let u = i / n * 1.34, v = j / n * 1.34, q = 81; for (const [f, k] of [[1.5, .60], [3.3, .30], [7.5, .10], [17, .028]]) { const a = at(u * f + 3, v * f + 7) - .5, z = at(u * f + 31, v * f + 17) - .5; u += a * k; v += z * k } for (const [a, z] of C) q = Math.min(q, (u - a * 1.34) ** 2 + (v - z) ** 2)
      const t = Math.sqrt(q) * 46 + at(u * 5, v * 5) * 3.4, e = Math.floor(t), g = t - e, A = P[K[e % 10]], B = P[K[(e + 1) % 10]], s = Math.min(1, Math.max(0, (g - .82) / .18)), o = (j * n + i) * 4, gold = g > .90 && g < .97 && e % 3 === 0, k = .96 + .08 * at(i * .33, j * .33)
      id.data[o] = gold ? 196 : (A[0] * (1 - s) + B[0] * s) * k; id.data[o + 1] = gold ? 152 : (A[1] * (1 - s) + B[1] * s) * k; id.data[o + 2] = gold ? 78 : (A[2] * (1 - s) + B[2] * s) * k; id.data[o + 3] = 255
    } if (j % 20 === 19) yield
  }
  x.putImageData(id, 0, 0); c.drawImage(b, 0, 0, w, h); b.width = 0
}

// ---------- 压花：半透明的描图纸，夹着压干的花 ----------
const stem = (c, d, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.stroke(P2(d)) }
function cosmos(c, x, y, r, a, col, rnd) { for (let i = 0; i < 8; i++) petal(c, x, y, a + i * T / 8 + (rnd() - .5) * .10, r * (.94 + rnd() * .1), r * .30, col, 'rgba(110,30,60,.24)', 1.5); c.fillStyle = '#b9862c'; c.fill(circle(x, y, r * .13)); for (let i = 0; i < 26; i++) { const q = rnd() * T, l = r * (.07 + rnd() * .09); c.fillStyle = i % 2 ? '#6e4514' : '#e6bb58'; c.fill(circle(x + Math.cos(q) * l, y + Math.sin(q) * l, r * .018)) } }
function pansy(c, x, y, r, a) { for (const [b, l, w, ...col] of [[-2.25, 1, .52, '#3e2a6a', '#6a52a4', '#8a74bd'], [-.9, 1, .52, '#3e2a6a', '#6a52a4', '#8a74bd'], [-2.95, .86, .46, '#2f1d54', '#8f78bd', '#b8a5d6'], [-.18, .86, .46, '#2f1d54', '#8f78bd', '#b8a5d6'], [1.57, .92, .66, '#e8b93e', '#7d5fae', '#a68cce']]) petal(c, x, y, a + b, l * r, w * r, col, 'rgba(40,16,70,.35)', 1.8); c.fillStyle = '#f1cd57'; c.fill(circle(x, y + r * .02, r * .09)) }
function fern(c, x, y, a, l, n, col) { c.save(); c.translate(x, y); c.rotate(a); stem(c, `M0 0Q${l * .5} ${-l * .05} ${l} ${-l * .10}`, l * .009, col); for (let i = 1; i < n; i++) { const t = i / n, k = l * .27 * Math.sin(Math.PI * (.10 + t * .88)) ** .75; for (const s of [-1, 1]) petal(c, l * t, -l * .10 * t * t, s * (1.05 - t * .42), k, l * .021 * (1.15 - t * .5), [col, '#8fa070', '#a9b487'], 'rgba(50,66,36,.35)', .15) } c.restore() }
function lavender(c, x, y, a, l, rnd) {
  c.save(); c.translate(x, y); c.rotate(a); stem(c, `M0 0Q${l * .5} ${l * .04} ${l} 0`, l * .012, '#76805a')
  for (let i = 0; i < 26; i++) { const t = .52 + .48 * i / 26; c.fillStyle = ['#6b5c9c', '#8676b4', '#5a4a88'][i % 3]; c.save(); c.translate(l * t, l * .04 * (1 - t)); c.rotate((i % 2 ? 1 : -1) * (.75 + rnd() * .3)); c.beginPath(); c.ellipse(l * .022, 0, l * .034 * (1.25 - t * .5), l * .014, 0, 0, 7); c.fill(); c.restore() }
  for (const [t, s] of [[.16, 1], [.22, -1], [.32, 1]]) petal(c, l * t, l * .02, s * .55, l * .2, l * .016, ['#7d8a62', '#98a57c'], 'rgba(60,70,40,.3)', .2); c.restore()
}
export const PINK = ['#8f2f55', '#c9648a', '#e6a4b8'], BLUSH = ['#b46a72', '#e3aeb0', '#f3d6d0']
function* meadow(c) {
  const r = random(17); fern(c, W * .06, H, -1.18, 1010, 26, '#5d7350'); fern(c, W * .95, H, -2.06, 960, 25, '#6d7f55'); yield; fern(c, W * .47, H * 1.02, -1.42, 640, 19, '#7b8a60'); fern(c, W * .76, H * 1.02, -1.20, 520, 17, '#66794f'); yield
  lavender(c, W * .29, H, -1.40, 900, r); lavender(c, W * .345, H * 1.01, -1.56, 760, r); lavender(c, W * .70, H, -1.70, 930, r); lavender(c, W * .655, H * 1.01, -1.52, 700, r)
  stem(c, `M${W * .165} ${H}Q${W * .19} ${H * .70} ${W * .195} ${H * .50}M${W * .60} ${H}Q${W * .57} ${H * .75} ${W * .565} ${H * .47}M${W * .85} ${H}Q${W * .86} ${H * .75} ${W * .835} ${H * .50}M${W * .45} ${H}Q${W * .44} ${H * .80} ${W * .425} ${H * .66}`, 8, '#7a8558'); yield
  cosmos(c, W * .195, H * .475, 218, .2, PINK, r); daisy(c, W * .425, H * .655, 158, .3, r); cosmos(c, W * .565, H * .435, 186, .5, BLUSH, r); pansy(c, W * .665, H * .73, 142, .15); yield
  daisy(c, W * .835, H * .475, 166, .1, r); cosmos(c, W * .885, H * .775, 142, .9, PINK, r); pansy(c, W * .285, H * .80, 122, -.2); daisy(c, W * .085, H * .775, 118, .5, r); cosmos(c, W * .53, H * .885, 104, 1.3, BLUSH, r)
}
function* corner(c) {                                        // 正面只在左下角和右边放几朵，中间留给名字
  const r = random(23); fern(c, W * .01, H * .97, -.62, 620, 20, '#5d7350'); fern(c, W * .05, H * 1.01, -1.32, 560, 18, '#7b8a60'); yield; fern(c, W * .99, H * .99, -2.28, 430, 16, '#6d7f55'); lavender(c, W * .13, H * 1.01, -1.10, 620, r); lavender(c, W * .93, H * 1.01, -1.72, 470, r); yield
  cosmos(c, W * .105, H * .775, 150, .2, PINK, r); daisy(c, W * .215, H * .885, 108, .4, r); pansy(c, W * .055, H * .925, 92, -.2); cosmos(c, W * .905, H * .905, 104, .7, BLUSH, r); daisy(c, W * .968, H * .79, 70, .1, r)
}
// 隔着一层雾面纸看：近处实，远一点就化开
function vellum(p, f) { const { a } = p, s = board(p.al.width >> 3, p.al.width * H / W >> 3), c = s.getContext('2d'); c.imageSmoothingQuality = a.imageSmoothingQuality = 'high'; c.drawImage(f, 0, 0, s.width, s.height); a.globalAlpha = .55; a.drawImage(s, 5, 7, W, H); a.globalAlpha = .74; a.drawImage(f, 0, 0, W, H); a.globalAlpha = .13; a.fillStyle = '#e9e3d2'; a.fillRect(0, 0, W, H); a.globalAlpha = 1 }
function* pressed(p, lid, keep) { const [f, c] = paint(p.al.width, W, H); yield* meadow(c); yield; vellum(p, f); keep.flowers = f; if (!lid) p.ink(P2(`M22 ${H - 22}H${W - 22}`), 'rgba(120,104,78,.22)', 2) }
function* pressedFace(p) { const [f, c] = paint(p.al.width, W, H); yield* corner(c); vellum(p, f); f.width = 0; p.ink(P2(`M40 40H${W - 40}V${H - 40}H40Z`), 'rgba(120,104,78,.26)', 2) }

// ---------- 邮票：四种各一枚，纸边有齿孔，稍微高出一点 ----------
function teeth(w, h, n = 11) {
  const p = new Path2D(), m = Math.round(n * h / w), r = w / n * .30, P = Math.PI; p.moveTo(0, 0)
  for (let i = 0; i < n; i++) { const X = (i + .5) * w / n; p.lineTo(X - r, 0); p.arc(X, 0, r, P, 0, true) } p.lineTo(w, 0); for (let i = 0; i < m; i++) { const Y = (i + .5) * h / m; p.lineTo(w, Y - r); p.arc(w, Y, r, -P / 2, P / 2, true) } p.lineTo(w, h)
  for (let i = n - 1; i >= 0; i--) { const X = (i + .5) * w / n; p.lineTo(X + r, h); p.arc(X, h, r, 0, P, true) } p.lineTo(0, h); for (let i = m - 1; i >= 0; i--) { const Y = (i + .5) * h / m; p.lineTo(0, Y + r); p.arc(0, Y, r, P / 2, -P / 2, true) } p.closePath(); return p
}
const PICTURE = {
  night(c, w, h) {
    const r = random(4); c.fillStyle = '#24506b'; c.fillRect(0, 0, w, h); c.fillStyle = '#f3e3b8'; c.fill(circle(w * .70, h * .24, w * .10)); c.fillStyle = '#fbf6ea'; for (const [a, b, s] of [[.24, .20, 3], [.42, .13, 2.4], [.86, .42, 2.6], [.20, .42, 2.6], [.52, .30, 2.2]]) c.fill(circle(w * a, h * b, s))
    c.fillStyle = '#dfe7ea'; c.beginPath(); c.ellipse(w * .7, h * 1.02, w * .7, h * .30, 0, 0, 7); c.fill(); for (const [x, y, s, col] of [[.24, .84, .40, '#1c3d48'], [.74, .80, .30, '#2d5a5c'], [.47, .93, .62, '#17363c']]) { c.fillStyle = col; c.fill(pine(w * x, h * y, h * s, r)) } c.fillStyle = '#f7f3e8'; c.beginPath(); c.ellipse(w * .3, h * 1.06, w * .8, h * .20, 0, 0, 7); c.fill()
  },
  plum(c, w, h) {
    c.fillStyle = '#f5e4c2'; c.fillRect(0, 0, w, h); c.fillStyle = '#e9b45a'; c.fill(circle(w * .60, h * .36, w * .25)); c.strokeStyle = '#5b2a1c'; c.lineWidth = w * .035; c.stroke(P2(`M${-w * .02} ${h * .86}Q${w * .30} ${h * .80} ${w * .44} ${h * .60}T${w * .92} ${h * .34}M${w * .40} ${h * .66}Q${w * .60} ${h * .70} ${w * .78} ${h * .66}`))
    for (const [x, y, s, a] of [[.40, .62, .17, .2], [.70, .42, .14, .9], [.76, .66, .11, .4], [.20, .82, .13, .7]]) { c.fillStyle = '#c4302a'; c.fill(plum(w * x, h * y, w * s, a)); c.fillStyle = '#f7d98e'; c.fill(circle(w * x, h * y, w * s * .22)) } c.fillStyle = '#c4302a'; for (const [x, y] of [[.90, .30], [.56, .47], [.60, .73]]) c.fill(circle(w * x, h * y, w * .03))
  },
  ivory(c, w, h) {
    c.fillStyle = '#e9b04c'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff4dc'; c.fill(circle(w * .5, h * .46, w * .22)); c.fillStyle = '#3f7d8c'; c.fillRect(0, h * .56, w, h); c.strokeStyle = '#f3ead2'; c.lineWidth = w * .026
    for (let j = 0; j < 5; j++) { c.beginPath(); for (let i = 0; i <= 40; i++) { const X = w * (.14 + j * .03 + (.72 - j * .06) * i / 40), Y = h * (.62 + j * .068) + Math.sin(i * .62 + j * 1.6) * h * .010; i ? c.lineTo(X, Y) : c.moveTo(X, Y) } c.stroke() }
  },
  flower(c, w, h) { c.fillStyle = '#b9c3a4'; c.fillRect(0, 0, w, h); const r = random(6); stem(c, `M${w * .50} ${h * 1.02}Q${w * .46} ${h * .74} ${w * .52} ${h * .42}`, w * .030, '#66794f'); c.fillStyle = '#66794f'; c.fill(leaf(w * .49, h * .84, -.7, w * .34, .24)); c.fill(leaf(w * .485, h * .76, -2.6, w * .30, .24)); daisy(c, w * .52, h * .38, w * .34, .2, r) },
}
function stamp(p, key, x, y, w, h) {
  const edge = teeth(w, h), q = w * .105; p.save(() => {
    p.both(c => { c.translate(x, y); c.rotate(.02) }); const { a } = p; a.shadowColor = 'rgba(30,12,4,.40)'; a.shadowBlur = 12 * p.k; a.shadowOffsetY = 4 * p.k; a.fillStyle = '#fbf6ea'; a.fill(edge); a.shadowColor = 'transparent'
    p.f.fillStyle = 'rgb(0,128,0)'; p.f.fill(edge); p.raise(edge, 34, 5); a.beginPath(); a.rect(q, q, w - 2 * q, h - 2 * q); a.clip(); a.translate(q, q); PICTURE[key](a, w - 2 * q, h - 2 * q)
  })
}
function postmark(c, color, x, y, date) {
  c.save(); c.translate(x, y); c.rotate(-.16); c.strokeStyle = c.fillStyle = color; c.lineWidth = 5; c.lineCap = 'round'
  for (const r of [92, 62]) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke() }
  c.font = '600 27px -apple-system, "PingFang SC", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(date.slice(5).replace('-', '.'), 0, 1)
  c.font = '600 19px -apple-system, "PingFang SC", sans-serif'; [...date.slice(0, 4)].forEach((s, i) => { c.save(); c.rotate((i - 1.5) * .26); c.fillText(s, 0, -77); c.restore() })
  for (let j = 0; j < 5; j++) { c.beginPath(); for (let i = 0; i <= 50; i++) { const X = 100 + i * 4.6, Y = -46 + j * 23 + Math.sin(i * .30) * 6; i ? c.lineTo(X, Y) : c.moveTo(X, Y) } c.stroke() }
  c.restore()
}

// ---------- 交给 world.js 的几张画布 ----------
// 封盖和信封身子拼在一张里：上面 H 高是身子，下面 F 高是封盖，part 说各占哪一截
export function* sew(key, lid) {
  if (lid === 'face') return yield* face(key)
  const S = SKINS[key], p = new Press(1400, W, H + (lid ? F : 0), S.paper, S.print), keep = {}; yield; yield* S.art(p, lid, keep); yield
  if (lid) { p.copy(0, F, H); if (S.trim) p.save(() => { p.both(c => c.translate(0, H)); S.trim(p) }) }
  else { const dark = key === 'night' || key === 'plum'; for (let x = 14; x < W; x += 21) { p.f.fillStyle = 'rgb(0,60,0)'; p.f.fillRect(x, SEAM - 3, 11, 5); p.a.fillStyle = dark ? 'rgba(10,8,14,.42)' : 'rgba(110,96,70,.30)'; p.a.fillRect(x, SEAM - 2, 11, 3) } round(p.a, W, H) }
  yield; const o = { body: p.al, foil: p.fo, part: lid ? [[H / (H + F), F / (H + F)], [F / (H + F), 0]] : [[1, 0]] }, [ins, c] = paint(900, W, H)
  if (S.lining) yield* S.lining(c, W, H); else { c.fillStyle = '#cfc7b3'; c.fillRect(0, 0, W, H); c.globalAlpha = .75; c.drawImage(keep.flowers, 0, 0, W, H); c.globalAlpha = 1 } o.inside = ins; yield
  if (lid) {                                                 // 封盖里面：四周露一圈信封本色，中间贴着花纸。压花是一层纸，直接透出外面的花
    const [li, e] = paint(900, W, F); o.liner = li; e.fillStyle = S.paper; e.fillRect(0, 0, W, F); e.save()
    if (S.lining) { e.beginPath(); e.moveTo(W * .055, -20); e.lineTo(W / 2 - 40, F - 62); e.quadraticCurveTo(W / 2, F - 28, W / 2 + 40, F - 62); e.lineTo(W * .945, -20); e.closePath(); e.clip(); e.drawImage(ins, 0, 0, W, H) } else { e.globalAlpha = .55; e.drawImage(keep.flowers, 0, 0, W, H) } e.restore()
  } else { c.fillStyle = 'rgba(246,240,226,.85)'; c.fillRect(0, 26, W, 44); round(c, W, H) }           // 口子里面那条胶
  if (keep.flowers) keep.flowers.width = 0
  return o
}
let FACE = {}
function* face(key) { const S = SKINS[key], p = new Press(1200, W, H, S.paper, S.print); yield* S.face(p); yield; stamp(p, key, W - 354, 78, 264, 324); round(p.a, W, H); FACE = { key, al: p.al }; return { face: p.fo } }
// 正面。写名字、盖邮戳时单独重画；底子只画一次
export function front(canvas, key, ink, { post = '', time } = {}) {
  if (FACE.key !== key) { const g = face(key); while (!g.next().done); }
  const c = canvas.getContext('2d'), S = SKINS[key]; canvas.width = FACE.al.width; canvas.height = FACE.al.height; c.drawImage(FACE.al, 0, 0); ink?.draw(c, canvas.width, S.ink, 17, time)
  if (post) postmark(c, S.post, canvas.width - 372, 178, post)
  return canvas
}
