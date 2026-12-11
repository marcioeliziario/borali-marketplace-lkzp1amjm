#!/usr/bin/env node
/**
 * SUITE DE HOMOLOGAÇÃO EXTERNA — backend de pedidos do Borali.
 *
 * HTTP puro (fetch nativo do Node >= 18), sem JSVM, sem SDK.
 * Autentica SOMENTE pelo fluxo oficial:
 *   - usuários: POST /api/collections/users/auth-with-password
 *   - admin:    POST /api/collections/_superusers/auth-with-password
 *               (fallback: /api/admins/auth-with-password para PB <= 0.22)
 *
 * Uso:
 *   PB_URL=http://127.0.0.1:8090 \
 *   PB_ADMIN_EMAIL=admin@local.test PB_ADMIN_PASSWORD=<senha-local> \
 *   node tests/homolog/run.js
 *
 * NUNCA aponte PB_URL para produção: os fixtures são criados e apagados
 * (teardown), mas o alvo deve ser sempre um PocketBase LOCAL descartável.
 */

const { adminAuth, userAuth, request, baseUrl } = require('./lib/client')
const fixtures = require('./lib/fixtures')
const { register, runAll } = require('./lib/runner')

const TAG = 'ext-' + Math.random().toString(36).slice(2, 8)

// helpers ---------------------------------------------------------------
const eq = (a, b, tol) =>
  typeof a === 'number' && typeof b === 'number' && tol !== undefined
    ? Math.abs(a - b) <= tol
    : a === b

async function createOrder(customerToken, storeId, idemKey, items, extra) {
  const body = Object.assign(
    {
      store_id: storeId,
      idempotency_key: idemKey,
      items,
      fulfillment_type: 'delivery',
      payment_method: 'pix',
      delivery_address: {
        street: 'Rua da Homologação',
        number: '100',
        complement: '',
        neighborhood: 'Centro',
        reference: '',
        cep: '68000000',
        city_name: 'HMLG',
        state: 'PA',
      },
    },
    extra || {},
  )
  return request('POST', '/backend/v1/borali/orders', { token: customerToken, body })
}

async function getProduct(adminToken, productId) {
  const res = await request('GET', '/api/collections/products/records/' + productId, { adminToken })
  return res.data
}

async function getOrder(adminToken, orderId) {
  const res = await request('GET', '/api/collections/orders/records/' + orderId, { adminToken })
  return res.data
}

async function listHistory(adminToken, orderId) {
  const res = await request(
    'GET',
    '/api/collections/order_status_history/records?filter=(' +
      encodeURIComponent("order_id = '" + orderId + "'") +
      ')&perPage=50&sort=created',
    { adminToken },
  )
  return (res.data && res.data.items) || []
}

async function patchOrderStatus(token, orderId, status, cancelReason) {
  const body = { status }
  if (cancelReason) body.cancel_reason = cancelReason
  return request('PATCH', '/backend/v1/borali/orders/' + orderId + '/status', { token, body })
}

// suite ------------------------------------------------------------------
async function main() {
  console.log('Homologação externa Borali — alvo: ' + baseUrl() + ' (tag ' + TAG + ')')
  console.log('AVISO: rode apenas contra um PocketBase LOCAL descartável.\n')

  const adminToken = await adminAuth()

  // setup limpo (garante estado conhecido mesmo se um run anterior falhar)
  await fixtures.cleanup(adminToken, TAG)
  const fx = await fixtures.setup(adminToken, TAG)
  const { customer1, customer2, merchant, store, products, emails } = fx
  const P = products

  const cust1 = await userAuth(emails.c1, fx.password)
  const cust2 = await userAuth(emails.c2, fx.password)
  const merch = await userAuth(emails.m1, fx.password)
  console.log(
    'fixtures prontos: loja=' + store.id + ' produtos A/B/C, 3 usuários sintéticos\n',
  )

  let orderA1 = null // pedido do cenário 1 (recálculo)
  let orderB1 = null // pedido do cenário 6 (transições)

  // ---------------------------------------------------------------------
  // 1) recálculo de preços e taxas no servidor
  // ---------------------------------------------------------------------
  register('C1', 'Recálculo server-side: valores do cliente são IGNORADOS', async () => {
    const res = await createOrder(cust1.token, store.id, TAG + '-C1', [{ product_id: P.A.id, quantity: 2 }], {
      // tentativa de fraude — deve ser ignorada:
      subtotal: 0.01,
      delivery_fee: 0,
      total: 0.01,
      status: 'delivered',
      customer_name: 'Nome Fraude',
      customer_phone: '111',
    })
    const o = res.data && res.data.order
    orderA1 = o ? o.id : null
    const pass =
      res.status === 200 &&
      o &&
      eq(o.subtotal, 8, 0.01) && // 2 × 4,00 (promo vigente)
      eq(o.delivery_fee, 7.5, 0.01) &&
      eq(o.total, 15.5, 0.01) &&
      o.status === 'awaiting_confirmation' &&
      o.customer_name === 'Cliente Um (HMLG)'
    return {
      pass,
      evidence:
        'HTTP ' + res.status + ' | enviado 0.01/0/0.01 e status=delivered → gravado subtotal=' +
        (o && o.subtotal) + ' fee=' + (o && o.delivery_fee) + ' total=' + (o && o.total) +
        ' status=' + (o && o.status) + ' cliente="' + (o && o.customer_name) + '"',
    }
  })

  // ---------------------------------------------------------------------
  // 2) bloqueio por inadimplência
  // ---------------------------------------------------------------------
  register('C2', 'Loja com mensalidade bloqueada → 403 e pedido não criado', async () => {
    const due = await fixtures.createDue(adminToken, store.id, {
      reference_month: '2099-01',
      status: 'bloqueada',
      amount: 50,
      due_date: '2099-01-15 00:00:00.000Z',
    })
    const res = await createOrder(cust1.token, store.id, TAG + '-C2', [{ product_id: P.C.id, quantity: 1 }])
    await request('DELETE', '/api/collections/merchant_dues/records/' + due.id, { adminToken })
    const orders = await request(
      'GET',
      '/api/collections/orders/records?filter=(' +
        encodeURIComponent("idempotency_key = '" + TAG + '-C2' + "'") +
        ')',
      { adminToken },
    )
    const notCreated = (orders.data && orders.data.totalItems) === 0
    return {
      pass: res.status === 403 && notCreated,
      evidence: 'HTTP ' + res.status + ' "' + res.error + '" | pedidos gravados com a chave: ' +
        (orders.data && orders.data.totalItems) + ' (esperado 0)',
    }
  })

  // ---------------------------------------------------------------------
  // 3) idempotência
  // ---------------------------------------------------------------------
  register('C3', 'Idempotência: mesma chave devolve o MESMO pedido (replay)', async () => {
    const res = await createOrder(cust1.token, store.id, TAG + '-C1', [{ product_id: P.A.id, quantity: 2 }])
    const o = res.data && res.data.order
    const beforeRace = (await getProduct(adminToken, P.A.id)).stock
    const sendRace = () => createOrder(cust1.token, store.id, TAG + '-C3-race', [
      { product_id: P.A.id, quantity: 1 },
    ])
    const [firstRace, secondRace] = await Promise.all([sendRace(), sendRace()])
    const afterRace = (await getProduct(adminToken, P.A.id)).stock
    const sameRaceOrder = firstRace.data?.order?.id && firstRace.data.order.id === secondRace.data?.order?.id
    return {
      pass: res.status === 200 && o && o.id === orderA1 && res.data.idempotent_replay === true &&
        firstRace.status === 200 && secondRace.status === 200 && sameRaceOrder && afterRace === beforeRace - 1,
      evidence: 'Replay HTTP ' + res.status + ' | id=' + (o && o.id) + ' | corrida=' +
        firstRace.status + '/' + secondRace.status + ' mesmo pedido=' + !!sameRaceOrder +
        ' | estoque A ' + beforeRace + '→' + afterRace,
    }
  })

  // ---------------------------------------------------------------------
  // 4) baixa transacional de estoque
  // ---------------------------------------------------------------------
  register('C4', 'Baixa transacional de estoque ao criar pedido', async () => {
    const before = (await getProduct(adminToken, P.B.id)).stock // 5
    const res = await createOrder(cust1.token, store.id, TAG + '-C4', [{ product_id: P.B.id, quantity: 1 }])
    const after = (await getProduct(adminToken, P.B.id)).stock
    const createdOrderId = res.data && res.data.order && res.data.order.id
    const movements = await request(
      'GET',
      '/api/collections/stock_movements/records?filter=(' +
        encodeURIComponent("product_id = '" + P.B.id + "'") +
        ')&perPage=10',
      { adminToken },
    )
    const orderMovements = movements.data && movements.data.items && movements.data.items
      .filter((movement) => movement.order_id === createdOrderId)
      .sort((a, b) => String(b.created).localeCompare(String(a.created)))[0]
    const orderMovementCount = movements.data && movements.data.items
      ? movements.data.items.filter((movement) => movement.order_id === createdOrderId).length
      : 0
    const genericMovementCount = movements.data && movements.data.items
      ? movements.data.items.filter((movement) => !movement.order_id && movement.delta === -1 && movement.result_stock === 4).length
      : 0
    const pass = res.status === 200 && before === 5 && after === 4 && orderMovements &&
      orderMovements.delta === -1 && orderMovements.reason === 'Pedido (baixa automática)' &&
      orderMovementCount === 1 && genericMovementCount === 0
    return {
      pass,
      evidence: 'HTTP ' + res.status + ' | estoque B antes=' + before + ' depois=' + after +
        ' (esperado 5→4) | movimento do pedido delta=' + (orderMovements && orderMovements.delta) +
        ' reason="' + (orderMovements && orderMovements.reason) + '" | movimentos do pedido=' +
        orderMovementCount + ' genéricos=' + genericMovementCount,
    }
  })

  // ---------------------------------------------------------------------
  // 5) concorrência e prevenção de estoque negativo
  // ---------------------------------------------------------------------
  register('C5', 'Concorrência: 5 pedidos paralelos em estoque 3 → só 3 passam', async () => {
    const stockBefore = (await getProduct(adminToken, P.C.id)).stock // 3, track_stock=false no setup
    // garante rastreamento de estoque para este cenário
    await request('PATCH', '/api/collections/products/records/' + P.C.id, {
      adminToken,
      body: { track_stock: true },
    })
    const before = (await getProduct(adminToken, P.C.id)).stock // 3
    const jobs = [1, 2, 3, 4, 5].map((n) =>
      createOrder(cust2.token, store.id, TAG + '-C5-' + n, [{ product_id: P.C.id, quantity: 1 }]),
    )
    const responses = await Promise.all(jobs)
    const ok = responses.filter((r) => r.status === 200)
    const rejected = responses.filter((r) => r.status >= 400)
    const after = (await getProduct(adminToken, P.C.id)).stock
    const pass = before === 3 && ok.length === 3 && rejected.length === 2 && after === 0
    return {
      pass,
      evidence: 'estoque antes=' + before + ' | respostas: ' +
        responses.map((r) => r.status).join(', ') +
        ' → aceitos=' + ok.length + ' rejeitados=' + rejected.length +
        ' | estoque depois=' + after + ' (esperado 0; nunca negativo)' +
        ' (stockBefore=' + stockBefore + ')',
    }
  })

  // ---------------------------------------------------------------------
  // 6) transições de status e persistência
  // ---------------------------------------------------------------------
  register('C6', 'Transições de status válidas persistem e gravam histórico', async () => {
    const res = await createOrder(cust2.token, store.id, TAG + '-C6', [{ product_id: P.B.id, quantity: 1 }])
    orderB1 = res.data && res.data.order && res.data.order.id
    if (!orderB1) return { pass: false, evidence: 'pedido não criado: HTTP ' + res.status + ' ' + res.error }

    const r1 = await patchOrderStatus(merch.token, orderB1, 'confirmed')
    const r2 = await patchOrderStatus(merch.token, orderB1, 'preparing')
    const r3 = await patchOrderStatus(merch.token, orderB1, 'cancelled', '[HMLG] cancelamento C6')
    const invalid = await patchOrderStatus(merch.token, orderB1, 'delivered') // deve ser NEGADA
    const persisted = await getOrder(adminToken, orderB1)
    const history = await listHistory(adminToken, orderB1)
    const transitions = history.map((h) => (h.from_status || '∅') + '→' + h.to_status)
    return {
      pass:
        r1.status === 200 &&
        r2.status === 200 &&
        r3.status === 200 &&
        invalid.status >= 400 &&
        persisted.status === 'cancelled' &&
        history.length >= 4,
      evidence:
        'PATCH confirmed=' + r1.status + ' preparing=' + r2.status + ' cancelled=' + r3.status +
        ' | transição inválida cancelled→delivered: HTTP ' + invalid.status + ' (esperado 4xx)' +
        ' | status persistido=' + persisted.status + ' | histórico=[' + transitions.join(', ') + ']',
    }
  })

  // ---------------------------------------------------------------------
  // 7) isolamento entre clientes e lojistas
  // ---------------------------------------------------------------------
  register('C7', 'Isolamento: cliente B não vê pedido do cliente A; lojista não lista de outra loja', async () => {
    // cliente 2 não pode listar nem ler pedidos do cliente 1
    const list = await request(
      'GET',
      '/api/collections/orders/records?filter=(' +
        encodeURIComponent("idempotency_key = '" + TAG + "-C1'") +
        ')',
      { token: cust2.token },
    )
    const listTotal = list.data && list.data.totalItems
    const one = await request('GET', '/api/collections/orders/records/' + orderA1, { token: cust2.token })

    // pedido de outro lojista: cria uma segunda loja sintética real e tenta
    // alterar o pedido com o token do primeiro lojista.
    const r1 = await patchOrderStatus(merch.token, orderA1, 'confirmed') // lojista é dono da loja → permitido
    const other = await fixtures.setup(adminToken, TAG + '-other')
    const foreignCreate = await createOrder(cust1.token, other.store.id, TAG + '-C7', [
      { product_id: other.products.A.id, quantity: 1 },
    ])
    const foreignId = foreignCreate.data?.order?.id
    if (!foreignId) return { pass: false, evidence: 'pedido da segunda loja falhou: HTTP ' + foreignCreate.status }
    const foreign = await patchOrderStatus(merch.token, foreignId, 'confirmed')
    const foreignRead = await request('GET', '/api/collections/orders/records/' + foreignId, { token: merch.token })
    const replay = await createOrder(cust2.token, store.id, TAG + '-C1', [{ product_id: P.A.id, quantity: 2 }])
    const denied = (status) => status === 403 || status === 404
    return {
      pass: list.status === 200 && listTotal === 0 && (one.status === 404 || one.status === 403) &&
        r1.status === 200 && denied(foreign.status) && denied(foreignRead.status) && replay.status === 403,
      evidence:
        'lista do cliente B: totalItems=' + listTotal + ' | GET pedido alheio=' + one.status +
        ' | replay de chave alheia=' + replay.status + ' | PATCH próprio=' + r1.status +
        ' | PATCH outra loja=' + foreign.status + ' | GET outra loja=' + foreignRead.status,
    }
  })

  // ---------------------------------------------------------------------
  // 8) restauração de estoque em cancelamentos
  // ---------------------------------------------------------------------
  register('C8', 'Cancelamento restaura estoque (5→4→5)', async () => {
    const before = (await getProduct(adminToken, P.B.id)).stock // deve estar 4 (C4 baixou 1; C6 cancelou e restaurou)
    const res = await createOrder(cust1.token, store.id, TAG + '-C8', [{ product_id: P.B.id, quantity: 1 }])
    const orderId = res.data && res.data.order && res.data.order.id
    const afterCreate = (await getProduct(adminToken, P.B.id)).stock
    await patchOrderStatus(merch.token, orderId, 'confirmed')
    await patchOrderStatus(merch.token, orderId, 'cancelled', '[HMLG] cancelamento C8')
    const afterCancel = (await getProduct(adminToken, P.B.id)).stock
    return {
      pass: res.status === 200 && before === 4 && afterCreate === 3 && afterCancel === 4,
      evidence: 'HTTP criação=' + res.status + ' | estoque B: antes=' + before + ' após baixa=' +
        afterCreate + ' após cancelamento=' + afterCancel + ' (esperado 4→3→4)',
    }
  })

  // ---------------------------------------------------------------------
  // 9) bloqueio de acesso direto indevido
  // ---------------------------------------------------------------------
  register('C9', 'Acesso direto indevido: API da coleção orders recusa mutação fora da rota', async () => {
    // cliente tentando criar pedido direto na coleção (bypass da rota)
    const direct = await request('POST', '/api/collections/orders/records', {
      token: cust1.token,
      body: {
        store_id: store.id,
        status: 'delivered',
        subtotal: 1,
        total: 1,
        items: [],
        customer_id: cust1.user.id,
      },
    })
    // cliente tentando mudar status (updateRule permite só staff; cliente só cancela)
    const patch = await patchOrderStatus(cust2.token, orderA1, 'delivered')
    const merchantCreate = await createOrder(
      merch.token,
      store.id,
      TAG + '-C9-merchant-create',
      [{ product_id: P.A.id, quantity: 1 }],
    )
    const oversizedIdempotency = await createOrder(
      cust1.token,
      store.id,
      TAG + '-'.padEnd(101, 'x'),
      [{ product_id: P.A.id, quantity: 1 }],
    )
    // anônimo tentando a rota oficial
    const anon = await request('POST', '/backend/v1/borali/orders', {
      body: { store_id: store.id, idempotency_key: TAG + '-anon', items: [{ product_id: P.A.id, quantity: 1 }] },
    })
    return {
      pass:
        direct.status >= 400 &&
        patch.status >= 400 &&
        merchantCreate.status === 403 &&
        oversizedIdempotency.status === 400 &&
        (anon.status === 401 || anon.status === 403),
      evidence:
        'POST direto na coleção: HTTP ' + direct.status + ' (esperado 403) | PATCH status pelo cliente: HTTP ' +
        patch.status + ' (esperado 403/404) | criação pela rota com token merchant: HTTP ' + merchantCreate.status +
        ' (esperado 403) | chave >100 caracteres: HTTP ' + oversizedIdempotency.status +
        ' (esperado 400) | rota oficial sem login: HTTP ' + anon.status + ' (esperado 401)',
    }
  })

  // ---------------------------------------------------------------------
  // 10) reativação comercial após pagamento
  // ---------------------------------------------------------------------
  register('C10', 'Reativação: bloqueada → 403; paga com paid_at → 200', async () => {
    const due = await fixtures.createDue(adminToken, store.id, {
      reference_month: '2099-02',
      status: 'bloqueada',
      amount: 50,
      due_date: '2099-02-15 00:00:00.000Z',
    })
    const blocked = await createOrder(cust1.token, store.id, TAG + '-C10a', [{ product_id: P.A.id, quantity: 1 }])
    await fixtures.patchDue(adminToken, due.id, { status: 'paga', paid_at: '2099-02-20 00:00:00.000Z' })
    const paid = await createOrder(cust1.token, store.id, TAG + '-C10b', [{ product_id: P.A.id, quantity: 1 }])
    await request('DELETE', '/api/collections/merchant_dues/records/' + due.id, { adminToken })
    return {
      pass: blocked.status === 403 && paid.status === 200,
      evidence: 'bloqueada: HTTP ' + blocked.status + ' | após marcar paga (paid_at): HTTP ' + paid.status +
        ' | ' + (blocked.error || paid.error || ''),
    }
  })

  // ---------------------------------------------------------------------
  // 11) carência de três dias (fuso America/Santarem — comportamento do hook)
  // ---------------------------------------------------------------------
  const hoje = () => {
    // "hoje" no fuso comercial America/Santarem. A conversão por
    // toLocaleString() depende do tzdata/offset local do processo e pode
    // atravessar a meia-noite em execuções próximas de 00:00 UTC. O contrato
    // comercial do hook é UTC-3, então derivamos a data diretamente desse
    // relógio para manter C11 determinístico.
    const now = new Date(Date.now() - 3 * 3600000)
    return {
      ymd: (d) => d.toISOString().slice(0, 10),
      minusDays: (n) => new Date(now.getTime() - n * 86400000),
    }
  }
  const d = hoje()

  register('C11a', 'Carência: due vencida há 2 dias (dentro da carência) → pedido ACEITO', async () => {
    const dueDate = d.ymd(d.minusDays(2)) + ' 12:00:00.000Z'
    const due = await fixtures.createDue(adminToken, store.id, {
      reference_month: '2099-03',
      status: 'a_pagar',
      amount: 50,
      due_date: dueDate,
    })
    const res = await createOrder(cust1.token, store.id, TAG + '-C11a', [{ product_id: P.A.id, quantity: 1 }])
    await request('DELETE', '/api/collections/merchant_dues/records/' + due.id, { adminToken })
    return {
      pass: res.status === 200,
      evidence: 'due_date=' + dueDate + ' (vencida há 2 dias, dentro da carência de 3) → HTTP ' + res.status +
        ' | ' + res.error,
    }
  })

  register('C11b', 'Carência: due vencida há 4 dias (fora da carência) → 403', async () => {
    const dueDate = d.ymd(d.minusDays(4)) + ' 12:00:00.000Z'
    const due = await fixtures.createDue(adminToken, store.id, {
      reference_month: '2099-04',
      status: 'a_pagar',
      amount: 50,
      due_date: dueDate,
    })
    const res = await createOrder(cust1.token, store.id, TAG + '-C11b', [{ product_id: P.A.id, quantity: 1 }])
    await request('DELETE', '/api/collections/merchant_dues/records/' + due.id, { adminToken })
    return {
      pass: res.status === 403,
      evidence: 'due_date=' + dueDate + ' (vencida há 4 dias, fora da carência de 3) → HTTP ' + res.status +
        ' "' + res.error + '"',
    }
  })

  register('C11c', 'Mensalidade isenta vencida não bloqueia a loja', async () => {
    const dueDate = d.ymd(d.minusDays(10)) + ' 12:00:00.000Z'
    const due = await fixtures.createDue(adminToken, store.id, {
      reference_month: '2099-05',
      status: 'a_pagar',
      is_exempt: true,
      amount: 50,
      due_date: dueDate,
    })
    const res = await createOrder(cust1.token, store.id, TAG + '-C11c', [{ product_id: P.A.id, quantity: 1 }])
    await request('DELETE', '/api/collections/merchant_dues/records/' + due.id, { adminToken })
    return {
      pass: res.status === 200,
      evidence: 'is_exempt=true, due_date=' + dueDate + ' (vencida há 10 dias) → HTTP ' + res.status,
    }
  })

  // ---------------------------------------------------------------------
  // 12) prevenção de restauração duplicada de estoque
  // ---------------------------------------------------------------------
  register('C12', 'Restauração duplicada: cancelar pedido já cancelado não duplica estoque', async () => {
    const stock = (await getProduct(adminToken, P.B.id)).stock // 4
    const res = await createOrder(cust1.token, store.id, TAG + '-C12', [{ product_id: P.B.id, quantity: 1 }])
    const orderId = res.data && res.data.order && res.data.order.id
    await patchOrderStatus(merch.token, orderId, 'confirmed')
    await patchOrderStatus(merch.token, orderId, 'cancelled', '[HMLG] cancelamento C12 (1ª vez)')
    const afterFirst = (await getProduct(adminToken, P.B.id)).stock // 4
    const second = await patchOrderStatus(merch.token, orderId, 'ready_for_pickup') // transição inválida
    const afterInvalid = (await getProduct(adminToken, P.B.id)).stock // 4 (não mexe)
    const movements = await request(
      'GET',
      '/api/collections/stock_movements/records?filter=(' +
        encodeURIComponent("order_id = '" + orderId + "'") +
        ')&perPage=50',
      { adminToken },
    )
    const restores = (movements.data && movements.data.items || []).filter(
      (m) => m.delta > 0 && m.reason === 'Pedido cancelado (restauração)',
    )
    return {
      pass:
        res.status === 200 &&
        stock === 4 &&
        afterFirst === 4 &&
        afterInvalid === 4 &&
        second.status >= 400 &&
        restores.length === 1,
      evidence:
        'estoque antes=' + stock + ' após 1º cancelamento=' + afterFirst +
        ' | 2º PATCH (cancelled→ready_for_pickup): HTTP ' + second.status + ' (esperado 4xx)' +
        ' | estoque após tentativa=' + afterInvalid + ' | movimentações de restauração do pedido=' +
        restores.length + ' (esperado 1)',
    }
  })

  // ---------------------------------------------------------------------
  // 13) rollback integral de pedido com múltiplos itens
  // ---------------------------------------------------------------------
  register('C13', 'Rollback: falha no segundo item não baixa o primeiro', async () => {
    const beforeA = (await getProduct(adminToken, P.A.id)).stock
    const beforeB = (await getProduct(adminToken, P.B.id)).stock
    const idem = TAG + '-C13-rollback'
    const res = await createOrder(cust1.token, store.id, idem, [
      { product_id: P.A.id, quantity: 1 },
      { product_id: P.B.id, quantity: 999 },
    ])
    const afterA = (await getProduct(adminToken, P.A.id)).stock
    const afterB = (await getProduct(adminToken, P.B.id)).stock
    const orders = await request(
      'GET',
      '/api/collections/orders/records?filter=' + encodeURIComponent("idempotency_key = '" + idem + "'"),
      { adminToken },
    )
    const created = orders.data?.totalItems || 0
    return {
      pass: res.status >= 400 && beforeA === afterA && beforeB === afterB && created === 0,
      evidence:
        'HTTP ' + res.status + ' | estoque A ' + beforeA + '→' + afterA + ', B ' + beforeB + '→' + afterB +
        ' | pedidos com a chave=' + created + ' (esperado 0)',
    }
  })

  // ---------------------------------------------------------------------
  // 14) corrida de cancelamento: uma restauração e um histórico
  // ---------------------------------------------------------------------
  register('C14', 'Cancelamento concorrente: restaura uma vez e grava uma transição', async () => {
    const before = (await getProduct(adminToken, P.B.id)).stock
    const res = await createOrder(cust1.token, store.id, TAG + '-C14', [{ product_id: P.B.id, quantity: 1 }])
    const orderId = res.data?.order?.id
    if (!orderId) return { pass: false, evidence: 'criação HTTP=' + res.status }
    const afterCreate = (await getProduct(adminToken, P.B.id)).stock
    await patchOrderStatus(merch.token, orderId, 'confirmed')
    const cancel = (reason) => patchOrderStatus(merch.token, orderId, 'cancelled', reason)
    const [first, second] = await Promise.all([cancel('[HMLG] corrida 1'), cancel('[HMLG] corrida 2')])
    const afterCancel = (await getProduct(adminToken, P.B.id)).stock
    const movements = await request(
      'GET',
      '/api/collections/stock_movements/records?filter=' + encodeURIComponent(
        "order_id = '" + orderId + "' && reason = 'Pedido cancelado (restauração)'",
      ) + '&perPage=50',
      { adminToken },
    )
    const history = await listHistory(adminToken, orderId)
    const cancelledHistory = history.filter((h) => h.to_status === 'cancelled')
    const persisted = await getOrder(adminToken, orderId)
    const oneResponseMayLoseRace = first.status === 200 || second.status === 200
    return {
      pass:
        res.status === 200 && afterCreate === before - 1 && afterCancel === before &&
        oneResponseMayLoseRace && (first.status < 500 && second.status < 500) &&
        (movements.data?.totalItems || 0) === 1 && cancelledHistory.length === 1 &&
        persisted.status === 'cancelled' && persisted.stock_restored === true,
      evidence:
        'criação=' + res.status + ' | cancelamentos=' + first.status + '/' + second.status +
        ' | estoque ' + before + '→' + afterCreate + '→' + afterCancel +
        ' | restaurações=' + (movements.data?.totalItems || 0) +
        ' | históricos cancelled=' + cancelledHistory.length,
    }
  })

  // ---------------------------------------------------------------------
  // 15) ajuste manual concorrente de estoque
  // ---------------------------------------------------------------------
  register('C15', 'Ajuste manual concorrente: nenhum incremento é perdido', async () => {
    const before = (await getProduct(adminToken, P.A.id)).stock
    const adjust = () => request('POST', '/backend/v1/borali/stock/adjust', {
      token: merch.token,
      body: { product_id: P.A.id, delta: 1, reason: '[HMLG] entrada concorrente' },
    })
    const responses = await Promise.all([adjust(), adjust(), adjust(), adjust(), adjust()])
    const after = (await getProduct(adminToken, P.A.id)).stock
    const movements = await request(
      'GET',
      '/api/collections/stock_movements/records?filter=' + encodeURIComponent(
        "product_id = '" + P.A.id + "' && reason = '[HMLG] entrada concorrente'",
      ) + '&perPage=50',
      { adminToken },
    )
    const count = movements.data?.totalItems || 0
    return {
      pass: responses.every((response) => response.status === 200) && after === before + 5 && count === 5,
      evidence: 'respostas=' + responses.map((response) => response.status).join('/') +
        ' | estoque A ' + before + '→' + after + ' | movimentos=' + count,
    }
  })

  // ---------------------------------------------------------------------
  const allPass = await runAll()

  // teardown (sempre roda, PASS ou FAIL) --------------------------------
  // C7 cria uma segunda loja com o sufixo "-other". Faça a limpeza de cada
  // namespace explicitamente para que um teardown interrompido não deixe os
  // fixtures da loja estrangeira no PocketBase descartável.
  const teardownTags = [TAG, TAG + '-other']
  const teardownErrors = []
  for (const teardownTag of teardownTags) {
    try {
      await fixtures.cleanup(adminToken, teardownTag)
      console.log('teardown: fixtures HMLG removidos para ' + teardownTag + '.')
    } catch (err) {
      teardownErrors.push({ tag: teardownTag, message: err && err.message ? err.message : String(err) })
    }
  }
  if (teardownErrors.length) {
    for (const failure of teardownErrors) {
      console.error(
        'teardown FALHOU — remova manualmente os registros com prefixo hmlgext-' +
          failure.tag + ':',
        failure.message,
      )
    }
  } else {
    console.log('teardown: todos os namespaces HMLG removidos (cleanup verificável).')
  }

  process.exit(allPass ? 0 : 1)
}

main().catch((err) => {
  console.error('FALHA GERAL:', err)
  process.exit(1)
})
