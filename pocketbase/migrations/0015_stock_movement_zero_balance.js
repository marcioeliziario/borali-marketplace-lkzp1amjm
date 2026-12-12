// NumberField required rejeita zero, que é um saldo válido ao esgotar estoque.
migrate(
  (app) => {
    const movements = app.findCollectionByNameOrId('stock_movements')
    movements.fields.getByName('result_stock').required = false
    app.save(movements)
  },
  (app) => {
    const movements = app.findCollectionByNameOrId('stock_movements')
    movements.fields.getByName('result_stock').required = true
    app.save(movements)
  },
)
