// 线、绳、流下来的蜡：给一串三维点，画成一根有粗细、有捻纹的绳
import { BASE, LIT, CAM, EYES } from './world.js'
import { program } from './gl.js'
const VS = `layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform float uRad; out vec3 vPos, vT; out vec2 vS;\n` + CAM + `void main(){ vT = b.xyz; vec3 w = normalize(cross(normalize(a.xyz - EYE), vT)); vS = vec2(b.w, a.w); vPos = a.xyz + w * a.w * uRad; gl_Position = seen(vPos); }`
const FS = BASE + LIT + `in vec3 vPos, vT; in vec2 vS; out vec4 o; uniform vec3 uCa, uCb; uniform float uRad, uTwist, uSoft;\n` + EYES + `
void main(){ float y = vS.y; if (uSoft > 0.) { float k = 1. - uSoft * exp(-y*y * 3.2) * smoothstep(1., .75, abs(y)); o = vec4(vec3(k), 1.); return; }
  vec3 V = normalize(EYE - vPos), w = normalize(cross(-V, vT)); float tw = vS.x / uRad * uTwist + y * 1.7, b = sin(tw), z = sqrt(max(0., 1. - y*y)); vec3 n = normalize(w * (y + .30 * cos(tw)) + V * z + vT * .45 * cos(tw));
  float al = 1. - smoothstep(.80 + .12 * b, 1., abs(y)); vec3 col = mix(uCa, uCb, smoothstep(-.15, .15, sin(tw * .5))); float sh = pow(max(0., 1. - abs(dot(normalize(reflect(-V, n)), vT))), 6.);
  vec3 c = col * (.72 + .5 * cloud(vec2(vS.x * 1900., y * 3.))) * shade(n) * spot(vPos) * (.40 + .60 * smoothstep(-1., .4, b)) * (.55 + .45 * z) + col * sh * .18 * shade(V); o = vec4(finish(c), 1.) * al; }`
export class Tube {
  constructor(gl, max = 700) {
    this.gl = gl; this.max = max; this.p = program(gl, VS, FS); this.d = new Float32Array(max * 16); this.vao = gl.createVertexArray(); this.b = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.b); gl.bufferData(gl.ARRAY_BUFFER, this.d.byteLength, gl.DYNAMIC_DRAW)
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16) } gl.bindVertexArray(null)
  }
  // soft 大于 0 是画影子：只压暗，不上色
  draw(world, at, pts, rad, ca, cb, { twist = .34, soft = 0, s0 = 0 } = {}) {
    const { gl, d } = this, n = Math.min(pts.length, this.max); if (n < 2) return; let s = s0
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.hypot(x, y, z) || 1; if (i) s += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2])
      for (let q = 0; q < 2; q++) { const o = (i * 2 + q) * 8; d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = q * 2 - 1; d[o + 4] = x / l; d[o + 5] = y / l; d[o + 6] = z / l; d[o + 7] = s }
    }
    if (soft) gl.blendFunc(gl.DST_COLOR, gl.ZERO); world.use(this.p, at, { uRad: rad, uCa: ca, uCb: cb, uTwist: twist, uSoft: soft })
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, n * 16)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, n * 2); gl.bindVertexArray(null); if (soft) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }
}
export function smoothPts(P, k = 3) {
  const o = []; for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)]; for (let j = 0; j < k; j++) { const t = j / k, t2 = t * t, t3 = t2 * t; o.push([0, 1, 2].map(q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3))) } } o.push(P.at(-1)); return o
}
