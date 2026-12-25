import test from 'node:test'
import assert from 'node:assert/strict'
import { onlyIn, onlyFor } from './onlyOrders.js'
const S = '11111111-1111-4111-8111-111111111111'

test('only the orders of the notification, on their page of their store', () => {
  const o = onlyIn('/courier', `?store=${S}&only=6601,${S},6601`)
  assert.deepEqual(o, { store: S, page: 'courier', ids: ['6601', S] })
  assert.deepEqual(onlyFor(o, 'courier', S), ['6601', S])
  assert.equal(onlyFor(o, 'orders', S), null)
  assert.equal(onlyFor(o, 'courier', 'x'), null)
  assert.equal(onlyFor(null, 'courier', S), null)
})
test('anything else is no filter', () => {
  for (const [p, q] of [['/orders', `?store=${S}`], ['/orders', '?only=1'], ['/orders', '?store=x&only=1'], ['/team', `?store=${S}&only=1`], ['/orders', `?store=${S}&only=a%27b,%20`]]) assert.equal(onlyIn(p, q), null, q)
  assert.equal(onlyIn('/orders', `?store=${S}&only=${Array.from({ length: 90 }, (_, i) => i).join(',')}`).ids.length, 60)
})
