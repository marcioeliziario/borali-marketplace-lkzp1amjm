import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const origin = 'http://127.0.0.1:14174'
const events = new Map()
const storage = new Map([['borali-runtime-v1', new Map()], ['unrelated', new Map()]])
let skipCalls = 0
let fetchCalls = 0
let response = () => new Response('offline', { headers: { 'Content-Type': 'text/html' } })
const key = (input) => typeof input === 'string' ? new URL(input, origin).href : input.url
const scope = {
  URL, Response, Request,
  fetch: async (request, options) => {
    fetchCalls++
    assert.equal(options?.credentials ?? request.credentials, 'omit')
    assert.equal(options?.redirect ?? request.redirect, 'error')
    return response()
  },
  caches: {
    keys: async () => [...storage.keys()],
    delete: async (name) => storage.delete(name),
    open: async (name) => {
      if (!storage.has(name)) storage.set(name, new Map())
      const entries = storage.get(name)
      return {
        match: async (request) => entries.get(key(request)),
        put: async (request, entry) => entries.set(key(request), entry),
      }
    },
  },
  self: {
    location: { origin },
    addEventListener: (name, callback) => events.set(name, callback),
    clients: { claim: async () => {} },
    skipWaiting: async () => { skipCalls++ },
  },
}
vm.runInNewContext(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'), scope)

async function lifecycle(name, data) {
  let pending
  events.get(name)({ data, waitUntil: (task) => { pending = task } })
  await pending
}

function dispatch(path, options) {
  let intercepted
  events.get('fetch')({
    request: new Request(new URL(path, origin), options),
    respondWith: (promise) => { intercepted = promise },
  })
  return intercepted
}

await lifecycle('install')
assert.equal(skipCalls, 0)
await lifecycle('message', { type: 'SKIP_WAITING' })
assert.equal(skipCalls, 1)
await lifecycle('activate')
assert.deepEqual([...storage.keys()].sort(), ['borali-shell-v2', 'unrelated'])
console.log('PASS instalação, atualização por mensagem e limpeza seletiva')

const ignored = [
  ['/api/collections/products/records?fields=price,stock'],
  ['/api/collections/stores/records'],
  ['/api/collections/orders/records'],
  ['/api/collections/customer_addresses/records'],
  ['/api/files/user/photo.png'],
  ['/backend/v1/borali/orders'],
  ['/backend/v1/borali/orders', { method: 'POST' }],
  ['/assets/summary.svg'],
  ['/icons/icon-512.png?token=synthetic'],
  ['/icons/icon-512.png', { headers: { Authorization: 'synthetic' } }],
  ['/icons/icon-512.png', { headers: { Cookie: 'user=synthetic' } }],
  ['http://127.0.0.1:18093/icons/icon-512.png'],
]
for (const [pathname, options] of ignored) {
  assert.equal(dispatch(pathname, options), undefined, pathname)
}
assert.equal(fetchCalls, 1)
console.log('PASS somente arquivos estáticos públicos elegíveis entram no cache')

const image = '/icons/icon-512.png'
for (const headers of [
  { 'Content-Type': 'text/html' },
  { 'Content-Type': 'image/png', 'Cache-Control': 'private' },
  { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' },
  { 'Content-Type': 'image/png', Vary: 'Origin, Cookie' },
  { 'Content-Type': 'image/png', Vary: 'Authorization' },
]) {
  response = () => new Response('fixture', { headers })
  await dispatch(image)
  assert.ok(!storage.get('borali-shell-v2').has(origin + image), JSON.stringify(headers))
}
response = () => new Response('public icon', { headers: { 'Content-Type': 'image/png' } })
assert.equal(await (await dispatch(image)).text(), 'public icon')
response = () => { throw new Error('offline') }
assert.equal(await (await dispatch(image)).text(), 'public icon')
console.log('PASS MIME, privacidade e reutilização offline de arquivo estático')
