import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'

const require = createRequire(import.meta.url)
const { adminAuth, baseUrl, request, userAuth } = require('../homolog/lib/client')
const fixtures = require('../homolog/lib/fixtures')
const pb = baseUrl()
const frontend = new URL(process.env.FRONTEND_URL || 'http://127.0.0.1:14174')
assert.equal(frontend.protocol, 'http:')
assert.equal(frontend.hostname, '127.0.0.1')

const adminToken = await adminAuth()
const tag = 'browser-' + Date.now().toString(36)
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'],
})
console.log('Chromium', browser.version())

async function login(page, email, password) {
  await page.locator('#email').fill(email)
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: 'Acessar Plataforma' }).click()
}

try {
  const fx = await fixtures.setup(adminToken, tag)
  const { token } = await userAuth(fx.emails.c1, fx.password)
  const address = await request('POST', '/api/collections/customer_addresses/records', {
    token,
    body: { ...fx.deliveryAddress, user_id: fx.customer1.id, label: 'Endereço sintético', is_default: true },
  })
  assert.equal(address.status, 200, address.error)
  const city = '/' + fx.city.slug
  const store = city + '/' + fx.store.slug
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 500 })
    await context.route('**/*', (route) => {
      const origin = new URL(route.request().url()).origin
      return [frontend.origin, pb].includes(origin) ? route.continue() : route.abort()
    })
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    try {
      const errors = []
      const webOrders = []
      page.on('pageerror', (err) => errors.push(err.stack || err.message))
      page.on('request', (req) => {
        if (req.method() === 'POST' && req.url().endsWith('/backend/v1/borali/orders')) webOrders.push(req.url())
      })
      await page.goto(frontend.origin + '/offline.html')
      await page.evaluate(async () => {
        await (await caches.open('borali-runtime-v1')).put('/api/collections/products/records', new Response('legacy'))
        await caches.open('unrelated-test-cache')
      })
      await page.goto(frontend.origin + store)
      await page.getByRole('heading', { name: 'Produto C (HMLG)' }).waitFor()
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
      const swCache = await page.evaluate(async () => {
        const icons = await fetch('/icons/apple-touch-icon.png')
        const apiPaths = ['/api/collections/products/records', '/api/collections/orders/records',
          '/api/collections/customer_addresses/records', '/backend/v1/borali/orders',
          '/api/unlisted/new-stock.json', '/api/unlisted/customer.png', '/assets/profile.svg']
        for (const path of apiPaths) await fetch(path)
        await fetch('/icons/icon-192.png', { headers: { Authorization: 'synthetic-test-token' } })
        const keys = await caches.keys()
        const entries = await (await caches.open('borali-shell-v2')).keys()
        return { keys, entries: entries.map((entry) => new URL(entry.url).pathname), icon: icons.status }
      })
      assert.equal(swCache.icon, 200)
      assert.ok(swCache.keys.includes('unrelated-test-cache'))
      assert.ok(!swCache.keys.includes('borali-runtime-v1'))
      assert.ok(swCache.entries.includes('/icons/apple-touch-icon.png'))
      assert.ok(swCache.entries.includes('/offline.html'))
      assert.ok(swCache.entries.every((path) => path === '/offline.html' || path === '/icons/apple-touch-icon.png' ||
        path === '/favicon.svg' || /^\/assets\/[^/]+-[\w-]{8}\./.test(path)), JSON.stringify(swCache))

      await page.getByRole('heading', { name: 'Produto C (HMLG)' }).click()
      await page.getByRole('dialog').getByRole('button', { name: /Adicionar/ }).click()
      await page.goto(frontend.origin + '/carrinho')
      await page.getByText('Produto C (HMLG)', { exact: true }).waitFor()
      await page.getByRole('link', { name: 'Finalizar pedido' }).click()
      await page.getByRole('heading', { name: 'Entre para finalizar o pedido' }).waitFor()
      await page.getByRole('link', { name: 'Entrar', exact: true }).last().click()
      await login(page, fx.emails.c1, fx.password)
      await page.waitForURL(frontend.origin + city + '/checkout')
      await page.getByText(/Rua da Homologação/).waitFor()
      await page.getByText('Pix (direto ao estabelecimento)', { exact: true }).click()
      await page.getByRole('button', { name: 'Revisar e confirmar pedido' }).click()
      await page.getByText('A confirmação de pedidos está temporariamente indisponível.', { exact: false }).waitFor()
      assert.deepEqual(webOrders, [])
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))

      await page.goto(frontend.origin + '/painel-lojista/pedidos')
      await page.getByRole('button', { name: 'Ir para o login' }).waitFor()
      await page.goto(frontend.origin + '/admin')
      await page.waitForURL(frontend.origin + '/login')
      await page.goto(frontend.origin + city + '/conta')
      await page.getByRole('button', { name: 'Sair da conta' }).click()
      await page.goto(frontend.origin + city + '/checkout')
      await page.getByRole('heading', { name: 'Entre para finalizar o pedido' }).waitFor()

      await page.goto(frontend.origin + '/login')
      await login(page, fx.emails.m1, fx.password)
      await page.waitForURL(frontend.origin + '/painel-lojista')
      await page.getByRole('region', { name: 'Central de notificações' }).waitFor()
      await page.goto(frontend.origin + '/painel-lojista/pedidos')
      await page.getByRole('region', { name: 'Central de notificações' }).waitFor()
      await page.getByText('Tempo real conectado', { exact: true }).waitFor()
      const order = await request('POST', '/backend/v1/borali/orders', {
        token,
        body: {
          store_id: fx.store.id, idempotency_key: tag + '-' + width,
          items: [{ product_id: fx.products.C.id, quantity: 1 }],
          fulfillment_type: 'delivery', payment_method: 'pix', delivery_address: fx.deliveryAddress,
        },
      })
      assert.equal(order.status, 200, order.error)
      await page.getByText('1 pedido(s) não lido(s)', { exact: true }).waitFor()
      await page.getByText(order.data.order.order_number, { exact: true }).first().waitFor()

      await context.setOffline(true)
      const offlineApi = await page.evaluate(async () => {
        try {
          await fetch('/api/collections/products/records', { cache: 'no-store' })
          return true
        } catch {
          return false
        }
      })
      assert.equal(offlineApi, false)
      await page.reload()
      await page.getByRole('heading', { name: 'Você está sem conexão' }).waitFor()
      assert.deepEqual(errors, [])
      console.log('PASS', width + '×' + height, 'carrinho, login/logout, checkout bloqueado, permissões, realtime e PWA offline')
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
  const addresses = await request('GET', '/api/collections/customer_addresses/records?filter=' +
    encodeURIComponent("label = 'Endereço sintético' && user_id.email ~ '" + tag + "'"), { adminToken })
  for (const address of addresses.data?.items ?? []) {
    await request('DELETE', '/api/collections/customer_addresses/records/' + address.id, { adminToken })
  }
  await fixtures.cleanup(adminToken, tag)
}
