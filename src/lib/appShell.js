// The Android app (Desktop/eneezam-android) is this portal inside a WebView; it adds "eNeezamApp/<version>" to the user agent.
// Google Play does not let an app sell a software plan outside its own billing, or point to another way to pay: inside the app
// there is no sign-up, no plan page and no payment link. On the web nothing changes.
import { nexApi } from './nexApi'

/** true inside the Android app (pure part, tested) */
export const isAppAgent = (ua) => /\beNeezamApp\/\d/.test(String(ua || ''))
export const IN_APP = typeof navigator !== 'undefined' && isAppAgent(navigator.userAgent)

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
