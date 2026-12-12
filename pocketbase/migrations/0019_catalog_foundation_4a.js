/**
 * BORALI — fundação 4A do catálogo central (schema-only).
 *
 * Identidade canônica, taxonomia e ofertas por loja coexistem com o catálogo
 * legado. Nenhuma linha é semeada e nenhum produto existente é reclassificado;
 * o backfill fica para uma rodada própria após a homologação desta base.
 */
migrate(
  (app) => {
    let taxonomy
    try {
      taxonomy = app.findCollectionByNameOrId('catalog_taxonomy')
    } catch (_) {
      taxonomy = new Collection({
        name: 'catalog_taxonomy',
        type: 'base',
        listRule: 'is_active = true',
        viewRule: 'is_active = true',
        createRule: "@request.auth.role = 'admin'",
        updateRule: "@request.auth.role = 'admin'",
        deleteRule: "@request.auth.role = 'admin'",
        fields: [
          { name: 'name', type: 'text', required: true, max: 160 },
          { name: 'slug', type: 'text', required: true, max: 160 },
          { name: 'is_active', type: 'bool' },
          { name: 'display_order', type: 'number' },
          { name: 'description', type: 'text', max: 500 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_catalog_taxonomy_slug ON catalog_taxonomy (slug)'],
      })
      app.save(taxonomy)
      taxonomy.fields.add(
        new RelationField({
          name: 'parent_id',
          collectionId: taxonomy.id,
          maxSelect: 1,
        }),
      )
      app.save(taxonomy)
    }

    let catalogProducts
    try {
      catalogProducts = app.findCollectionByNameOrId('catalog_products')
    } catch (_) {
      catalogProducts = new Collection({
        name: 'catalog_products',
        type: 'base',
        listRule: 'is_active = true',
        viewRule: 'is_active = true',
        createRule: "@request.auth.role = 'admin'",
        updateRule: "@request.auth.role = 'admin'",
        deleteRule: "@request.auth.role = 'admin'",
        fields: [
          { name: 'canonical_name', type: 'text', required: true, max: 240 },
          { name: 'normalized_name', type: 'text', required: true, max: 240 },
          { name: 'brand', type: 'text', max: 160 },
          { name: 'unit', type: 'text', required: true, max: 40 },
          { name: 'ean_gtin', type: 'text', max: 32 },
          { name: 'is_active', type: 'bool' },
          { name: 'description', type: 'text', max: 1000 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_catalog_product_ean ON catalog_products (ean_gtin) WHERE ean_gtin != ''",
          'CREATE INDEX idx_catalog_product_name ON catalog_products (normalized_name)',
        ],
      })
      app.save(catalogProducts)
      catalogProducts.fields.add(
        new RelationField({
          name: 'taxonomy_id',
          collectionId: taxonomy.id,
          maxSelect: 1,
        }),
      )
      app.save(catalogProducts)
    }

    let offers
    try {
      offers = app.findCollectionByNameOrId('catalog_offers')
    } catch (_) {
      const stores = app.findCollectionByNameOrId('stores')
      offers = new Collection({
        name: 'catalog_offers',
        type: 'base',
        listRule: 'is_active = true',
        viewRule: 'is_active = true',
        createRule:
          "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id = store_id)",
        updateRule:
          "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id = store_id)",
        deleteRule: "@request.auth.role = 'admin'",
        fields: [
          {
            name: 'catalog_product_id',
            type: 'relation',
            required: true,
            collectionId: catalogProducts.id,
            maxSelect: 1,
          },
          {
            name: 'store_id',
            type: 'relation',
            required: true,
            collectionId: stores.id,
            maxSelect: 1,
          },
          { name: 'legacy_product_id', type: 'text', max: 40 },
          { name: 'price', type: 'number', min: 0 },
          { name: 'promo_price', type: 'number', min: 0 },
          { name: 'stock', type: 'number', min: 0 },
          { name: 'track_stock', type: 'bool' },
          { name: 'is_available', type: 'bool' },
          { name: 'is_active', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_catalog_offer_store_product ON catalog_offers (catalog_product_id, store_id)',
          'CREATE INDEX idx_catalog_offer_store ON catalog_offers (store_id)',
        ],
      })
      app.save(offers)
    }

    const products = app.findCollectionByNameOrId('products')
    if (!products.fields.getByName('catalog_product_id')) {
      products.fields.add(
        new RelationField({
          name: 'catalog_product_id',
          collectionId: catalogProducts.id,
          maxSelect: 1,
        }),
      )
      app.save(products)
    }
  },
  (app) => {
    try {
      const products = app.findCollectionByNameOrId('products')
      const field = products.fields.getByName('catalog_product_id')
      if (field) products.fields.remove(field)
      app.save(products)
    } catch (_) {}
    // As coleções podem ter existido antes de esta migração (a rotina `up`
    // reutiliza schema parcial). Não as apague no rollback: sem uma tabela de
    // metadados da migração não há como distinguir uma coleção preexistente de
    // uma criada aqui sem arriscar dados do catálogo.
  },
)
