/**
 * BORALI — Onda 2A: marcadores de restauração de estoque.
 *
 * A baixa e a restauração de estoque precisam ser auditáveis por pedido. O
 * marcador no pedido torna a restauração uma operação idempotente e o
 * order_id em stock_movements permite provar isso via API.
 */
migrate(
  (app) => {
    const orders = app.findCollectionByNameOrId('orders')
    if (!orders.fields.getByName('stock_restored')) {
      orders.fields.add(new BoolField({ name: 'stock_restored' }))
      app.save(orders)
    }

    const movements = app.findCollectionByNameOrId('stock_movements')
    if (!movements.fields.getByName('order_id')) {
      movements.fields.add(
        new RelationField({
          name: 'order_id',
          collectionId: orders.id,
          maxSelect: 1,
        }),
      )
      app.save(movements)
    }
  },
  (app) => {
    try {
      const movements = app.findCollectionByNameOrId('stock_movements')
      const field = movements.fields.getByName('order_id')
      if (field) movements.fields.remove(field)
      app.save(movements)
    } catch (_) {}
    try {
      const orders = app.findCollectionByNameOrId('orders')
      const field = orders.fields.getByName('stock_restored')
      if (field) orders.fields.remove(field)
      app.save(orders)
    } catch (_) {}
  },
)
