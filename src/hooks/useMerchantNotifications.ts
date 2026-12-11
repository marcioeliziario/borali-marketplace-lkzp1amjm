import { useCallback, useEffect, useRef, useState } from 'react'
import type { RecordModel, RecordSubscription } from 'pocketbase'

import pb from '@/lib/pocketbase/client'
import type { Order, OrderStatus } from '@/types'
import { getStoreOrders } from '@/services/orders'

/** Estados de conexão realtime exibidos ao lojista. */
export type RealtimeConnectionState = 'connecting' | 'connected' | 'disconnected' | 'reconnecting'

/**
 * Ponto de extensão para futuros canais (WhatsApp, e-mail, push).
 * Um "canal de notificação" é qualquer consumidor dos eventos derivados
 * (novo pedido / mudança de status). Hoje só existe o canal local "sound";
 * amanhã um hook de push ou um serviço de e-mail se pluga aqui sem mudar
 * a fila, o dedupe ou a subscrição realtime.
 */
export type NotificationChannelHandler = (event: {
  type: 'new_order' | 'status_changed'
  order: Order
}) => void

/** Preferências persistidas do lojista (localStorage — nada no backend). */
export interface NotificationPrefs {
  soundEnabled: boolean
}

const PREFS_KEY = 'borali.merchant.notificationPrefs.v1'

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

const AWAITING: OrderStatus = 'awaiting_confirmation'

function isAwaiting(o: Order): boolean {
  return o.status === AWAITING
}

/**
 * Central de notificações do lojista — 100% baseada nos contratos existentes:
 *
 * - Lista inicial de pedidos: `getStoreOrders(storeId)` (coleção `orders`,
 *   regras de acesso já garantem que o lojista só vê pedidos da própria loja).
 * - Atualização automática: subscrição realtime `orders` via SDK PocketBase
 *   autenticado com a sessão do lojista logado (mesma origem de permissões).
 * - Nenhuma nova coleção, campo, migração ou hook no backend.
 *
 * Canais (extensível): hoje apenas `sound`. Para plugar WhatsApp/e-mail/push
 * no futuro, registrar um handler via `registerChannel` — nada mais muda.
 */
export function useMerchantNotifications(storeId: string | undefined, enabled: boolean = true) {
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(enabled)
  const [connection, setConnection] = useState<RealtimeConnectionState>('connecting')
  const [prefs, setPrefs] = useState<NotificationPrefs>(() => loadPrefs())
  const [pendingIds, setPendingIds] = useState<string[]>([])
  const [lastAlertAt, setLastAlertAt] = useState<number | null>(null)

  // Dedupe de alertas: ids que já tocaram som nesta sessão do painel.
  // Ref (não state): pode ser consultado/atualizado dentro do callback realtime
  // sem re-render e sem efeito colateral duplo em StrictMode.
  const alertedIdsRef = useRef<Set<string>>(new Set())

  // Canais registrados (extensão futura). Ref para o handler sempre atualizado.
  const channelHandlersRef = useRef<Set<NotificationChannelHandler>>(new Set())

  const audioCtxRef = useRef<AudioContext | null>(null)
  const soundEnabledRef = useRef(prefs.soundEnabled)
  soundEnabledRef.current = prefs.soundEnabled

  const registerChannel = useCallback((handler: NotificationChannelHandler) => {
    channelHandlersRef.current.add(handler)
    return () => {
      channelHandlersRef.current.delete(handler)
    }
  }, [])

  /** Toca o beep. Retorna false se o navegador bloquear (ex.: sem interação prévia). */
  const ensureAudio = useCallback((): AudioContext | null => {
    if (!audioCtxRef.current) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctx) return null
      audioCtxRef.current = new Ctx()
    }
    const ctx = audioCtxRef.current
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx.state === 'running' ? ctx : null
  }, [])

  const fireChannels = useCallback(
    (type: 'new_order' | 'status_changed', order: Order) => {
      // Canal local "sound" — com dedupe garantido fora (só chamamos quando é novo)
      if (soundEnabledRef.current && type === 'new_order') {
        const ctx = ensureAudio()
        if (ctx) playBeep(ctx)
        setLastAlertAt(Date.now())
      }
      // Ponto de extensão: canais futuros (WhatsApp, e-mail, push) entram aqui
      channelHandlersRef.current.forEach((h) => h({ type, order }))
    },
    [ensureAudio],
  )

  // Sincroniza a fila inicial (mesma fonte da Etapa 3) e marca como já alertados.
  const refresh = useCallback(async () => {
    if (!storeId) return
    setLoading(true)
    try {
      const list = await getStoreOrders(storeId)
      setOrders(list)
      list.forEach((o) => alertedIdsRef.current.add(o.id))
      setPendingIds(list.filter(isAwaiting).map((o) => o.id))
    } catch {
      // falha de rede/permissão: mantém a última fila conhecida
    } finally {
      setLoading(false)
    }
  }, [storeId])

  useEffect(() => {
    if (!enabled || !storeId) return
    void refresh()
  }, [enabled, storeId, refresh])

  // Subscrição realtime autenticada — o SDK usa o token do authStore do lojista
  // logado; as regras da coleção orders filtram por store_id no servidor.
  useEffect(() => {
    if (!enabled || !storeId) return

    let unsubscribeFn: (() => Promise<void>) | undefined
    let cancelled = false

    const applyUpsert = (rec: RecordModel) => {
      const incoming = rec as unknown as Order
      if (incoming.store_id !== storeId) return // defesa extra no cliente

      // Dedupe: só alerta se ainda não tocou para este pedido.
      // Ref (fora do updater): um único alerta por id, mesmo que a fila
      // seja revalidada/re-renderizada várias vezes.
      if (isAwaiting(incoming)) {
        if (!alertedIdsRef.current.has(incoming.id)) {
          alertedIdsRef.current.add(incoming.id)
          // Limitação documentada: o som só toca com a ABA VISÍVEL —
          // navegadores suspendem áudio em segundo plano e o usuário
          // pediu para não incomodar fora do painel.
          if (typeof document === 'undefined' || document.visibilityState === 'visible') {
            fireChannels('new_order', incoming)
          }
        }
        setPendingIds((prev) => (prev.includes(incoming.id) ? prev : [...prev, incoming.id]))
      } else {
        setPendingIds((prev) => prev.filter((id) => id !== incoming.id))
        fireChannels('status_changed', incoming)
      }

      // Atualiza a fila fora do updater (sem efeito colateral dentro do setState).
      setOrders((prev) => {
        const idx = prev.findIndex((o) => o.id === incoming.id)
        if (idx >= 0) return prev.map((o) => (o.id === incoming.id ? incoming : o))
        return [incoming, ...prev]
      })
    }

    setConnection('connecting')
    pb.collection('orders')
      .subscribe('*', (e: RecordSubscription<RecordModel>) => {
        if (e.action === 'create' || e.action === 'update') applyUpsert(e.record)
      })
      .then((fn) => {
        if (cancelled) {
          void fn()
          return
        }
        unsubscribeFn = fn
        setConnection('connected')
      })
      .catch(() => setConnection('disconnected'))

    // Reconexão: o SDK do PocketBase já reconecta o SSE sozinho (health check +
    // re-subscribe). Aqui apenas revalidamos a fila periodicamente (rede instável,
    // aba em segundo plano) e sinalizamos o estado na UI.
    const interval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      setConnection('reconnecting')
      void refresh().then(() => setConnection('connected'))
    }, 30000)

    return () => {
      cancelled = true
      window.clearInterval(interval)
      if (unsubscribeFn) void unsubscribeFn()
    }
  }, [enabled, storeId, fireChannels])

  const toggleSound = useCallback(() => {
    setPrefs((prev) => {
      const next = { ...prev, soundEnabled: !prev.soundEnabled }
      savePrefs(next)
      // Ao LIGAR o som, criamos/resumimos o AudioContext dentro do gesto do
      // usuário (clique) — requisito dos navegadores para permitir áudio.
      if (next.soundEnabled) ensureAudio()
      return next
    })
  }, [ensureAudio])

  /** Marca manualmente como lido (lojista clicou/atendeu o pedido). */
  const markSeen = useCallback((orderId: string) => {
    alertedIdsRef.current.add(orderId)
    setPendingIds((prev) => prev.filter((id) => id !== orderId))
  }, [])

  /** Limpa todos os destaques "não lidos" (usado ao abrir a fila). */
  const markAllSeen = useCallback(() => {
    setPendingIds((prev) => {
      prev.forEach((id) => alertedIdsRef.current.add(id))
      return []
    })
  }, [])

  const awaitingCount = pendingIds.length
  const unreadIds = pendingIds

  return {
    orders,
    loading,
    refresh,
    connection,
    prefs,
    toggleSound,
    awaitingCount,
    unreadIds,
    lastAlertAt,
    markSeen,
    markAllSeen,
    registerChannel,
  }
}

export default useMerchantNotifications
