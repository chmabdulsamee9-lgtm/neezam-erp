// The Android app (Desktop/eneezam-android) is this portal inside a WebView; it adds "eNeezamApp/<version>" to the user agent.
// Google Play does not let an app sell a software plan outside its own billing, or point to another way to pay: inside the app
// there is no sign-up, no plan page and no payment link. On the web nothing changes.
import { nexApi } from './nexApi'

/** true inside the Android app (pure part, tested) */
export const isAppAgent = (ua) => /\beNeezamApp\/\d/.test(String(ua || ''))
export const IN_APP = typeof navigator !== 'undefined' && isAppAgent(navigator.userAgent)
if (IN_APP && typeof document !== 'undefined') document.documentElement.classList.add('ne-app') // look.css

const TOKEN_KEY = 'ne_push_token'
const remembered = () => { try { return localStorage.getItem(TOKEN_KEY) || '' } catch { return '' } }

/** app versions before 1.1 have no notifications */
export const hasPush = () => IN_APP && typeof window.eNeezamApp?.push === 'function'

/** 'on' | 'ask' | 'blocked' | 'none'; with ask = true the phone asks the user (or opens its settings when it was refused before).
 *  When they are on, this phone is registered for the signed-in user. */
export async function setupPush(storeId, ask = false) {
  if (!hasPush()) return 'none'
  const phone = await window.eNeezamApp.push(ask)
  if (phone.status !== 'on' || !phone.token) return phone.status
  const r = await nexApi('register', { token: phone.token, store_id: storeId || null, app_version: phone.version }, 'push')
  if (r.success) { try { localStorage.setItem(TOKEN_KEY, phone.token) } catch { /* only needed at log out */ } }
  return 'on'
}

/** before log out: this phone stops getting the account's orders */
export async function stopPush() {
  const token = remembered()
  if (!token) return
  try { localStorage.removeItem(TOKEN_KEY) } catch { /* nothing kept */ }
  await Promise.race([nexApi('unregister', { token }, 'push'), new Promise((r) => setTimeout(r, 3000))])
}

/** The app opens from the phone (public/sw.js) and fetches a new version of the portal behind it. The phone may keep the app
 *  alive for days: after half an hour in the background it comes back on the new version, never while it is being used. */
export async function keepAppFresh() {
  const sw = navigator.serviceWorker
  const ask = async () => { (await sw.ready).active?.postMessage('ne-app') }
  let isNew = false, hiddenAt = 0
  sw.addEventListener('message', (e) => { if (e.data?.neNewVersion) isNew = true })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
    if (isNew && hiddenAt && Date.now() - hiddenAt > 30 * 60000) { window.location.reload(); return }
    ask().catch(() => {})
  })
  await ask()
}
