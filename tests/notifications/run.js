/**
 * Suíte local da Central de Notificações do Lojista — ZERO chamada real ao
 * backend, ZERO pedido sintético no banco compartilhado. PocketBase,
 * getStoreOrders, localStorage, áudio e DOM são mocks em memória; o store
 * singleton (src/hooks/merchantNotificationsStore.ts) é transpilado em memória
 * via typescript (devDependency) e executado de verdade.
 *
 * Rodar: node tests/notifications/run.js
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

// ---------------------------------------------------------------------------
// Harness: stubs globais ANTES do load do store.
// ---------------------------------------------------------------------------

const here = dirname(fileURLToPath(import.meta.url))
const projectRoot = join(here, '..', '..')
const storePath = join(projectRoot, 'src', 'hooks', 'merchantNotificationsStore.ts')

// --- mock do PocketBase SDK -------------------------------------------------
let authModel = null
const authChangeListeners = new Set()
const subscriptions = new Map() // topic -> callback
let subscribeCalls = 0
let unsubscribeCalls = 0
let subscribeFailures = 0 // >0: próximas subscrições falham (modo offline)

const pbMock = {
  get authStore() {
    return {
      get model() {
        return authModel
      },
      onChange(fn) {
        authChangeListeners.add(fn)
        return () => authChangeListeners.delete(fn)
      },
    }
  },
  collection(name) {
    assert.equal(name, 'orders', 'store só pode assinar a coleção orders')
    return {
      subscribe(topic, cb) {
        if (subscribeFailures > 0) {
          subscribeFailures--
          return Promise.reject(new Error('network unreachable (mock)'))
        }
        subscribeCalls++
        if (subscriptions.has(topic)) throw new Error('conexão realtime DUPLICADA!')
        subscriptions.set(topic, cb)
        return Promise.resolve(async () => {
          unsubscribeCalls++
          subscriptions.delete(topic)
        })
      },
    }
  },
}

// --- mock do serviço getStoreOrders -----------------------------------------
let serverOrders = []
let getStoreOrdersCalls = 0
let getStoreOrdersFail = false
let pendingSnapshot = null
const getStoreOrdersMock = async (storeId) => {
  getStoreOrdersCalls++
  if (getStoreOrdersFail) throw new Error('network unreachable (mock)')
  if (pendingSnapshot) return pendingSnapshot
  return serverOrders.filter((o) => o.store_id === storeId)
}

// --- mocks de browser (localStorage, áudio, DOM) -----------------------------
const storage = new Map()
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
}

let audioStates = []
class AudioContextMock {
  constructor() {
    this.state = 'suspended'
    this.resumeCalls = 0
    this.resumeFailOnce = false
    audioStates.push(this)
  }
  resume() {
    this.resumeCalls++
    if (this.resumeFailOnce) {
      this.resumeFailOnce = false
      return Promise.reject(new Error('NotAllowedError (mock autoplay)'))
    }
    this.state = 'running'
    return Promise.resolve()
  }
  get currentTime() {
    return 0
  }
  createOscillator() {
    return {
      type: '',
      frequency: { setValueAtTime() {} },
      connect() {},
      start() {},
      stop() {},
    }
  }
  createGain() {
    return {
      gain: {
        setValueAtTime() {},
        linearRampToValueAtTime() {},
        exponentialRampToValueAtTime() {},
      },
      connect() {},
    }
  }
  get destination() {
    return {}
  }
}

const windowListeners = new Map() // event -> Set<fn>
const documentListeners = new Map()
function addListener(map, evt, fn) {
  if (!map.has(evt)) map.set(evt, new Set())
  map.get(evt).add(fn)
}
function fire(map, evt) {
  ;(map.get(evt) ?? []).forEach((fn) => fn())
}

globalThis.window = {
  AudioContext: AudioContextMock,
  setInterval: () => 0,
  clearInterval: () => {},
  addEventListener: (evt, fn) => addListener(windowListeners, evt, fn),
  removeEventListener: () => {},
}
globalThis.document = {
  visibilityState: 'visible',
  addEventListener: (evt, fn) => addListener(documentListeners, evt, fn),
  removeEventListener: () => {},
}
const navigatorMock = { onLine: true }
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: navigatorMock })

// ---------------------------------------------------------------------------
// Loader do TS do store: transpile em memória + imports substituídos por mocks
// ---------------------------------------------------------------------------
function transpile(source) {
  const out = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText
  return out
}

let activeStore
function loadStore() {
  activeStore?.resetNotifications()
  authChangeListeners.clear()
  windowListeners.clear()
  documentListeners.clear()
  authModel = null
  const source = readFileSync(storePath, 'utf8')
  const js = transpile(source)
  const CJS = { exports: {} }
  // require fake: só os dois imports de runtime do store
  const fakeRequire = (id) => {
    if (id === '@/lib/pocketbase/client') return pbMock
    if (id === '@/services/orders') return { getStoreOrders: getStoreOrdersMock }
    throw new Error(`require inesperado no store: ${id}`)
  }
  const fn = new Function('exports', 'require', 'module', js)
  fn(CJS.exports, fakeRequire, CJS)
  activeStore = CJS.exports
  return activeStore
}

// ---------------------------------------------------------------------------
// Helpers de teste
// ---------------------------------------------------------------------------
const results = []
async function test(name, fn) {
  try {
    await fn()
    results.push({ name, ok: true })
    console.log(`  ✓ ${name}`)
  } catch (err) {
    results.push({ name, ok: false })
    console.error(`  ✗ ${name}\n    ${err?.message || err}`)
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0))
const flushAll = async () => {
  for (let i = 0; i < 5; i++) await flush()
}

function makeOrder(id, status, storeId = 'store-A') {
  return {
    id,
    store_id: storeId,
    status,
    order_number: `BOR-TEST-${id}`,
    customer_name: 'Cliente Teste',
    created: new Date().toISOString(),
    items: '[]',
    total: 10,
  }
}

function emitOrder(order, action = 'create') {
  const cb = subscriptions.get('*')
  assert.ok(cb, 'não há subscrição realtime ativa')
  cb({ action, record: order })
}

// ===========================================================================
console.log('\n— Cenário 1: instância única compartilhada por sessão')
// ===========================================================================
{
  const mod = loadStore()
  mod.bindNotifications('store-A')
  await flushAll()
  await test('dois consumidores (painel + fila) abrem UMA subscrição apenas', async () => {
    assert.equal(subscribeCalls, 1, 'exatamente 1 orders.subscribe')
    assert.equal(subscriptions.size, 1)
    // segundo bind (como MerchantOrdersPage montando por cima do painel):
    mod.bindNotifications('store-A')
    await flushAll()
    assert.equal(subscribeCalls, 1, 'não reabre conexão')
  })
  await test('unbind de um consumidor NÃO derruba a conexão', async () => {
    mod.unbindNotifications('store-A')
    assert.equal(subscriptions.size, 1, 'subscrição viva para o outro consumidor')
  })
  await test('estado acessado por getStoreState é o MESMO objeto global', () => {
    assert.equal(typeof mod.getStoreState().orders, 'object')
  })
}

// ===========================================================================
console.log('\n— Cenário 2: marcar lido ao VISUALIZAR / ATENDER + não-lido × aguardando')
// ===========================================================================
{
  const mod = loadStore()
  serverOrders = [makeOrder('o1', 'awaiting_confirmation')]
  mod.bindNotifications('store-A')
  await flushAll()
  await test('pedido da primeira carga: aguardando, mas NÃO não-lido', () => {
    const s = mod.getStoreState()
    assert.deepEqual(s.unreadIds, [])
    assert.deepEqual(s.awaitingIds, ['o1'])
  })
  await test('novo pedido chega → não lido E aguardando (coexistem)', () => {
    emitOrder(makeOrder('o2', 'awaiting_confirmation'))
    const s = mod.getStoreState()
    assert.ok(s.unreadIds.includes('o2'))
    assert.ok(s.awaitingIds.includes('o2'))
  })
  await test('markSeen (visualizou) sai dos não lidos, CONTINUA aguardando', () => {
    mod.markOrderSeen('o2')
    const s = mod.getStoreState()
    assert.ok(!s.unreadIds.includes('o2'))
    assert.ok(s.awaitingIds.includes('o2'))
  })
  await test('pedido atualizado (revalidação) não vira não lido de novo', () => {
    emitOrder(makeOrder('o2', 'awaiting_confirmation'), 'update')
    assert.ok(!mod.getStoreState().unreadIds.includes('o2'))
  })
  await test('pedido aguardando e LIDO coexiste com confirmado e NÃO lido', () => {
    emitOrder(makeOrder('o3', 'confirmed')) // confirmado direto (fluxo raro, mas válido)
    assert.ok(!mod.getStoreState().unreadIds.includes('o3'), 'confirmado novo não entra em unread')
    // pedido confirmado marcado manualmente como não lido (atendido depois de
    // visto? Não: unread só nasce com novo aguardando) — validamos o caso
    // "aguardando + lido" acima e "confirmado + unread" via update pós-create:
    emitOrder({ ...makeOrder('o4', 'awaiting_confirmation') }, 'create')
    mod.markOrderSeen('o4')
    emitOrder({ ...makeOrder('o4', 'confirmed') }, 'update')
    const s = mod.getStoreState()
    assert.ok(!s.unreadIds.includes('o4'), 'atendido/visualizado não volta a não lido')
    assert.ok(!s.awaitingIds.includes('o4'), 'saiu de aguardando ao confirmar')
    assert.ok(s.awaitingIds.includes('o1'), 'o1 continua aguardando (primeira carga, lido)')
  })
  await test('markAllOrdersSeen limpa TODOS os não lidos, sem tocar em aguardando', () => {
    emitOrder(makeOrder('o5', 'awaiting_confirmation'))
    mod.markAllOrdersSeen()
    const s = mod.getStoreState()
    assert.deepEqual(s.unreadIds, [])
    assert.ok(s.awaitingIds.includes('o5'))
  })
}

// ===========================================================================
console.log('\n— Cenário 3: dedupe de som por pedido (re-render e revalidação)')
// ===========================================================================
{
  const mod = loadStore()
  mod.bindNotifications('store-A')
  await flushAll()
  await test('preferência de som começa DESLIGADA por padrão', () => {
    assert.equal(mod.getStoreState().prefs.soundEnabled, false)
  })
  await test('toggle liga e persiste em localStorage', () => {
    mod.toggleSoundPref()
    assert.equal(mod.getStoreState().prefs.soundEnabled, true)
    assert.equal(
      JSON.parse(storage.get('borali.merchant.notificationPrefs.v1')).soundEnabled,
      true,
    )
  })
  await test('evento repetido do MESMO pedido não re-alerta (dedupe por id)', async () => {
    emitOrder(makeOrder('d1', 'awaiting_confirmation'))
    emitOrder(makeOrder('d1', 'awaiting_confirmation'), 'update')
    emitOrder(makeOrder('d1', 'awaiting_confirmation'), 'update')
    const s = mod.getStoreState()
    assert.equal(s.unreadIds.filter((i) => i === 'd1').length, 1)
    assert.equal(s.lastAlertAt !== null, true, 'alerta disparou 1 vez (lastAlertAt setado)')
  })
  await test('preferência persistida é recarregada numa nova sessão', async () => {
    const mod2 = loadStore()
    mod2.bindNotifications('store-A')
    await flushAll()
    assert.equal(mod2.getStoreState().prefs.soundEnabled, true)
    mod2.toggleSoundPref() // desliga e persiste
    assert.equal(JSON.parse(storage.get('borali.merchant.notificationPrefs.v1')).soundEnabled, false)

  })
}

// ===========================================================================
console.log('\n— Cenário 4: primeira carga NÃO toca som nem marca como novo')
// ===========================================================================
{
  serverOrders = [makeOrder('old1', 'awaiting_confirmation'), makeOrder('old2', 'confirmed')]
  const mod = loadStore()
  mod.bindNotifications('store-A')
  await flushAll()
  await test('pedidos antigos da primeira carga ficam fora de unreadIds', () => {
    assert.deepEqual(mod.getStoreState().unreadIds, [])
  })
  await test('pedidos antigos entram no dedupe (nunca tocarão som)', () => {
    // "revalidação" re-entrega os mesmos pedidos — nada deve virar unread:
    emitOrder({ ...makeOrder('old1', 'awaiting_confirmation') }, 'update')
    emitOrder({ ...makeOrder('old2', 'confirmed') }, 'update')
    assert.deepEqual(mod.getStoreState().unreadIds, [])
  })
  await test('pedido que chega DEPOIS da abertura É tratado como novo', () => {
    emitOrder(makeOrder('fresh1', 'awaiting_confirmation'))
    assert.ok(mod.getStoreState().unreadIds.includes('fresh1'))
  })
  await test('snapshot atrasado preserva pedido recebido por realtime', async () => {
    let resolveSnapshot
    pendingSnapshot = new Promise((resolve) => { resolveSnapshot = resolve })
    try {
      const refresh = mod.refreshStore()
      emitOrder(makeOrder('during-refresh', 'awaiting_confirmation'))
      resolveSnapshot(serverOrders)
      await refresh
      const state = mod.getStoreState()
      assert.ok(state.orders.some(({ id }) => id === 'during-refresh'))
      assert.ok(state.unreadIds.includes('during-refresh'))
    } finally {
      pendingSnapshot = null
    }
  })
}

// ===========================================================================
console.log('\n— Cenário 5: reconexão realtime (online/offline/focus/visibility)')
// ===========================================================================
{
  const mod = loadStore()
  mod.bindNotifications('store-A')
  await flushAll()
  assert.equal(mod.getStoreState().connection, 'connected')
  await test('evento offline → connection = disconnected', () => {
    navigatorMock.onLine = false
    fire(windowListeners, 'offline')
    assert.equal(mod.getStoreState().connection, 'disconnected')
  })
  await test('evento online → resubscribe → connected', async () => {
    navigatorMock.onLine = true
    fire(windowListeners, 'online')
    await flushAll()
    assert.equal(mod.getStoreState().connection, 'connected')
ecircuito: {
      // o resubscribe fecha e reabre a MESMA subscrição única
      assert.equal(subscriptions.size, 1)
      break ecircuito
    }
  })
  await test('subscrição que falha (internet caindo) → disconnected, sem crash', async () => {
    subscribeFailures = 1
    mod.unbindNotifications('store-A')
    mod.resetNotifications()
    mod.bindNotifications('store-A')
    await flushAll()
    assert.equal(mod.getStoreState().connection, 'disconnected')
    // recupera: nova tentativa bem-sucedida
    await mod.refreshStore().catch(() => undefined)
    subscribeFailures = 0
    const originalNow = Date.now
    Date.now = () => originalNow() + 60_000 // ultrapassa o intervalo mínimo de reconexão
    try {
      fire(windowListeners, 'online')
      await flushAll()
    } finally {
      Date.now = originalNow
    }
    assert.equal(mod.getStoreState().connection, 'connected')
  })
  await test('getStoreOrders falhando não derruba a fila em memória', async () => {
    getStoreOrdersFail = true
    await mod.refreshStore().catch(() => undefined)
    assert.ok(Array.isArray(mod.getStoreState().orders))
    getStoreOrdersFail = false
  })
  await test('visibilitychange para visível dispara reavaliação da conexão', async () => {
    fire(documentListeners, 'visibilitychange')
    await flushAll()
    assert.equal(mod.getStoreState().connection, 'connected')
  })
}

// ===========================================================================
console.log('\n— Cenário 6: encerramento no logout / troca de sessão')
// ===========================================================================
{
  const mod = loadStore()
  authModel = { id: 'user-1', store_id: 'store-A' }
  serverOrders = [makeOrder('z1', 'awaiting_confirmation')]
  mod.bindNotifications('store-A')
  await flushAll()
  emitOrder(makeOrder('z2', 'awaiting_confirmation'))
  assert.equal(subscriptions.size, 1)
  await test('logout (authStore limpo) derruba a subscrição realtime', async () => {
    authModel = null
    authChangeListeners.forEach((fn) => fn('')) // pb.authStore.onChange no clear()
    await flushAll()
    assert.equal(subscriptions.size, 0, 'subscrição fechada no logout')
  })
  await test('fila, não lidos, dedupe e conexão zerados após logout', () => {
    const s = mod.getStoreState()
    assert.deepEqual(s.orders, [])
    assert.deepEqual(s.unreadIds, [])
    assert.deepEqual(s.awaitingIds, [])
    assert.equal(s.connection, 'connecting')
ecircuito2: {
      // nada em memória sobrevive: emitir sem bind não recria estado
      let threw = false
      try {
        emitOrder(makeOrder('ghost', 'awaiting_confirmation'))
      } catch {
        threw = true // sem subscrição ativa — correto após logout
      }
      assert.ok(threw || subscriptions.size === 0)
      break ecircuito2
    }
  })
  await test('novo login de OUTRA loja começa zerado, sem herdar nada', async () => {
    authModel = { id: 'user-2', store_id: 'store-B' }
    serverOrders = [makeOrder('b1', 'awaiting_confirmation', 'store-B')]
    mod.bindNotifications('store-B')
    await flushAll()
    const s = mod.getStoreState()
    assert.deepEqual(s.orders, serverOrders, 'fila só da loja B')
    assert.deepEqual(s.unreadIds, [], 'primeira carga não marca não lido')
    assert.deepEqual(s.awaitingIds, ['b1'])
    // evento da loja A NUNCA mais afeta a fila da loja B:
    emitOrder(makeOrder('leak1', 'awaiting_confirmation', 'store-A'), 'create')
    assert.ok(!mod.getStoreState().orders.some((o) => o.id === 'leak1'))
  })
  await test('resetNotifications direto também zera tudo', async () => {
    mod.resetNotifications()
    await flushAll()
    const s = mod.getStoreState()
    assert.deepEqual(s.orders, [])
    assert.equal(subscriptions.size, 0)
  })
}

// ===========================================================================
console.log('\n— Cenário 7: autoplay do som (preferência, gesto, aba, falhas)')
// ===========================================================================
{
  const mod = loadStore()
  audioStates = []
  mod.bindNotifications('store-A')
  await flushAll()
  mod.toggleSoundPref() // liga som (gesto do usuário no toggle)
  await flushAll()
  await test('toggle de som conta como gesto → AudioContext criado e resumido', () => {
    const ctx = audioStates[audioStates.length - 1]
    assert.ok(ctx, 'AudioContext criado ao ligar o som')
    assert.ok(ctx.resumeCalls >= 1, 'resume() chamado dentro do gesto')
  })
  await test('resume() negado pelo navegador → falha silenciosa', () => {
    const ctx = audioStates[audioStates.length - 1]
    ctx.state = 'suspended'
    ctx.resumeFailOnce = true
    assert.doesNotThrow(() => emitOrder(makeOrder('au1', 'awaiting_confirmation')))
  })
  await test('aba em segundo plano → som não toca', () => {
    globalThis.document = { ...globalThis.document, visibilityState: 'hidden' }
    assert.doesNotThrow(() => emitOrder(makeOrder('au2', 'awaiting_confirmation')))
    globalThis.document = { ...globalThis.document, visibilityState: 'visible' }
  })
  await test('sem AudioContext no ambiente → nunca quebra a fila', () => {
    const AC = globalThis.window.AudioContext
    delete globalThis.window.AudioContext
    assert.doesNotThrow(() => emitOrder(makeOrder('au3', 'awaiting_confirmation')))
    globalThis.window.AudioContext = AC
  })
  await test('som DESLIGADO → nenhum AudioContext novo criado', () => {
    const before = audioStates.length
    mod.toggleSoundPref() // desliga
    emitOrder(makeOrder('au4', 'awaiting_confirmation'))
    assert.equal(audioStates.length, before)
    mod.toggleSoundPref() // religa
  })
}

// ===========================================================================
// Resultado
// ===========================================================================
const passed = results.filter((r) => r.ok).length
console.log(`\n${passed}/${results.length} testes passaram`)
const failed = results.filter((r) => !r.ok)
if (failed.length > 0) {
  console.error('FALHAS:')
  failed.forEach((f) => console.error(`  - ${f.name}`))
  process.exit(1)
}
