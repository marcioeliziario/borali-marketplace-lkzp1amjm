import { useCallback, useEffect, useSyncExternalStore } from 'react'

import {
  bindNotifications,
  getStoreState,
  markAllOrdersSeen,
  markOrderSeen,
  refreshStore,
  registerNotificationChannel,
  resetNotifications,
  subscribeStore,
  toggleSoundPref,
  unbindNotifications,
  type MerchantNotificationsState,
  type NotificationChannelHandler,
  type RealtimeConnectionState,
} from './merchantNotificationsStore'

/**
 * Hook de consumo da Central de Notificações do Lojista.
 *
 * A instância ÚNICA (subscrição realtime `orders`, fila, dedupe e som) vive no
 * store singleton `merchantNotificationsStore` — este hook apenas ASSINA o
 * estado compartilhado via useSyncExternalStore. Chamar este hook em vários
 * componentes (painel + fila) NÃO abre uma segunda conexão realtime: todos
 * veem o mesmo estado da mesma sessão do lojista.
 */
export function useMerchantNotifications(
  storeId: string | undefined,
  enabled: boolean = true,
): MerchantNotificationsState & {
  refresh: () => Promise<void>
  toggleSound: () => void
  markSeen: (orderId: string) => void
  markAllSeen: () => void
  registerChannel: (handler: NotificationChannelHandler) => () => void
  teardown: () => void
} {
  const state = useSyncExternalStore(subscribeStore, getStoreState, getStoreState)

  useEffect(() => {
    if (!enabled || !storeId) return
    bindNotifications(storeId)
    return () => {
      unbindNotifications(storeId)
    }
  }, [enabled, storeId])

  /** Encerra a instância da sessão explicitamente (usado no logout). */
  const teardown = useCallback(() => {
    resetNotifications()
  }, [])

  const refresh = useCallback(() => refreshStore(), [])
  const toggleSound = useCallback(() => toggleSoundPref(), [])
  const markSeen = useCallback((orderId: string) => markOrderSeen(orderId), [])
  const markAllSeen = useCallback(() => markAllOrdersSeen(), [])
  const registerChannel = useCallback(
    (handler: NotificationChannelHandler) => registerNotificationChannel(handler),
    [],
  )

  return {
    orders: state.orders,
    loading: state.loading,
    connection: state.connection,
    prefs: state.prefs,
    awaitingIds: state.awaitingIds,
    unreadIds: state.unreadIds,
    lastAlertAt: state.lastAlertAt,
    refresh,
    toggleSound,
    markSeen,
    markAllSeen,
    registerChannel,
    teardown,
  }
}

export type {
  MerchantNotificationsState,
  NotificationChannelHandler,
  RealtimeConnectionState,
} from './merchantNotificationsStore'

export default useMerchantNotifications
