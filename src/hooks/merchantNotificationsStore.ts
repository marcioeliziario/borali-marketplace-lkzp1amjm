import type { RecordModel, RecordSubscription } from 'pocketbase'

import pb from '@/lib/pocketbase/client'
import type { Order } from '@/types'
import { getStoreOrders } from '@/services/orders'

// ---------------------------------------------------------------------------
// Central de Notificações do Lojista — STORE SINGLETON POR SESSÃO.
//
// UMA ÚNICA instância (subscrição realtime `orders`, fila, dedupe e som)
// compartilhada por toda a sessão do lojista: o painel (MerchantDashboard) e
// a fila (MerchantOrdersPage) consomem o MESMO estado via
// useSyncExternalStore — nunca duas conexões `orders.subscribe` simultâneas.
//
// Contratos: usa apenas a coleção `orders` (RLS existente isola por loja),
// getStoreOrders e o SDK PocketBase autenticado. Nenhuma coleção, campo,
// migração ou hook novo no backend.
//
// Ciclo de vida:
// - bind(storeId): conecta (se ainda não conectado) e conta referências.
// - unbind(storeId): decrementa referências — a conexão PERMANECE viva para
//   a sessão (navegar painel ⇄ fila não derruba nem reabre a conexão).
// - A limpeza REAL (unsubscribe, fila, dedupe, sons) acontece na troca de
//   sessão/logout via pb.authStore.onChange e em fullReset() — um novo login
//   de outra loja começa com a barra zerada, sem herdar nada.
// ---------------------------------------------------------------------------

/** Estados de conexão realtime exibidos ao lojista. */
export type RealtimeConnectionState = 'connecting' | 'connected' | 'disconnected' | 'reconnecting'

/**
 * Ponto de extensão para futuros canais (WhatsApp, e-mail, push).
 * Um "canal" é qualquer consumidor dos eventos derivados. Hoje só existe o
 * canal local "sound"; o som é gateado por preferência + gesto + aba visível,
 * os canais registrados recebem o evento independente disso.
 */
export type NotificationChannelHandler = (event: {
  type: 'new_order' | 'status_changed'
  order: Order
}) => void

/** Preferências persistidas do lojista (localStorage — nada no backend). */
export interface NotificationPrefs {
  soundEnabled: boolean
}

/** Estado público consumido pela UI (objeto imutável, trocado a cada emit). */
export interface MerchantNotificationsState {
  orders: Order[]
  loading: boolean
  connection: RealtimeConnectionState
  prefs: NotificationPrefs
  /** Pedidos aguardando confirmação — estado do PEDIDO. */
  awaitingIds: string[]
  /** Pedidos não lidos (ainda não visualizados/atendidos) — estado da LEITURA. */
  unreadIds: string[]
  lastAlertAt: number | null
}

const PREFS_KEY = 'borali.merchant.notificationPrefs.v1'
const AWAITING: Order['status'] = 'awaiting_confirmation'
const POLL_INTERVAL_MS = 30_000
const RESUBSCRIBE_MIN_GAP_MS = 2_000

function loadPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return { soundEnabled: false }
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>
    return { soundEnabled: !!parsed.soundEnabled }
  } catch {
    return { soundEnabled: false }
  }
}

function savePrefs(prefs: NotificationPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    /* localStorage indisponível (modo privado) — preferência fica só em memória */
  }
}

// --- estado interno --------------------------------------------------------

let prefs: NotificationPrefs = { soundEnabled: false }
let orders: Order[] = []
let loading = false
let refreshGeneration = 0
let connection: RealtimeConnectionState = 'connecting'
let lastAlertAt: number | null = null

/** Não lidos (visualização) — limpo por markSeen/markAllSeen/reset. */
const unreadSet = new Set<string>()
/** Dedupe de alertas sonoros por id de pedido — cobre re-render e revalidação. */
const alertedIds = new Set<string>()

let boundStoreId: string | null = null
let sessionUserId: string | null = null
let refCount = 0
let unsubscribeFn: (() => Promise<void>) | null = null
let subscribing = false
let lastResubscribeAt = 0
let pollInterval: number | null = null
let authListenerInstalled = false
let networkListenersInstalled = false
let gestureListenersInstalled = false
let userGestured = false

const listeners = new Set<() => void>()
const channelHandlers = new Set<NotificationChannelHandler>()

let state: MerchantNotificationsState = {
  orders: [],
  loading: false,
  connection: 'connecting',
  prefs: { ...prefs },
  awaitingIds: [],
  unreadIds: [],
  lastAlertAt: null,
}

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible'
}

function currentSessionUserId(): string | null {
  const model = pb.authStore.model as { id?: string } | null
  return model?.id ?? null
}

function snapshot(): MerchantNotificationsState {
  return {
    orders: [...orders],
    loading,
    connection,
    prefs: { ...prefs },
    awaitingIds: orders.filter((o) => o.status === AWAITING).map((o) => o.id),
    unreadIds: orders.filter((o) => unreadSet.has(o.id)).map((o) => o.id),
    lastAlertAt,
  }
}

function emit() {
  state = snapshot()
  listeners.forEach((l) => l())
}

function setConnection(next: RealtimeConnectionState) {
  if (connection === next) return
  connection = next
  emit()
}

// --- assinantes (useSyncExternalStore) -------------------------------------

export function subscribeStore(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getStoreState(): MerchantNotificationsState {
  return state
}

// --- áudio (Web Audio API, autoplay-safe) ----------------------------------

let audioCtx: AudioContext | null = null

/** Beep curto via Web Audio API — sem arquivo de áudio externo. */
function playBeep(ctx: AudioContext) {
  const now = ctx.currentTime
  // dois toques curtos subindo — perceptível sem ser estridente
  const times = [now, now + 0.18]
  for (const t of times) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(t === now ? 880 : 1174.7, t)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(0.22, t + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(t)
    osc.stop(t + 0.18)
  }
}

function ensureAudioContext(): AudioContext | null {
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctx) return null
      audioCtx = new Ctx()
    }
    return audioCtx
  } catch {
    return null
  }
}

/**
 * Toca o alerta sonoro respeitando TODAS as restrições:
 * - preferência ligado/desligado (localStorage);
 * - políticas de autoplay: só toca se houve interação prévia do usuário na
 *   página (pointerdown/keydown capturados uma única vez);
 * - AudioContext suspenso → resume() após gesto; falha → silêncio.
 */
function playAlertSound() {
  if (!prefs.soundEnabled) return
  if (!userGestured) return // autoplay: navegador bloquearia — falha silenciosa
  if (!isDocumentVisible()) return
  try {
    const ctx = ensureAudioContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            try {
              playBeep(ctx)
            } catch {
              /* falha de play() — silenciosa */
            }
          }
        })
        .catch(() => {
          /* resume negado — silencioso */
        })
      return
    }
    if (ctx.state !== 'running') return
    playBeep(ctx)
  } catch {
    /* qualquer falha de áudio é silenciosa — nunca quebra a fila */
  }
}

function installGestureListeners() {
  if (gestureListenersInstalled || typeof document === 'undefined') return
  gestureListenersInstalled = true
  const mark = () => {
    userGestured = true
    document.removeEventListener('pointerdown', mark, true)
    document.removeEventListener('keydown', mark, true)
  }
  document.addEventListener('pointerdown', mark, true)
  document.addEventListener('keydown', mark, true)
}

// --- aplicação de eventos realtime -----------------------------------------

function fireChannels(type: 'new_order' | 'status_changed', order: Order) {
  channelHandlers.forEach((h) => {
    try {
      h({ type, order })
    } catch {
      /* canal com falha nunca derruba a fila */
    }
  })
}

function applyUpsert(rec: RecordModel) {
  if (!boundStoreId) return
  const incoming = rec as unknown as Order
  if (incoming.store_id !== boundStoreId) return // defesa extra no cliente (RLS já isola)

  const isNew = !orders.some((o) => o.id === incoming.id)
  const isAwaiting = incoming.status === AWAITING

  // Dedupe de alertas: um único som por id de pedido na sessão inteira —
  // cobre re-render, revalidação e eventos repetidos do SSE.
  if (!alertedIds.has(incoming.id)) {
    alertedIds.add(incoming.id)
    if (isNew && isAwaiting) {
      // Limitação documentada: o som só toca com a ABA VISÍVEL e após gesto.
      playAlertSound()
      lastAlertAt = Date.now()
      fireChannels('new_order', incoming)
    } else {
      fireChannels('status_changed', incoming)
    }
  } else {
    fireChannels('status_changed', incoming)
  }

  // "Não lido" é estado de LEITURA, independente do status do pedido:
  // um pedido pode estar não lido E já confirmado; outro aguardando E já lido.
  // Somente a visualização/atendimento (markSeen) e pedidos NOVOS aguardando
  // entram/saem aqui — mudança de status NÃO limpa o não lido.
  if (isNew && isAwaiting) unreadSet.add(incoming.id)

  orders = mergeOrder(orders, incoming)
  emit()
}

function mergeOrder(queue: Order[], incoming: Order): Order[] {
  const idx = queue.findIndex((o) => o.id === incoming.id)
  if (idx >= 0) return queue.map((o) => (o.id === incoming.id ? incoming : o))
  return [incoming, ...queue]
}

// --- fila inicial / revalidação ---------------------------------------------

/**
 * Sincroniza a fila (mesma fonte da Etapa 3). A PRIMEIRA CARGA (e qualquer
 * revalidação) NUNCA toca som nem marca pedidos antigos como não lidos:
 * "novo pedido" é só o que chega DEPOIS da sessão aberta.
 */
export async function refreshStore(): Promise<void> {
  const storeId = boundStoreId
  if (!storeId) return
  const generation = ++refreshGeneration
  const before = new Map(orders.map((order) => [order.id, order]))
  loading = true
  emit()
  try {
    const list = await getStoreOrders(storeId)
    if (generation !== refreshGeneration) return
    list.forEach((o) => alertedIds.add(o.id)) // conhecidos → dedupe de som
    // Um snapshot iniciado antes do evento não pode desfazer o pedido recebido por SSE.
    orders = orders.reduce(
      (snapshot, order) =>
        before.get(order.id) === order ? snapshot : mergeOrder(snapshot, order),
      list,
    )
  } finally {
    if (generation === refreshGeneration) {
      loading = false
      emit()
    }
  }
}

// --- subscrição realtime (ÚNICA por sessão) ---------------------------------

async function ensureSubscription(): Promise<void> {
  if (!boundStoreId || unsubscribeFn || subscribing) return
  subscribing = true
  setConnection('connecting')
  const sid = sessionUserId
  try {
    const fn = await pb
      .collection('orders')
      .subscribe('*', (e: RecordSubscription<RecordModel>) => {
        if (e.action === 'create' || e.action === 'update') applyUpsert(e.record)
      })
    if (sessionUserId !== sid) {
      void fn().catch(() => undefined) // sessão mudou durante o await
      return
    }
    unsubscribeFn = fn
    setConnection('connected')
  } catch {
    if (sessionUserId === sid) setConnection('disconnected')
  } finally {
    subscribing = false
  }
}

async function resubscribe(): Promise<void> {
  const now = Date.now()
  if (now - lastResubscribeAt < RESUBSCRIBE_MIN_GAP_MS) return
  lastResubscribeAt = now
  if (unsubscribeFn) {
    const fn = unsubscribeFn
    unsubscribeFn = null
    try {
      await fn()
    } catch {
      /* segue para reabrir */
    }
  }
  setConnection('reconnecting')
  await ensureSubscription()
  try {
    await refreshStore()
    if (unsubscribeFn) setConnection('connected')
  } catch {
    setConnection('reconnecting')
  }
}

/** Reavalia a saúde da conexão periodicamente (só com a aba visível). */
async function healthCheck(): Promise<void> {
  if (!boundStoreId) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setConnection('disconnected')
    return
  }
  if (!unsubscribeFn && !subscribing) {
    await resubscribe()
    return
  }
  try {
    await refreshStore()
    if (unsubscribeFn) setConnection('connected')
  } catch {
    setConnection('reconnecting')
  }
}

function installNetworkListeners() {
  if (networkListenersInstalled || typeof window === 'undefined') return
  networkListenersInstalled = true
  window.addEventListener('online', () => {
    if (!boundStoreId) return
    void resubscribe()
  })
  window.addEventListener('offline', () => {
    if (!boundStoreId) return
    setConnection('disconnected')
  })
  window.addEventListener('focus', () => {
    if (!boundStoreId) return
    if (!isDocumentVisible()) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    void resubscribe()
  })
  document.addEventListener('visibilitychange', () => {
    if (!boundStoreId) return
    if (!isDocumentVisible()) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    void resubscribe()
  })
}

function startPolling() {
  if (pollInterval !== null) return
  pollInterval = window.setInterval(() => {
    if (!boundStoreId) return
    if (!isDocumentVisible()) return
    void healthCheck()
  }, POLL_INTERVAL_MS)
}

// --- encerramento / troca de sessão -----------------------------------------

/**
 * Derruba TUDO da sessão atual: subscrição realtime, fila, dedupe de sons e
 * não lidos. Chamado no logout e na troca de sessão (authStore.onChange) —
 * um novo login de outra loja começa zerado, sem herdar nada.
 */
export function resetNotifications() {
  refreshGeneration++
  boundStoreId = null
  refCount = 0
  if (unsubscribeFn) {
    const fn = unsubscribeFn
    unsubscribeFn = null
    void fn().catch(() => undefined)
  }
  if (pollInterval !== null) {
    window.clearInterval(pollInterval)
    pollInterval = null
  }
  orders = []
  unreadSet.clear()
  alertedIds.clear()
  lastAlertAt = null
  loading = false
  connection = 'connecting'
  emit()
}

function installAuthListener() {
  if (authListenerInstalled) return
  authListenerInstalled = true
  pb.authStore.onChange(() => {
    const sid = currentSessionUserId()
    if (sid !== sessionUserId) {
      // logout (null) ou outro usuário: encerra a instância da sessão anterior
      sessionUserId = sid
      resetNotifications()
    }
  })
}

// --- bind/unbind (consumido pelo hook) --------------------------------------

export function bindNotifications(storeId: string) {
  installAuthListener()
  installNetworkListeners()
  installGestureListeners()

  const sid = currentSessionUserId()
  if (sid !== sessionUserId) {
    sessionUserId = sid
    resetNotifications()
  }

  if (boundStoreId && boundStoreId !== storeId) {
    // outra loja na mesma sessão (não deve ocorrer): sessão anterior descartada
    resetNotifications()
  }

  if (boundStoreId === storeId) {
    refCount++
    return
  }

  boundStoreId = storeId
  refCount = 1
  prefs = loadPrefs()
  void refreshStore().catch(() => undefined)
  void ensureSubscription()
  startPolling()
}

export function unbindNotifications(storeId: string) {
  if (boundStoreId !== storeId) return
  refCount = Math.max(0, refCount - 1)
  // A subscrição permanece viva (1 conexão por sessão do lojista). A limpeza
  // real acontece no logout/troca de sessão via resetNotifications.
}

// --- ações públicas ---------------------------------------------------------

/** Marca UM pedido como lido (lojista visualizou ou atendeu o pedido). */
export function markOrderSeen(orderId: string) {
  if (unreadSet.delete(orderId)) emit()
}

/** Limpa todos os destaques "não lidos". */
export function markAllOrdersSeen() {
  if (unreadSet.size === 0) return
  unreadSet.clear()
  emit()
}

export function toggleSoundPref() {
  prefs = { ...prefs, soundEnabled: !prefs.soundEnabled }
  savePrefs(prefs)
  // Ao LIGAR o som, criamos/resumimos o AudioContext DENTRO do gesto do
  // usuário (clique) — requisito dos navegadores para permitir áudio.
  if (prefs.soundEnabled) {
    userGestured = true
    const ctx = ensureAudioContext()
    if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
  }
  emit()
}

export function registerNotificationChannel(handler: NotificationChannelHandler): () => void {
  channelHandlers.add(handler)
  return () => {
    channelHandlers.delete(handler)
  }
}
