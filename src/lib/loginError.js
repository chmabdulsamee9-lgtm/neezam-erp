// What a refused sign-in really means. "Wrong password" only when the login server said so: on 2026-12-25 our worker was over
// Cloudflare's daily limit and everybody was told their (right) password was wrong.
/** @returns {'wrong'|'busy'|'server'} */
export function loginErrorKind(error) {
  const status = Number(error?.status) || 0
  const code = String(error?.code || '')
  if (code === 'invalid_credentials' || code === 'validation_failed' || status === 400 || status === 422) return 'wrong'
  if (code.startsWith('over_') || (status === 429 && code)) return 'busy'
  return 'server'
}

const TEXT = {
  wrong: ['Email ya password galat hai!', 'Wrong email or password.'],
  busy: ['Bohat zyada koshishein ho gayin. Chand minute baad dobara karein.', 'Too many tries. Please try again in a few minutes.'],
  server: ['Server se rabta nahi ho raha. Aap ka password galat nahi, thori der baad dobara koshish karein.', 'The server cannot be reached. This is not about your password, please try again shortly.'],
}
export const loginErrorText = (error, lang = 'ur') => TEXT[loginErrorKind(error)][lang === 'en' ? 1 : 0]
