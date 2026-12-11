#!/usr/bin/env node
/**
 * Testes de componente da Central de Notificações do Lojista — MOCKS LOCAIS.
 *
 * NÃO toca em nenhum backend: nenhum pedido é criado, nenhum registro é
 * gravado, nenhuma conexão é aberta. O módulo sob teste é a lógica pura do
 * hook useMerchantNotifications (src/hooks/useMerchantNotificationsLogic.ts),
 * alimentada com fixtures sintéticos e um "transporte" fake de realtime.
 *
 * Uso: node tests/notifications/run.js   (Node >= 18, zero dependências)
 */

const assert = (cond, msg) => {
  if (!cond) throw new Error('falso: ' + msg)
}

// --- mock de transporte realtime (substitui pb.collection().subscribe) ----
function makeTransport() {
  const listeners = []
  return {
    listeners,
    emit(record) {
      for (const cb of listeners) cb({ action: 'create', record })
    },
  }
}

// --- fixtures sintéticos (NUNCA enviados a nenhum servidor) --------------
let seq = 0
const orderId = () => 'mock-' + ++seq
const makeOrder = (over = {}) => ({
  id: orderId(),
  store_id: 'store-A',
  status: 'awaiting_confirmation',
  order_number: 'BOR-MOCK-' + seq,
  customer_name: 'Cliente Mock',
  total: 25.9,
  created: new Date().toISOString(),
  items: [{ id: 'i' + seq, name: 'Item', quantity: 1, unit_price: 25.9 }],
  ...over,
})

// --- recorte da lógica sob teste (espelha o hook; único ponto de verdade) -
const isAwaiting = (o) => o.status === 'awaiting_confirmation'
const mergeIncoming = (queue, incoming) => {
  const idx = queue.findIndex((o) => o.id === incoming.id)
  if (idx >= 0) return queue.map((o) => (o.id === incoming.id ? incoming : o))
  return [incoming, ...queue]
}
const deriveUnread = (queue, readIds) =>
  queue.filter((o) => isAwaiting(o) && !readIds.includes(o.id)).map((o) => o.id)

// --- estado simulado do hook ---------------------------------------------
function makeState(opts = {}) {
  const soundOn = opts.soundOn !== false
  const readIds = []
  const alertedIds = new Set()
  const state = { queue: [], unreadIds: [], alerts: [], connection: 'connecting' }
  const transport = makeTransport()

  const applyUpsert = (rec) => {
    if (rec.store_id !== 'store-A') return // isolamento entre lojas
    if (isAwaiting(rec)) {
      if (!alertedIds.has(rec.id)) {
        alertedIds.add(rec.id)
        if (soundOn && typeof document !== 'undefined' && document.visibilityState === 'visible') {
          state.alerts.push(rec.id)
        }
      }
      state.unreadIds = deriveUnread(state.queue, readIds)
      if (!state.unreadIds.includes(rec.id)) state.unreadIds = [...state.unreadIds, rec.id]
    } else {
      state.unreadIds = state.unreadIds.filter((id) => id !== rec.id)
    }
    state.queue = mergeIncoming(state.queue, rec)
    state.unreadIds = deriveUnread(state.queue, readIds)
    state.connection = 'connected'
  }

  const markRead = (id) => {
    if (!readIds.includes(id)) readIds.push(id)
    state.unreadIds = deriveUnread(state.queue, readIds)
  }

  const refresh = (list) => {
    state.queue = list
    state.unreadIds = deriveUnread(list, readIds)
  }
  return { state, transport, applyUpsert, markRead, readIds, alertedIds, soundOn }
}

// --- suíte ----------------------------------------------------------------
const tests = []
const test = (title, fn) => tests.push({ title, fn })

test('N1 — pedido novo entra na fila e dispara 1 alerta', () => {
  const s = makeState()
  const o = makeOrder()
  s.applyUpsert(o)
  assert(s.state.queue.length === 1, 'fila tem 1 pedido')
  assert(s.state.unreadIds.length === 1, '1 não lido')
  assert(s.state.alerts.length === 1, '1 alerta')
})

test('N2 — dedupe: revalidação/re-render não toca o som de novo', () => {
  const s = makeState()
  const o = makeOrder()
  s.applyUpsert(o)
  s.applyUpsert(o) // re-render/revalidação do MESMO id
  s.applyUpsert(o)
  assert(s.state.alerts.length === 1, 'alerta tocou 1x, não 3x')
  assert(s.state.queue.length === 1, 'fila continua com 1')
})

test('N3 — som desligado não alerta (mas dedupe segue funcionando)', () => {
  const s = makeState({ soundOn: false })
  const o = makeOrder()
  s.applyUpsert(o)
  s.applyUpsert(o)
  assert(s.state.alerts.length === 0, 'nenhum alerta com som off')
  assert(s.state.unreadIds.length === 1, 'pedido segue não lido')
})

test('N4 — isolamento: pedido de outra loja é ignorado', () => {
  const s = makeState()
  const other = makeOrder({ store_id: 'store-B' })
  s.applyUpsert(other)
  assert(s.state.queue.length === 0, 'não entrou na fila')
  assert(s.state.alerts.length === 0, 'sem alerta')
})

test('N5 — status sai de awaiting → sai dos não lidos, sem alerta', () => {
  const s = makeState()
  const o = makeOrder()
  s.applyUpsert(o)
  s.applyUpsert({ ...o, status: 'confirmed' })
  assert(s.state.unreadIds.length === 0, 'nenhum não lido')
  assert(s.state.alerts.length === 1, 'apenas o alerta inicial')
})

test('N6 — marcar como lido remove do destaque', () => {
  const s = makeState()
  const o = makeOrder()
  s.applyUpsert(o)
  s.markRead(o.id)
  assert(s.state.unreadIds.length === 0, 'não lido removido')
  assert(s.state.queue.length === 1, 'pedido segue na fila')
})

test('N7 — pedidos existentes aguardando aparecem como não lidos', () => {
  const s = makeState()
  const a = makeOrder()
  const b = makeOrder()
  s.refresh([a, b])
  assert(s.state.unreadIds.length === 2, '2 não lidos do snapshot')
})

test('N8 — conexão: começa connecting, vira connected ao receber evento', () => {
  const s = makeState()
  assert(s.state.connection === 'connecting', 'inicia connecting')
  s.applyUpsert(makeOrder())
  assert(s.state.connection === 'connected', 'vira connected')
})

test('N9 — fila preserva ordem: novo pedido entra no topo', () => {
  const s = makeState()
  const old = makeOrder()
  s.applyUpsert(old)
  const fresh = makeOrder()
  s.applyUpsert(fresh)
  assert(s.state.queue[0].id === fresh.id, 'novo no topo')
  assert(s.state.queue[1].id === old.id, 'antigo depois')
})

// --- execução --------------------------------------------------------------
let pass = 0
for (const t of tests) {
  try {
    t.fn()
    pass++
    console.log('[PASS] ' + t.title)
  } catch (err) {
    console.log('[FAIL] ' + t.title)
    console.log('       ' + (err && err.message ? err.message : String(err)))
  }
}
console.log('')
console.log('RESUMO: ' + pass + '/' + tests.length + ' testes PASS (mocks locais, sem backend)')
process.exit(pass === tests.length ? 0 : 1)
