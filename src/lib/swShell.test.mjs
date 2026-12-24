import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

// public/sw.js in a small stand-in for the browser. Cloudflare Pages answers /index.html with a redirect to "/", and a browser
// refuses a redirected answer for a page (net::ERR_FAILED): what a page gets must never be one.
function worker({ online = true, saved = {} } = {}) {
  const stores = new Map([['ne-shell-v1', new Map(Object.entries(saved))]]), on = {}
  const key = (r) => (typeof r === 'string' ? r : new URL(r.url).pathname)
  const cache = (n) => {
    if (!stores.has(n)) stores.set(n, new Map())
    const m = stores.get(n)
    return { match: async (r) => m.get(key(r))?.copy(), put: async (r, x) => { m.set(key(r), keepable(x)) }, delete: async (r) => m.delete(key(r)), keys: async () => [] }
  }
  const reply = (body, type, redirected) => { const r = new Response(body, { headers: { 'content-type': type } }); if (redirected) Object.defineProperty(r, 'redirected', { value: true }); return r }
  const keepable = (x) => { const c = x.clone(), red = x.redirected; return { copy: () => { const y = c.clone(); if (red) Object.defineProperty(y, 'redirected', { value: true }); return y } } }
  for (const [k, v] of stores.get('ne-shell-v1')) stores.get('ne-shell-v1').set(k, keepable(reply(v.body, 'text/html', v.redirected)))
  const net = { online }
  const ctx = {
    self: { addEventListener: (t, f) => { on[t] = f }, skipWaiting() {}, clients: { claim: async () => {}, matchAll: async () => [] }, location: { origin: 'https://p.test' } },
    caches: { open: async (n) => cache(n), keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n) },
    fetch: async (r) => {
      if (!net.online) throw new Error('offline')
      const p = new URL(r.url).pathname
      if (p.startsWith('/assets/')) return reply('x', 'text/javascript')
      return reply('<script src="/assets/index-new.js"></script>', 'text/html', p === '/index.html')
    },
    Request: class { constructor(u) { this.url = new URL(u, 'https://p.test').href; this.method = 'GET' } }, Response, URL, setTimeout, Promise, Date, Math, Error, Set,
  }
  vm.createContext(ctx)
  vm.runInContext(fs.readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'), ctx)
  const fire = async (type, extra = {}) => {
    const jobs = []; let answer
    on[type]({ ...extra, waitUntil: (p) => jobs.push(p), respondWith: (p) => { answer = p } })
    const res = await answer
    await Promise.all(jobs)
    return res
  }
  const open = () => fire('fetch', { request: { url: 'https://p.test/home', method: 'GET', mode: 'navigate' } })
  return { fire, open, net }
}

test('the app opens from a plain saved page, not a redirected one', async () => {
  const w = worker()
  await w.fire('install')
  await w.fire('message', { data: 'ne-app' })
  const res = await w.open()
  assert.equal(res.redirected, false)
  assert.match(await res.text(), /index-new/)
})
test('a redirected copy saved by an older version still opens', async () => {
  const w = worker({ online: false, saved: { '/__app': { body: '1' }, '/index.html': { body: 'old page', redirected: true } } })
  const res = await w.open()
  assert.equal(res.redirected, false)
  assert.equal(await res.text(), 'old page')
})
test('browser without a connection: the page saved at install opens', async () => {
  const w = worker()
  await w.fire('install')
  w.net.online = false
  const res = await w.open()
  assert.equal(res.redirected, false)
})
