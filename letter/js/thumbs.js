// 信箱列表由服务器确认。只缓存列表中的缩略图，按账号隔离，不缓存信件内容。
const cacheName = id => 'letter-thumbs-v1-' + id
const memory = new Map()
let store, storeId, cacheGen = 0
function disk(id) {
  if (!id) return null
  if (storeId !== id) { storeId = id; store = null }
  try { return store ||= caches.open(cacheName(id)).catch(() => null) }
  catch { return null }
}
export function clearThumbs(id) {
  cacheGen++
  memory.clear()
  if (!id || storeId === id) { store = null; storeId = null }
  try { caches.delete(cacheName(id)).catch(() => {}) } catch {}
}

function waitFor(response, attempt) {
  const value = response?.headers.get('Retry-After')
  const ms = value == null ? NaN : (/^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now())
  const fallback = response?.status === 429 ? 60000 : 1200 * 2 ** attempt
  return Math.max(500, Number.isFinite(ms) ? ms : fallback) + Math.random() * 800
}

// 只有 202 和有效凭证才表示已排上。服务端可直接返回 JPEG，旧版仍然可用。
const accept = 'image/jpeg, application/vnd.letter.queue+json'
function ticketRequest(job, action) {
  return {
    method: 'POST', credentials: 'omit', cache: 'no-store',
    body: JSON.stringify({ ticket: job.ticket, action })
  }
}
function release(job) {
  if (job.ticket) fetch(job.url + '/queue', { ...ticketRequest(job, 'cancel'), keepalive: true }).catch(() => {})
  job.ticket = null
  job.deadline = 0
}
function clearRank(job) {
  job.rank = null
  job.button.removeAttribute('data-queue')
  job.button.removeAttribute('aria-label')
  job.button.firstElementChild.removeAttribute('data-label')
}
function updateRank(job, data, response) {
  if (typeof data?.ticket !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(data.ticket) ||
      (job.ticket && job.ticket !== data.ticket) ||
      !Number.isSafeInteger(data.ahead) || data.ahead < 0 ||
      !['queued', 'processing'].includes(data.state)) throw Error('invalid queue reply')
  const now = Date.now()
  job.ticket = data.ticket
  job.deadline ||= now + 120000
  const interval = Number(response.headers.get('Retry-After') || data.retryAfter || 2)
  const ms = Math.max(1000, Number.isFinite(interval) ? interval * 1000 : 2000)
  job.pollAt = now + ms + Math.random() * 300
  if (job.pollAt > job.deadline) throw Error('queue timeout')
  const { button } = job
  const active = data.state === 'processing'
  job.rank = { active, ahead: data.ahead, eta: data.etaSeconds, updated: now }
  button.classList.remove('blank')
  button.dataset.queue = data.state
  button.firstElementChild.dataset.label = active ? '显影中' : '排队中'
  job.state = 'waiting'
}

export function thumbnails(roll, notice) {
  const jobs = new Map()
  let running = 0, pauseUntil = 0, timer, slow
  const observer = globalThis.IntersectionObserver && new IntersectionObserver(entries => {
    for (const entry of entries) {
      const job = jobs.get(entry.target)
      if (!job) continue
      job.near = entry.isIntersecting
      if (!job.near && job.state === 'waiting') {
        release(job); clearRank(job); job.state = 'queued'
      }
      if (job.near && job.state === 'idle') lookup(job)
    }
    pump()
  }, { root: roll, rootMargin: '96px 0px' })

  function add(button, img, url, id) {
    const job = { button, img, url, id, state: 'idle', retries: 0 }
    jobs.set(button, job)
    if (observer) observer.observe(button)
    else { job.near = true; lookup(job) }
  }
  function discard(job) {
    jobs.delete(job.button)
    observer?.unobserve(job.button)
    job.controller?.abort()
    release(job)
    if (job.src) URL.revokeObjectURL(job.src)
  }
  function reset() {
    observer?.disconnect()
    for (const job of jobs.values()) discard(job)
    clearTimeout(timer); clearTimeout(slow); slow = null
    notice()
  }
  function remove(button) {
    const job = jobs.get(button)
    if (!job) return
    discard(job)
    memory.delete(job.url)
    disk(job.id)?.then(cache => cache?.delete(job.url)).catch(() => {})
    pump()
  }

  // 本地命中不占下载名额，服务器限流时也能先显示。
  async function lookup(job) {
    job.state = 'checking'
    let blob = memory.get(job.url)
    try {
      if (!blob) {
        const cache = await disk(job.id)
        blob = await (await cache?.match(job.url))?.blob()
      }
    } catch {} // 无痕浏览或空间不足时仍可看信
    if (!jobs.has(job.button)) return
    if (blob) {
      if (await display(job, blob)) return
      if (jobs.has(job.button)) disk(job.id)?.then(cache => cache?.delete(job.url)).catch(() => {})
    }
    if (jobs.has(job.button)) { job.state = 'queued'; pump() }
  }
  async function display(job, blob) {
    const { img, button, url } = job
    job.src = URL.createObjectURL(blob)
    img.src = job.src
    try { await img.decode() } catch {
      URL.revokeObjectURL(job.src)
      memory.delete(url)
      return false
    }
    if (!jobs.has(button)) return false
    clearRank(job)
    job.state = 'done'
    observer?.unobserve(button)
    button.classList.remove('blank')
    button.classList.add('on')
    memory.set(url, blob)
    if (memory.size > 60) memory.delete(memory.keys().next().value)
    return true
  }

  function showPosition(waiting) {
    const first = waiting[0]
    clearTimeout(slow); slow = null
    // 两张照片的进度回复会错开；排位重合时只展示较新的那一个。
    const taken = new Set()
    for (const job of waiting.sort((a, b) => b.rank.updated - a.rank.updated)) {
      const { active, ahead } = job.rank
      const label = active ? '显影中' : taken.has(ahead) ? '排队中' : '排队第 ' + (ahead + 1) + ' 位'
      job.button.firstElementChild.dataset.label = label
      job.button.setAttribute('aria-label', job.button.lastElementChild.textContent + '，' + label)
      if (!active) taken.add(ahead)
    }
    // 按相册顺序显示第一张的排位，不能把另一张的预计时间配给它。
    const { active, ahead, eta } = first.rank
    const count = ahead ? '前面还有 ' + ahead + ' 张照片' : '下一张就到你了'
    const estimate = Number.isFinite(eta) && eta > 0 ? '\n预计等待 ' + Math.ceil(eta) + ' 秒' : ''
    notice(active ? '正在显影…' : '暗房里有点忙\n' + count + estimate, null, first.button)
  }
  // 最多同时下载两张，滚动后重新按离可视区域的距离取下一张。
  function pump() {
    clearTimeout(timer)
    const near = [...jobs.values()].filter(j => j.near)
    const pending = near.filter(j => j.state === 'queued')
    const waiting = near.filter(j => j.state === 'waiting')
    const now = Date.now(), delay = pauseUntil - now
    if ((pending.length || waiting.length) && delay > 0) {
      clearTimeout(slow); slow = null
      timer = setTimeout(pump, Math.min(delay, 1000))
      notice('服务器忙，' + Math.ceil(delay / 1000) + ' 秒后自动重试')
      return
    }
    // 排队凭证也占用一个名额，避免整屏同时入队。
    for (const job of waiting) {
      if (job.pollAt <= now && running < 2) download(job)
    }
    const deferred = waiting.filter(j => j.state === 'waiting')
    if (deferred.length && running < 2) timer = setTimeout(pump, Math.max(1, Math.min(...deferred.map(j => j.pollAt)) - now))
    const bounds = roll.getBoundingClientRect()
    const distance = job => {
      const r = job.button.getBoundingClientRect()
      return Math.max(0, bounds.top - r.bottom, r.top - bounds.bottom)
    }
    pending.sort((a, b) => distance(a) - distance(b))
    while (running + deferred.length < 2 && pending.length) download(pending.shift())
    const positions = near.filter(j => j.rank)
    if (positions.length) return showPosition(positions)
    const failed = [...jobs.values()].filter(j => j.near && j.state === 'failed')
    if (failed.length) {
      clearTimeout(slow); slow = null
      notice('部分照片没加载出来', () => {
        for (const job of failed) { job.state = 'queued'; job.retries = 0 }
        pump()
      })
    } else if (running || pending.length) {
      if (!slow) {
        notice()
        slow = setTimeout(() => notice('正在加载照片…'), 900)
      }
    } else {
      clearTimeout(slow); slow = null; notice()
    }
  }
  async function download(job) {
    running++
    job.state = 'loading'
    const controller = job.controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    let response
    try {
      if (job.ticket && Date.now() >= job.deadline) release(job)
      const gen = cacheGen
      const options = job.ticket ? ticketRequest(job, 'poll') : { headers: { Accept: accept }, cache: 'default' }
      response = await fetch(job.url + (job.ticket ? '/queue' : ''), {
        credentials: 'omit', ...options, signal: controller.signal
      })
      if (response.status === 202) {
        const data = await response.json()
        updateRank(job, data, response)
        if (!jobs.has(job.button) || !job.near) {
          release(job); clearRank(job); job.state = 'queued'
        }
        return
      }
      if (response.status !== 200) throw Error('thumbnail')
      clearRank(job)
      job.ticket = null; job.deadline = 0
      const blob = await response.blob()
      if (!jobs.has(job.button)) return
      if (!await display(job, blob)) throw Error('invalid image')
      // 只要图像成功解码且未退出/切号，就写入持久缓存（不因切 tab 或关抽屉丢弃）。
      if (job.id && gen === cacheGen) {
        const type = blob.type || response.headers.get('Content-Type') || 'image/jpeg'
        const cached = new Response(blob, { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' } })
        disk(job.id)?.then(cache => gen === cacheGen && cache?.put(job.url, cached)).catch(() => {})
      }
    } catch {
      if (!jobs.has(job.button)) return
      clearRank(job)
      const temporary = !response || response.status === 429 || response.status >= 500 || controller.signal.aborted || response.status === 410
      if (temporary) pauseUntil = Math.max(pauseUntil, Date.now() + waitFor(response, job.retries))
      const retry = temporary && job.retries++ < 2
      if (retry && job.ticket && response?.status !== 410 && pauseUntil < job.deadline && job.near) {
        job.pollAt = pauseUntil
        job.state = 'waiting'
      } else {
        release(job)
        job.state = retry ? 'queued' : 'failed'
        if (!retry) job.button.classList.add('on', 'blank')
      }
    } finally {
      clearTimeout(timeout); running--; pump()
    }
  }
  return { add, remove, reset }
}
