// Notifications in a browser (computers): the same ones as in the Android app, shown by public/sw.js also while the portal is
// closed (the browser itself has to be running). The worker sends them (webpush.js there).
import { nexApi } from './nexApi'
import { IN_APP } from './appShell'

const REG_KEY = 'ne_web_push' // whose notifications come here, and when this browser was last registered
const CACHE = 'ne-notify-v1' // public/sw.js reads the device's own key from it: a service worker has no localStorage
const read = () => { try { return JSON.parse(localStorage.getItem(REG_KEY) || 'null') } catch { return null } }
const write = (v) => { try { if (v) localStorage.setItem(REG_KEY, JSON.stringify(v)); else localStorage.removeItem(REG_KEY) } catch { /* asked again next time */ } }

export const webPushSupported = () => !IN_APP && typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const registration = () => Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 8000))])

/** the key with which the service worker may read an order and save a decision; the server keeps only its hash */
async function deviceKey() {
  const cache = await caches.open(CACHE), hit = await cache.match('/__device')
  if (hit) return (await hit.json()).key
  const key = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')
  await cache.put('/__device', new Response(JSON.stringify({ key })))
  return key
}
async function register(sub, userId) {
  const { keys } = sub.toJSON()
  const r = await nexApi('register', { kind: 'web', token: sub.endpoint, sub: { p256dh: keys.p256dh, auth: keys.auth }, key: await deviceKey(), app_version: 'web' }, 'push')
  if (r.success) write({ user: userId, token: sub.endpoint, at: Date.now() })
  return r
}

/** 'on' | 'off' | 'blocked' (refused in the browser) | 'none' (this browser can not) */
export async function webPushStatus(userId) {
  if (!webPushSupported()) return 'none'
  if (Notification.permission === 'denied') return 'blocked'
  if (Notification.permission !== 'granted' || read()?.user !== userId) return 'off'
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off'
}

/** asks the browser's permission; { status, error? } */
export async function turnOnWebPush(userId) {
  if (!webPushSupported()) return { status: 'none' }
  const allowed = await Notification.requestPermission()
  if (allowed !== 'granted') return { status: allowed === 'denied' ? 'blocked' : 'off' }
  const reg = await registration()
  if (!reg) return { status: 'off', error: 'service worker' }
  const { key, error } = await nexApi('web-key', {}, 'notify')
  if (!key) return { status: 'off', error }
  try {
    let sub = await reg.pushManager.getSubscription()
    const old = sub?.options?.applicationServerKey
    if (old && btoa(String.fromCharCode(...new Uint8Array(old))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== key) { await sub.unsubscribe(); sub = null }
    sub = sub || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    const r = await register(sub, userId)
    return r.success ? { status: 'on' } : { status: 'off', error: r.error }
  } catch (e) { return { status: 'off', error: e.message } }
}

export async function turnOffWebPush() {
  const was = read()
  write(null)
  if (!was) return
  const reg = await navigator.serviceWorker?.getRegistration()
  await Promise.race([nexApi('unregister', { kind: 'web', token: was.token }, 'push'), new Promise((r) => setTimeout(r, 3000))])
  await (await reg?.pushManager?.getSubscription())?.unsubscribe()
  await caches.delete(CACHE)
}

/** at the start: the browser changes its push address now and then, and the server forgets a device after 90 days */
export async function keepWebPush(userId) {
  if ((await webPushStatus(userId)) !== 'on') return
  const was = read(), sub = await (await navigator.serviceWorker.getRegistration()).pushManager.getSubscription()
  if (was.token !== sub.endpoint || Date.now() - was.at > 7 * 86400000) await register(sub, userId)
}

// pages that lose nothing when they are left for the one a notification opens
const LEAVABLE = /^\/(home|orders|courier|returns|dashboard|courier-dashboard|pnl|ads|daily-report)?$/
export const mayLeave = (path) => LEAVABLE.test(path)

/** the service worker asks an open tab for the sound of a notification (it can not play one itself), or to open a page */
export function answerWorker(navigate) {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : null
  if (!sw) return () => {}
  const on = (e) => {
    const reply = (v) => e.ports?.[0]?.postMessage(v)
    if (e.data?.neSound) new Audio(`/sounds/${e.data.neSound}.mp3?v=2`).play().then(() => reply(true), () => reply(false))
    else if (e.data?.neOpen) {
      const ok = mayLeave(window.location.pathname)
      if (ok) navigate(e.data.neOpen)
      reply(ok)
    }
  }
  sw.addEventListener('message', on)
  return () => sw.removeEventListener('message', on)
}
