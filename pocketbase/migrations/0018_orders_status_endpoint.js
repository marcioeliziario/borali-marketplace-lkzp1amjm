/**
 * BORALI — status de pedidos somente pela rota transacional.
 *
 * O hook HTTP grava pedido, estoque, histórico e auditoria na mesma
 * transação. A coleção deixa de aceitar PATCH direto para não abrir uma
 * segunda fronteira de persistência.
 */
migrate(
  (app) => {
    const orders = app.findCollectionByNameOrId('orders')
    orders.updateRule = null
    app.save(orders)
  },
  (app) => {
    const orders = app.findCollectionByNameOrId('orders')
    orders.updateRule =
      "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id = store_id)"
    app.save(orders)
  },
)
