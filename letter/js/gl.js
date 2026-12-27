// 够用就好的 WebGL2 小工具
export function context(canvas, opts = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance', ...opts })
  if (!gl) throw Error('这个浏览器不支持 WebGL 2')
  const v = gl.viewport; gl.size = [0, 0, canvas.width, canvas.height]; gl.viewport = (...a) => { gl.size = a; v.apply(gl, a) }      // 自己记住画面大小：Safari 里回头去问显卡很慢
  return gl
}
export function program(gl, vs, fs) {
  const p = gl.createProgram()
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type)
    gl.shaderSource(s, '#version 300 es\nprecision highp float;precision highp sampler2D;\n' + src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(gl.getShaderInfoLog(s) + src.split('\n').map((l, i) => `${i + 3} ${l}`).join('\n').slice(0, 0))
    gl.attachShader(p, s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw Error(gl.getProgramInfoLog(p))
  const loc = {}, unit = {}
  let n = 0
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const u = gl.getActiveUniform(p, i), name = u.name.replace('[0]', '')
    loc[name] = [gl.getUniformLocation(p, u.name), u.type, u.size]
    if (u.type === gl.SAMPLER_2D) unit[name] = n++
  }
  return {
    p,
    use(values) {
      gl.useProgram(p)
      for (const k in values) {
        const l = loc[k], v = values[k]
        if (!l || v == null) continue
        const [at, type, size] = l
        if (type === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit[k]); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(at, unit[k]) }
        else if (type === gl.FLOAT) size > 1 ? gl.uniform1fv(at, v) : gl.uniform1f(at, v)
        else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, v)
        else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, v)
        else if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, v)
        else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at, false, v)
        else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(at, false, v)
        else gl.uniform1i(at, v)
      }
    },
  }
}
export function texture(gl, { w, h, data = null, format = 'rgba8', filter = 'linear', mip = false, repeat = false, flip = false, source = null, pre = false }) {
  const t = gl.createTexture()
  const T = { t, w, h, format, mip, pre }
  gl.bindTexture(gl.TEXTURE_2D, t)
  const f = filter === 'nearest' ? gl.NEAREST : gl.LINEAR
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : f)
  for (const a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, a, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE)
  if (mip) { const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8) }
  update(gl, T, source || data, flip)
  return T
}
export function update(gl, T, data, flip = false) {
  gl.bindTexture(gl.TEXTURE_2D, T.t)
  const [i, f, ty] = { rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], r8: [gl.R8, gl.RED, gl.UNSIGNED_BYTE], rg8: [gl.RG8, gl.RG, gl.UNSIGNED_BYTE], r16f: [gl.R16F, gl.RED, gl.FLOAT], r32f: [gl.R32F, gl.RED, gl.FLOAT], rgba16f: [gl.RGBA16F, gl.RGBA, gl.FLOAT] }[T.format]
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!T.pre); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
  if (data && !ArrayBuffer.isView(data)) gl.texImage2D(gl.TEXTURE_2D, 0, i, f, ty, data)
  else gl.texImage2D(gl.TEXTURE_2D, 0, i, T.w, T.h, 0, f, ty, data)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  if (T.mip) gl.generateMipmap(gl.TEXTURE_2D)
}
export function mesh(gl, attrs, index) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao)
  attrs.forEach(([data, size], i) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0)
  })
  if (index) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW) }
  gl.bindVertexArray(null)
  const n = index ? index.length : attrs[0][0].length / attrs[0][1]
  return { draw() { gl.bindVertexArray(vao); index ? gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, 0) : gl.drawArrays(gl.TRIANGLES, 0, n); gl.bindVertexArray(null) } }
}
// 一批小点（雪、花瓣、水滴）：共用一个方块，每个点的数据每帧更新
export function swarm(gl, size, max) {
  const vao = gl.createVertexArray(), q = gl.createBuffer(), b = gl.createBuffer(); gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, max * size * 16, gl.DYNAMIC_DRAW)
  for (let i = 0; i < size; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, size * 16, i * 16); gl.vertexAttribDivisor(1 + i, 1) }
  gl.bindVertexArray(null)
  return { draw(data, n) { n = Math.min(n, max); if (!n) return; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n * size * 4)); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.bindVertexArray(null) } }
}
export const full = gl => mesh(gl, [[new Float32Array([-1, -1, 3, -1, -1, 3]), 2]])
export function grid(gl, nx, ny) {
  const v = [], idx = []
  for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) v.push(x / nx, y / ny)
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x, b = a + nx + 1; idx.push(a, a + 1, b + 1, a, b + 1, b) }
  return mesh(gl, [[new Float32Array(v), 2]], new Uint32Array(idx))
}
// 用 load 而不是 decode()：页面在后台时 decode() 会一直不返回
export const image = url => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(Error('图片没加载出来')); i.src = url })
