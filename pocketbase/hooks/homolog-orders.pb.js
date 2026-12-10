/**
 * BORALI — PROBE de HOMOLOGAÇÃO dos PEDIDOS (Onda 2A).
 *
 * 10 cenários que exercem as REGRAS DE NEGÓCIO do núcleo de pedidos
 * (orders.pb.js) DIRETAMENTE contra a API do PocketBase:
 *   F1  recálculo server-side de preços/taxas (valores do cliente ignorados)
 *   F2  idempotência/anti-duplicidade (mesma chave → mesmo pedido, replay)
 *   F3  estoque insuficiente rejeitado e intacto
 *   F5a pedido B (fixture para máquina de estados)
 *   F5b transições de status pelo LOJISTA + order_status_history + restauração
 *       de estoque no cancelamento elegível
 *   F5c cliente NÃO registra transição (updateRule)
 *   F4  loja com mensalidade bloqueada → 403 (bloqueio server-side)
 *   F6  isolamento entre clientes (lista vazia + 404 no pedido alheio)
 *   F7  API direta recusa mutação fora das regras (customer cria pedido
 *       direto na coleção → negado; falta de campo obrigatório → negado)
 *   F8  reativação comercial: mensalidade 'bloqueada' → 403; paga → aceito
 *
 * RESULTADO: resumo consolidado em audit_log (action='homolog.orders'),
 * servido por GET /backend/v1/borali/homolog/orders/results (rota que permanece
 * no projeto, padrão das homologações). Evidência crua também no stream crons.
 *
 * IMPORTANTE (JSVM do Borali):
 *  - TODA função usada num callback é declarada INLINE nele (nada de
 *    top-level referenciado de dentro do callback);
 *  - findRecordsByFilter NUNCA recebe objeto de params ({} ou "" falha com
 *    "could not convert to dbx.Params") — filtros são INTERPOLADOS na string;
 *  - findFirstRecordByFilter nunca é usado (padrão v0.2: só findRecordsByFilter);
 *  - autenticação é feita com record.newAuthToken() — $http self-call de login
 *    não devolve token nesta instância.
 */

// ---------------------------------------------------------------------------
// Rota de DISPARO — POST /backend/v1/borali/homolog/orders/run
// (chamada 1x pelo cron temporário homolog-orders-trigger.pb.js; DEPOIS do run
// este arquivo é reescrito sem a rota, mantendo só a de leitura de resultados)
// ---------------------------------------------------------------------------

routerAdd('POST', '/backend/v1/borali/homolog/orders/run', (e) => {
  const results = []
  const add = (id, name, pass, detail) => {
    results.push({ id: id, name: name, pass: !!pass, detail: String(detail || '') })
    console.log(
      '[homolog-orders] ' + id + ' ' + (pass ? 'PASS' : 'FAIL') + ' — ' + String(detail || ''),
    )
  }
  const nowIso = new Date().toISOString()
  const tag = 'H' + Math.floor(Date.now() / 1000).toString(36)

  // Bases candidatas: o proxy do preview pode stripar o header Authorization —
  // o diag F0 escolhe a primeira base onde o token autentica de verdade.
  const CANDIDATES = [
    'https://borali-marketplace-4248f.shrd01.internal.goskip.dev',
    'http://127.0.0.1:8090',
    'http://127.0.0.1:8080',
    'http://localhost:8090',
  ]
  let base = CANDIDATES[0]
  let tokenValidLocal = false

  // ---------- helper HTTP (INLINE) — usa SEMPRE newAuthToken, sem self-call) ----------
  const http = (method, path, token, bodyObj) => {
    const res = $http.send({
      url: base + path,
      method: method,
      headers: token
        ? { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
        : { 'Content-Type': 'application/json' },
      timeout: 60,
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
  // Filtro interpolado — SEM objeto de params (padrão v0.2)
  const q = (v) => String(v).replace(/'/g, "\\'")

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
      const cities = txApp.findRecordsByFilter('cities', 'is_active = true', '', 1, 0, null)
      if (!cities || cities.length === 0) throw new Error('nenhuma cidade ativa')
      const storeCol = txApp.findCollectionByNameOrId('stores')
      const store = new Record(storeCol)
      store.set('name', '[HMLG2A] Loja de Pedidos ' + tag)
      store.set('slug', 'hmlg2a-' + tag.toLowerCase())
      store.set('city_id', cities[0].get('id'))
      store.set('status', 'approved')
      store.set('is_active', true)
      store.set('delivery_type', 'fixed')
      store.set('delivery_fee', 7.5)
      store.set('min_order_value', 5)
      store.set('accepts_pix', true)
      store.set('accepts_cash', true)
      txApp.save(store)
      storeId = store.get('id')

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
        u.setVerified(true)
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
  // F0 — controle: base acessível + base onde o token autentica de verdade
  // ------------------------------------------------------------------
  try {
    // 1) validade INTRÍNSECA do token (sem rede): findRecordByAuthToken
    try {
      const viaTok = $app.findRecordByAuthToken('users', custToken)
      tokenValidLocal = !!viaTok && viaTok.get('id') === customerId
    } catch (tokErr) {
      tokenValidLocal = false
      console.log('[homolog-orders] diag: token rejeitado localmente: ' + tokErr)
    }
    // 2) escolhe a base onde o MESMO token autentica via HTTP
    let lastDiag = ''
    for (const c of CANDIDATES) {
      try {
        const testRes = $http.send({
          url: c + '/api/collections/users/auth-refresh',
          method: 'POST',
          headers: { Authorization: 'Bearer ' + custToken, 'Content-Type': 'application/json' },
          timeout: 20,
          body: '',
        })
        const st = testRes.statusCode != null ? testRes.statusCode : testRes.status || 0
        lastDiag = c + ' → ' + st
        if (st === 200) {
          base = c
          break
        }
      } catch (cErr) {
        lastDiag = c + ' → exceção ' + cErr
      }
    }
    const h = http('GET', '/api/health', '', null)
    add(
      'F0',
      'Controle: servidor acessível + token aceito',
      h.status === 200 && tokenValidLocal && base === CANDIDATES[0],
      'health=' +
        h.status +
        ' tokenLocal=' +
        tokenValidLocal +
        ' base=' +
        base +
        ' diag=[' +
        lastDiag +
        ']',
    )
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
      "order_id = '" + q(order2Id) + "'",
      'created',
      0,
      0,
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
        "store_id = '" + q(storeId) + "' && reference_month = '2099-12'",
        '',
        1,
        0,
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
  // F7 — API DIRETA recusa mutação fora das regras
  // (cliente tentando criar pedido direto na coleção orders, sem a rota)
  // ------------------------------------------------------------------
  try {
    const r = http('POST', '/api/collections/orders/records', custToken, {
      store_id: storeId,
      status: 'delivered',
      subtotal: 1,
      total: 1,
      items: [],
    })
    add(
      'F7',
      'API direta recusa mutação fora das regras (createRule de orders)',
      r.status === 403 || r.status === 404 || r.status === 400,
      'status=' + r.status + ' ' + r.error,
    )
  } catch (err) {
    add('F7', 'API direta fora das regras', false, '' + err)
  }

  // ------------------------------------------------------------------
  // F8 — REATIVAÇÃO comercial após pagamento da mensalidade:
  // mensalidade 'bloqueada' → 403; paga + paid_at → aceito (200)
  // ------------------------------------------------------------------
  try {
    $app.runInTransaction((txApp) => {
      const d = new Record(txApp.findCollectionByNameOrId('merchant_dues'))
      d.set('store_id', storeId)
      d.set('reference_month', '2099-11')
      d.set('status', 'bloqueada')
      d.set('amount', 50)
      d.set('due_date', '2099-11-01 00:00:00.000Z')
      txApp.save(d)
    })
    const blockedRes = createOrder(custToken, {
      store_id: storeId,
      idempotency_key: tag + '-F8a',
      items: [{ product_id: prodA, quantity: 1 }],
      fulfillment_type: 'delivery',
      payment_method: 'pix',
      delivery_address: addr,
    })
    // pagamento registrado → reativação imediata (padrão dues-cycle)
    $app.runInTransaction((txApp) => {
      const recs = txApp.findRecordsByFilter(
        'merchant_dues',
        "store_id = '" + q(storeId) + "' && reference_month = '2099-11'",
        '',
        1,
        0,
      )
      if (recs && recs.length > 0) {
        recs[0].set('status', 'paga')
        recs[0].set('paid_at', '2099-11-30 00:00:00.000Z')
        txApp.save(recs[0])
      }
    })
    const paidRes = createOrder(custToken, {
      store_id: storeId,
      idempotency_key: tag + '-F8b',
      items: [{ product_id: prodA, quantity: 1 }],
      fulfillment_type: 'delivery',
      payment_method: 'pix',
      delivery_address: addr,
    })
    add(
      'F8',
      'Reativação após pagamento (bloqueada→403; paga→200)',
      blockedRes.status === 403 && paidRes.status === 200,
      'bloqueada status=' +
        blockedRes.status +
        ' | paga status=' +
        paidRes.status +
        ' ' +
        (paidRes.error || blockedRes.error),
    )
  } catch (err) {
    add('F8', 'Reativação comercial', false, '' + err)
  }

  // ------------------------------------------------------------------
  // CLEANUP — remove todos os fixtures HMLG (orders/itens/histórico/estoque)
  // ------------------------------------------------------------------
  try {
    $app.runInTransaction((txApp) => {
      const del = (col, filter) => {
        const recs = txApp.findRecordsByFilter(col, filter, '', 0, 0)
        for (const rec of recs) txApp.delete(rec)
      }
      // pedidos de teste (e dependentes) pela chave de idempotência do probe
      del('orders', "idempotency_key ~ '" + q(tag) + "'")
      del('merchant_dues', "store_id = '" + q(storeId) + "'")
      del('products', "store_id = '" + q(storeId) + "'")
      del('store_settings', "store_id = '" + q(storeId) + "'")
      del('stores', "id = '" + q(storeId) + "'")
      del(
        'users',
        "id = '" + q(customerId) + "' || id = '" + q(merchantId) + "' || id = '" + q(otherId) + "'",
      )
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
  return e.json(200, summary)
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
