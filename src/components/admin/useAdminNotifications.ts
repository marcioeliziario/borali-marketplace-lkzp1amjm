import { useCallback, useEffect, useState } from 'react'
import { getAllStoresAdmin, getAllOrdersAdmin } from '@/services/adminApi'
import { getAllDues } from '@/services/dues'
import { listStoreApplications } from '@/lib/storeApplicationsMock'
import { isStoreDemo } from '@/components/admin/AdminReportsPanel'
import type { Store, Order } from '@/types'

/**
 * Pendências administrativas reais (sino da Central Borali).
 * Fontes: stores (pending/suspended), orders (awaiting_confirmation),
 * merchant_dues (vencidas e a vencer em 7 dias) e solicitações
 * em análise (storeApplicationsMock — mesma fonte do painel Solicitações).
 * Lojas demo são EXCLUÍDAS dos contadores comerciais.
 */

export interface AdminNotificationGroup {
  id: string
  label: string
  description: string
  count: number
  /** Seção /admin para onde o item leva. */
  section: string
  items: Array<{ id: string; title: string; detail: string }>
}

export interface AdminNotificationsState {
  groups: AdminNotificationGroup[]
  total: number
  loading: boolean
  refresh: () => void
}

const RECENT_AUDIT_WINDOW_DAYS = 7

function isWithinDays(iso: string | undefined, days: number): boolean {
  if (!iso) return false
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return false
  return Date.now() - t <= days * 86400000
}

export function useAdminNotifications(enabled: boolean): AdminNotificationsState {
  const [groups, setGroups] = useState<AdminNotificationGroup[]>([])
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)

  const refresh = useCallback(() => setTick((v) => v + 1), [])

  useEffect(() => {
    if (!enabled) {
      setGroups([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)

    const load = async () => {
      const [stores, orders, dues] = await Promise.all([
        getAllStoresAdmin().catch(() => [] as Store[]),
        getAllOrdersAdmin().catch(() => [] as Order[]),
        getAllDues().catch(() => []),
      ])

      if (cancelled) return

      const realStores = stores.filter((s) => !isStoreDemo(s))
      const realStoreIds = new Set(realStores.map((s) => s.id))
      const pendingStores = realStores.filter((s) => s.status === 'pending')
      const suspendedStores = realStores.filter((s) => s.status === 'suspended')
      const awaitingOrders = orders.filter(
        (o) => o.status === 'awaiting_confirmation' && realStoreIds.has(o.store_id),
      )
      const today = new Date().toISOString().slice(0, 10)
      const in7 = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)

      const overdueDues = dues.filter((d) => d.status === 'vencida' && realStoreIds.has(d.store_id))
      const dueSoonDues = dues.filter((d) => {
        if (d.status !== 'a_pagar') return false
        if (!realStoreIds.has(d.store_id)) return false
        const due = d.due_date?.slice(0, 10) ?? ''
        return due >= today && due <= in7
      })

      // Solicitações aguardando análise (mesma fonte do painel Solicitações).
      const apps = listStoreApplications().filter(
        (a) => a.status === 'recebida' || a.status === 'em_analise',
      )

      const result: AdminNotificationGroup[] = [
        {
          id: 'store-applications',
          label: 'Solicitações aguardando análise',
          description: 'Cadastros de estabelecimentos recebidos ou em análise.',
          count: apps.length,
          section: 'solicitacoes',
          items: apps.slice(0, 5).map((a) => ({
            id: a.id,
            title: a.trade_name,
            detail: a.city_name || 'Cidade não informada',
          })),
        },
        {
          id: 'dues-overdue',
          label: 'Mensalidades vencidas',
          description: 'Mensalidades com pagamento em atraso.',
          count: overdueDues.length,
          section: 'mensalidades',
          items: overdueDues.slice(0, 5).map((d) => ({
            id: d.id,
            title: d.expand?.store_id?.name ?? `Mensalidade ${d.reference_month}`,
            detail: `Vencida em ${d.due_date?.slice(0, 10) ?? '—'}`,
          })),
        },
        {
          id: 'dues-due-soon',
          label: 'Mensalidades a vencer (7 dias)',
          description: 'A pagar com vencimento nos próximos 7 dias.',
          count: dueSoonDues.length,
          section: 'mensalidades',
          items: dueSoonDues.slice(0, 5).map((d) => ({
            id: d.id,
            title: d.expand?.store_id?.name ?? `Mensalidade ${d.reference_month}`,
            detail: `Vence em ${d.due_date?.slice(0, 10) ?? '—'}`,
          })),
        },
        {
          id: 'stores-suspended',
          label: 'Estabelecimentos suspensos',
          description: 'Lojas aprovadas que estão temporariamente suspensas.',
          count: suspendedStores.length,
          section: 'estabelecimentos',
          items: suspendedStores.slice(0, 5).map((s) => ({
            id: s.id,
            title: s.name,
            detail: s.expand?.city_id?.name ?? '',
          })),
        },
        {
          id: 'orders-awaiting',
          label: 'Pedidos aguardando confirmação',
          description: 'Pedidos novos ainda não confirmados pelo lojista.',
          count: awaitingOrders.length,
          section: 'pedidos',
          items: awaitingOrders.slice(0, 5).map((o) => ({
            id: o.id,
            title: `#${o.order_number}`,
            detail: o.expand?.store_id?.name ?? '',
          })),
        },
        {
          id: 'stores-pending',
          label: 'Estabelecimentos pendentes',
          description: 'Lojas criadas com status pendente no cadastro.',
          count: pendingStores.length,
          section: 'estabelecimentos',
          items: pendingStores.slice(0, 5).map((s) => ({
            id: s.id,
            title: s.name,
            detail: s.expand?.city_id?.name ?? '',
          })),
        },
      ].filter((g) => g.count > 0)

      setGroups(result)
      setLoading(false)
    }

    load()
    return () => {
      cancelled = true
    }
  }, [enabled, tick])

  return { groups, total: groups.reduce((n, g) => n + g.count, 0), loading, refresh }
}

// ---------------------------------------------------------------------------
// Referências de contexto (não usadas como fonte de dados aqui, mas mantidas
// para a próxima rodada de auditoria de eventos recentes):
// - audit_log: ocorrências já visíveis na auditoria, janela de
//   RECENT_AUDIT_WINDOW_DAYS dias.
// ---------------------------------------------------------------------------
export function isRecentAuditEntry(iso: string | undefined): boolean {
  return isWithinDays(iso, RECENT_AUDIT_WINDOW_DAYS)
}
