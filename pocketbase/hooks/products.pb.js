/**
 * BORALI v0.2 — Hooks de catálogo (PocketBase pb_hooks)
 *
 * 1. Rotas em lote (atualizar / excluir) com isolamento server-side entre estabelecimentos
 * 2. Registro de movimentações de estoque quando stock muda
 * 3. Log de auditoria server-side para alterações de produtos
 * 4. Sanitização da resposta pública: campos administrativos só para o dono/admin (correção C7)
 */

// ---- CORREÇÃO C7: campos administrativos expostos publicamente ----
// A listRule de products é pública (catálogo do consumidor). Em vez de bloquear a
// navegação, a serialização é sanitizada no servidor: visitantes e comerciantes
// autenticados recebem apenas dados de catálogo de lojas alheias; o dono do produto
// e o admin continuam vendo/escrevendo todos os campos (o painel não muda).
onRecordEnrich((e) => {
  // Declarações inline — o JSVM do PocketBase não permite referenciar
  // declarações de top-level dentro de callbacks (scoping por VM pool).
  //
  // API CORRETA (PB v0.36): e.requestInfo é PROPRIEDADE (não função) e
  // e.auth pode ser null para convidados — é o caso do catálogo público.
  const adminFields = [
    'stock',
    'min_stock',
    'barcode',
    'internal_code',
    'lot',
    'expires_at',
    'estimated_weight',
    'final_weight',
    'cost_price',
    'supplier',
  ]
  const info = e.requestInfo
  const auth = info ? info.auth : null
  const rec = e.record

  let canSeeAdmin = false
  if (info && typeof info.hasSuperuserAuth === 'function' && info.hasSuperuserAuth()) {
    canSeeAdmin = true
  } else if (auth) {
    const role = auth.get('role') || ''
    const authStore = auth.get('store_id') || ''
    if (
      role === 'admin' ||
      (role === 'merchant' && authStore && authStore === rec.get('store_id'))
    ) {
      canSeeAdmin = true
    }
  }

  if (!canSeeAdmin) {
    for (let i = 0; i < adminFields.length; i++) {
      rec.hide(adminFields[i])
    }
  }
  return e.next()
}, 'products')
routerAdd(
  'POST',
  '/backend/v1/borali/products/bulk-update',
  (e) => {
    const info = e.requestInfo()
    const auth = e.auth
    if (auth && auth.getString('role') === 'merchant')
      require(__hooks + '/borali-access.js').guard(e.app, auth.getString('store_id'))
    const body = info.body || {}

    const ids = Array.isArray(body.ids) ? body.ids : []
    const patch = body.patch || {}

    if (!auth) {
      throw new BadRequestError('Autenticação necessária.')
    }
    if (auth.get('role') !== 'merchant' && auth.get('role') !== 'admin') {
      throw new ForbiddenError('Somente comerciantes ou administradores.')
    }
    if (ids.length === 0) {
      throw new BadRequestError('Nenhum produto selecionado.')
    }
    if (auth.get('role') !== 'admin' && !auth.get('store_id')) {
      throw new ForbiddenError('Usuário sem estabelecimento vinculado.')
    }

    const allowedPatchFields = [
      'price',
      'promo_price',
      'promo_starts_at',
      'promo_ends_at',
      'stock',
      'min_stock',
      'is_available',
      'status',
      'store_category_id',
      'track_stock',
    ]
    const cleanPatch = {}
    for (const k of allowedPatchFields) {
      if (patch[k] !== undefined) cleanPatch[k] = patch[k]
    }
    if (Object.keys(cleanPatch).length === 0) {
      throw new BadRequestError('Nenhum campo válido para atualizar.')
    }

    const productsCol = e.app.findCollectionByNameOrId('products')
    const updated = []
    for (const id of ids) {
      let rec
      try {
        rec = e.app.findRecordById(productsCol, id)
      } catch (_) {
        throw new NotFoundError('Produto não encontrado: ' + id)
      }

      // Isolamento entre estabelecimentos (teste explícito de acesso cruzado)
      if (auth.get('role') !== 'admin' && rec.get('store_id') !== auth.get('store_id')) {
        throw new ForbiddenError(
          'Acesso negado: o produto pertence a outro estabelecimento. Operação registrada.',
        )
      }

      for (const k in cleanPatch) {
        rec.set(k, cleanPatch[k])
      }
      e.app.save(rec)
      updated.push(rec.id)
    }

    // Auditoria server-side da operação em lote
    try {
      const log = new Record(e.app.findCollectionByNameOrId('audit_log'))
      log.set('user_id', auth.get('id'))
      log.set('user_email', auth.get('email'))
      log.set('user_role', auth.get('role'))
      log.set('action', 'product.bulk_update')
      log.set('resource', 'products')
      log.set('resource_id', '')
      log.set(
        'details',
        JSON.stringify({
          ids: updated,
          patch: Object.keys(cleanPatch),
          store_id: auth.get('store_id'),
        }),
      )
      e.app.save(log)
    } catch (_) {}

    return e.json(200, { updated })
  },
  $apis.requireAuth(),
)

// ---- Ajuste manual de estoque (registra movimentação + auditoria, bloqueia negativo) ----
routerAdd(
  'POST',
  '/backend/v1/borali/stock/adjust',
  (e) => {
    const info = e.requestInfo()
    const auth = e.auth
    if (auth && auth.getString('role') === 'merchant')
      require(__hooks + '/borali-access.js').guard(e.app, auth.getString('store_id'))
    const body = info.body || {}

    if (!auth) throw new BadRequestError('Autenticação necessária.')
    if (auth.get('role') !== 'merchant' && auth.get('role') !== 'admin') {
      throw new ForbiddenError('Somente comerciantes ou administradores.')
    }
    if (auth.get('role') !== 'admin' && !auth.get('store_id')) {
      throw new ForbiddenError('Usuário sem estabelecimento vinculado.')
    }

    const productId = body.product_id
    const delta = Math.trunc(Number(body.delta) || 0)
    const reason = String(body.reason || 'Ajuste manual').slice(0, 200)
    if (!productId || delta === 0) {
      throw new BadRequestError('Informe produto e quantidade (diferente de zero).')
    }

    // A leitura e a gravação precisam ocorrer na mesma transação. A versão
    // anterior lia o estoque fora de uma transação, então dois ajustes
    // simultâneos podiam sobrescrever o mesmo valor (lost update).
    let result = 0
    let productName = ''
    let productUnit = ''
    let storeId = ''
    e.app.runInTransaction((txApp) => {
      const productsCol = txApp.findCollectionByNameOrId('products')
      let rec
      try {
        rec = txApp.findRecordById(productsCol, productId)
      } catch (_) {
        throw new NotFoundError('Produto não encontrado.')
      }

      // Isolamento entre estabelecimentos
      if (auth.get('role') !== 'admin' && rec.get('store_id') !== auth.get('store_id')) {
        throw new ForbiddenError(
          'Acesso negado: o produto pertence a outro estabelecimento. Operação registrada.',
        )
      }
      if (rec.get('track_stock') === false) {
        throw new BadRequestError('Este produto é sob encomenda e não controla estoque.')
      }

      const current = Number(rec.get('stock') ?? 0)
      result = current + delta
      if (result < 0) {
        throw new BadRequestError(
          'Estoque não pode ficar negativo. Saída máxima: ' +
            current +
            ' ' +
            (rec.get('unit') || 'un'),
        )
      }

      productName = rec.get('name')
      productUnit = rec.get('unit')
      storeId = rec.get('store_id')
      rec.set('stock', result)
      txApp.save(rec)
    })

    // onRecordAfterUpdateSuccess grava uma movimentação genérica depois do
    // save do produto. Reaproveite essa linha para o ajuste manual, depois
    // que a transação terminar, substituindo motivo/usuário em vez de criar
    // uma segunda linha. Se o hook genérico não estiver carregado, crie a
    // movimentação manual como fallback.
    let movementReused = false
    try {
      const movementRows = e.app.findRecordsByFilter(
        'stock_movements',
        "product_id = '" +
          String(productId).replace(/\\/g, '\\\\').replace(/'/g, "\\'") +
          "' && delta = " +
          String(delta) +
          ' && result_stock = ' +
          String(result) +
          " && reason = 'Ajuste manual: " +
          (delta > 0 ? 'entrada' : 'saída') +
          "'",
        '-created',
        1,
        0,
        null,
      )
      const generic = movementRows && movementRows.length ? movementRows[0] : null
      if (generic) {
        generic.set('reason', reason)
        generic.set('user_email', auth.get('email'))
        e.app.save(generic)
        movementReused = true
      }
    } catch (_) {}
    if (!movementReused) {
      try {
        const mv = new Record(e.app.findCollectionByNameOrId('stock_movements'))
        mv.set('store_id', storeId)
        mv.set('product_id', productId)
        mv.set('delta', delta)
        mv.set('result_stock', result)
        mv.set('reason', reason)
        mv.set('user_email', auth.get('email'))
        e.app.save(mv)
      } catch (_) {}
    }

    try {
      const log = new Record(e.app.findCollectionByNameOrId('audit_log'))
      log.set('user_id', auth.get('id'))
      log.set('user_email', auth.get('email'))
      log.set('user_role', auth.get('role'))
      log.set('action', 'stock.adjusted')
      log.set('resource', 'stock_movements')
      log.set('resource_id', productId)
      log.set('details', JSON.stringify({ delta, result, reason, store_id: storeId }))
      e.app.save(log)
    } catch (_) {}

    return e.json(200, {
      id: productId,
      name: productName,
      stock: result,
      unit: productUnit,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/borali/products/bulk-delete',
  (e) => {
    const info = e.requestInfo()
    const auth = e.auth
    if (auth && auth.getString('role') === 'merchant')
      require(__hooks + '/borali-access.js').guard(e.app, auth.getString('store_id'))
    const body = info.body || {}
    const ids = Array.isArray(body.ids) ? body.ids : []

    if (!auth) {
      throw new BadRequestError('Autenticação necessária.')
    }
    if (auth.get('role') !== 'merchant' && auth.get('role') !== 'admin') {
      throw new ForbiddenError('Somente comerciantes ou administradores.')
    }
    if (ids.length === 0) {
      throw new BadRequestError('Nenhum produto selecionado.')
    }

    const productsCol = e.app.findCollectionByNameOrId('products')
    const ordersCol = e.app.findCollectionByNameOrId('orders')
    const deleted = []
    const skipped = []

    for (const id of ids) {
      let rec
      try {
        rec = e.app.findRecordById(productsCol, id)
      } catch (_) {
        continue
      }

      if (auth.get('role') !== 'admin' && rec.get('store_id') !== auth.get('store_id')) {
        throw new ForbiddenError(
          'Acesso negado: o produto pertence a outro estabelecimento. Operação registrada.',
        )
      }

      // PROTEÇÃO: produtos com histórico comercial NÃO são excluídos
      let hasHistory = false
      try {
        e.app.findFirstRecordByFilter(ordersCol, 'items ~ {:pid}', { pid: id })
        hasHistory = true
      } catch (_) {}

      if (hasHistory) {
        skipped.push(rec.id)
        // em vez de excluir, arquivar
        rec.set('status', 'archived')
        e.app.save(rec)
        continue
      }

      e.app.delete(rec)
      deleted.push(rec.id)
    }

    try {
      const log = new Record(e.app.findCollectionByNameOrId('audit_log'))
      log.set('user_id', auth.get('id'))
      log.set('user_email', auth.get('email'))
      log.set('user_role', auth.get('role'))
      log.set('action', 'product.bulk_delete')
      log.set('resource', 'products')
      log.set('resource_id', '')
      log.set(
        'details',
        JSON.stringify({
          deleted,
          skipped_archived: skipped,
          store_id: auth.get('store_id'),
        }),
      )
      e.app.save(log)
    } catch (_) {}

    return e.json(200, { deleted, skipped_archived: skipped })
  },
  $apis.requireAuth(),
)

// ---- Hooks de gravação de produtos: histórico de estoque + auditoria ----
onRecordAfterUpdateSuccess((e) => {
  try {
    const before = e.record.original()
    const after = e.record

    const oldStock = before.get('stock') ?? 0
    const newStock = after.get('stock') ?? 0
    const trackStock = after.get('track_stock')

    if ((trackStock === undefined || trackStock) && newStock !== oldStock) {
      const delta = newStock - oldStock
      // Pedido e cancelamento criam sua movimentação com order_id dentro da
      // mesma transação antes de salvar o produto. Não acrescente uma segunda
      // linha genérica de "ajuste manual" para essas alterações comerciais.
      let orderMovement = false
      try {
        const escapedProduct = String(after.get('id')).replace(/\\/g, '\\\\').replace(/'/g, "\\'")
        const rows = e.app.findRecordsByFilter(
          'stock_movements',
          "product_id = '" +
            escapedProduct +
            "' && delta = " +
            String(delta) +
            ' && result_stock = ' +
            String(newStock) +
            " && order_id != ''",
          '-created',
          1,
          0,
          null,
        )
        orderMovement = !!(rows && rows.length)
      } catch (_) {}
      if (!orderMovement) {
        try {
          const mv = new Record(e.app.findCollectionByNameOrId('stock_movements'))
          mv.set('store_id', after.get('store_id'))
          mv.set('product_id', after.get('id'))
          mv.set('delta', delta)
          mv.set('result_stock', newStock)
          mv.set('reason', delta > 0 ? 'Ajuste manual: entrada' : 'Ajuste manual: saída')
          mv.set('user_email', e.auth ? e.auth.get('email') : 'sistema')
          e.app.save(mv)
        } catch (_) {}
      }
    }

    // Auditoria de alterações relevantes
    try {
      const log = new Record(e.app.findCollectionByNameOrId('audit_log'))
      log.set('user_id', e.auth ? e.auth.get('id') : '')
      log.set('user_email', e.auth ? e.auth.get('email') : 'sistema')
      log.set('user_role', e.auth ? e.auth.get('role') : 'sistema')
      log.set('action', 'product.updated')
      log.set('resource', 'products')
      log.set('resource_id', after.get('id'))
      log.set('details', JSON.stringify({ name: after.get('name') }))
      e.app.save(log)
    } catch (_) {}
  } finally {
    e.next()
  }
}, 'products')

onRecordAfterCreateSuccess((e) => {
  try {
    const log = new Record(e.app.findCollectionByNameOrId('audit_log'))
    log.set('user_id', e.auth ? e.auth.get('id') : '')
    log.set('user_email', e.auth ? e.auth.get('email') : 'sistema')
    log.set('user_role', e.auth ? e.auth.get('role') : 'sistema')
    log.set('action', 'product.created')
    log.set('resource', 'products')
    log.set('resource_id', e.record.get('id'))
    log.set('details', JSON.stringify({ name: e.record.get('name') }))
    e.app.save(log)
  } catch (_) {
  } finally {
    e.next()
  }
}, 'products')

onRecordAfterDeleteSuccess((e) => {
  try {
    const log = new Record(e.app.findCollectionByNameOrId('audit_log'))
    log.set('user_id', e.auth ? e.auth.get('id') : '')
    log.set('user_email', e.auth ? e.auth.get('email') : 'sistema')
    log.set('user_role', e.auth ? e.auth.get('role') : 'sistema')
    log.set('action', 'product.deleted')
    log.set('resource', 'products')
    log.set('resource_id', e.record.get('id'))
    log.set('details', JSON.stringify({ name: e.record.original().get('name') }))
    e.app.save(log)
  } catch (_) {
  } finally {
    e.next()
  }
}, 'products')
