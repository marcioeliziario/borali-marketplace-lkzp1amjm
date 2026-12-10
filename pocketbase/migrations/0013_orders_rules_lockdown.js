/**
 * BORALI — Onda 2A (continuação): ISOLAMENTO entre estabelecimentos nas
 * coleções de pedidos. Complementa a migração 0012 (estrutura), sem tocar em
 * nenhum dado nem em nenhuma coleção de mensalidades (merchant_dues).
 *
 * Regras aplicadas:
 *  - orders: cliente cria APENAS os seus (customer_id = @request.auth.id) e
 *    só com status inicial pendente, sem valores e sem campos que o SERVIDOR
 *    calcula (recálculo acontece no hook orders.pb.js); loja lê os seus e
 *    altera apenas o status (transição validada no hook); delete só admin.
 *  - order_items e order_status_history: leitura isolada (já existia na 0012)
 *    e escrita NULA — somente o servidor grava.
 *  - store_settings: apenas leitura própria; escrita exige campo-a-campo que
 *    não seja de valor de pedido (o lojista NÃO pode tocar em delivery_fee /
 *    min_order_value, que alimentam o recálculo do servidor).
 */
migrate(
  (app) => {
    const orders = app.findCollectionByNameOrId('orders')

    orders.listRule =
      "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && @request.auth.store_id = store_id) || (@request.auth.id != '' && customer_id = @request.auth.id)"
    orders.viewRule =
      "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && @request.auth.store_id = store_id) || (@request.auth.id != '' && customer_id = @request.auth.id)"

    // Criação: só o próprio cliente autenticado, somente para SI MESMO,
    // somente status inicial pendente — valores/itens/taxas chegam vazios
    // e são recalculados pelo hook server-side a partir de products e
    // store_settings (nada confia no corpo da requisição).
    orders.createRule =
      "@request.auth.id != '' && @request.body.customer_id = @request.auth.id && @request.body.status = 'awaiting_confirmation' && @request.body.subtotal:changed = false && @request.body.total:changed = false && @request.body.delivery_fee:changed = false"
    orders.updateRule =
      "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && @request.auth.store_id = store_id && @request.body.status:changed = true && @request.body.subtotal:changed = false && @request.body.total:changed = false && @request.body.delivery_fee:changed = false && @request.body.customer_id:changed = false)"
    orders.deleteRule = "@request.auth.role = 'admin'"

    app.save(orders)

    // order_items e order_status_history: escrita 100% server-side.
    for (const name of ['order_items', 'order_status_history']) {
      const col = app.findCollectionByNameOrId(name)
      col.createRule = null
      col.updateRule = null
      col.deleteRule = null
      app.save(col)
    }

    // store_settings: o lojista edita o PRÓPRIO registro mas não pode
    // alterar taxas/valores mínimos (alimento do recálculo do servidor).
    const settings = app.findCollectionByNameOrId('store_settings')
    settings.updateRule =
      "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id != '' && @request.auth.store_id = store_id && @request.body.delivery_fee:changed = false && @request.body.min_order_value:changed = false && @request.body.free_delivery_min:changed = false)"
    app.save(settings)
  },
  (app) => {
    const orders = app.findCollectionByNameOrId('orders')
    orders.createRule = "@request.auth.id != ''"
    orders.updateRule =
      "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id = store_id)"
    orders.deleteRule = "@request.auth.role = 'admin'"
    orders.listRule =
      "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id = store_id) || (@request.auth.id != '' && customer_id = @request.auth.id)"
    orders.viewRule =
      "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id = store_id) || (@request.auth.id != '' && customer_id = @request.auth.id)"
    app.save(orders)
  },
)
