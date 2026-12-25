// The Android app (Desktop/eneezam-android) is this portal inside a WebView; it adds "eNeezamApp/<version>" to the user agent.
// Google Play does not let an app sell a software plan outside its own billing, or point to another way to pay: inside the app
// there is no sign-up, no plan page and no payment link. On the web nothing changes.
import { nexApi } from './nexApi'

/** true inside the Android app (pure part, tested) */
export const isAppAgent = (ua) => /\beNeezamApp\/\d/.test(String(ua || ''))
export const IN_APP = typeof navigator !== 'undefined' && isAppAgent(navigator.userAgent)
if (IN_APP && typeof document !== 'undefined') document.documentElement.classList.add('ne-app') // look.css
/** the small floating window over a call or WhatsApp (app 1.5): one list, without the bars, and it does not change the store the app itself is on */
export const isPopupAgent = (ua) => /\beNeezamPopup\/\d/.test(String(ua || ''))
export const IN_POPUP = IN_APP && isPopupAgent(navigator.userAgent)
if (IN_POPUP && typeof document !== 'undefined') document.documentElement.classList.add('ne-popup') // look.css

const TOKEN_KEY = 'ne_push_token', REG_KEY = 'ne_push_reg'
const remembered = () => { try { return localStorage.getItem(TOKEN_KEY) || '' } catch { return '' } }

/** app versions before 1.1 have no notifications */
export const hasPush = () => IN_APP && typeof window.eNeezamApp?.push === 'function'

/** 'on' | 'ask' | 'blocked' | 'none'; with ask = true the phone asks the user (or opens its settings when it was refused before).
 *  When they are on, this phone is registered for the signed-in user. App 1.3 also gives its own key: with it the app reads an
 *  order for the notification and saves the decision while the portal is closed. */
export async function setupPush(userId, ask = false) {
  if (!hasPush()) return 'none'
  const phone = await window.eNeezamApp.push(ask)
  if (phone.status !== 'on' || !phone.token) return phone.status
  // once a day is enough while nothing changed
  const same = [userId, phone.token, phone.version, String(phone.key || '').slice(0, 8), new Date().toDateString()].join('|')
  try { if (localStorage.getItem(REG_KEY) === same) return 'on' } catch { /* registered again */ }
  const r = await nexApi('register', { token: phone.token, app_version: phone.version, key: phone.key }, 'push')
  if (r.success) {
    try { localStorage.setItem(TOKEN_KEY, phone.token); localStorage.setItem(REG_KEY, same) } catch { /* only needed at log out */ }
    window.eNeezamApp.registered?.() // the widget may ask for its numbers now
  }
  return 'on'
}

/** before log out: this phone stops getting the account's orders */
export async function stopPush() {
  const token = remembered()
  if (!token) return
  try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(REG_KEY) } catch { /* nothing kept */ }
  await Promise.race([nexApi('unregister', { token }, 'push'), new Promise((r) => setTimeout(r, 3000))])
  window.eNeezamApp?.forget?.() // the orders, the widget's numbers and the key on the phone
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
