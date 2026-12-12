// Incremental sobre o PR #6. Preserva as reservas e os eventos da primeira versão.
migrate(
  (app) => {
    const links = app.findCollectionByNameOrId('asaas_sandbox')
    for (const field of ['customer_id', 'subscription_id']) {
      links.fields.add(new TextField({ name: field }))
      links.addIndex('idx_asaas_' + field, true, field, field + " != ''")
    }
    app.save(links)
    const events = new Collection({
      name: 'asaas_events',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'event_id', type: 'text', required: true, max: 200 },
        { name: 'subject', type: 'text', required: true },
        { name: 'created', type: 'autodate', onCreate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_asaas_event ON asaas_events (event_id)'],
    })
    app.save(events)
    for (const link of app.findRecordsByFilter('asaas_sandbox', '', '', 0, 0)) {
      const state = JSON.parse(link.getString('snapshot'))
      link.set('customer_id', state.customer || '')
      link.set('subscription_id', state.id || '')
      app.save(link)
      for (const id of state.events || []) {
        const event = new Record(events)
        event.set('subject', link.getString('subject'))
        event.set('event_id', id)
        app.save(event)
      }
    }
  },
  () => {
    throw Error('Preservar vínculos e eventos. Desligue a integração para reverter.')
  },
)
