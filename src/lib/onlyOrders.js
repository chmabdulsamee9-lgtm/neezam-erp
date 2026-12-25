// A notification opens Orders or Booked Orders with only the orders it is about: /courier?store=<id>&only=<order ids, comma separated>
const UUID = /^[0-9a-f-]{36}$/
/** { store, page, ids } or null */
export function onlyIn(pathname, search) {
  const p = new URLSearchParams(search), store = p.get('store') || '', page = String(pathname).slice(1)
  const ids = [...new Set((p.get('only') || '').split(','))].filter((x) => /^[\w-]{1,60}$/.test(x)).slice(0, 60)
  return ids.length && UUID.test(store) && (page === 'orders' || page === 'courier') ? { store, page, ids } : null
}
/** the filter is for one page of one store: anywhere else it is over */
export const onlyFor = (only, page, storeId) => (only && only.page === page && only.store === storeId ? only.ids : null)
