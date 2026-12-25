import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const plain = (x) => JSON.parse(JSON.stringify(x)), same = (a, b) => assert.deepEqual(plain(a), plain(b)) // objects made inside the vm have other prototypes
// the notifications of public/sw.js in a small stand-in for the browser
const STORE = '11111111-1111-4111-8111-111111111111', ID = '22222222-2222-4222-8222-222222222222'
// Node's own MessageChannel keeps the test running for ever
class Line { constructor() { this.port1 = {}; this.port2 = { postMessage: (data) => setImmediate(() => this.port1.onmessage({ data })) } } }
function worker({ tabs = [], answers = {}, key = 'k'.repeat(64) } = {}) {
  const on = {}, shown = [], calls = [], opened = []
  const clients = tabs.map((t) => ({ focused: false, focus() { this.focused = true }, postMessage(msg, [port]) { calls.push(['tab', msg]); port.postMessage(!!t(msg)) } }))
  const ctx = {
    self: {
      addEventListener: (t, f) => { on[t] = on[t] || f }, location: { origin: 'https://p.test' }, registration: { showNotification: async (title, o) => { shown.push({ title, ...o }) } },
      clients: { matchAll: async () => clients, openWindow: async (u) => { opened.push(u) } },
    },
    caches: { open: async () => ({ match: async (p) => (p === '/__device' && key ? new Response(JSON.stringify({ key })) : undefined) }) },
    fetch: async (url, init) => { const path = new URL(url).pathname; calls.push([path, JSON.parse(init.body), init.headers.Authorization]); if (!answers[path]) throw new Error('offline'); return new Response(JSON.stringify(answers[path])) },
    MessageChannel: Line, Response, URL, setTimeout: (f, ms) => { const t = setTimeout(f, ms); t.unref?.(); return t }, Promise, Date, Math, Error, Set, encodeURIComponent,
  }
  vm.createContext(ctx)
  vm.runInContext(fs.readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'), ctx)
  const fire = async (type, e) => { const jobs = []; on[type]({ ...e, waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs) }
  const push = (m) => fire('push', { data: { json: () => m } })
  const click = (action, n = shown.at(-1)) => fire('notificationclick', { action, notification: { data: n.data, close() {} } })
  return { push, click, shown, calls, opened, clients }
}
const order = { k: 'new_order', ch: 'order', title: 'Naya order #1', body: 'Rs 2,500 · Demo', id: ID, s: STORE, no: '#1' }
const card = { lines: ['Serum x 2', 'SKU A · Qty 2', 'Rs 2,500 · Lahore'], image: 'https://cdn.test/a.jpg', wa: '923000000000', wa_text: 'Order #1 & address' }

test('new order: picture and details from our server, WhatsApp with the text, then the decision is saved', async () => {
  const w = worker({ answers: { '/notify/app/order': card, '/notify/app/decide': { success: true, status: 'Approved' } } })
  await w.push(order)
  same(w.calls[0], ['/notify/app/order', { store: STORE, id: ID }, `Device ${'k'.repeat(64)}`])
  const a = w.shown[0]
  assert.equal(a.body, card.lines.join('\n')); assert.equal(a.icon, card.image); assert.equal(a.silent, false)
  same(a.actions.map((x) => x.action), ['whatsapp', 'open'])
  await w.click('whatsapp')
  assert.equal(w.opened[0], 'https://wa.me/923000000000?text=Order%20%231%20%26%20address')
  const b = w.shown[1]
  assert.equal(b.tag, a.tag); assert.equal(b.silent, true); same(b.actions.map((x) => x.action), ['Approved', 'Not Answering'])
  await w.click('Approved')
  same(w.calls.at(-1).slice(0, 2), ['/notify/app/decide', { store: STORE, id: ID, status: 'Approved' }])
  assert.match(w.shown[2].body, /^Save ho gaya: Approved/); assert.equal(w.shown[2].actions.length, 0)
})
test('without a connection the order is still told; a failed decision can be pressed again', async () => {
  const w = worker()
  await w.push(order)
  assert.equal(w.shown[0].body, order.body); same(w.shown[0].actions.map((x) => x.action), ['open'])
  await w.click('Approved')
  assert.match(w.shown[1].body, /Internet nahi/); assert.equal(w.shown[1].actions.length, 2)
})
test('an open tab plays our sound and opens the page, a busy one is left alone', async () => {
  const w = worker({ tabs: [() => false, () => true], answers: { '/notify/app/order': card } })
  await w.push(order)
  assert.equal(w.shown[0].silent, true)
  await w.click('')
  same(w.calls.at(-1)[1], { neOpen: `/orders/${ID}?store=${STORE}` })
  assert.equal(w.clients[1].focused, true); assert.equal(w.opened.length, 0)
  const busy = worker({ tabs: [() => false], answers: { '/notify/app/order': card } })
  await busy.push(order); await busy.click('')
  same(busy.opened, [`/orders/${ID}?store=${STORE}`]); assert.equal(busy.shown[0].silent, false)
})
test('totals: silent when they should be, only a portal page is opened', async () => {
  const w = worker({ tabs: [() => true] })
  await w.push({ k: 'delivered', ch: 'quiet', title: 'x', body: 'y', path: 'https://evil.test' })
  assert.equal(w.shown[0].silent, true); assert.equal(w.calls.length, 0); assert.equal(w.shown[0].data.path, '/home')
})
test('a total opens only its own parcels, of its store', async () => {
  const w = worker()
  await w.push({ k: 'attempt_failed', ch: 'urgent', title: 'x', body: 'y', path: '/courier', s: STORE, ids: '6601,6602' }); await w.click('')
  await w.push({ k: 'booked', ch: 'quiet', title: 'x', body: 'y', path: '/courier', s: STORE, ids: "1'&x=" }); await w.click('')
  await w.push({ k: 'ads', ch: 'urgent', title: 'x', body: 'y', path: '/ads' }); await w.click('')
  same(w.opened, [`/courier?store=${STORE}&only=6601,6602`, '/courier', '/ads'])
  await w.push({ ...order, id: '6601' }); await w.click('')
  assert.equal(w.opened.at(-1), `/orders?store=${STORE}&only=6601`)
})
test('a test order saves nothing', async () => {
  const w = worker()
  await w.push({ ...order, id: 'test', s: '', test: '1' })
  await w.click('whatsapp'); await w.click('Approved')
  assert.equal(w.calls.length, 0); assert.equal(w.opened.length, 0); assert.match(w.shown[2].body, /Test theek hai/)
})
