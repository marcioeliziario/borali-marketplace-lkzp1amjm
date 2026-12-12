/**
 * Fixtures sintéticos (setup/teardown via ADMIN API HTTP) para a suíte de
 * homologação externa do Borali. Nada é hardcodado de produção: todos os
 * registros usam o prefixo hmlg + tag e são APAGADOS no teardown.
 */
const { request } = require('./client')

const PREFIX = 'hmlgext'

// ---------------------------------------------------------------- collections
const admin = (method, path, adminToken, body) => request(method, path, { adminToken, body })

async function firstByFilter(adminToken, collection, filter) {
  const res = await request(
    'GET',
    '/api/collections/' +
      collection +
      '/records?filter=(' +
      encodeURIComponent(filter) +
      ')&perPage=1',
    { adminToken },
  )
  const items = res.data && Array.isArray(res.data.items) ? res.data.items : []
  return items.length ? items[0] : null
}

async function create(adminToken, collection, body) {
  const res = await admin('POST', '/api/collections/' + collection + '/records', adminToken, body)
  if (res.status !== 200 && res.status !== 201) {
    throw new Error(
      'criar ' + collection + ' falhou (' + res.status + '): ' +
        res.error + ' ' + JSON.stringify(res.data),
    )
  }
  return res.data
}

// -------------------------------------------------------------------- cleanup
async function cleanup(adminToken, tag) {
  const like = PREFIX + '-' + tag
  // 1) pedidos e dependentes, via idempotency_key e lojas sintéticas
  const stores = await request(
    'GET',
    '/api/collections/stores/records?filter=(' +
      encodeURIComponent("slug ~ '" + like + "'") +
      ')&perPage=50',
    { adminToken },
  )
  const storeIds = ((stores.data && stores.data.items) || []).map((s) => s.id)

  for (const storeId of storeIds) {
    const orders = await request(
      'GET',
      '/api/collections/orders/records?filter=(' +
        encodeURIComponent("store_id = '" + storeId + "'") +
        ')&perPage=200',
      { adminToken },
    )
    for (const o of (orders.data && orders.data.items) || []) {
      const hist = await request(
        'GET',
        '/api/collections/order_status_history/records?filter=(' +
          encodeURIComponent("order_id = '" + o.id + "'") +
          ')&perPage=200',
        { adminToken },
      )
      for (const h of (hist.data && hist.data.items) || []) {
        await admin('DELETE', '/api/collections/order_status_history/records/' + h.id, adminToken)
      }
      const items = await request(
        'GET',
        '/api/collections/order_items/records?filter=(' +
          encodeURIComponent("order_id = '" + o.id + "'") +
          ')&perPage=200',
        { adminToken },
      )
      for (const i of (items.data && items.data.items) || []) {
        await admin('DELETE', '/api/collections/order_items/records/' + i.id, adminToken)
      }
      const movements = await request(
        'GET',
        '/api/collections/stock_movements/records?filter=(' +
          encodeURIComponent("store_id = '" + storeId + "'") +
          ')&perPage=200',
        { adminToken },
      )
      for (const m of (movements.data && movements.data.items) || []) {
        await admin('DELETE', '/api/collections/stock_movements/records/' + m.id, adminToken)
      }
      await admin('DELETE', '/api/collections/orders/records/' + o.id, adminToken)
    }

    // Movimentos manuais não têm order_id; remova o histórico da loja antes
    // de excluir os produtos sintéticos.
    await wipe(adminToken, 'stock_movements', "store_id = '" + storeId + "'")
    await wipe(adminToken, 'merchant_dues', "store_id = '" + storeId + "'")
    await wipe(adminToken, 'store_settings', "store_id = '" + storeId + "'")
    await wipe(adminToken, 'products', "store_id = '" + storeId + "'")
    await admin('DELETE', '/api/collections/stores/records/' + storeId, adminToken)
  }

  // 2) usuários sintéticos (por email)
  await wipe(adminToken, 'users', "email ~ '" + like + "'")
  // cidades e categorias não são alcançadas pela exclusão em cascata das
  // lojas; remova-as explicitamente para que cada rodada seja descartável.
  await wipe(adminToken, 'categories', "slug ~ '" + like + "'")
  await wipe(adminToken, 'cities', "slug ~ '" + like + "'")
}

async function wipe(adminToken, collection, filter) {
  const res = await request(
    'GET',
    '/api/collections/' +
      collection +
      '/records?filter=(' +
      encodeURIComponent(filter) +
      ')&perPage=200',
    { adminToken },
  )
  for (const rec of (res.data && res.data.items) || []) {
    await admin('DELETE', '/api/collections/' + collection + '/records/' + rec.id, adminToken)
  }
}

// ---------------------------------------------------------------------- setup
async function setup(adminToken, tag) {
  const suffix = Date.now().toString(36)
  const email = (n) => PREFIX + '-' + tag + '-' + n + '-' + suffix + '@hmlg.local'
  const slug = (n) => PREFIX + '-' + tag + '-' + n + '-' + suffix

  // cidade + categoria sintéticas (idempotente: reusa se existir)
  const tagName = 'HMLG-EXT-' + tag
  let city = await firstByFilter(adminToken, 'cities', "name = '" + tagName + "'")
  if (!city)
    city = await create(adminToken, 'cities', {
      name: tagName,
      state: 'PA',
      slug: slug('cidade'),
      is_active: true,
      is_pilot: false,
      status: 'active',
    })
  let category = await firstByFilter(adminToken, 'categories', "name = '" + tagName + "'")
  if (!category)
    category = await create(adminToken, 'categories', {
      name: tagName,
      slug: slug('categoria'),
      is_active: true,
    })

  // usuários: cliente 1, cliente 2, lojista
  const password = 'Hmlg' + suffix + '!23'
  const customer1 = await create(adminToken, 'users', {
    email: email('c1'),
    password,
    passwordConfirm: password,
    name: 'Cliente Um (HMLG)',
    role: 'customer',
    phone: '999999901',
  })
  const customer2 = await create(adminToken, 'users', {
    email: email('c2'),
    password,
    passwordConfirm: password,
    name: 'Cliente Dois (HMLG)',
    role: 'customer',
    phone: '999999902',
  })
  const merchant = await create(adminToken, 'users', {
    email: email('m1'),
    password,
    passwordConfirm: password,
    name: 'Lojista (HMLG)',
    role: 'merchant',
    phone: '999999903',
  })

  // loja aprovada e ativa
  const store = await create(adminToken, 'stores', {
    owner_id: merchant.id,
    city_id: city.id,
    name: 'Loja HMLG ' + tag,
    slug: slug('loja'),
    description: 'Loja sintética da suíte externa de homologação',
    status: 'approved',
    is_active: true,
    delivery_type: 'fixed',
    delivery_fee: 7.5,
    min_order_value: 0,
    accepts_pix: true,
    accepts_cash: true,
    accepts_card_on_delivery: true,
    accepts_card_online: false,
  })

  // A relação comercial também precisa estar no perfil do lojista. O
  // PocketBase não deriva users.store_id de stores.owner_id, e as regras de
  // isolamento usam o store_id presente no token autenticado.
  const merchantWithStore = await admin(
    'PATCH',
    '/api/collections/users/records/' + merchant.id,
    adminToken,
    { store_id: store.id },
  )
  if (merchantWithStore.status !== 200) {
    throw new Error(
      'associar lojista à loja falhou (' + merchantWithStore.status + '): ' + merchantWithStore.error,
    )
  }

  // store_settings exigidos pelo hook orders.pb.js
  const settings = await create(adminToken, 'store_settings', {
    store_id: store.id,
    delivery_enabled: true,
    pickup_enabled: false,
    delivery_fee: 7.5,
    free_delivery_min: 0,
    min_order_value: 0,
    accepts_pix: true,
    accepts_cash: true,
    accepts_card_on_delivery: true,
    accepts_card_online: false,
  })

  // produtos: A (promo 4,00 — preço cheio 6,00, estoque 8, rastreia),
  // B (6,00, estoque 5, rastreia), C (estoque 3, sem rastreio)
  const productA = await create(adminToken, 'products', {
    store_id: store.id,
    store_category_id: '',
    category_id: category.id,
    name: 'Produto A (HMLG)',
    description: '',
    price: 6,
    promo_price: 4,
    promo_starts_at: 0,
    promo_ends_at: 0,
    unit: 'un',
    stock: 8,
    track_stock: true,
    status: 'active',
    is_available: true,
  })
  const productB = await create(adminToken, 'products', {
    store_id: store.id,
    store_category_id: '',
    category_id: category.id,
    name: 'Produto B (HMLG)',
    description: '',
    price: 6,
    promo_price: 0,
    unit: 'un',
    stock: 5,
    track_stock: true,
    status: 'active',
    is_available: true,
  })
  const productC = await create(adminToken, 'products', {
    store_id: store.id,
    store_category_id: '',
    category_id: category.id,
    name: 'Produto C (HMLG)',
    description: '',
    price: 3,
    promo_price: 0,
    unit: 'un',
    stock: 3,
    track_stock: false,
    status: 'active',
    is_available: true,
  })

  const products = { A: productA, B: productB, C: productC }
  const deliveryAddress = {
    street: 'Rua da Homologação',
    number: '100',
    complement: '',
    neighborhood: 'Centro',
    reference: '',
    cep: '68000000',
    city_name: tagName,
    state: 'PA',
  }

  return {
    password,
    city,
    category,
    customer1,
    customer2,
    merchant: merchantWithStore.data,
    store,
    settings,
    products,
    deliveryAddress,
    emails: { c1: email('c1'), c2: email('c2'), m1: email('m1') },
  }
}

/** Cria uma mensalidade sintética para a loja (usada nos cenários 2/10/11). */
async function createDue(adminToken, storeId, fields) {
  return create(adminToken, 'merchant_dues', {
    store_id: storeId,
    reference_month: fields.reference_month,
    status: fields.status,
    is_exempt: fields.is_exempt === true,
    amount: fields.amount != null ? fields.amount : 50,
    due_date: fields.due_date,
    ...(fields.paid_at ? { paid_at: fields.paid_at } : {}),
  })
}

/** Atualiza uma mensalidade (ex.: marcar como paga). */
async function patchDue(adminToken, dueId, fields) {
  const res = await admin('PATCH', '/api/collections/merchant_dues/records/' + dueId, adminToken, fields)
  if (res.status !== 200) throw new Error('patch merchant_dues falhou: ' + res.error)
  return res.data
}

module.exports = { PREFIX, setup, cleanup, createDue, patchDue, firstByFilter, create }
