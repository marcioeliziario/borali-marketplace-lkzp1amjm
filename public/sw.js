const CACHE_NAME = 'borali-shell-v1'
const PUBLIC_ASSETS = new Set(['/','/index.html','/manifest.json','/favicon.svg','/icons/icon-192.png','/icons/icon-512.png','/icons/apple-touch-icon.png'])

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll([...PUBLIC_ASSETS])))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)

  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  // Never cache API, authenticated, or user-sensitive data.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/backend/') || request.headers.has('authorization')) return

  if (PUBLIC_ASSETS.has(url.pathname)) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request)))
  }
})
