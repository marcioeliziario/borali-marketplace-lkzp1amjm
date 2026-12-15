// Synthetic-only catalog fixtures for the restricted functional homologation stack.
// No business accounts, real stores, payments, or credentials are created here.
migrate(
  (app) => {
    const city = app.findFirstRecordByData('cities', 'slug', 'obidos')
    const categories = app.findRecordsByFilter('categories', '', '', 1, 0, null)
    const storesCol = app.findCollectionByNameOrId('stores')
    const productsCol = app.findCollectionByNameOrId('products')
    const store = new Record(storesCol)
    store.set('name', 'Loja Fictícia de Homologação')
    store.set('trade_name', 'Borali Teste')
    store.set('slug', 'borali-teste')
    store.set('city_id', city.id)
    store.set('category_ids', categories.length ? [categories[0].id] : [])
    store.set('description', 'Estabelecimento sintético exclusivo para testar pedidos na homologação.')
    store.set('status', 'approved')
    store.set('is_active', true)
    store.set('is_demo', true)
    store.set('delivery_type', 'fixed')
    store.set('delivery_fee', 5)
    store.set('min_order_value', 1)
    store.set('estimated_time', '30-45 min')
    store.set('accepts_pix', true)
    store.set('accepts_cash', true)
    store.set('accepts_card_on_delivery', true)
    app.save(store)

    const settings = new Record(app.findCollectionByNameOrId('store_settings'))
    settings.set('store_id', store.id)
    settings.set('delivery_enabled', true)
    settings.set('pickup_enabled', true)
    settings.set('delivery_fee', 5)
    settings.set('free_delivery_min', 0)
    settings.set('min_order_value', 1)
    settings.set('accepts_pix', true)
    settings.set('accepts_cash', true)
    settings.set('accepts_card_on_delivery', true)
    app.save(settings)

    const fixtures = [
      { name: 'Produto Fictício A', price: 5, stock: 100 },
      { name: 'Produto Fictício B', price: 8, stock: 50 },
    ]
    for (const fixture of fixtures) {
      const product = new Record(productsCol)
      product.set('store_id', store.id)
      product.set('category_id', categories.length ? categories[0].id : '')
      product.set('name', fixture.name)
      product.set('description', 'Item sintético, sem valor comercial.')
      product.set('unit', 'un')
      product.set('price', fixture.price)
      product.set('stock', fixture.stock)
      product.set('track_stock', true)
      product.set('is_available', true)
      product.set('is_demo', true)
      product.set('status', 'active')
      app.save(product)
    }
  },
  (app) => {
    const stores = app.findRecordsByFilter('stores', "slug = 'borali-teste'", '', 0, 0, null)
    for (const store of stores) app.delete(store)
  },
)
