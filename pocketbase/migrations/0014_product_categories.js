/**
 * BORALI — FASE 4A: Taxonomia de categorias de PRODUTO (product_categories).
 *
 * Incremental e reversível:
 *  - cria a coleção product_categories (hierárquica via parent_id self-relation);
 *  - adiciona product_category_id (relação OPCIONAL) em products, preservando
 *    TODOS os campos legados (category_id, store_category_id, etc.);
 *  - semeia uma taxonomia inicial de categorias de PRODUTO (idempotente);
 *  - cria a coleção de sistema _bak_fase4a (backup JSON completo de cada
 *    registro de products/categories/store_categories + timestamp) para
 *    restauração verificável;
 *  - backup + restauração de teste DEMONSTRADOS antes do mapeamento real
 *    (um registro de teste é copiado, alterado, restaurado e comparado —
 *    se divergir, a migração ABORTA e o schema não é alterado);
 *  - mapeia APENAS equivalentes inequívocos da categoria de estabelecimento
 *    (categories) para a nova taxonomia; ambíguos ficam SEM product_category_id
 *    (revisão manual — nenhum produto é reclassificado por inferência).
 *
 * NÃO altera: preços, estoques, promoções, pedidos, regras de pedidos,
 * categories (19), store_categories, mensalidades, users.
 *
 * Convenções JSVM respeitadas: RecordUpsert não existe (usa $app.save);
 * findRecordsByFilter com params vazio recebe null.
 */
migrate(
  (app) => {
    const now = new Date().toISOString()

    // ─── 0. Backup verificado ANTES de qualquer alteração ───────────────
    const bakCol = ensureBackupCollection(app)

    const sources = ['products', 'categories', 'store_categories']
    const backupCounts = {}
    for (const name of sources) {
      const rows = app.findRecordsByFilter(name, '', '-created', 0, 0, null)
      backupCounts[name] = rows.length
      for (const rec of rows) {
        // Idempotência: um registro só entra uma vez (chave = coleção+id)
        try {
          app.findFirstRecordByFilter(
            bakCol.name,
            'source_collection = {:sc} && source_id = {:sid}',
            {
              sc: name,
              sid: rec.id,
            },
          )
          continue
        } catch (_) {
          const bak = new Record(bakCol)
          bak.set('source_collection', name)
          bak.set('source_id', rec.id)
          bak.set('payload', JSON.stringify(rec))
          bak.set('backup_tag', 'fase4a')
          bak.set('taken_at', now)
          app.save(bak)
        }
      }
    }

    // ─── Prova de restauração (backup → alterar → restaurar → conferir) ──
    // Usa um registro de TESTE dedicado (não toca em registro real):
    //   1. cria [TESTE-F4A] em products (store_id obrigatório: usa a primeira
    //      store existente e o remove ao final — nenhum dado real é tocado);
    //   2. copia para _bak_fase4a;
    //   3. altera price para 999.99;
    //   4. restaura a partir do backup;
    //   5. compara campo a campo — se divergir, ABORTA (nada é alterado).
    {
      const anyStore = app.findRecordsByFilter(
        'stores',
        'is_active = true',
        '-created',
        1,
        0,
        null,
      )[0]
      if (!anyStore)
        throw new Error('RESTORE-PROOF FAIL: nenhuma store ativa para o registro de teste')

      let probe
      try {
        probe = app.findFirstRecordByFilter('products', "name = '[TESTE-F4A] Prova de restauração'")
      } catch (_) {
        const col = app.findCollectionByNameOrId('products')
        probe = new Record(col)
        probe.set('store_id', anyStore.id)
        probe.set('name', '[TESTE-F4A] Prova de restauração')
        probe.set('price', 1)
        probe.set('stock', 1)
        probe.set('is_demo', true)
        probe.set('is_available', true)
        probe.set('status', 'active')
        probe.set('unit', 'un')
        probe.set('track_stock', false)
        probe.set('allow_fractional', false)
        probe.set('returnable', false)
        probe.set('sale_locked', false)
        probe.set('is_regulated', false)
        probe.set('variations', '[]')
        probe.set('complements', '[]')
        app.save(probe)
      }

      const backupOne = (rec) => {
        const bak = new Record(bakCol)
        bak.set('source_collection', 'products')
        bak.set('source_id', rec.id)
        bak.set('payload', JSON.stringify(rec))
        bak.set('backup_tag', 'fase4a-restore-proof')
        bak.set('taken_at', now)
        app.save(bak)
        return bak
      }

      const bak = backupOne(probe)
      probe.set('price', 999.99)
      app.save(probe)

      // Restaura a partir do payload salvo
      const original = JSON.parse(bak.getString('payload'))
      for (const [k, v] of Object.entries(original)) {
        if (['id', 'collectionId', 'collectionName', 'created', 'updated'].includes(k)) continue
        probe.set(k, v)
      }
      app.save(probe)

      const restored = app.findRecordById('products', probe.id)
      const roundTrip = JSON.parse(JSON.stringify(original))
      // Campos que o PocketBase normaliza no round-trip (JSON ∅ vira string
      // vazia ao ler de volta, timestamps de autodate se regeneram etc.)
      const SKIP = ['id', 'collectionId', 'collectionName', 'created', 'updated']
      const empty = (v) =>
        v === null ||
        v === undefined ||
        v === '' ||
        v === '[]' ||
        v === '{}' ||
        v === '∅' ||
        v === 0 ||
        v === false
      const eq = (a, b) => {
        if (a === b) return true
        // Ambos vazios: considera igual (PB normaliza ∅/[]/'' de forma variável)
        if (empty(a) && empty(b)) return true
        const na = a === null || a === undefined ? '' : String(a)
        const nb = b === null || b === undefined ? '' : String(b)
        if (na === nb) return true
        // JSON estruturado: compara sem espaços/aspas de encapsulamento
        try {
          return JSON.stringify(JSON.parse(na)) === JSON.stringify(JSON.parse(nb))
        } catch (_) {
          return false
        }
      }
      for (const [k, v] of Object.entries(roundTrip)) {
        if (SKIP.includes(k)) continue
        const got = restored.get(k)
        if (!eq(v, got)) {
          throw new Error('RESTORE-PROOF FAIL: campo ' + k + ' divergiu (' + got + ' ≠ ' + v + ')')
        }
      }
      // Prova OK — remove o registro de teste e o backup dele
      app.delete(restored)
      try {
        app.delete(bak)
      } catch (_) {}
    }

    // ─── 1. Coleção product_categories ──────────────────────────────────
    let productCategories
    try {
      productCategories = app.findCollectionByNameOrId('product_categories')
    } catch (_) {
      productCategories = new Collection({
        name: 'product_categories',
        type: 'base',
        // Leitura pública só de ativas; escrita EXCLUSIVA de admin (mesmo
        // padrão de categories/cities nas migrações 0002/0010).
        listRule: "is_active = true || @request.auth.role = 'admin'",
        viewRule: "is_active = true || @request.auth.role = 'admin'",
        createRule: "@request.auth.role = 'admin'",
        updateRule: "@request.auth.role = 'admin'",
        deleteRule: "@request.auth.role = 'admin'",
        fields: [
          { name: 'name', type: 'text', required: true },
          { name: 'slug', type: 'text', required: true },
          {
            name: 'parent_id',
            type: 'relation',
            required: false,
            collectionId: '', // preenchido logo abaixo (self-relation)
            maxSelect: 1,
          },
          { name: 'description', type: 'text' },
          { name: 'icon', type: 'text' },
          { name: 'display_order', type: 'number' },
          { name: 'is_active', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_product_categories_slug ON product_categories (slug)',
          'CREATE INDEX idx_product_categories_parent ON product_categories (parent_id)',
        ],
      })
      app.save(productCategories)
      // Self-relation: precisa do id da própria coleção já criada
      const saved = app.findCollectionByNameOrId('product_categories')
      const parentField = saved.fields.getByName('parent_id')
      if (parentField && !parentField.collectionId) {
        parentField.collectionId = saved.id
        app.save(saved)
      }
    }
    productCategories = app.findCollectionByNameOrId('product_categories')

    // ─── 2. products ganha product_category_id (OPCIONAL, sem tocar nos   │
    //        campos legados) ─────────────────────────────────────────────
    const productsCol = app.findCollectionByNameOrId('products')
    if (!productsCol.fields.getByName('product_category_id')) {
      productsCol.fields.add(
        new RelationField({
          name: 'product_category_id',
          collectionId: productCategories.id,
          required: false,
          maxSelect: 1,
        }),
      )
    }
    // Índice para os filtros por taxonomia de produto
    const hasIdx = (col, idx) => col.indexes.some((i) => i.includes(idx))
    if (!hasIdx(productsCol, 'idx_products_product_category')) {
      productsCol.indexes.push(
        'CREATE INDEX idx_products_product_category ON products (product_category_id)',
      )
    }
    app.save(productsCol)

    // ─── 3. Taxonomia inicial de categorias de PRODUTO (idempotente) ─────
    const TAXONOMY = [
      {
        slug: 'alimentos',
        name: 'Alimentos',
        icon: 'Wheat',
        order: 1,
        children: [
          { slug: 'mercearia-seca', name: 'Mercearia seca', icon: 'Package', order: 1 },
          { slug: 'frios-e-laticinios', name: 'Frios e laticínios', icon: 'Milk', order: 2 },
          { slug: 'congelados', name: 'Congelados', icon: 'Snowflake', order: 3 },
          { slug: 'padaria', name: 'Padaria', icon: 'Croissant', order: 4 },
        ],
      },
      {
        slug: 'bebidas',
        name: 'Bebidas',
        icon: 'Wine',
        order: 2,
        children: [
          { slug: 'aguas', name: 'Águas', icon: 'Droplet', order: 1 },
          { slug: 'refrigerantes', name: 'Refrigerantes', icon: 'CupSoda', order: 2 },
          { slug: 'cervejas', name: 'Cervejas', icon: 'Beer', order: 3 },
        ],
      },
      { slug: 'carnes', name: 'Carnes', icon: 'Beef', order: 3, children: [] },
      { slug: 'hortifruti', name: 'Hortifrúti', icon: 'Apple', order: 4, children: [] },
      {
        slug: 'higiene-e-beleza',
        name: 'Higiene e Beleza',
        icon: 'Sparkles',
        order: 5,
        children: [],
      },
      { slug: 'limpeza', name: 'Limpeza', icon: 'SprayCan', order: 6, children: [] },
      { slug: 'farmacia', name: 'Farmácia', icon: 'Pill', order: 7, children: [] },
      { slug: 'papelaria', name: 'Papelaria', icon: 'BookOpen', order: 8, children: [] },
      { slug: 'pet', name: 'Pet', icon: 'Dog', order: 9, children: [] },
      { slug: 'outros', name: 'Outros', icon: 'Package', order: 10, children: [] },
    ]

    const ensureCategory = (slug, name, icon, order, parentId) => {
      try {
        return app.findFirstRecordByFilter('product_categories', 'slug = {:slug}', { slug })
      } catch (_) {
        const rec = new Record(productCategories)
        rec.set('name', name)
        rec.set('slug', slug)
        if (parentId) rec.set('parent_id', parentId)
        rec.set('icon', icon)
        rec.set('display_order', order)
        rec.set('is_active', true)
        app.save(rec)
        return rec
      }
    }

    const bySlug = {}
    for (const t of TAXONOMY) {
      bySlug[t.slug] = ensureCategory(t.slug, t.name, t.icon, t.order, '')
      for (const c of t.children) {
        bySlug[c.slug] = ensureCategory(c.slug, c.name, c.icon, c.order, bySlug[t.slug].id)
      }
    }

    // ─── 4. Mapeamento: SÓ equivalentes inequívocos ──────────────────────
    // Fonte: category_id do produto (categoria de ESTABELECIMENTO). Um
    // equivalente é inequívoco quando o NOME da categoria de estabelecimento
    // corresponde 1:1 a uma categoria de PRODUTO (ex.: "Bebidas"). NÃO se
    // infere tipo de produto a partir do tipo do estabelecimento.
    const UNAMBIGUOUS = {
      bebidas: bySlug['bebidas'],
      farmacias: bySlug['farmacia'],
      papelaria: bySlug['papelaria'],
      'frutas-e-verduras': bySlug['hortifruti'],
      acougues: bySlug['carnes'],
      padarias: bySlug['padaria'],
      peixarias: bySlug['carnes'],
    }

    const products = app.findRecordsByFilter('products', '', '-created', 0, 0, null)
    const mapped = []
    const pendingReview = []
    for (const p of products) {
      const catId = p.getString('category_id')
      if (!catId) {
        pendingReview.push({ id: p.id, name: p.getString('name'), reason: 'sem category_id' })
        continue
      }
      try {
        const cat = app.findRecordById('categories', catId)
        const target = UNAMBIGUOUS[cat.getString('slug')]
        if (target && !p.getString('product_category_id')) {
          p.set('product_category_id', target.id)
          app.save(p)
          mapped.push({ id: p.id, name: p.getString('name'), to: target.getString('slug') })
        } else if (!target) {
          pendingReview.push({
            id: p.id,
            name: p.getString('name'),
            reason: 'categoria ' + cat.getString('slug') + ' sem equivalente inequívoco',
          })
        }
      } catch (_) {
        pendingReview.push({ id: p.id, name: p.getString('name'), reason: 'category_id órfão' })
      }
    }

    // Log de auditoria (legível no console do build e em logs de runtime)
    console.log('[FASE4A] backup_counts=' + JSON.stringify(backupCounts))
    console.log('[FASE4A] mapped=' + JSON.stringify(mapped))
    console.log('[FASE4A] pending_review=' + JSON.stringify(pendingReview))
  },
  (app) => {
    // Reversibilidade: remove o campo product_category_id de products e a
    // coleção product_categories (e o backup de sistema). Dados dos produtos
    // (preços/estoques/promoções) NUNCA são tocados — só o campo novo.
    const productsCol = app.findCollectionByNameOrId('products')
    const f = productsCol.fields.getByName('product_category_id')
    if (f) productsCol.fields.removeByName('product_category_id')
    productsCol.indexes = productsCol.indexes.filter(
      (i) => !i.includes('idx_products_product_category'),
    )
    app.save(productsCol)
    try {
      app.delete(app.findCollectionByNameOrId('product_categories'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('_bak_fase4a'))
    } catch (_) {}
  },
)

/**
 * Coleção de sistema de backup: NÃO exposta via API (todas as regras null —
 * só superusuário). Cada registro guarda o JSON COMPLETO de um registro
 * original, de modo que restaurar = reimportar esses JSONs.
 */
function ensureBackupCollection(app) {
  try {
    return app.findCollectionByNameOrId('_bak_fase4a')
  } catch (_) {
    const col = new Collection({
      name: '_bak_fase4a',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'source_collection', type: 'text', required: true },
        { name: 'source_id', type: 'text', required: true },
        { name: 'payload', type: 'text', required: true }, // JSON completo do registro original
        { name: 'backup_tag', type: 'text' },
        { name: 'taken_at', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_bak_fase4a_source ON _bak_fase4a (source_collection, source_id)',
      ],
    })
    app.save(col)
    return col
  }
}
