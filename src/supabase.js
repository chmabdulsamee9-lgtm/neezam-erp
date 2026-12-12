import { createClient } from '@supabase/supabase-js'

// 2026-12-05: some Pakistani networks reset every connection to *.supabase.co, so sign-in failed ("Email ya password
// galat hai") and the app never loaded. The portal reaches Supabase through our own address instead: the worker forwards
// https://api.eneezam.com/sb/... to the project (auth, database, storage, realtime websocket).
const supabaseUrl = 'https://api.eneezam.com/sb'
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpyZG16bWhvZ3lraHRydmpkcWtvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA3MzY0MDksImV4cCI6MjA5NjMxMjQwOX0.gXBNEkD4q40fpc8zjQdh9GCgqJD4S8bpI2xUx2rcPEQ'

// the login stays under the key it had with the old address, so nobody is signed out by the change.
// On a dev build the partner / supplier / reseller portals are paths of the same site (/partners, /supplier, /resellers):
// they keep their sign-in apart, so the owner entering one of those accounts (Master Dashboard › Enter) stays signed in
// to the ERP. On the real sites (partners., supplier., resellers.eneezam.com) every portal is its own origin anyway.
const DEV_HOST = typeof window !== 'undefined' && /pages\.dev$|^localhost$|^127\.0\.0\.1$/.test(window.location.hostname)
const DEV_PORTAL = DEV_HOST && /^\/(partners|supplier|resellers)(\/|$)/.exec(window.location.pathname)
export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { storageKey: DEV_PORTAL ? `sb-zrdmzmhogykhtrvjdqko-auth-token-${DEV_PORTAL[1]}` : 'sb-zrdmzmhogykhtrvjdqko-auth-token' },
})

// Master Dashboard › Enter opens a portal with #ne-enter=<one-time token>: trade it for that account's session first
export async function consumeEnterLink() {
  if (typeof window === 'undefined') return
  const m = /[#&]ne-enter=([^&]+)/.exec(window.location.hash || '')
  if (!m) return
  history.replaceState(null, '', window.location.pathname + window.location.search)
  try {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
    await supabase.auth.verifyOtp({ token_hash: decodeURIComponent(m[1]), type: 'magiclink' })
  } catch { /* an old or used link: the portal shows its sign-in */ }
}
