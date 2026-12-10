/**
 * BORALI — PROBE de HOMOLOGAÇÃO dos PEDIDOS (Onda 2A)
 *
 * Padrão das homologações anteriores: cron TEMPORÁRIO com AUTOLIMPEZA
 * (cronRemove na 1ª execução; o agenda para ~1 min após o deploy para rodar
 * imediatamente). Exercita as rotas REAIS por HTTP ($http.send contra o URL
 * público do preview — meta.appURL é undefined nesta instância) autenticando
 * com record.newAuthToken() (login self-call não devolve token no JSVM).
 *
 * Resultado: console.log (stream crons) + resumo consolidado em audit_log
 * (action='homolog.orders'), servido por GET /backend/v1/borali/homolog/orders/results.
 *
 * IMPORTANTE (JSVM): TODAS as funções usadas num callback estão declaradas
 * INLINE nele — nada de top-level referenciado de dentro do callback.
 * Depois da execução este arquivo é reescrito SEM o cron (só a rota de leitura).
 */

// Agenda para ~120s após o carregamento do hook (roda 1x e se remove)
const _probe = new Date(Date.now() + 120000)
const _probeSched = String(_probe.getUTCMinutes()) + ' ' + String(_probe.getUTCHours()) + ' * * *'

cronAdd('homolog_orders_probe', _probeSched, () => {
  // Autolimpeza imediata: o cron já não existe no agendador
  try {
    cronRemove('homolog_orders_probe')
  } catch (_) {}

  const BASE = 'https://borali-marketplace-4248f.shrd01.internal.goskip.dev'
  const results = []
  const add = (id, name, pass, detail) => {
    results.push({ id: id, name: name, pass: !!pass, detail: String(detail || '') })
    console.log(
      '[homolog-orders] ' + id + ' ' + (pass ? 'PASS' : 'FAIL') + ' — ' + String(detail || ''),
    )
  }
  const nowIso = new Date().toISOString()
  const tag = 'H' + Math.floor(Date.now() / 1000).toString(36)

  // ---------- helper HTTP (INLINE) ----------
  const http = (method, path, token, bodyObj) => {
    const res = $http.send({
      url: BASE + path,
      method: method,
      headers: token ? { Authorization: token } : {},
      timeout: 30,
      body: bodyObj ? JSON.stringify(bodyObj) : '',
    })
    const status = res.statusCode != null ? res.statusCode : res.status || 0
    let data = res.json || null
    if (!data && typeof res.body === 'string' && res.body) {
      try {
        data = JSON.parse(res.body)
      } catch (_) {
        data = null
      }
    }
    let errMsg = ''
    if (status >= 400 && data && data.message) errMsg = data.message
    return { status: status, data: data, error: errMsg }
  }
  const createOrder = (token, body) => http('POST', '/backend/v1/borali/orders', token, body)

  // ------------------------------------------------------------------
  // SETUP — fixtures HMLG (loja, settings, 2 produtos, cliente, lojista)
  // ------------------------------------------------------------------
  let storeId = ''
  let customerId = ''
  let merchantId = ''
  let otherId = ''
  let prodA = ''
  let prodB = ''
  try {
    $app.runInTransaction((txApp) => {
      const city = txApp.findFirstRecordByFilter('cities', 'is_active = true', '')
      const storeCol = txApp.findCollectionByNameOrId('stores')
      const store = new Record(storeCol)
      store.set('name', '[HMLG2A] Loja de Pedidos ' + tag)
      store.set('slug', 'hmlg2a-' + tag.toLowerCase())
      store.set('city_id', city.get('id'))
      store.set('status', 'approved')
      store.set('is_active', true)
      store.set('delivery_type', 'fixed')
      store.set('delivery_fee', 7.5)
      store.set('min_order_value', 5)
      store.set('accepts_pix', true)
      store.set('accepts_cash', true)
      txApp.save(store)
      storeId = store.get('id')

      // settings determinísticas (o hook também faz backfill; aqui garantimos)
      const stCol = txApp.findCollectionByNameOrId('store_settings')
      const st = new Record(stCol)
      st.set('store_id', storeId)
      st.set('delivery_enabled', true)
      st.set('pickup_enabled', true)
      st.set('delivery_fee', 7.5)
      st.set('free_delivery_min', 0)
      st.set('min_order_value', 5)
      st.set('accepts_pix', true)
      st.set('accepts_cash', true)
      st.set('accepts_card_on_delivery', true)
      txApp.save(st)

      const prodCol = txApp.findCollectionByNameOrId('products')
      const pA = new Record(prodCol)
      pA.set('store_id', storeId)
      pA.set('name', '[HMLG2A] Refrigerante')
      pA.set('unit', 'un')
      pA.set('price', 5.0)
      pA.set('promo_price', 4.0) // promo SEM período = ativa (padrão do catálogo)
      pA.set('stock', 10)
      pA.set('track_stock', true)
      pA.set('status', 'active')
      pA.set('is_available', true)
      txApp.save(pA)
      prodA = pA.get('id')

      const pB = new Record(prodCol)
      pB.set('store_id', storeId)
      pB.set('name', '[HMLG2A] Farinha kg')
      pB.set('unit', 'kg')
      pB.set('price', 12.0)
      pB.set('stock', 5)
      pB.set('track_stock', true)
      pB.set('status', 'active')
      pB.set('is_available', true)
      txApp.save(pB)
      prodB = pB.get('id')

      const mkUser = (email, role, sid) => {
        const uCol = txApp.findCollectionByNameOrId('users')
        const u = new Record(uCol)
        u.set('email', email)
        u.set('name', 'Probe ' + role)
        u.set('phone', '93 9999-' + String(Math.floor(Math.random() * 9000) + 1000))
        u.set('role', role)
        if (sid) u.set('store_id', sid)
        u.setPassword('Hmlg2a!Probe#2026')
        u.set('verified', true)
        txApp.save(u)
        return u
      }
      const cust = mkUser('probe2a-c-' + tag.toLowerCase() + '@borali.test', 'customer', '')
      customerId = cust.get('id')
      const merch = mkUser('probe2a-m-' + tag.toLowerCase() + '@borali.test', 'merchant', storeId)
      merchantId = merch.get('id')
      const other = mkUser('probe2a-o-' + tag.toLowerCase() + '@borali.test', 'customer', '')
      otherId = other.get('id')
    })
  } catch (err) {
    add('SETUP', 'Fixtures da loja/produtos/usuários', false, '' + err)
    throw err
  }
  console.log(
    '[homolog-orders] tag=' + tag + ' store=' + storeId + ' prodA=' + prodA + ' prodB=' + prodB,
  )

  const custToken = $app.findRecordById('users', customerId).newAuthToken()
  const merchToken = $app.findRecordById('users', merchantId).newAuthToken()
  const otherToken = $app.findRecordById('users', otherId).newAuthToken()

  const addr = { street: 'Rua Teste', number: '10', neighborhood: 'Centro' }

  // ------------------------------------------------------------------
  // F0 — controle: servidor acessível
  // ------------------------------------------------------------------
  try {
    const h = http('GET', '/api/health', '', null)
    add('F0', 'Controle de conectividade (/api/health)', h.status === 200, 'status=' + h.status)
  } catch (err) {
    add('F0', 'Controle de conectividade', false, '' + err)
  }

  // ------------------------------------------------------------------
  // F1 — RECÁLCULO: fraude de preço no corpo é IGNORADA
  // Esperado: subtotal 2×4,00 (promo) = 8,00; frete 7,50; total 15,50
  // ------------------------------------------------------------------
  let order1Id = ''
  try {
    const res = createOrder(custToken, {
      store_id: storeId,
      idempotency_key: tag + '-F1',
      items: [{ product_id: prodA, quantity: 2 }],
      fulfillment_type: 'delivery',
      payment_method: 'pix',
      delivery_address: addr,
      // tentativa de FRAUDE — deve ser ignorada:
      subtotal: 0.01,
      delivery_fee: 0,
      total: 0.01,
      customer_name: 'Fulano Fraude',
      status: 'delivered',
    })
    const o = res.data && res.data.order
    order1Id = o ? o.id : ''
    const okTotal =
      res.status === 200 &&
      o &&
      Math.abs(o.subtotal - 8) < 0.01 &&
      Math.abs(o.delivery_fee - 7.5) < 0.01 &&
      Math.abs(o.total - 15.5) < 0.01 &&
      o.status === 'awaiting_confirmation'
    add(
      'F1',
      'Recálculo server-side ignora valores do cliente',
      okTotal,
      'status=' +
        res.status +
        ' enviado 0.01/0/0.01 → gravado subtotal=' +
        (o && o.subtotal) +
        ' fee=' +
        (o && o.delivery_fee) +
        ' total=' +
        (o && o.total) +
        ' status=' +
        (o && o.status) +
        ' ' +
        res.error,
    )
  } catch (err) {
    add('F1', 'Recálculo server-side', false, '' + err)
  }

  // ------------------------------------------------------------------
  // F2 — IDEMPOTÊNCIA: mesma chave → MESMO pedido, replay=true
  // ------------------------------------------------------------------
  try {
    const res = createOrder(custToken, {
      store_id: storeId,
      idempotency_key: tag + '-F1',
      items: [{ product_id: prodA, quantity: 2 }],
      fulfillment_type: 'delivery',
      payment_method: 'pix',
      delivery_address: addr,
    })
    const o = res.data && res.data.order
    add(
      'F2',
      'Idempotência (mesma chave → mesmo pedido)',
      res.status === 200 && o && o.id === order1Id && res.data.idempotent_replay === true,
      'status=' +
        res.status +
        ' id=' +
        (o && o.id) +
        ' replay=' +
        (res.data && res.data.idempotent_replay) +
        ' ' +
        res.error,
    )
  } catch (err) {
    add('F2', 'Idempotência', false, '' + err)
  }

  // ------------------------------------------------------------------
  // F3 — ESTOQUE: 999 un de produto com 8 disponíveis → rejeitado, estoque intacto
  // ------------------------------------------------------------------
  try {
    const before = $app.findRecordById('products', prodA).getFloat('stock')
    const res = createOrder(custToken, {
      store_id: storeId,
      idempotency_key: tag + '-F3',
      items: [{ product_id: prodA, quantity: 999 }],
      fulfillment_type: 'delivery',
      payment_method: 'pix',
      delivery_address: addr,
    })
    const after = $app.findRecordById('products', prodA).getFloat('stock')
    add(
      'F3',
      'Estoque insuficiente rejeitado e intacto',
      res.status >= 400 && before === 8 && after === 8,
      'status=' +
        res.status +
        ' estoque antes=' +
        before +
        ' depois=' +
        after +
        ' erro=' +
        res.error,
    )
  } catch (err) {
    add('F3', 'Estoque insuficiente', false, '' + err)
  }

  // ------------------------------------------------------------------
  // F5a — pedido B para a máquina de estados (estoque 5→4)
  // ------------------------------------------------------------------
  let order2Id = ''
  try {
    const res = createOrder(custToken, {
      store_id: storeId,
      idempotency_key: tag + '-F5',
      items: [{ product_id: prodB, quantity: 1 }],
      fulfillment_type: 'delivery',
      payment_method: 'cash',
      delivery_address: addr,
    })
    const o = res.data && res.data.order
    order2Id = o ? o.id : ''
    add(
      'F5a',
      'Pedido B criado (para transições)',
      res.status === 200 && !!order2Id,
      'status=' + res.status + ' id=' + order2Id + ' ' + res.error,
    )
  } catch (err) {
    add('F5a', 'Pedido B', false, '' + err)
  }

  // ------------------------------------------------------------------
  // F5b — TRANSIÇÕES pelo LOJISTA: válidas → history; inválida → rejeitada
  // ------------------------------------------------------------------
  try {
    if (!order2Id) throw new Error('pedido B não criado')
    let ok = true
    const det = []
    const staffPatch = (to, reason) => {
      const body = { status: to }
      if (reason) body.cancel_reason = reason
      return http('PATCH', '/api/collections/orders/records/' + order2Id, merchToken, body)
    }
    // válidas: awaiting → confirmed → preparing → cancelled
    let r = staffPatch('confirmed', '')
    if (r.status !== 200) {
      ok = false
      det.push('confirmed: ' + r.status + ' ' + r.error)
    }
    if (ok) {
      r = staffPatch('preparing', '')
      if (r.status !== 200) {
        ok = false
        det.push('preparing: ' + r.status + ' ' + r.error)
      }
    }
    if (ok) {
      r = staffPatch('cancelled', '[HMLG2A] teste de cancelamento')
      if (r.status !== 200) {
        ok = false
        det.push('cancelled: ' + r.status + ' ' + r.error)
      }
    }
    // inválida: cancelled → delivered deve ser NEGADA
    r = staffPatch('delivered', '')
    const invalidRejected = r.status >= 400
    if (!invalidRejected) {
      ok = false
      det.push('cancelled→delivered ACEITO (BUG) ' + r.status)
    }

    // histórico gravado?
    const hist = $app.findRecordsByFilter(
      'order_status_history',
      'order_id = {:oid}',
      'created',
      0,
      0,
      { oid: order2Id },
    )
    const histRows = []
    for (const h of hist) histRows.push(h.getString('from_status') + '→' + h.getString('to_status'))
    if (hist.length < 4) {
      ok = false
      det.push('history rows=' + hist.length)
    }

    // estoque restaurado no cancelamento? (5 → 4 → 5)
    const stockB = $app.findRecordById('products', prodB).getFloat('stock')
    if (stockB !== 5) {
      ok = false
      det.push('estoque B=' + stockB + ' (esperado 5)')
    }

    add(
      'F5b',
      'Máquina de estados + history + restauração de estoque',
      ok && invalidRejected,
      det.join(' | ') + ' | hist=[' + histRows.join(', ') + '] estoqueB=' + stockB,
    )
  } catch (err) {
    add('F5b', 'Máquina de estados', false, '' + err)
  }

  // ------------------------------------------------------------------
  // F5c — CLIENTE NÃO transiciona (PATCH negado pela updateRule)
  // ------------------------------------------------------------------
  try {
    if (!order1Id) throw new Error('pedido A não criado')
    const r = http('PATCH', '/api/collections/orders/records/' + order1Id, custToken, {
      status: 'delivered',
    })
    add(
      'F5c',
      'Cliente não registra transição',
      r.status === 403 || r.status === 404,
      'status=' + r.status + ' ' + r.error,
    )
  } catch (err) {
    add('F5c', 'Cliente não registra transição', false, '' + err)
  }

  // ------------------------------------------------------------------
  // F4 — BLOQUEIO 403: mensalidade 'bloqueada' → 403, pedido NÃO criado
  // (feita por último para não interferir nos outros casos)
  // ------------------------------------------------------------------
  try {
    $app.runInTransaction((txApp) => {
      const d = new Record(txApp.findCollectionByNameOrId('merchant_dues'))
      d.set('store_id', storeId)
      d.set('reference_month', '2099-12')
      d.set('status', 'bloqueada')
      d.set('amount', 50)
      d.set('due_date', '2099-12-01 00:00:00.000Z')
      txApp.save(d)
    })
    const res = createOrder(custToken, {
      store_id: storeId,
      idempotency_key: tag + '-F4',
      items: [{ product_id: prodA, quantity: 1 }],
      fulfillment_type: 'delivery',
      payment_method: 'pix',
      delivery_address: addr,
    })
    add(
      'F4',
      'Loja com mensalidade bloqueada → 403',
      res.status === 403,
      'status=' + res.status + ' erro=' + res.error,
    )
    // remove a mensalidade de teste
    $app.runInTransaction((txApp) => {
      const recs = txApp.findRecordsByFilter(
        'merchant_dues',
        "store_id = {:sid} && reference_month = '2099-12'",
        '',
        1,
        0,
        { sid: storeId },
      )
      for (const rec of recs) txApp.delete(rec)
    })
  } catch (err) {
    add('F4', 'Loja bloqueada → 403', false, '' + err)
  }

  // ------------------------------------------------------------------
  // F6 — ISOLAMENTO: outro cliente não lista nem lê o pedido
  // ------------------------------------------------------------------
  try {
    if (!order1Id) throw new Error('pedido A não criado')
    const list = http('GET', '/api/collections/orders/records', otherToken, null)
    const total = list.data && list.data.totalItems != null ? list.data.totalItems : -1
    const one = http('GET', '/api/collections/orders/records/' + order1Id, otherToken, null)
    add(
      'F6',
      'Isolamento entre clientes (lista vazia + 404 no pedido alheio)',
      list.status === 200 && total === 0 && (one.status === 404 || one.status === 403),
      'lista status=' + list.status + ' totalItems=' + total + ' | get alheio status=' + one.status,
    )
  } catch (err) {
    add('F6', 'Isolamento entre clientes', false, '' + err)
  }

  // ------------------------------------------------------------------
  // CLEANUP — remove todos os fixtures HMLG
  // ------------------------------------------------------------------
  try {
    $app.runInTransaction((txApp) => {
      const del = (col, filter, params) => {
        const recs = txApp.findRecordsByFilter(col, filter, '', 0, 0, params || null)
        for (const rec of recs) txApp.delete(rec)
      }
      del('orders', 'idempotency_key ~ {:tag}', { tag: tag })
      del('merchant_dues', 'store_id = {:sid}', { sid: storeId })
      del('products', 'store_id = {:sid}', { sid: storeId })
      del('store_settings', 'store_id = {:sid}', { sid: storeId })
      del('stores', 'id = {:sid}', { sid: storeId })
      del('users', 'id ~ {:p1} || id ~ {:p2} || id ~ {:p3}', {
        p1: customerId,
        p2: merchantId,
        p3: otherId,
      })
      console.log('[homolog-orders] cleanup concluído')
    })
  } catch (err) {
    console.log('[homolog-orders] cleanup falhou (fixtures ficam para remoção manual): ' + err)
  }

  // ------------------------------------------------------------------
  // Resumo consolidado → audit_log (action='homolog.orders')
  // ------------------------------------------------------------------
  const pass = results.filter((r) => r.pass).length
  const summary = {
    run_at: nowIso,
    tag: tag,
    total: results.length,
    pass: pass,
    fail: results.length - pass,
    results: results,
  }
  try {
    const col = $app.findCollectionByNameOrId('audit_log')
    const log = new Record(col)
    log.set('action', 'homolog.orders')
    log.set('resource', 'homolog')
    log.set('resource_id', 'orders-onda2a-' + tag)
    log.set('user_email', 'system@homolog')
    log.set('user_role', 'system')
    log.set('details', JSON.stringify(summary))
    $app.save(log)
  } catch (err) {
    console.log('[homolog-orders] falha ao gravar resumo: ' + err)
  }
  console.log('[homolog-orders] RESUMO: ' + pass + '/' + results.length + ' PASS (tag ' + tag + ')')
})

// ---------------------------------------------------------------------------
// Rota de leitura do ÚLTIMO run consolidado (permanece, padrão homologações)
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/borali/homolog/orders/results', (e) => {
  try {
    const recs = $app.findRecordsByFilter(
      'audit_log',
      "action = 'homolog.orders'",
      '-created',
      1,
      0,
    )
    if (!recs || recs.length === 0) {
      return e.json(200, { status: 'pendente', obs: 'nenhum run registrado ainda' })
    }
    let details = recs[0].get('details')
    if (typeof details === 'string') {
      try {
        details = JSON.parse(details)
      } catch (_) {}
    }
    return e.json(200, { id: recs[0].get('id'), created: recs[0].get('created'), details: details })
  } catch (err) {
    return e.json(500, { status: 'erro', obs: '' + err })
  }
})
