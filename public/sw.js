/**
 * Service Worker do Borali Marketplace (JS puro — servido de public/sw.js).
 *
 * Estratégias:
 *  - Shell estático (assets com hash de build, fontes, imagens): cache-first,
 *    pois são imutáveis. Shell básico offline: /offline.html.
 *  - Informações comerciais dinâmicas (catálogo, lojas, produtos, categorias,
 *    cidades, promoções do PocketBase PÚBLICO): network-first, caindo para o
 *    cache apenas sem conexão.
 *  - PROIBIDO CACHEAR: qualquer chamada autenticada ou de dados sensíveis —
 *    pedidos, estoque, carrinho, endereços, perfil, preços calculados,
 *    informações financeiras, arquivos do painel do lojista e do admin,
 *    settings, auth. Para essas rotas a resposta sempre vem da rede.
 *  - Navegação: network-first, com fallback para shell cacheado ou /offline.html.
 *  - Atualização de versão: o SW novo fica "waiting"; o app avisa o usuário e
 *    só aplica (skipWaiting + reload) com clique explícito em "Atualizar",
 *    nunca durante checkout/onboarding (checagem no lado do app).
 */

const VERSION = 'v1'
const SHELL_CACHE = `borali-shell-${VERSION}`
const RUNTIME_CACHE = `borali-runtime-${VERSION}`
const OFFLINE_URL = '/offline.html'

// Endpoints públicos PocketBase usados para dados COMERCIAIS dinâmicos:
// catálogo, lojas, produtos, categorias, cidades (network-first).
const PUBLIC_PB_READ =
  /\/api\/collections\/(cities|categories|stores|products|store_categories|store_settings)\/records/

// Rotas NUNCA cacheadas (autenticadas ou sensíveis).
const NEVER_CACHE = [
  /\/api\/collections\/users/,
  /\/api\/collections\/orders/,
  /\/api\/collections\/order_items/,
  /\/api\/collections\/stock_movements/,
  /\/api\/collections\/addresses/,
  /\/api\/collections\/carts/,
  /\/api\/collections\/payments/,
  /\/api\/collections\/dues/,
  /\/api\/collections\/audit_log/,
  /\/api\/collections\/_superusers/,
  /\/api\/health/,
  /\/api\/settings/,
  /\/api\/logs/,
  /\/api\/collections\/[a-z_]+\/auth/,
  /\/api\/files\//,
]

function isNeverCache(url) {
  if (url.origin !== self.location.origin) return false
  return NEVER_CACHE.some(function (rx) {
    return rx.test(url.pathname)
  })
}

function isPublicPbRead(request, url) {
  if (request.method !== 'GET') return false
  if (url.origin !== self.location.origin) return false
  // Só cacheia leitura pública: sem Authorization na requisição.
  if (request.headers.has('Authorization')) return false
  return PUBLIC_PB_READ.test(url.pathname)
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname === '/favicon.svg' ||
    url.pathname === '/favicon.ico' ||
    url.pathname === '/og-image.png' ||
    url.pathname === '/manifest.json' ||
    /\.(png|jpg|jpeg|webp|gif|svg|woff2?|ttf|otf|ico)$/i.test(url.pathname)
  )
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    (async function () {
      // Pré-cacheia apenas o shell mínimo: página offline.
      const cache = await caches.open(SHELL_CACHE)
      await cache.add(OFFLINE_URL)
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', function (event) {
  event.waitUntil(
    (async function () {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter(function (k) {
            return k !== SHELL_CACHE && k !== RUNTIME_CACHE
          })
          .map(function (k) {
            return caches.delete(k)
          }),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('fetch', function (event) {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)

  // Rotas autenticadas/sensíveis: SEMPRE rede, sem tocar no cache.
  if (isNeverCache(url)) return

  // 1) Navegação (HTML): network-first, fallback offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async function () {
        try {
          return await fetch(request)
        } catch (err) {
          const cache = await caches.open(SHELL_CACHE)
          const cachedShell = (await cache.match(request.url)) || (await cache.match('/index.html'))
          return cachedShell || (await cache.match(OFFLINE_URL)) || Response.error()
        }
      })(),
    )
    return
  }

  // 2) Catálogo/lojas/produtos públicos: network-first com fallback cache.
  if (isPublicPbRead(request, url)) {
    event.respondWith(
      (async function () {
        const cache = await caches.open(RUNTIME_CACHE)
        try {
          const fresh = await fetch(request)
          if (fresh.ok) cache.put(request, fresh.clone())
          return fresh
        } catch (err) {
          const cached = await cache.match(request)
          return cached || Response.error()
        }
      })(),
    )
    return
  }

  // 3) Assets estáticos (mesma origem): cache-first com atualização em background.
  if (isStaticAsset(url) && url.origin === self.location.origin) {
    event.respondWith(
      (async function () {
        const cache = await caches.open(SHELL_CACHE)
        const cached = await cache.match(request)
        const fetchAndCache = fetch(request)
          .then(function (response) {
            if (response.ok) cache.put(request, response.clone())
            return response
          })
          .catch(function () {
            return undefined
          })
        return cached || (await fetchAndCache) || Response.error()
      })(),
    )
    return
  }
  // Qualquer outra requisição (outra API PB fora da lista, cross-origin etc.):
  // deixa passar direto pela rede, sem cache.
})
