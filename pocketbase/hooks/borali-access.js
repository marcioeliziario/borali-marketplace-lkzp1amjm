// Acesso comercial. Não muda aprovação, bloqueios administrativos nem pedidos existentes.
function today() {
  return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10)
}
function due(app, store, month) {
  return app.findRecordsByFilter(
    'merchant_dues',
    'store_id={:store} && reference_month={:month}',
    '',
    1,
    0,
    { store, month },
  )[0]
}
function link(app, store) {
  return app.findRecordsByFilter('asaas_sandbox', 'subject={:store}', '', 1, 0, { store })[0]
}
function entitlement(app, store, now = today()) {
  const month = now.slice(0, 7)
  const current = due(app, store, month)
  const record = link(app, store)
  const s = record ? JSON.parse(record.getString('snapshot')) : {}
  if (
    app.findRecordsByFilter(
      'merchant_dues',
      "store_id={:store} && is_exempt=false && status!='paga' && status!='isenta' && (status='bloqueada' || due_date < {:cutoff})",
      '',
      1,
      0,
      {
        store,
        cutoff:
          new Date(Date.parse(now) - 3 * 86400000).toISOString().slice(0, 10) + ' 00:00:00.000Z',
      },
    ).length
  )
    return 'overdue'
  if (current && (current.getBool('is_exempt') || current.getString('status') === 'isenta'))
    return 'exempt'
  if (s.state === 'review') return 'review'
  if (s.state === 'inactive') return 'inactive'
  if (!record && current && current.getString('status') === 'paga') return 'manual'
  if (s.state !== 'linked' || s.status !== 'ACTIVE') return 'pending'
  const periods = s.periods || []
  if (
    periods.some((p) => p.paid && p.month === month) &&
    current &&
    current.getString('status') === 'paga'
  )
    return 'active'
  const prev = new Date(Date.parse(month + '-01') - 86400000).toISOString().slice(0, 7)
  if (!current || !periods.some((p) => p.paid && p.month === prev)) return 'pending'
  const days = (Date.parse(now) - Date.parse(current.getString('due_date').slice(0, 10))) / 86400000
  return days <= 0 ? 'current' : days <= 3 ? 'grace' : 'overdue'
}
function allowed(status) {
  return ['active', 'manual', 'exempt', 'current', 'grace'].includes(status)
}
function guard(app, store) {
  if (
    $os.getenv('BORALI_ASAAS_MODE') === 'sandbox' &&
    (!store || !allowed(entitlement(app, store)))
  )
    throw new ForbiddenError('Regularize a mensalidade da loja para liberar a operação.')
}
module.exports = { today, due, link, entitlement, allowed, guard }
