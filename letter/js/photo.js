// 选来的照片 → 相纸。处理都在手机里；只有点了寄给朋友才会上传（见 api.js，上传前重新编码，去掉定位等信息）。
import { clamp } from './water.js'
import { image } from './gl.js'
export async function open(data) {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'image/jpeg' }))
  try {
    const i = await image(url), W = i.naturalWidth, H = i.naturalHeight
    if (!(W > 7 && H > 7)) throw Error('不是照片')
    const a = clamp(W / H, 2 / 3, 3 / 2), w = Math.min(W, H * a), h = Math.min(H, W / a), k = Math.min(1, 1400 / Math.max(w, h))   // 太长的照片裁掉两头
    const c = document.createElement('canvas'); c.width = Math.max(8, Math.round(w * k)); c.height = Math.max(8, Math.round(h * k))
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(i, (W - w) / 2, (H - h) / 2, w, h, 0, 0, c.width, c.height)
    return c
  } finally { URL.revokeObjectURL(url) }
}
// 相纸大小（含白边），单位米，正好装得进信封
export function sheet(c) {
  const m = .0088, a = c.width / c.height, [iw, ih] = a < 1 ? [a, 1] : [1, 1 / a], k = Math.min((.2028 - 2 * m) / Math.max(iw, ih), (.1573 - 2 * m) / Math.min(iw, ih))
  return { w: iw * k + 2 * m, h: ih * k + 2 * m, m }
}
export const jpeg = (c, q = .9) => new Promise((ok, no) => c.toBlob(b => b ? ok(b.arrayBuffer()) : no(Error('照片没存成')), 'image/jpeg', q))
