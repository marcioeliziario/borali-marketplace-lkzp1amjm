// Only included in the isolated homologation image.
migrate(app => {
  const city = new Record(app.findCollectionByNameOrId('cities'))
  city.set('name', 'Borali Teste')
  city.set('state', 'XX')
  city.set('slug', 'obidos')
  city.set('is_active', true)
  city.set('is_pilot', true)
  app.save(city)
})
