// Synthetic fixtures for the restricted Borali functional homologation stack.
// Passwords are injected only through root-owned runtime environment variables.
migrate(
  (app) => {
    const findByFilter = (collection, filter) => {
      const records = app.findRecordsByFilter(collection, filter, '', 1, 0, null)
      return records && records.length ? records[0] : null
    }
    const city = findByFilter('cities', "slug = 'obidos'")
    if (!city) throw new Error('Synthetic homologation city is missing')

    let category = null
    try {
      const categories = app.findRecordsByFilter('categories', '', '', 1, 0, null)
      if (categories && categories.length) category = categories[0]
    } catch (_) {}

    const storeSlug = 'borali-homologacao-ficticia'
    let store = findByFilter('stores', "slug = '" + storeSlug + "'")
    if (!store) {
      store = new Record(app.findCollectionByNameOrId('stores'))
      store.set('name', 'Loja Fictícia Borali')
      store.set('trade_name', 'Estabelecimento Sintético de Homologação')
      store.set('slug', storeSlug)
      store.set('city_id', city.id)
      store.set('status', 'approved')
      store.set('is_active', true)
      store.set('is_demo', true)
      store.set('delivery_type', 'fixed')
      store.set('delivery_fee', 5)
      store.set('min_order_value', 1)
      store.set('estimated_time', '20-30 min')
      store.set('accepts_pix', true)
      store.set('accepts_cash', true)
      store.set('accepts_card_on_delivery', true)
      if (category) store.set('category_ids', [category.id])
      app.save(store)
    }

    let settings = findByFilter('store_settings', "store_id = '" + store.id + "'")
    if (!settings) {
      settings = new Record(app.findCollectionByNameOrId('store_settings'))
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
    }

    const products = [
      { slug: 'produto-ficticio-a', name: 'Produto Fictício A', price: 5, stock: 100 },
      { slug: 'produto-ficticio-b', name: 'Produto Fictício B', price: 8, stock: 50 },
    ]
    for (const fixture of products) {
      const existing = findByFilter('products', "store_id = '" + store.id + "' && name = '" + fixture.name + "'")
      if (existing) continue
      const product = new Record(app.findCollectionByNameOrId('products'))
      product.set('store_id', store.id)
      if (category) product.set('category_id', category.id)
      product.set('name', fixture.name)
      product.set('description', 'Produto de teste sintético, sem valor comercial.')
      product.set('unit', 'un')
      product.set('price', fixture.price)
      product.set('stock', fixture.stock)
      product.set('track_stock', true)
      product.set('is_available', true)
      product.set('is_demo', true)
      product.set('status', 'active')
      app.save(product)
    }

    const adminPassword = $os.getenv('BORALI_HOMOLOG_ADMIN_PASSWORD')
    const merchantPassword = $os.getenv('BORALI_HOMOLOG_MERCHANT_PASSWORD')
    if (!adminPassword || !merchantPassword) {
      throw new Error('Synthetic homologation runtime passwords must be configured')
    }
    const ensureUser = (email, name, role, password, storeId) => {
      let user = findByFilter('users', "email = '" + email + "'")
      if (!user) {
        user = new Record(app.findCollectionByNameOrId('users'))
        user.set('email', email)
        user.set('name', name)
        user.set('phone', '0000000000')
        user.set('role', role)
        user.set('verified', true)
        user.setPassword(password)
        if (storeId) user.set('store_id', storeId)
        app.save(user)
      }
    }
    ensureUser('admin@borali-hom.test', 'Admin Fictício Borali', 'admin', adminPassword, '')
    ensureUser('lojista@borali-hom.test', 'Lojista Fictício Borali', 'merchant', merchantPassword, store.id)
  },
  (app) => {
    const users = app.findRecordsByFilter('users', "email ~ '@borali-hom.test'", '', 0, 0, null)
    for (const user of users) app.delete(user)
    const stores = app.findRecordsByFilter('stores', "slug = 'borali-homologacao-ficticia'", '', 0, 0, null)
    for (const store of stores) app.delete(store)
  },
)
