import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// appShell.js imports the Supabase client, which needs a browser: take the pure rule out of the file
const src = readFileSync(new URL('./appShell.js', import.meta.url), 'utf8')
const isAppAgent = new Function(`return ${/isAppAgent = (.*)/.exec(src)[1]}`)()

const isPopupAgent = new Function(`return ${/isPopupAgent = (.*)/.exec(src)[1]}`)()
test('the floating window is the app too', () => {
  const ua = 'Chrome/140 Mobile Safari/537.36 eNeezamApp/1.5.0 eNeezamPopup/1'
  assert.deepEqual([isAppAgent(ua), isPopupAgent(ua), isPopupAgent('Chrome/140 eNeezamApp/1.5.0'), isPopupAgent(undefined)], [true, true, false, false])
})

test('only the Android app counts as the app', () => {
  assert.equal(isAppAgent('Mozilla/5.0 (Linux; Android 15; wv) Chrome/140 Mobile Safari/537.36 eNeezamApp/1.1.0'), true)
  assert.equal(isAppAgent('Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537.36'), false)
  assert.equal(isAppAgent(undefined), false)
})
