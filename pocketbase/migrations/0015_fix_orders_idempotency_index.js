/**
 * BORALI — Corrige o índice composto de idempotência dos pedidos.
 *
 * A migração 0012 usou `store_id + idempotency_key`. No SQLite, `+` é
 * soma aritmética, não separador de colunas; chaves distintas podiam então
 * colidir no índice UNIQUE e pedidos válidos retornavam HTTP 400.
 * O índice correto usa a lista de colunas separada por vírgula.
 */
migrate(
  (app) => {
    const orders = app.findCollectionByNameOrId('orders')
    orders.removeIndex('idx_orders_store_idem')
    orders.addIndex('idx_orders_store_idem', true, 'store_id, idempotency_key', '')
    app.save(orders)
  },
  (app) => {
    const orders = app.findCollectionByNameOrId('orders')
    orders.removeIndex('idx_orders_store_idem')
    // Keep the corrected composite index on rollback as well. The previous
    // migration used `+`, which is SQLite arithmetic and caused collisions.
    orders.addIndex('idx_orders_store_idem', true, 'store_id, idempotency_key', '')
    app.save(orders)
  },
)
