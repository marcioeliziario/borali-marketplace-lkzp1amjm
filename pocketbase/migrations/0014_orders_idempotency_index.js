// Corrige a expressão aritmética da 0012. Pedidos legados têm chave vazia.
migrate(
  (app) => {
    const orders = app.findCollectionByNameOrId('orders')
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
    orders.addIndex('idx_orders_store_idem', true, 'store_id + idempotency_key', '')
    app.save(orders)
  },
)
