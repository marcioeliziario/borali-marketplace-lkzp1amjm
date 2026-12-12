/**
 * BORALI v0.2 — Catálogo e Gestão de Produtos
 * Novos campos em products (promoções com período, fotos, variações, complementos,
 * estoque detalhado, peso variável, dados regulados), nova coleção store_categories
 * (categorias internas por estabelecimento) e stock_movements (histórico de estoque).
 * NÃO remove nem recria coleções da v0.1.
 */
migrate(
  (app) => {
    const storesCol = app.findCollectionByNameOrId('stores')
    const productsCol = app.findCollectionByNameOrId('products')

    // 1. Coleção de categorias internas por estabelecimento
    let storeCategories
    try {
      storeCategories = app.findCollectionByNameOrId('store_categories')
    } catch (_) {
      storeCategories = new Collection({
        name: 'store_categories',
        type: 'base',
        listRule: '',
        viewRule: '',
        createRule:
          "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id = @request.body.store_id)",
        updateRule:
          "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id = store_id)",
        deleteRule:
          "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id = store_id)",
        fields: [
          {
            name: 'store_id',
            type: 'relation',
            required: true,
            collectionId: storesCol.id,
            maxSelect: 1,
          },
          { name: 'name', type: 'text', required: true },
          { name: 'display_order', type: 'number' },
          { name: 'is_active', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE INDEX idx_storecat_store ON store_categories (store_id)'],
      })
      app.save(storeCategories)
    }

    // 2. Histórico de movimentações de estoque (somente leitura via API; gravado pelo hook)
    let stockMovements
    try {
      stockMovements = app.findCollectionByNameOrId('stock_movements')
    } catch (_) {
      stockMovements = new Collection({
        name: 'stock_movements',
        type: 'base',
        listRule:
          "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id = store_id)",
        viewRule:
          "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id = store_id)",
        createRule: "@request.auth.role = 'admin'",
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'store_id',
            type: 'relation',
            required: true,
            collectionId: storesCol.id,
            maxSelect: 1,
          },
          {
            name: 'product_id',
            type: 'relation',
            required: true,
            collectionId: productsCol.id,
            maxSelect: 1,
          },
          { name: 'variation_key', type: 'text' }, // opcional: ajuste por variação
          { name: 'delta', type: 'number', required: true }, // +entrada / -saída
          { name: 'result_stock', type: 'number', required: true },
          { name: 'reason', type: 'text', required: true },
          { name: 'user_email', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        ],
        indexes: [
          'CREATE INDEX idx_stockmov_product ON stock_movements (product_id)',
          'CREATE INDEX idx_stockmov_created ON stock_movements (created DESC)',
        ],
      })
      app.save(stockMovements)
    }

    // 3. Novos campos em products (todos opcionais — não afeta produtos v0.1)
    const fields = productsCol.fields
    const getByName = (name) => fields.getByName(name)

    const addTextField = (name) => {
      if (!getByName(name)) fields.add(new TextField({ name }))
    }
    const addNumberField = (name) => {
      if (!getByName(name)) fields.add(new NumberField({ name }))
    }
    const addBoolField = (name) => {
      if (!getByName(name)) fields.add(new BoolField({ name }))
    }

    // Unidades extras + unidades personalizadas
    const unitField = getByName('unit')
    if (unitField) {
      const wanted = [
        'un',
        'kg',
        'g',
        'l',
        'ml',
        'cx',
        'pct',
        'fardo',
        'duzia',
        'porcao',
        'garrafa',
        'lata',
        'bandeja',
      ]
      for (const v of wanted) {
        if (!unitField.values.includes(v)) unitField.values.push(v)
      }
    }

    // status ganha 'archived'
    const statusField = getByName('status')
    if (statusField && !statusField.values.includes('archived')) {
      statusField.values.push('archived')
    }

    addTextField('description_full')
    addTextField('subcategory')
    addTextField('internal_code')
    addTextField('custom_unit')
    addTextField('main_photo')
    addTextField('lot')
    addNumberField('promo_starts_at') // timestamp unix
    addNumberField('promo_ends_at') // timestamp unix
    addNumberField('min_stock')
    addNumberField('estimated_weight') // peso estimado (peso variável)
    addNumberField('final_weight') // peso final (sem cobrança automática nesta rodada)
    addBoolField('track_stock') // false p/ sob encomenda / feito na hora
    addBoolField('allow_fractional') // quantidades fracionadas (peso/volume)
    addBoolField('returnable') // embalagem retornável (distribuidoras)
    addBoolField('sale_locked') // venda bloqueada (regulados até validação legal)

    if (!getByName('photos')) {
      fields.add(
        new FileField({
          name: 'photos',
          maxSelect: 10,
          maxSize: 5242880,
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
          thumbs: ['400x400', '100x100'],
        }),
      )
    }

    if (!getByName('expires_at')) {
      fields.add(new DateField({ name: 'expires_at' })) // estrutura futura: validade
    }

    if (!getByName('store_category_id')) {
      fields.add(
        new RelationField({
          name: 'store_category_id',
          collectionId: storeCategories.id,
          maxSelect: 1,
        }),
      )
    }

    // Catálogo público: só produtos ativos; loja/admin veem tudo
    productsCol.listRule =
      "@request.auth.role = 'admin' || (@request.auth.store_id != '' && @request.auth.store_id = store_id) || status = 'active'"
    productsCol.viewRule =
      "@request.auth.role = 'admin' || (@request.auth.store_id != '' && @request.auth.store_id = store_id) || status = 'active'"
    // Impedir que o comerciante altere o store_id de um produto (transferência cruzada)
    productsCol.updateRule =
      "@request.auth.role = 'admin' || (@request.auth.role = 'merchant' && @request.auth.store_id = store_id && store_id = @request.body.store_id)"

    app.save(productsCol)

    // Dados demonstrativos ficam fora da migração; use o seed opt-in.
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('stock_movements'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('store_categories'))
    } catch (_) {}
  },
)
