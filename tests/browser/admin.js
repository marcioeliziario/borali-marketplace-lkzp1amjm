import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'

const require = createRequire(import.meta.url)
const { adminAuth, baseUrl, request, userAuth } = require('../homolog/lib/client')
const fixtures = require('../homolog/lib/fixtures')
const pb = baseUrl()
const frontend = new URL(process.env.FRONTEND_URL || 'http://127.0.0.1:14174')
assert.equal(frontend.protocol, 'http:')
assert.equal(frontend.hostname, '127.0.0.1')
const superuser = await adminAuth()
const tag = 'admin-' + Date.now().toString(36)

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'],
})

const records = (collection, id = '') => '/api/collections/' + collection + '/records' + (id ? '/' + id : '')
const denied = (status) => [400, 401, 403, 404].includes(status)
const visit = (path) => frontend.origin + path

async function openPage() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.route('**/*', (route) =>
    [frontend.origin, pb].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort(),
  )
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  return page
}

async function login(page, email, password, landing) {
  await page.goto(visit('/login'))
  await page.locator('#email').fill(email)
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: 'Acessar Plataforma' }).click()
  await page.waitForURL(visit(landing))
}

async function createOrder(fx, key) {
  const { token } = await userAuth(fx.emails.c1, fx.password)
  const result = await request('POST', '/backend/v1/borali/orders', {
    token,
    body: {
      store_id: fx.store.id, idempotency_key: tag + key,
      items: [{ product_id: fx.products.C.id, quantity: 1 }],
      fulfillment_type: 'delivery', payment_method: 'pix', delivery_address: fx.deliveryAddress,
    },
  })
  assert.equal(result.status, 200, result.error)
  return result.data.order
}

try {
  const fx = await fixtures.setup(superuser, tag)
  const demo = await fixtures.setup(superuser, tag + '-demo')
  const adminEmail = 'hmlgext-' + tag + '-operator@local.test'
  await fixtures.create(superuser, 'users', {
    name: 'Operador sintético', email: adminEmail, role: 'admin',
    password: fx.password, passwordConfirm: fx.password,
  })
  const { token: operatorToken } = await userAuth(adminEmail, fx.password)
  const { token: merchantToken } = await userAuth(fx.emails.m1, fx.password)
  const { token: customerToken } = await userAuth(fx.emails.c1, fx.password)
  const markDemo = await request('PATCH', records('stores', demo.store.id), {
    adminToken: superuser, body: { is_demo: true },
  })
  assert.equal(markDemo.status, 200)
  const order = await createOrder(fx, '-real')
  const demoOrder = await createOrder(demo, '-demo')
  const due = await fixtures.createDue(superuser, fx.store.id, {
    status: 'a_pagar', amount: 61, reference_month: '2099-01',
    due_date: '2099-01-10 12:00:00.000Z',
  })
  const demoDue = await fixtures.createDue(superuser, demo.store.id, {
    status: 'a_pagar', amount: 97, reference_month: '2099-01',
    due_date: '2099-01-10 12:00:00.000Z',
  })

  for (const [email, actor] of [[null, {}], [fx.emails.c1, { token: customerToken }],
    [fx.emails.m1, { token: merchantToken }]]) {
    const page = await openPage()
    try {
      if (email) await login(page, email, fx.password, email === fx.emails.m1 ? '/painel-lojista' : '/obidos')
      if (email === fx.emails.m1) {
        const summary = page.getByRole('region', { name: 'Resumo operacional da loja' })
        await summary.getByText('A pagar', { exact: true }).waitFor()
        await summary.getByText(/61,00/).waitFor()
        assert.equal(await summary.getByText(/97,00/).count(), 0)
      }
      const privateReads = []
      page.on('request', (req) => {
        if (req.method() === 'GET' && /\/api\/collections\/(orders|merchant_dues|audit_log)\/records/.test(req.url())) {
          privateReads.push(req.url())
        }
      })
      for (const path of ['/admin/relatorios', '/admin/pedidos']) {
        await page.goto(visit(path))
        await page.waitForURL(visit('/login'))
      }
      assert.equal(await page.getByRole('button', { name: 'Abrir busca global' }).count(), 0)
      assert.deepEqual(privateReads, [])
      assert.ok(denied((await request('GET', records('merchant_dues', demoDue.id), actor)).status))
      assert.ok(denied((await request('PATCH', records('stores', fx.store.id), {
        ...actor, body: { status: 'suspended' },
      })).status))
    } finally {
      await page.context().close()
    }
  }

  assert.equal((await request('GET', records('merchant_dues', due.id), { token: merchantToken })).status, 200)
  assert.ok(denied((await request('GET', records('users', fx.customer2.id), { token: operatorToken })).status))
  assert.equal((await request('PATCH', records('stores', fx.store.id), {
    token: merchantToken, body: { description: 'Descrição sintética do lojista' },
  })).status, 200)
  console.log('PASS permissões UI/API de visitante, cliente, lojista e admin; mensalidade restrita à loja')

  const admin = await openPage()
  const errors = []
  admin.on('pageerror', (error) => errors.push(error.message))
  try {
    await login(admin, adminEmail, fx.password, '/admin')
    await admin.getByRole('button', { name: 'Abrir busca global' }).click()
    const input = admin.getByRole('searchbox', { name: 'Termo de busca administrativa' })
    await input.fill(order.order_number)
    await admin.getByRole('option', { name: new RegExp(order.order_number) }).waitFor()
    await input.press('Enter')
    await admin.waitForURL(visit('/admin/pedidos'))

    await admin.getByRole('button', { name: /^Pendências administrativas/ }).click()
    const notifications = admin.getByRole('dialog', { name: 'Pendências administrativas' })
    const awaiting = notifications.getByRole('button', { name: /Pedidos aguardando confirmação/ })
    await awaiting.getByText('#' + order.order_number, { exact: false }).waitFor()
    assert.equal(await awaiting.getByText('#' + demoOrder.order_number, { exact: false }).count(), 0)
    await notifications.getByRole('button', { name: 'Atualizar pendências' }).click()
    await awaiting.click()
    await admin.waitForURL(visit('/admin/pedidos'))

    await admin.goto(visit('/admin/relatorios'))
    await admin.getByRole('heading', { name: 'Relatórios analíticos' }).waitFor()
    await admin.getByText(fx.store.name, { exact: true }).first().waitFor()
    const downloaded = admin.waitForEvent('download')
    await admin.getByRole('button', { name: 'CSV completo' }).click()
    const csv = await readFile(await (await downloaded).path(), 'utf8')
    assert.match(csv, /Inadimplência por estabelecimento/)
    assert.ok(csv.includes(fx.store.name))
    assert.ok(!csv.includes(demo.store.name))
    console.log('PASS busca, pendências com atualização, relatórios analíticos e CSV sem lojas demo')

    await admin.goto(visit('/admin/estabelecimentos'))
    const row = admin.getByRole('row').filter({ has: admin.getByText(fx.store.name, { exact: true }) }).filter({ visible: true })
    await row.getByRole('button', { name: 'Suspender', exact: true }).click()
    await admin.getByRole('button', { name: 'Suspender agora' }).click()
    await row.getByText('Suspenso', { exact: true }).waitFor()
    assert.ok(denied((await request('PATCH', records('stores', fx.store.id), {
      token: merchantToken, body: { status: 'approved', is_active: true },
    })).status))
    await row.getByRole('button', { name: 'Aprovar', exact: true }).click()
    await admin.getByRole('button', { name: 'Aprovar agora' }).click()
    await row.getByRole('button', { name: 'Suspender', exact: true }).waitFor()
    const persisted = await request('GET', records('stores', fx.store.id), { token: operatorToken })
    assert.equal(persisted.data?.status, 'approved')
    assert.deepEqual(errors, [])
    console.log('PASS confirmação e persistência de suspensão/aprovação por admin de aplicação')
  } finally {
    await admin.context().close()
  }
} finally {
  await browser.close()
  await fixtures.cleanup(superuser, tag + '-demo')
  await fixtures.cleanup(superuser, tag)
}
