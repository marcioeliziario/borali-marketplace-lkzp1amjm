/**
 * BORALI — claim estrutural de cancelamento.
 *
 * O booleano orders.stock_restored impede a repetição sequencial, mas não é
 * suficiente como claim quando duas transações leem `false` ao mesmo tempo.
 * Um único histórico de cancelamento por pedido transforma a gravação do
 * histórico em uma barreira UNIQUE dentro da mesma transação que restaura o
 * estoque. A transação que perder a corrida sofre rollback integral.
 */
migrate(
  (app) => {
    const history = app.findCollectionByNameOrId('order_status_history')
    history.addIndex(
      'idx_order_cancel_once',
      true,
      'order_id, to_status',
      "to_status = 'cancelled'",
    )
    app.save(history)
  },
  (app) => {
    const history = app.findCollectionByNameOrId('order_status_history')
    try {
      history.removeIndex('idx_order_cancel_once')
      app.save(history)
    } catch (_) {}
  },
)
