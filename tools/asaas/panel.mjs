// Iniciado por runtime.py somente com o PocketBase efêmero e o provedor simulado.
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import assert from 'node:assert/strict'

const backend = process.env.VITE_POCKETBASE_URL
assert.match(backend, /^http:\/\/127\.0\.0\.1:\d+$/)
const server = await createServer({
  server: { host: '127.0.0.1', port: 14176, strictPort: true, hmr: false },
})
await server.listen()
const origin = 'http://127.0.0.1:14176'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
})
try {
  for (const role of ['merchant', 'admin']) {
    const page = await browser.newPage({
      viewport: role === 'merchant' ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    })
    await page.route('**/*', (route) =>
      [origin, backend].includes(new URL(route.request().url()).origin)
        ? route.continue()
        : route.abort(),
    )
    page.setDefaultTimeout(15000)
    await page.goto(origin + '/login')
    const id = process.env.TEST_STORE
    await page.locator('#email').fill((role === 'admin' ? 'admin' : id) + '@example.invalid')
    await page.locator('#password').fill(process.env.TEST_PASS)
    await page.getByRole('button', { name: 'Acessar Plataforma' }).click()
    if (role === 'admin') {
      await page.waitForURL(origin + '/admin')
      await page.goto(origin + '/admin/gestao-mensalidades')
      await page.locator('#billing-store').selectOption(id)
    }
    await page.getByText(/Pagamento confirmado · Acesso comercial liberado/).waitFor()
    await page.getByRole('button', { name: 'Cancelar recorrência' }).waitFor()
    for (const price of ['39,90', '109,90', '209,90', '379,90'])
      await page.locator('fieldset').getByText(new RegExp(price)).first().waitFor()
    await page.locator('input[value="QUARTERLY"]').check()
    await page.getByRole('button', { name: 'Alterar na renovação' }).waitFor()
    if (role === 'admin') {
      await page.getByText(/Mensal .*MRR.*39,90.*478,80/).waitFor()
      await page.locator('#billing-store').selectOption(process.env.TEST_OTHER)
      await page
        .getByText(/Aguardando confirmação de pagamento · Acesso comercial restrito/)
        .waitFor()
      assert.equal(await page.getByText(/Pagamento confirmado/).count(), 0)
    }
    console.log('PASS painel de assinatura', role)
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
