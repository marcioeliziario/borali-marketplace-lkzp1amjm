/**
 * BORALI — Núcleo de PEDIDOS (Onda 2A): CRIAÇÃO SEGURA no servidor.
 *
 * Rota: POST /backend/v1/borali/orders
 *
 * Regras (nada é confiado ao corpo da requisição):
 *  1. Autenticação obrigatória.
 *  2. BLOQUEIO 403: loja com mensalidade status = 'bloqueada' não recebe novos
 *     pedidos (mesma regra do dues-cycle.pb.js — módulo de mensalidades
 *     intocado).
 *  3. RECÁLCULO TOTAL de preços a partir de products (preço vigente, promoção
 *     com período, variação e complementos declarados no catálogo) e de
 *     store_settings (taxa de entrega, mínimo de pedido, frete grátis,
 *     delivery/pickup habilitados). Valores enviados pelo cliente são
 *     IGNORADOS.
 *  4. ESTOQUE transacional: nenhum produto pode ficar negativo; falha aborta
 *     o pedido inteiro (runInTransaction).
 *  5. IDEMPOTÊNCIA: mesma idempotency_key para a mesma loja retorna o pedido
 *     existente (200 com `idempotent_replay: true`), não cria outro (o
 *     índice único idx_orders_store_idem é a última barreira).
 *  6. Grava order_items (snapshot congelado), order_status_history e audita em
 *     audit_log. Status inicial: awaiting_confirmation.
 *
 * IMPORTANTE (JSVM do PocketBase): callbacks rodam em VM separada — TODAS as
 * funções usadas dentro de um callback estão declaradas INLINE nele (a
 * plataforma rejeita referências a declarações de top-level).
 */

routerAdd(
  'POST',
  '/backend/v1/borali/orders',
  (e) => {
    const info = e.requestInfo() // MÉTODO do RequestEvent (PB v0.36+)
    // Neste JSVM o token autentica (requireAuth passa, auth-refresh = 200), mas
    // info.auth chega VAZIO no handler — usar e.auth como fonte primária.
    const auth = e.auth || (info && info.auth) || null
    if (!auth || !auth.get('id')) {
      throw new UnauthorizedError('Faça login para finalizar o pedido.')
    }

    const role = String(auth.getString('role') || '')
    const body = (info && info.body) || {}
    const storeId = String(body.store_id || '')
    const idempotencyKey = String(body.idempotency_key || '').slice(0, 100)

    if (!storeId) throw new BadRequestError('Estabelecimento não informado.')
    if (!idempotencyKey) {
      throw new BadRequestError('Chave de idempotência obrigatória (idempotency_key).')
    }

    // ------------------------------------------------------------------
    // HELPERS — declarados INLINE no callback (exigência do JSVM do Skip:
    // nada de top-level). Declarados ANTES de qualquer uso (sem TDZ).
    // ------------------------------------------------------------------
    const nowMs = Date.now()
    const toNumber = (v) => {
      const n = Number(v)
      return Number.isFinite(n) ? n : 0
    }
    const round2 = (n) => Math.round(n * 100) / 100
    const isPrivilegedRole = (r) => r === 'admin' || r === 'merchant'
    const uniqueStrings = (arr) => {
      const seen = {}
      const out = []
      for (const s of arr) {
        if (!seen[s]) {
          seen[s] = true
          out.push(s)
        }
      }
      return out
    }
    const filterValue = (value) => String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")
    const readJSON = (rec, field) => {
      try {
        const parsed = JSON.parse(rec.getString(field) || '')
        if (Array.isArray(parsed)) return parsed
        if (parsed && typeof parsed === 'object') return [parsed]
        return []
      } catch (_) {
        return []
      }
    }
    const promoActive = (p) => {
      const price = toNumber(p.get('price'))
      const promo = toNumber(p.get('promo_price'))
      if (!(promo > 0) || promo >= price) return false
      const s = Number(p.get('promo_starts_at'))
      const en = Number(p.get('promo_ends_at'))
      // 0 = sem período; timestamps em segundos viram ms quando pequenos demais
      const startMs = s > 0 && s < 1e12 ? s * 1000 : s
      const endMs = en > 0 && en < 1e12 ? en * 1000 : en
      const startOk = !s || s <= 0 || startMs <= nowMs
      const endOk = !en || en <= 0 || endMs >= nowMs
      return startOk && endOk
    }
    const serializeOrder = (order) => ({
      id: order.get('id'),
      order_number: order.getString('order_number'),
      store_id: order.getString('store_id'),
      customer_id: order.getString('customer_id'),
      customer_name: order.getString('customer_name'),
      customer_phone: order.getString('customer_phone'),
      delivery_address: order.get('delivery_address'),
      payment_method: order.getString('payment_method'),
      subtotal: order.getFloat('subtotal'),
      delivery_fee: order.getFloat('delivery_fee'),
      total: order.getFloat('total'),
      items: order.get('items'),
      status: order.getString('status'),
      status_history: order.get('status_history'),
      notes: order.getString('notes'),
      fulfillment_type: order.getString('fulfillment_type'),
      pickup_name: order.getString('pickup_name'),
      pickup_notes: order.getString('pickup_notes'),
      customer_note: order.getString('customer_note'),
      cancel_reason: order.getString('cancel_reason'),
      idempotency_key: order.getString('idempotency_key'),
      total_items: order.getFloat('total_items'),
      created: order.getString('created'),
      updated: order.getString('updated'),
    })
    // Identificador legível e collision-safe. A antiga implementação contava
    // os pedidos do dia; sob concorrência duas transações calculavam o mesmo
    // sufixo e uma delas falhava no índice UNIQUE de order_number.
    const generateOrderNumber = () => {
      const d = new Date()
      const ymd =
        d.getFullYear() +
        String(d.getMonth() + 1).padStart(2, '0') +
        String(d.getDate()).padStart(2, '0')
      return (
        'BOR-' +
        ymd +
        '-' +
        Date.now().toString(36).slice(-8) +
        '-' +
        Math.random().toString(36).slice(2, 8)
      )
    }
    // Compat com a coluna JSON legada `items` do pedido (leitura pela UI 2B)
    const buildLegacyItemsJson = (list) =>
      list.map((it) => ({
        product_id: it.productId,
        name: it.name,
        unit_price: it.unitPrice,
        quantity: it.quantity,
        total_price: it.lineTotal,
        unit: it.unit,
        variation_key: it.variationKey,
        variation_name: it.variationName,
        complement_names: it.complementNames,
        complement_extra: it.complementExtra,
        notes: it.lineNote,
      }))

    // ------------------------------------------------------------------
    // IDEMPOTÊNCIA: reenvio com a mesma chave devolve o pedido existente
    // ------------------------------------------------------------------
    const findExisting = () => {
      try {
        const rows = $app.findRecordsByFilter(
          'orders',
          "store_id = '" +
            filterValue(storeId) +
            "' && idempotency_key = '" +
            filterValue(idempotencyKey) +
            "'",
          '',
          1,
          0,
          null,
        )
        return rows && rows.length ? rows[0] : null
      } catch (_) {
        return null
      }
    }

    const existing = findExisting()
    if (existing) {
      if (
        !isPrivilegedRole(role) &&
        existing.getString('customer_id') &&
        existing.getString('customer_id') !== auth.get('id')
      ) {
        throw new ForbiddenError('Esta chave de idempotência pertence a outro cliente.')
      }
      return e.json(200, { order: serializeOrder(existing), idempotent_replay: true })
    }

    // ------------------------------------------------------------------
    // BLOQUEIO por mensalidade (mesma regra do dues-cycle.pb.js)
    // ------------------------------------------------------------------
    let blocked = false
    try {
      const recs = $app.findRecordsByFilter(
        'merchant_dues',
        "store_id = '" + filterValue(storeId) + "'",
        '',
        0,
        0,
        null,
      )
      // O cron é a rotina de transição, mas o bloqueio não pode depender de
      // ele ter executado. Recalcule a janela de carência no fechamento do
      // pedido (America/Santarem, UTC-3) para que vencida há 4 dias ou mais
      // seja bloqueada imediatamente. Pagas/isentas permanecem liberadas.
      const commercialDay = (value) => {
        const ms = value instanceof Date ? value.getTime() : new Date(value).getTime()
        return Number.isFinite(ms) ? new Date(ms - 3 * 3600 * 1000).toISOString().slice(0, 10) : ''
      }
      const today = commercialDay(Date.now())
      const dayNumber = (s) => new Date(s + 'T00:00:00Z').getTime()
      for (const due of recs || []) {
        const status = due.getString('status')
        if (status === 'paga' || status === 'isenta') continue
        if (status === 'bloqueada') {
          blocked = true
          break
        }
        const dueDay = commercialDay(due.get('due_date'))
        if (dueDay && today && dayNumber(today) - dayNumber(dueDay) >= 4 * 86400000) {
          blocked = true
          break
        }
      }
    } catch (err) {
      console.log('orders hook: falha ao consultar mensalidades: ' + err)
      blocked = false
    }
    if (blocked) {
      return e.json(403, {
        code: 403,
        message:
          'Estabelecimento bloqueado por inadimplência — não recebe novos pedidos. Regularize a mensalidade para reabrir.',
      })
    }

    // ------------------------------------------------------------------
    // LOJA ativa e aprovada
    // ------------------------------------------------------------------
    let store
    try {
      store = $app.findRecordById('stores', storeId)
    } catch (_) {
      throw new NotFoundError('Estabelecimento não encontrado.')
    }
    if (store.getString('status') !== 'approved' || !store.getBool('is_active')) {
      throw new BadRequestError('Estabelecimento indisponível no momento.')
    }

    // ------------------------------------------------------------------
    // CONFIGURAÇÃO da loja (store_settings — backfill defensivo)
    // ------------------------------------------------------------------
    let settings = null
    try {
      const settingsRows = $app.findRecordsByFilter(
        'store_settings',
        "store_id = '" + filterValue(storeId) + "'",
        '',
        1,
        0,
        null,
      )
      settings = settingsRows && settingsRows.length ? settingsRows[0] : null
    } catch (_) {
      settings = null
    }
    if (!settings) {
      try {
        const col = $app.findCollectionByNameOrId('store_settings')
        settings = new Record(col)
        settings.set('store_id', storeId)
        settings.set('delivery_enabled', store.getString('delivery_type') !== 'pickup_only')
        settings.set(
          'pickup_enabled',
          store.getString('delivery_type') === 'pickup_only' ||
            store.getString('delivery_type') === 'free',
        )
        settings.set('delivery_fee', Number(store.get('delivery_fee') ?? 0) || 0)
        settings.set('min_order_value', Number(store.get('min_order_value') ?? 0) || 0)
        settings.set('accepts_pix', !!store.get('accepts_pix'))
        settings.set('accepts_cash', !!store.get('accepts_cash'))
        settings.set('accepts_card_on_delivery', !!store.get('accepts_card_on_delivery'))
        settings.set('accepts_card_online', settings.getBool('accepts_card_on_delivery'))
        $app.save(settings)
      } catch (err) {
        console.log('orders hook: falha ao criar store_settings: ' + err)
        throw new BadRequestError('Configuração da loja indisponível.')
      }
    }

    const deliveryEnabled = settings.getBool('delivery_enabled')
    const pickupEnabled = settings.getBool('pickup_enabled')
    const deliveryFee = Number(settings.get('delivery_fee') ?? 0) || 0
    const freeDeliveryMin = Number(settings.get('free_delivery_min') ?? 0) || 0
    const minOrderValue = Number(settings.get('min_order_value') ?? 0) || 0
    const acceptsPix = settings.getBool('accepts_pix')
    const acceptsCash = settings.getBool('accepts_cash')
    const acceptsCardOnDelivery = settings.getBool('accepts_card_on_delivery')
    const acceptsCardOnline = settings.getBool('accepts_card_online')

    // ------------------------------------------------------------------
    // FULFILLMENT + PAGAMENTO (validados contra o que a loja aceita)
    // ------------------------------------------------------------------
    const fulfillment =
      String(body.fulfillment_type || 'delivery') === 'pickup' ? 'pickup' : 'delivery'
    if (fulfillment === 'delivery' && !deliveryEnabled) {
      throw new BadRequestError('Esta loja não aceita entrega no momento.')
    }
    if (fulfillment === 'pickup' && !pickupEnabled) {
      throw new BadRequestError('Esta loja não aceita retirada no momento.')
    }

    const rawPayment = String(body.payment_method || 'pix')
    const paymentAllowed = ['pix', 'cash', 'card_on_delivery', 'card_online', 'wallet']
    const paymentMethod = paymentAllowed.indexOf(rawPayment) >= 0 ? rawPayment : ''
    if (!paymentMethod) throw new BadRequestError('Forma de pagamento inválida.')
    const paymentAccepted =
      (paymentMethod === 'pix' && acceptsPix) ||
      (paymentMethod === 'cash' && acceptsCash) ||
      (paymentMethod === 'card_on_delivery' && acceptsCardOnDelivery) ||
      (paymentMethod === 'card_online' && acceptsCardOnline) ||
      (paymentMethod === 'wallet' && (acceptsPix || acceptsCardOnline))
    if (!paymentAccepted) {
      throw new BadRequestError('A loja não aceita a forma de pagamento escolhida.')
    }

    // ------------------------------------------------------------------
    // DADOS do cliente (da sessão — nunca do corpo)
    // ------------------------------------------------------------------
    let customerName = String(auth.getString('name') || '').trim()
    let customerPhone = String(auth.getString('phone') || '').trim()
    if (!customerName)
      customerName = String(body.customer_name || '')
        .trim()
        .slice(0, 200)
    if (!customerPhone)
      customerPhone = String(body.customer_phone || '')
        .trim()
        .slice(0, 40)
    if (!customerName || !customerPhone) {
      throw new BadRequestError(
        'Nome e telefone do cliente são obrigatórios (complete seu perfil).',
      )
    }

    // ------------------------------------------------------------------
    // ITENS: a seleção vem do cliente; preço/estoque SEMPRE do catálogo
    // ------------------------------------------------------------------
    const rawItems = Array.isArray(body.items) ? body.items : []
    if (rawItems.length === 0) throw new BadRequestError('O pedido não tem itens.')

    const parsedItems = []
    for (const raw of rawItems) {
      const productId = String((raw && raw.product_id) || '')
      const quantity = Number((raw && raw.quantity) || 0)
      if (!productId || !(quantity > 0)) {
        throw new BadRequestError('Item inválido no pedido (produto/quantidade).')
      }
      const variationKey = raw && raw.variation_key != null ? String(raw.variation_key) : ''
      const complementIds =
        raw && Array.isArray(raw.complement_ids) ? raw.complement_ids.map((x) => String(x)) : []
      const lineNote = String((raw && raw.line_note) || '').slice(0, 300)
      parsedItems.push({ productId, quantity, variationKey, complementIds, lineNote })
    }
    if (parsedItems.length === 0) throw new BadRequestError('O pedido não tem itens válidos.')

    // ------------------------------------------------------------------
    // ENDEREÇO / RETIRADA
    // ------------------------------------------------------------------
    let deliveryAddress = null
    let pickupName = ''
    let pickupNotes = ''
    if (fulfillment === 'delivery') {
      const a = body.delivery_address || {}
      const street = String(a.street || '').trim()
      const number = String(a.number || '').trim()
      const neighborhood = String(a.neighborhood || '').trim()
      if (!street || !number || !neighborhood) {
        throw new BadRequestError('Endereço de entrega incompleto (rua, número e bairro).')
      }
      deliveryAddress = {
        street: street.slice(0, 200),
        number: number.slice(0, 20),
        complement: String(a.complement || '')
          .trim()
          .slice(0, 120),
        neighborhood: neighborhood.slice(0, 120),
        reference: String(a.reference || '')
          .trim()
          .slice(0, 200),
        cep: String(a.cep || '')
          .trim()
          .slice(0, 12),
        city_name: String(a.city_name || '')
          .trim()
          .slice(0, 120),
        state: String(a.state || '')
          .trim()
          .slice(0, 2),
      }
    } else {
      pickupName = String(body.pickup_name || customerName)
        .trim()
        .slice(0, 200)
      pickupNotes = String(body.pickup_notes || '')
        .trim()
        .slice(0, 500)
    }

    // ------------------------------------------------------------------
    // RECÁLCULO — helpers já declarados INLINE no topo do callback
    // ------------------------------------------------------------------
    const itemsToCreate = []
    let subtotal = 0
    let totalItems = 0

    for (const item of parsedItems) {
      let product
      try {
        product = $app.findRecordById('products', item.productId)
      } catch (_) {
        throw new NotFoundError('Produto não encontrado: ' + item.productId)
      }
      if (product.getString('store_id') !== storeId) {
        throw new BadRequestError('Item de outro estabelecimento: ' + item.productId)
      }
      if (product.getString('status') !== 'active' || !product.getBool('is_available')) {
        throw new BadRequestError('Produto indisponível: ' + product.getString('name'))
      }

      const variations = readJSON(product, 'variations')
      const complements = readJSON(product, 'complements')

      // --- variação (preço SEMPRE do catálogo) ---
      let unitPrice = 0
      let variationName = ''
      let variationPrice = 0
      if (item.variationKey) {
        let found = null
        for (const v of variations) {
          if (v && String(v.key) === item.variationKey) {
            found = v
            break
          }
        }
        if (!found) {
          throw new BadRequestError('Variação inválida para ' + product.getString('name') + '.')
        }
        if (found.is_available === false) {
          throw new BadRequestError(
            'Variação indisponível: ' + String(found.name || item.variationKey),
          )
        }
        const vPrice = toNumber(found.price)
        // Preço da variação é absoluto quando informado (>0); senão herda o
        // preço vigente do produto (promoção incluída).
        unitPrice =
          vPrice > 0
            ? vPrice
            : promoActive(product)
              ? toNumber(product.get('promo_price'))
              : toNumber(product.get('price'))
        variationName = String(found.name || item.variationKey)
        variationPrice = vPrice
      } else {
        unitPrice = promoActive(product)
          ? toNumber(product.get('promo_price'))
          : toNumber(product.get('price'))
      }

      // --- complementos (preço SEMPRE do catálogo) ---
      let complementExtra = 0
      const complementNames = []
      const resolvedComplementIds = []
      if (item.complementIds.length > 0) {
        for (const optionId of uniqueStrings(item.complementIds)) {
          let opt = null
          for (const g of complements) {
            if (!g || !Array.isArray(g.options)) continue
            for (const o of g.options) {
              if (o && String(o.id) === optionId) {
                opt = o
                break
              }
            }
            if (opt) break
          }
          if (!opt) {
            throw new BadRequestError(
              'Complemento inválido para ' + product.getString('name') + '.',
            )
          }
          if (opt.available === false) {
            throw new BadRequestError('Complemento indisponível: ' + String(opt.name || optionId))
          }
          complementExtra += toNumber(opt.price)
          complementNames.push(String(opt.name || optionId))
          resolvedComplementIds.push(String(opt.id))
        }
      }
      unitPrice += complementExtra

      const lineTotal = round2(unitPrice * item.quantity)
      subtotal = round2(subtotal + lineTotal)
      totalItems = round2(totalItems + item.quantity)

      itemsToCreate.push({
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: unitPrice,
        lineTotal: lineTotal,
        variationKey: item.variationKey,
        variationName: variationName,
        variationPrice: variationPrice,
        complementIds: resolvedComplementIds,
        complementNames: complementNames,
        complementExtra: complementExtra,
        lineNote: item.lineNote,
        unit: product.getString('unit') || 'un',
        name: product.getString('name'),
        imageUrl: product.getString('main_photo') || product.getString('image_url') || '',
        trackStock: product.getBool('track_stock'),
      })
    }

    // ------------------------------------------------------------------
    // Mínimo de pedido e frete (store_settings)
    // ------------------------------------------------------------------
    if (minOrderValue > 0 && subtotal < minOrderValue) {
      throw new BadRequestError(
        'Pedido mínimo de R$ ' + minOrderValue.toFixed(2) + ' para este estabelecimento.',
      )
    }
    let appliedFee = 0
    if (fulfillment === 'delivery') {
      appliedFee = deliveryFee
      if (freeDeliveryMin > 0 && subtotal >= freeDeliveryMin) appliedFee = 0
    }
    const total = round2(subtotal + appliedFee)

    // ------------------------------------------------------------------
    // ESTOQUE + PEDIDO (transação: tudo ou nada — lançar faz ROLLBACK)
    // ------------------------------------------------------------------
    let order = null
    let replayed = false
    let createErr = null
    try {
      $app.runInTransaction((txApp) => {
        try {
          // Re-checar a chave ANTES da baixa. Em um reenvio concorrente, a
          // operação idempotente não pode consumir estoque pela segunda vez.
          try {
            const dupRows = txApp.findRecordsByFilter(
              'orders',
              "store_id = '" +
                filterValue(storeId) +
                "' && idempotency_key = '" +
                filterValue(idempotencyKey) +
                "'",
              '',
              1,
              0,
              null,
            )
            const dup = dupRows && dupRows.length ? dupRows[0] : null
            if (dup) {
              order = dup
              replayed = true
              return null
            }
          } catch (_) {}

          // Baixa transacional de estoque — nunca negativa. Movimentações são
          // criadas após o pedido existir, para que recebam order_id diretamente.
          const stockMovements = []
          for (const it of itemsToCreate) {
            if (!it.trackStock) continue
            let rec
            try {
              rec = txApp.findRecordById('products', it.productId)
            } catch (_) {
              throw new BadRequestError('Produto não encontrado no fechamento: ' + it.productId)
            }
            const current = toNumber(rec.get('stock'))
            if (it.quantity > current) {
              throw new BadRequestError(
                'Estoque insuficiente para ' +
                  it.name +
                  ' (disponível: ' +
                  current +
                  ' ' +
                  it.unit +
                  ').',
              )
            }
            rec.set('stock', round2(current - it.quantity))
            txApp.save(rec)
            stockMovements.push({
              productId: it.productId,
              variationKey: it.variationKey || '',
              delta: -it.quantity,
              resultStock: round2(current - it.quantity),
            })
          }

          const ordersCol = txApp.findCollectionByNameOrId('orders')
          order = new Record(ordersCol)
          order.set('order_number', generateOrderNumber())
          order.set('store_id', storeId)
          order.set('customer_id', auth.get('id'))
          order.set('customer_name', customerName)
          order.set('customer_phone', customerPhone)
          order.set('delivery_address', deliveryAddress)
          order.set('payment_method', paymentMethod)
          order.set('subtotal', subtotal)
          order.set('delivery_fee', appliedFee)
          order.set('total', total)
          order.set('items', buildLegacyItemsJson(itemsToCreate))
          order.set('status', 'awaiting_confirmation')
          order.set('status_history', [
            { status: 'awaiting_confirmation', timestamp: new Date().toISOString() },
          ])
          order.set('notes', String(body.notes || '').slice(0, 1000))
          order.set('fulfillment_type', fulfillment)
          order.set('pickup_name', pickupName)
          order.set('pickup_notes', pickupNotes)
          order.set('customer_note', String(body.customer_note || '').slice(0, 1000))
          order.set('cancel_reason', '')
          order.set('idempotency_key', idempotencyKey)
          order.set('total_items', totalItems)
          order.set('stock_restored', false)
          txApp.save(order)

          for (const movement of stockMovements) {
            try {
              const mv = new Record(txApp.findCollectionByNameOrId('stock_movements'))
              mv.set('store_id', storeId)
              mv.set('product_id', movement.productId)
              mv.set('order_id', order.get('id'))
              mv.set('variation_key', movement.variationKey)
              mv.set('delta', movement.delta)
              mv.set('result_stock', movement.resultStock)
              mv.set('reason', 'Pedido (baixa automática)')
              mv.set('user_email', auth.getString('email'))
              txApp.save(mv)
            } catch (_) {}
          }

          // Snapshot congelado em order_items
          const itemsCol = txApp.findCollectionByNameOrId('order_items')
          for (const it of itemsToCreate) {
            const rec = new Record(itemsCol)
            rec.set('order_id', order.get('id'))
            rec.set('store_id', storeId)
            rec.set('product_id', it.productId)
            rec.set('product_name', it.name)
            rec.set('product_image_url', it.imageUrl)
            rec.set('unit', it.unit)
            rec.set('variation_key', it.variationKey)
            rec.set('variation_name', it.variationName)
            rec.set('complement_ids', it.complementIds)
            rec.set('complement_names', it.complementNames)
            rec.set('complement_extra', it.complementExtra)
            rec.set('variation_price', it.variationPrice)
            rec.set('quantity', it.quantity)
            rec.set('unit_price', it.unitPrice)
            rec.set('total_price', it.lineTotal)
            rec.set('line_note', it.lineNote)
            txApp.save(rec)
          }

          // Histórico de status
          try {
            const histCol = txApp.findCollectionByNameOrId('order_status_history')
            const h = new Record(histCol)
            h.set('order_id', order.get('id'))
            h.set('store_id', storeId)
            h.set('from_status', '')
            h.set('to_status', 'awaiting_confirmation')
            h.set('changed_by_id', auth.get('id'))
            h.set('changed_by_email', auth.getString('email'))
            h.set('changed_by_role', role)
            h.set('reason', 'Pedido criado')
            txApp.save(h)
          } catch (err) {
            console.log('orders hook: falha ao gravar histórico: ' + err)
          }

          // Auditoria
          try {
            const logCol = txApp.findCollectionByNameOrId('audit_log')
            const log = new Record(logCol)
            log.set('action', 'order.created')
            log.set('resource', 'orders')
            log.set('resource_id', order.get('id'))
            log.set('user_id', auth.get('id'))
            log.set('user_email', auth.getString('email'))
            log.set('user_role', role)
            log.set('details', {
              order_number: order.getString('order_number'),
              store_id: storeId,
              subtotal: subtotal,
              delivery_fee: appliedFee,
              total: total,
              total_items: totalItems,
              fulfillment: fulfillment,
              payment_method: paymentMethod,
            })
            txApp.save(log)
          } catch (err) {
            console.log('orders hook: falha ao gravar audit_log: ' + err)
          }
          return null
        } catch (err) {
          throw err
        }
      })
    } catch (err) {
      createErr = String(err)
    }

    if (createErr) {
      // Corrida entre duas requisições com a mesma chave: a transação que
      // perdeu o índice único pode ter sido abortada depois que a vencedora
      // confirmou. Releia o pedido e responda como replay, sem expor 400.
      const winner = findExisting()
      if (winner) {
        if (
          !isPrivilegedRole(role) &&
          winner.getString('customer_id') &&
          winner.getString('customer_id') !== auth.get('id')
        ) {
          throw new ForbiddenError('Esta chave de idempotência pertence a outro cliente.')
        }
        return e.json(200, { order: serializeOrder(winner), idempotent_replay: true })
      }
      throw new BadRequestError(createErr)
    }
    if (!order) {
      throw new BadRequestError('Falha ao criar o pedido (sem erro explícito).')
    }

    return e.json(200, { order: serializeOrder(order), idempotent_replay: replayed })
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// Máquina de estados de PEDIDOS — transição via PATCH /api/collections/orders/{id}
// (regra updateRule da migração 0013: admin ou loja dona, somente status).
// Grava order_status_history automaticamente e rejeita transições inválidas.
// ---------------------------------------------------------------------------

onRecordUpdateRequest((e) => {
  const rec = e.record
  const collectionName = rec.collection().name
  if (collectionName !== 'orders') {
    e.next() // deixa outros hooks/coleções passarem
    return
  }

  const info = e.requestInfo()
  const auth = e.auth || (info && info.auth) || null
  const role = auth ? String(auth.getString('role') || '') : ''
  const isStaff = role === 'admin' || role === 'merchant'

  // Apenas transições de status passam por aqui (regra da coleção já limita
  // o update a somente status; por robustez, nega qualquer outro campo).
  const changedFields = []
  const original = rec.original()
  for (const f of ['status', 'cancel_reason', 'notes', 'pickup_notes']) {
    if (rec.getString(f) !== original.getString(f)) changedFields.push(f)
  }
  const allowedFields = isStaff ? ['status', 'cancel_reason'] : ['cancel_reason'] // cliente só cancela (recusa/retira) — status via rota
  for (const f of changedFields) {
    if (allowedFields.indexOf(f) < 0) {
      throw new BadRequestError('Somente o status pode ser alterado neste recurso.')
    }
  }

  const newStatus = rec.getString('status')
  const oldStatus = original.getString('status')
  if (newStatus === oldStatus) {
    e.next() // nada a fazer — persiste como veio (no-op de update)
    return
  }

  const transitions = {
    awaiting_confirmation: ['confirmed', 'cancelled'],
    confirmed: ['preparing', 'cancelled'],
    preparing: ['ready_for_pickup', 'cancelled'],
    ready_for_pickup: ['out_for_delivery', 'delivered', 'cancelled'],
    out_for_delivery: ['delivered', 'cancelled'],
    delivered: [],
    cancelled: [],
  }
  if (!(transitions[oldStatus] || []).includes(newStatus)) {
    throw new BadRequestError('Transição de status inválida: ' + oldStatus + ' → ' + newStatus)
  }

  // REGRA DE CANCELAMENTO
  if (newStatus === 'cancelled') {
    // Cliente só pode cancelar enquanto não confirmado pela loja
    if (role === 'customer' && oldStatus !== 'awaiting_confirmation') {
      throw new ForbiddenError('O pedido já está em preparo — ligue para a loja.')
    }
    // Só pode cancelar com motivo
    const reason = String(rec.getString('cancel_reason') || '').trim()
    if (!reason) {
      throw new BadRequestError('Informe o motivo do cancelamento (cancel_reason).')
    }

    // RESTAURA ESTOQUE exatamente uma vez. O marcador é alterado no mesmo
    // update do pedido; se uma segunda requisição tentar cancelar o pedido,
    // ela não entra neste bloco (e a regra de transição também a rejeita).
    if (!original.getBool('stock_restored')) {
      try {
        $app.runInTransaction((txApp) => {
          // Claim atomically before touching products. Two simultaneous
          // cancellations then serialize on this row; only the winner can
          // restore and create movements.
          const persistedOrder = txApp.findRecordById('orders', rec.get('id'))
          if (persistedOrder.getBool('stock_restored')) return
          persistedOrder.set('stock_restored', true)
          txApp.save(persistedOrder)

          const items = txApp.findRecordsByFilter(
            'order_items',
            "order_id = '" + String(rec.get('id')).replace(/'/g, "\\'") + "'",
            '',
            500,
            0,
            null,
          )
          for (const it of items || []) {
            const productId = it.getString('product_id')
            const p = txApp.findRecordById('products', productId)
            if (!p.getBool('track_stock')) continue
            const current = Number(p.get('stock'))
            const restore = Number(it.get('quantity'))
            const nextStock = (Number.isFinite(current) ? current : 0) + restore
            p.set('stock', nextStock)
            txApp.save(p)

            const mv = new Record(txApp.findCollectionByNameOrId('stock_movements'))
            mv.set('store_id', rec.getString('store_id'))
            mv.set('product_id', productId)
            mv.set('order_id', rec.get('id'))
            mv.set('variation_key', it.getString('variation_key') || '')
            mv.set('delta', restore)
            mv.set('result_stock', nextStock)
            mv.set('reason', 'Pedido cancelado (restauração)')
            mv.set('user_email', auth ? auth.getString('email') : '')
            txApp.save(mv)
          }
        })
        // Keep the marker on this update even when another concurrent
        // cancellation claimed it first.
        rec.set('stock_restored', true)
      } catch (err) {
        // Não persista o cancelamento se a restauração não puder ser concluída;
        // uma nova tentativa deve poder restaurar sem risco de duplicidade.
        throw new BadRequestError('Não foi possível restaurar o estoque: ' + err)
      }
    }
  }

  // Grava histórico (e ajusta cancel_reason em order_items legado se houver)
  try {
    const histCol = $app.findCollectionByNameOrId('order_status_history')
    const h = new Record(histCol)
    h.set('order_id', rec.get('id'))
    h.set('store_id', rec.getString('store_id'))
    h.set('from_status', oldStatus)
    h.set('to_status', newStatus)
    h.set('changed_by_id', auth ? auth.get('id') : '')
    h.set('changed_by_email', auth ? auth.getString('email') : '')
    h.set('changed_by_role', role)
    h.set('reason', rec.getString('cancel_reason') || '')
    $app.save(h)
  } catch (err) {
    console.log('orders hook: falha ao gravar histórico de transição: ' + err)
  }

  try {
    const logCol = $app.findCollectionByNameOrId('audit_log')
    const log = new Record(logCol)
    log.set('action', 'order.status_changed')
    log.set('resource', 'orders')
    log.set('resource_id', rec.get('id'))
    log.set('user_id', auth ? auth.get('id') : '')
    log.set('user_email', auth ? auth.getString('email') : '')
    log.set('user_role', role)
    log.set('details', {
      order_number: rec.getString('order_number'),
      from: oldStatus,
      to: newStatus,
      cancel_reason: rec.getString('cancel_reason') || '',
    })
    $app.save(log)
  } catch (err) {
    console.log('orders hook: falha ao gravar audit_log de transição: ' + err)
  }
  // PERSISTE a transição: sem e.next() o update não grava (JSVM Skip exige)
  e.next()
}, 'orders')
