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
const months = { MONTHLY: 1, QUARTERLY: 3, SEMIANNUALLY: 6, YEARLY: 12 }
function end(date, cycle) {
  const start = new Date(date + 'T00:00:00Z')
  const last = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months[cycle] + 1, 0),
  )
  last.setUTCDate(Math.min(start.getUTCDate(), last.getUTCDate()))
  return last.toISOString().slice(0, 10)
}
function paidUntil(s, now) {
  let until = ''
  for (const p of s.periods || []) {
    if (!p.paid || (p.date > now && p.date > until)) continue
    const limit = end(p.date, p.cycle || 'MONTHLY')
    if (limit > until) until = limit
  }
  return until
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
  const until = paidUntil(s, now)
  if (until > now) return 'active'
  if (s.state === 'inactive') return 'inactive'
  if (!record && current && current.getString('status') === 'paga') return 'manual'
  if (s.state !== 'linked' || s.status !== 'ACTIVE' || !until) return 'pending'
  const days = (Date.parse(now) - Date.parse(until)) / 86400000
  return days === 0 ? 'current' : days <= 3 ? 'grace' : 'overdue'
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
module.exports = { months, paidUntil, end, today, due, link, entitlement, allowed, guard }
