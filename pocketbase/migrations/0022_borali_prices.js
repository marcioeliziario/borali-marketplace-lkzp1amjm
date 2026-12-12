migrate(
  (app) => {
    const c = new Collection({
      name: 'borali_prices',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'cycle', type: 'text', required: true },
        { name: 'cents', type: 'number', onlyInt: true, required: true, min: 1 },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_borali_cycle ON borali_prices (cycle)'],
    })
    app.save(c)
    for (const [cycle, cents] of Object.entries({
      MONTHLY: 3990,
      QUARTERLY: 10990,
      SEMIANNUALLY: 20990,
      YEARLY: 37990,
    })) {
      const r = new Record(c)
      r.set('cycle', cycle)
      r.set('cents', cents)
      app.save(r)
    }
  },
  (app) => app.delete(app.findCollectionByNameOrId('borali_prices')),
)
