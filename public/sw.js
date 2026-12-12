/** Cache do PWA limitado a arquivos estáticos públicos servidos sem credenciais. */
const SHELL_CACHE = 'borali-shell-v2'
const OFFLINE_URL = '/offline.html'

const STATIC_FILES = new Map([
  [OFFLINE_URL, /^text\/html$/i],
  ['/manifest.json', /^application\/(manifest\+)?json$/i],
  ['/favicon.svg', /^image\/svg\+xml$/i],
  ['/favicon.ico', /^image\/(x-icon|vnd\.microsoft\.icon)$/i],
  ['/og-image.png', /^image\/png$/i],
  ['/icons/icon-512.svg', /^image\/svg\+xml$/i],
  ['/icons/icon-maskable.svg', /^image\/svg\+xml$/i],
  ...['icon-192', 'icon-512', 'icon-maskable-192', 'icon-maskable-512', 'apple-touch-icon'].map(
    (name) => [`/icons/${name}.png`, /^image\/png$/i],
  ),
])
const BUILD_ASSET = /^\/assets\/[\w.-]+-[\w-]{8}\.(js|css|png|jpe?g|webp|svg|woff2?)$/

function staticType(pathname) {
  if (STATIC_FILES.has(pathname)) return STATIC_FILES.get(pathname)
  const match = BUILD_ASSET.exec(pathname)
  if (!match) return null
  if (match[1] === 'js') return /^(text|application)\/javascript$/i
  if (match[1] === 'css') return /^text\/css$/i
  if (match[1].startsWith('woff')) return /^font\/woff2?$/i
  return /^image\/(png|jpeg|webp|svg\+xml)$/i
}

function cacheable(response, type) {
  const mime = (response.headers.get('Content-Type') || '').split(';')[0].trim()
  const policy = response.headers.get('Cache-Control') || ''
  const vary = response.headers.get('Vary') || ''
  return (
    response.status === 200 &&
    !response.redirected &&
    type.test(mime) &&
    !/\b(private|no-store)\b/i.test(policy) &&
    !/(^|,)\s*(\*|cookie|authorization)\s*(,|$)/i.test(vary)
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const response = await fetch(OFFLINE_URL, {
        credentials: 'omit',
        redirect: 'error',
        cache: 'reload',
      })
      if (!cacheable(response, STATIC_FILES.get(OFFLINE_URL))) {
        throw new Error('Página offline indisponível para cache.')
      }
      const cache = await caches.open(SHELL_CACHE)
      await cache.put(OFFLINE_URL, response)
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && /^borali-(shell|runtime)-/.test(key))
          .map((key) => caches.delete(key)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    request.headers.has('Authorization') ||
    request.headers.has('Cookie') ||
    /^\/(api|backend)(\/|$)/.test(url.pathname)
  )
    return

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request)
        } catch {
          const cache = await caches.open(SHELL_CACHE)
          return (await cache.match(OFFLINE_URL)) || Response.error()
        }
      })(),
    )
    return
  }

  const type = staticType(url.pathname)
  if (!type || url.search || request.headers.has('Range')) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      const cached = await cache.match(request)
      if (cached) return cached
      const response = await fetch(new Request(request, { credentials: 'omit', redirect: 'error' }))
      if (cacheable(response, type)) {
        await cache.put(request, response.clone()).catch(() => {})
      }
      return response
    })(),
  )
})
