#!/usr/bin/env node
/**
 * Carga demonstrativa opcional para um PocketBase local.
 *
 * Migrações estruturais nunca chamam este arquivo. Aponte PB_URL somente para
 * uma instância descartável e forneça PB_ADMIN_EMAIL/PB_ADMIN_PASSWORD.
 */

const base = (process.env.PB_URL || 'http://127.0.0.1:8090').replace(/\/$/, '')
const email = process.env.PB_ADMIN_EMAIL
const password = process.env.PB_ADMIN_PASSWORD
if (!email || !password) throw new Error('Defina PB_ADMIN_EMAIL e PB_ADMIN_PASSWORD.')

async function request(path, options = {}) {
  const response = await fetch(base + path, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok)
    throw new Error(
      `${options.method || 'GET'} ${path} → ${response.status}: ${JSON.stringify(data)}`,
    )
  return data
}

const admin = await request('/api/collections/_superusers/auth-with-password', {
  method: 'POST',
  body: JSON.stringify({ identity: email, password }),
})
const headers = { authorization: admin.token }

async function list(collection, filter) {
  const query = filter ? `?filter=${encodeURIComponent(filter)}&perPage=1` : '?perPage=1'
  const result = await request(`/api/collections/${collection}/records${query}`, { headers })
  return result.items?.[0] || null
}

async function upsert(collection, filter, body) {
  const existing = await list(collection, filter)
  if (existing) return existing
  return request(`/api/collections/${collection}/records`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
}

const city = await upsert('cities', "slug = 'obidos'", {
  name: 'Óbidos',
  state: 'PA',
  slug: 'obidos',
  is_active: true,
  is_pilot: true,
})
const category = await upsert('categories', "slug = 'mercados-e-mercearias'", {
  name: 'Mercados e mercearias',
  slug: 'mercados-e-mercearias',
  display_order: 1,
  is_active: true,
})

async function ensureUser(identity, name, role) {
  const found = await list('users', `email = '${identity}'`)
  if (found) return found
  return request('/api/collections/users/records', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email: identity,
      password: 'BoraliDemo!2026',
      passwordConfirm: 'BoraliDemo!2026',
      verified: true,
      name,
      role,
    }),
  })
}

const merchant = await ensureUser(
  'comerciante.barbosa@borali.local',
  'Gestor Distribuidora Barbosa',
  'merchant',
)
const merchant2 = await ensureUser(
  'comerciante.mercadinho@borali.local',
  'Comerciante Mercadinho',
  'merchant',
)

async function ensureStore(slug, body, owner) {
  const store = await upsert('stores', `slug = '${slug}'`, {
    ...body,
    slug,
    city_id: city.id,
    category_ids: [category.id],
  })
  await request(`/api/collections/users/records/${owner.id}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ store_id: store.id }),
  })
  await upsert('store_settings', `store_id = '${store.id}'`, {
    store_id: store.id,
    delivery_enabled: true,
    pickup_enabled: true,
    delivery_fee: body.delivery_fee,
    min_order_value: body.min_order_value,
    accepts_pix: true,
    accepts_cash: true,
    accepts_card_on_delivery: true,
  })
  return store
}

const stores = [
  await ensureStore(
    'distribuidora-barbosa',
    {
      name: 'Distribuidora Barbosa',
      status: 'approved',
      is_active: true,
      is_demo: true,
      delivery_type: 'fixed',
      delivery_fee: 5,
      min_order_value: 20,
    },
    merchant,
  ),
  await ensureStore(
    'mercadinho',
    {
      name: 'Mercadinho',
      status: 'approved',
      is_active: true,
      is_demo: true,
      delivery_type: 'fixed',
      delivery_fee: 4,
      min_order_value: 15,
    },
    merchant2,
  ),
]

const demoProducts = [
  ['Água Mineral 500ml sem gás', stores[0], 3, 2.5, 120, '7890001000101'],
  ['Refrigerante Guaraná 2L', stores[0], 9.5, 8.9, 60, '7890001000103'],
  ['Cerveja Pilsen Lata 350ml [DEMO]', stores[0], 48, 44.9, 30, '7890001000104'],
  ['Café Torrado e Moído 250g', stores[1], 11.5, 9.9, 40, '7890002000201'],
  ['Farinha de Mandioca Torrada 1kg', stores[1], 8, 0, 80, '7890002000202'],
  ['Leite Integral UHT 1L', stores[1], 6.8, 6.2, 50, '7890002000203'],
]
for (const [name, store, price, promo_price, stock, barcode] of demoProducts) {
  await upsert('products', `store_id = '${store.id}' && barcode = '${barcode}'`, {
    store_id: store.id,
    category_id: category.id,
    name: `[DEMO] ${name}`,
    description: 'Carga demonstrativa local.',
    brand: 'Marca Piloto',
    unit: 'un',
    price,
    promo_price,
    stock,
    track_stock: true,
    is_available: true,
    barcode,
    is_demo: true,
    status: 'active',
    variations: [],
    complements: [],
  })
}

console.log(
  `Seed demonstrativo concluído em ${base}: cidade=${city.id}, lojas=${stores.length}, produtos=${demoProducts.length}`,
)
