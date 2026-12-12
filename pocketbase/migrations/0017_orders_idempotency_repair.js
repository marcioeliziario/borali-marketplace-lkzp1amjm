/**
 * BORALI — última barreira para a idempotência de pedidos.
 *
 * A 0012 histórica usou `store_id + idempotency_key` como expressão SQLite.
 * Recrie o índice como duas colunas e ignore chaves vazias de registros
 * legados, que não representam uma tentativa idempotente.
 */
migrate(
  (app) => {
    const orders = app.findCollectionByNameOrId('orders')
    try {
      orders.removeIndex('idx_orders_store_idem')
    } catch (_) {}
    orders.addIndex(
      'idx_orders_store_idem',
      true,
      'store_id, idempotency_key',
      "idempotency_key != ''",
    )
    app.save(orders)
  },
  (app) => {
    const orders = app.findCollectionByNameOrId('orders')
    try {
      orders.removeIndex('idx_orders_store_idem')
    } catch (_) {}
    orders.addIndex('idx_orders_store_idem', true, 'store_id + idempotency_key', '')
    app.save(orders)
  },
)
