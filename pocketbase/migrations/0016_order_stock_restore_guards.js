/**
 * BORALI — marca a restauração de estoque por pedido.
 *
 * A coluna no pedido é o claim idempotente da operação; as relações nos
 * movimentos permitem auditar exatamente qual pedido/item alterou o saldo.
 * Esta migração não cria dados demonstrativos.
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
    }
    if (!movements.fields.getByName('order_item_id')) {
      const items = app.findCollectionByNameOrId('order_items')
      movements.fields.add(
        new RelationField({
          name: 'order_item_id',
          collectionId: items.id,
          maxSelect: 1,
        }),
      )
    }
    app.save(movements)
    movements.addIndex('idx_stockmov_order', false, 'order_id', "order_id != ''")
    app.save(movements)
  },
  (app) => {
    try {
      const movements = app.findCollectionByNameOrId('stock_movements')
      movements.removeIndex('idx_stockmov_order')
      const orderItem = movements.fields.getByName('order_item_id')
      if (orderItem) movements.fields.remove(orderItem)
      const order = movements.fields.getByName('order_id')
      if (order) movements.fields.remove(order)
      app.save(movements)
    } catch (_) {}
    try {
      const orders = app.findCollectionByNameOrId('orders')
      const restored = orders.fields.getByName('stock_restored')
      if (restored) orders.fields.remove(restored)
      app.save(orders)
    } catch (_) {}
  },
)
