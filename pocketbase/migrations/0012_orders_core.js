/**
 * BORALI — Onda 2A: núcleo backend do fluxo comercial de PEDIDOS.
 *
 * 1. Evolui `orders` preservando 100% dos campos e dados existentes:
 *    - novo `fulfillment_type` (delivery | pickup) — entrega ou retirada;
 *    - `delivery_address` permanece json (compatível com registros antigos);
 *    - `pickup_name` / `pickup_notes` para retirada na loja;
 *    - `payment_method` ganha 'card_online' e 'wallet' (pix/dinheiro/cartão
 *      na entrega permanecem os valores de origem);
 *    - `idempotency_key` (UNIQUE por loja) para impedir pedidos duplicados;
 *    - `customer_note`, `cancel_reason`, `total_items` complementares.
 * 2. Cria `order_items` — preço unitário e seleção CONGELADOS no momento do
 *    pedido (o carrinho envia seleção; o SERVIDOR recalcula o preço).
 * 3. Cria `order_status_history` — de, para, por quem, quando e justificativa
 *    de recusa.
 * 4. Cria `store_settings` (1:1 com stores) — entrega habilitada, retirada
 *    habilitada, taxa, formas de pagamento aceitas, horário de funcionamento —
 *    com BACKFILL a partir de stores (compatibilidade com dados existentes).
 *
 * Autorização explícita do usuário para aplicar no banco do PREVIEW,
 * preservando os dados existentes. Produção intocada.
 */
migrate(
  (app) => {
    const storesCol = app.findCollectionByNameOrId('stores')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const productsCol = app.findCollectionByNameOrId('products')
    const ordersCol = app.findCollectionByNameOrId('orders')

    // ------------------------------------------------------------------
    // 1) orders: novos campos (guard contra re-execução parcial)
    // ------------------------------------------------------------------
    const addIfMissing = (field) => {
      if (!ordersCol.fields.getByName(field.name)) {
        ordersCol.fields.add(field)
      }
    }

    addIfMissing(
      new SelectField({
        name: 'fulfillment_type',
        values: ['delivery', 'pickup'],
        maxSelect: 1,
      }),
    )
    addIfMissing(new TextField({ name: 'pickup_name', max: 200 }))
    addIfMissing(new TextField({ name: 'pickup_notes', max: 500 }))
    addIfMissing(new TextField({ name: 'customer_note', max: 1000 }))
    addIfMissing(new TextField({ name: 'cancel_reason', max: 500 }))
    addIfMissing(new TextField({ name: 'idempotency_key', max: 100 }))
    addIfMissing(new NumberField({ name: 'total_items', onlyInt: true, min: 0 }))
    // Log de diagnóstico: confirma o estado dos campos ANTES do save
    const diagNames = ordersCol.fields.map((f) => f.name).join(',')
    console.log('[0012][diag] fields antes do save: ' + diagNames)
    const fk = ordersCol.fields.getByName('idempotency_key')
    console.log('[0012][diag] idempotency_key encontrado? ' + (fk ? 'sim type=' + fk.type : 'NAO'))

    if (!ordersCol.fields.getByName('payment_method').values.includes('card_online')) {
      const pm = ordersCol.fields.getByName('payment_method')
      pm.values = [...pm.values, 'card_online', 'wallet']
      pm.maxSelect = 1
    }

    app.save(ordersCol)
    ordersCol.addIndex('idx_orders_store_idem', true, 'store_id + idempotency_key', '')
    ordersCol.addIndex('idx_orders_customer', false, 'customer_id', '')
    app.save(ordersCol)

    // ------------------------------------------------------------------
    // 2) order_items
    // ------------------------------------------------------------------
    const orderItems = new Collection({
      name: 'order_items',
      type: 'base',
      listRule:
        "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && @request.auth.store_id = store_id) || (@request.auth.id != '' && order_id.customer_id = @request.auth.id)",
      viewRule:
        "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && @request.auth.store_id = store_id) || (@request.auth.id != '' && order_id.customer_id = @request.auth.id)",
      createRule: null, // só o servidor (hook) cria itens
      updateRule: null, // imutáveis — preço/snapshot nunca mudam
      deleteRule: null, // só superuser
      fields: [
        {
          name: 'order_id',
          type: 'relation',
          required: true,
          collectionId: ordersCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'store_id',
          type: 'relation',
          required: true,
          collectionId: storesCol.id,
          maxSelect: 1,
        },
        {
          name: 'product_id',
          type: 'relation',
          required: true,
          collectionId: productsCol.id,
          maxSelect: 1,
        },
        { name: 'product_name', type: 'text', required: true },
        { name: 'product_image_url', type: 'text' },
        { name: 'unit', type: 'text' },
        { name: 'variation_key', type: 'text' },
        { name: 'variation_name', type: 'text' },
        { name: 'complement_ids', type: 'json' },
        { name: 'complement_names', type: 'json' },
        { name: 'complement_extra', type: 'number' },
        { name: 'variation_price', type: 'number' },
        { name: 'quantity', type: 'number', required: true, min: 0.001 },
        { name: 'unit_price', type: 'number', required: false, min: 0 },
        { name: 'total_price', type: 'number', required: false, min: 0 },
        { name: 'line_note', type: 'text', max: 300 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_order_items_order ON order_items (order_id)',
        'CREATE INDEX idx_order_items_store ON order_items (store_id)',
        'CREATE INDEX idx_order_items_product ON order_items (product_id)',
      ],
    })
    app.save(orderItems)

    // ------------------------------------------------------------------
    // 3) order_status_history
    // ------------------------------------------------------------------
    const statusHistory = new Collection({
      name: 'order_status_history',
      type: 'base',
      listRule:
        "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && @request.auth.store_id = order_id.store_id) || (@request.auth.id != '' && order_id.customer_id = @request.auth.id)",
      viewRule:
        "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && @request.auth.store_id = order_id.store_id) || (@request.auth.id != '' && order_id.customer_id = @request.auth.id)",
      createRule: null, // só o servidor (hook) grava histórico
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'order_id',
          type: 'relation',
          required: true,
          collectionId: ordersCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'store_id',
          type: 'relation',
          required: true,
          collectionId: storesCol.id,
          maxSelect: 1,
        },
        { name: 'from_status', type: 'text', max: 40 },
        {
          name: 'to_status',
          type: 'select',
          required: true,
          values: [
            'awaiting_confirmation',
            'confirmed',
            'preparing',
            'ready_for_pickup',
            'out_for_delivery',
            'delivered',
            'cancelled',
          ],
          maxSelect: 1,
        },
        { name: 'changed_by_id', type: 'relation', collectionId: usersCol.id, maxSelect: 1 },
        { name: 'changed_by_email', type: 'text' },
        { name: 'changed_by_role', type: 'text' },
        { name: 'reason', type: 'text', max: 500 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_order_status_history_order ON order_status_history (order_id)',
        'CREATE INDEX idx_order_status_history_store ON order_status_history (store_id)',
      ],
    })
    app.save(statusHistory)

    // ------------------------------------------------------------------
    // 4) store_settings (1:1 com stores) + backfill
    // ------------------------------------------------------------------
    const storeSettings = new Collection({
      name: 'store_settings',
      type: 'base',
      listRule:
        "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && @request.auth.store_id = store_id)",
      viewRule:
        "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && @request.auth.store_id = store_id)",
      createRule: null, // criado por migração/hook — lojista só edita
      updateRule:
        "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && @request.auth.store_id = store_id)",
      deleteRule: null,
      fields: [
        {
          name: 'store_id',
          type: 'relation',
          required: true,
          collectionId: storesCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'delivery_enabled', type: 'bool' },
        { name: 'pickup_enabled', type: 'bool' },
        { name: 'delivery_fee', type: 'number', min: 0 },
        { name: 'free_delivery_min', type: 'number', min: 0 },
        { name: 'min_order_value', type: 'number', min: 0 },
        { name: 'accepts_pix', type: 'bool' },
        { name: 'accepts_cash', type: 'bool' },
        { name: 'accepts_card_on_delivery', type: 'bool' },
        { name: 'accepts_card_online', type: 'bool' },
        { name: 'opening_hours', type: 'json' },
        { name: 'estimated_time', type: 'text', max: 60 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_store_settings_store ON store_settings (store_id)'],
    })
    app.save(storeSettings)

    // Backfill idempotente: uma linha por loja, herdando dados de stores
    const allStores = app.findRecordsByFilter('stores', '', '', 0, 0)
    for (const s of allStores) {
      const existing = app.findRecordsByFilter('store_settings', 'store_id = {:sid}', '', 1, 0, {
        sid: s.id,
      })
      if (existing && existing.length > 0) continue

      const fee = Number(s.get('delivery_fee') ?? 0) || 0
      const deliveryType = s.getString('delivery_type') || 'fixed'
      const rec = new Record(storeSettings)
      rec.set('store_id', s.id)
      rec.set('delivery_enabled', deliveryType !== 'pickup_only')
      rec.set('pickup_enabled', deliveryType === 'pickup_only' || deliveryType === 'free')
      rec.set('delivery_fee', fee)
      rec.set('min_order_value', Number(s.get('min_order_value') ?? 0) || 0)
      rec.set('accepts_pix', !!s.get('accepts_pix'))
      rec.set('accepts_cash', !!s.get('accepts_cash'))
      rec.set('accepts_card_on_delivery', !!s.get('accepts_card_on_delivery'))
      rec.set('opening_hours', s.get('opening_hours') || null)
      rec.set('estimated_time', s.getString('estimated_time') || '')
      app.save(rec)
    }
  },
  (app) => {
    // down: remove as coleções novas e reverte campos de orders
    try {
      app.delete(app.findCollectionByNameOrId('store_settings'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('order_status_history'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('order_items'))
    } catch (_) {}
    try {
      const ordersCol = app.findCollectionByNameOrId('orders')
      for (const name of [
        'fulfillment_type',
        'pickup_name',
        'pickup_notes',
        'customer_note',
        'cancel_reason',
        'idempotency_key',
        'total_items',
      ]) {
        const f = ordersCol.fields.getByName(name)
        if (f) ordersCol.fields.removeByName(name)
      }
      const pm = ordersCol.fields.getByName('payment_method')
      if (pm) {
        pm.values = ['pix', 'cash', 'card_on_delivery']
        pm.maxSelect = 1
      }
      ordersCol.removeIndex('idx_orders_store_idem')
      ordersCol.removeIndex('idx_orders_customer')
      app.save(ordersCol)
    } catch (_) {}
  },
)
