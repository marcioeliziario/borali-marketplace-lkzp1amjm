import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Bike,
  CheckCircle2,
  ChefHat,
  Clock,
  History,
  PackageCheck,
  PackageSearch,
  Phone,
  RefreshCw,
  ShoppingBag,
  Store as StoreIcon,
  XCircle,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { useMerchantNotifications } from '@/hooks/useMerchantNotifications'
import MerchantNotificationBar from '@/components/merchant/MerchantNotificationBar'
import {
  changeOrderStatus,
  getOrderItems,
  getOrderStatusHistory,
  getStoreOrders,
  isTransitionValid,
  nextStatuses,
} from '@/services/orders'
import type { Order, OrderStatus } from '@/types'
import { formatBRL } from '@/lib/catalog'
import {
  FULFILLMENT_LABEL,
  ORDER_STATUS_TONE,
  PAYMENT_METHOD_LABEL,
  formatOrderAddress,
  formatOrderDate,
  normalizeOrderItems,
} from '@/lib/orderFormat'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { CancelReasonDialog } from '@/components/merchant/CancelReasonDialog'
import { Card, CardContent } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

// ---------------------------------------------------------------------------
// Painel Operacional do Lojista (Etapa 3) — fila de pedidos por situação.
// Usa EXCLUSIVAMENTE os estados/transições já autorizados pelo hook
// orders.pb.js (ORDER_STATUS_FLOW): nenhum contrato novo, nenhum endpoint novo.
// ---------------------------------------------------------------------------

type GroupKey = OrderStatus | 'all'

const STATUS_GROUPS: Array<{ key: GroupKey; label: string }> = [
  { key: 'all', label: 'Todos' },
  { key: 'awaiting_confirmation', label: 'Novos' },
  { key: 'confirmed', label: 'Aceitos' },
  { key: 'preparing', label: 'Em preparação' },
  { key: 'ready_for_pickup', label: 'Prontos p/ retirada' },
  { key: 'out_for_delivery', label: 'Em entrega' },
  { key: 'delivered', label: 'Concluídos' },
  { key: 'cancelled', label: 'Cancelados/Recusados' },
]

type PeriodKey = 'today' | '7d' | '30d' | 'all'

const PERIOD_OPTIONS: Array<{ key: PeriodKey; label: string }> = [
  { key: 'today', label: 'Hoje' },
  { key: '7d', label: 'Últimos 7 dias' },
  { key: '30d', label: 'Últimos 30 dias' },
  { key: 'all', label: 'Todo o período' },
]

const POLL_INTERVAL_MS = 20_000

/** Ação principal de operação derivada da máquina de estados autorizada. */
function primaryAction(
  status: OrderStatus,
  fulfillment: string,
): { to: OrderStatus; label: string } | null {
  // fulfillment: 'delivery' | 'pickup' (campo fulfillment_type do pedido)
  if (status === 'awaiting_confirmation') return { to: 'confirmed', label: 'Aceitar pedido' }
  if (status === 'confirmed') return { to: 'preparing', label: 'Iniciar preparo' }
  if (status === 'preparing') return { to: 'ready_for_pickup', label: 'Marcar pronto' }
  if (status === 'ready_for_pickup' && fulfillment === 'delivery')
    return { to: 'out_for_delivery', label: 'Registrar saída p/ entrega' }
  if (status === 'ready_for_pickup') return { to: 'delivered', label: 'Confirmar conclusão' }
  if (status === 'out_for_delivery') return { to: 'delivered', label: 'Confirmar conclusão' }
  return null
}

function periodStart(period: PeriodKey): number {
  const now = new Date()
  if (period === 'today') {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    return d.getTime()
  }
  if (period === '7d') return now.getTime() - 7 * 24 * 60 * 60 * 1000
  if (period === '30d') return now.getTime() - 30 * 24 * 60 * 60 * 1000
  return 0
}

export const MerchantOrdersPage: React.FC = () => {
  const { user } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState('')

  const [group, setGroup] = useState<GroupKey>('all')
  const [period, setPeriod] = useState<PeriodKey>('7d')
  const [search, setSearch] = useState('')

  const [busyId, setBusyId] = useState('')
  const [detailId, setDetailId] = useState('')
  const [reasonFor, setReasonFor] = useState<Order | null>(null)
  const [cancelFromDetail, setCancelFromDetail] = useState<Order | null>(null)

  // Central de Notificações: consome o store SINGLETON (a MESMA instância do
  // painel — nunca uma segunda conexão realtime) + dedupe de alertas + som.
  const notifications = useMerchantNotifications(user?.store_id, true)
  const { markSeen: markSeenBase } = notifications

  /** Marca um pedido como lido (visualizado ou atendido) — estado de LEITURA. */
  const markSeen = useCallback((orderId: string) => markSeenBase(orderId), [markSeenBase])

  // Espelha a fila do hook (que já inclui o snapshot inicial + updates
  // realtime) para o estado local, evitando re-render desnecessário.
  useEffect(() => {
    if (notifications.orders) setOrders(notifications.orders)
  }, [notifications.orders])

  const load = useCallback(
    async (silent: boolean) => {
      if (!user?.store_id) return
      if (!silent) setLoading(true)
      else setRefreshing(true)
      try {
        await notifications.refresh()
        setLoadError('')
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao carregar pedidos.'
        if (!silent) setLoadError(msg)
      } finally {
        if (!silent) setLoading(false)
        else setRefreshing(false)
      }
    },
    [user?.store_id, notifications.refresh],
  )

  useEffect(() => {
    load(false)
  }, [load])

  /** Pedidos já filtrados por período e busca; contadores saem desta lista. */
  const filtered = useMemo(() => {
    const min = periodStart(period)
    const q = search.trim().toLowerCase()
    return orders.filter((o) => {
      const t = new Date(o.created || '').getTime()
      if (min > 0 && (!Number.isFinite(t) || t < min)) return false
      if (q) {
        const number = (o.order_number || '').toLowerCase()
        const name = (o.customer_name || '').toLowerCase()
        if (!number.includes(q) && !name.includes(q)) return false
      }
      return true
    })
  }, [orders, period, search])

  const counts = useMemo(() => {
    const c: Record<GroupKey, number> = {
      all: filtered.length,
      awaiting_confirmation: 0,
      confirmed: 0,
      preparing: 0,
      ready_for_pickup: 0,
      out_for_delivery: 0,
      delivered: 0,
      cancelled: 0,
    }
    for (const o of filtered) c[o.status] = (c[o.status] || 0) + 1
    return c
  }, [filtered])

  const visible = useMemo(
    () => (group === 'all' ? filtered : filtered.filter((o) => o.status === group)),
    [filtered, group],
  )

  const applyStatus = async (order: Order, to: OrderStatus, reason?: string) => {
    if (!isTransitionValid(order.status, to)) {
      toast({
        variant: 'destructive',
        title: 'Transição não permitida',
        description: `Não é possível ir de "${ORDER_STATUS_TONE[order.status]?.label}" para "${ORDER_STATUS_TONE[to]?.label}".`,
      })
      return
    }
    setBusyId(order.id)
    try {
      await changeOrderStatus(order.id, { to_status: to, cancel_reason: reason })
      markSeen(order.id) // ATENDER o pedido também conta como leitura — anel vermelho some
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, status: to, cancel_reason: reason !== undefined ? reason : o.cancel_reason }
            : o,
        ),
      )
      toast({
        title: 'Pedido atualizado',
        description: `${order.order_number} — ${ORDER_STATUS_TONE[to]?.label}`,
      })
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Não foi possível atualizar o pedido',
        description: err instanceof Error ? err.message : undefined,
      })
      // Re-sincroniza com o estado real do servidor
      load(true)
    } finally {
      setBusyId('')
    }
  }

  const openReason = (order: Order) => {
    setReasonFor(order)
  }

  const confirmReason = async (reason: string) => {
    if (!reasonFor) return
    await applyStatus(reasonFor, 'cancelled', reason)
    setReasonFor(null)
  }

  if (!user?.store_id || user.role !== 'merchant') {
    return (
      <div className="min-h-dvh bg-[#F5F7FA] py-16 px-4">
        <div className="max-w-md mx-auto bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-4 shadow-sm">
          <StoreIcon className="w-10 h-10 mx-auto text-slate-400" />
          <h2 className="text-lg font-bold text-slate-900">Painel do lojista</h2>
          <p className="text-xs text-slate-500">
            Esta área é exclusiva para estabelecimentos cadastrados. Faça login com a conta da sua
            loja.
          </p>
          <Button onClick={() => navigate('/login')} className="bg-[#1754AE] text-white text-xs">
            Ir para o login
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-[#F5F7FA] py-6 px-4 pb-24">
      <div className="max-w-5xl mx-auto space-y-4">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/painel-lojista')}
              className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 font-medium"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar ao painel
            </button>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => load(true)}
            disabled={refreshing}
            className="text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${refreshing ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>

        <MerchantNotificationBar storeId={user.store_id} hideQueueLink />
        {/* (opcional) futuros canais: registerChannel no hook já dá o ponto de extensão */}

        <div className="flex items-center gap-2">
          <ShoppingBag className="w-5 h-5 text-[#1754AE]" />
          <div>
            <h1 className="text-lg font-bold text-slate-900">Pedidos da loja</h1>
            <p className="text-[11px] text-slate-500">
              Fila em tempo real — pedidos novos aparecem aqui automaticamente.
            </p>
          </div>
        </div>

        {/* Busca + período */}
        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por número do pedido (BOR-…) ou cliente"
            className="text-xs bg-white"
            aria-label="Buscar pedidos"
          />
          <Select value={period} onValueChange={(v) => setPeriod(v as PeriodKey)}>
            <SelectTrigger
              className="text-xs bg-white sm:w-[190px]"
              aria-label="Filtrar por período"
            >
              <SelectValue placeholder="Período" />
            </SelectTrigger>
            <SelectContent>
              {PERIOD_OPTIONS.map((p) => (
                <SelectItem key={p.key} value={p.key} className="text-xs">
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Abas por situação com contadores */}
        <div
          className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
          role="tablist"
          aria-label="Filtrar por situação"
        >
          {STATUS_GROUPS.map((g) => (
            <button
              key={g.key}
              role="tab"
              aria-selected={group === g.key}
              onClick={() => setGroup(g.key)}
              className={`flex items-center gap-1.5 shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                group === g.key
                  ? 'bg-[#1754AE] text-white border-[#1754AE]'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-[#1754AE] hover:text-[#1754AE]'
              }`}
            >
              {g.label}
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  group === g.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {counts[g.key]}
              </span>
            </button>
          ))}
        </div>

        {/* Lista */}
        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-20 w-full rounded-2xl" />
            <Skeleton className="h-20 w-full rounded-2xl" />
            <Skeleton className="h-20 w-full rounded-2xl" />
          </div>
        ) : loadError ? (
          <Card className="border-red-200">
            <CardContent className="p-6 text-center space-y-3">
              <p className="text-xs text-red-700">{loadError}</p>
              <Button variant="outline" size="sm" onClick={() => load(false)} className="text-xs">
                Tentar novamente
              </Button>
            </CardContent>
          </Card>
        ) : visible.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center space-y-3">
              <PackageSearch className="w-10 h-10 mx-auto text-slate-300" />
              <h2 className="text-sm font-bold text-slate-900">
                {orders.length === 0 ? 'Nenhum pedido ainda' : 'Nenhum pedido neste filtro'}
              </h2>
              <p className="text-xs text-slate-500">
                {orders.length === 0
                  ? 'Quando um cliente finalizar uma compra, o pedido aparece aqui automaticamente.'
                  : 'Ajuste a busca, o período ou a situação selecionada.'}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2">
            {visible.map((order) => (
              <OrderRow
                key={order.id}
                order={order}
                busy={busyId === order.id}
                unread={notifications.unreadIds.includes(order.id)}
                onOpenDetail={() => {
                  markSeen(order.id)
                  setDetailId(order.id)
                }}
                onPrimary={(to) => applyStatus(order, to)}
                onRefuse={() => openReason(order)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Justificativa obrigatória para recusa/cancelamento (fila e detalhe) */}
      <CancelReasonDialog
        open={!!reasonFor}
        orderNumber={reasonFor?.order_number || ''}
        busy={busyId === reasonFor?.id}
        onClose={() => setReasonFor(null)}
        onConfirm={confirmReason}
      />

      {/* Justificativa do detalhe do pedido (compartilhada com a fila) */}
      <OrderDetailDialog
        orderId={detailId}
        open={!!detailId}
        onClose={() => setDetailId('')}
        onRequestCancel={(order) => setCancelFromDetail(order)}
        onStatus={async (to, reason) => {
          const order = orders.find((o) => o.id === detailId)
          if (order) {
            markSeen(order.id)
            setDetailId('')
            await applyStatus(order, to, reason)
          }
        }}
      />
      <CancelReasonDialog
        open={!!cancelFromDetail}
        orderNumber={cancelFromDetail?.order_number || ''}
        busy={busyId === cancelFromDetail?.id}
        onClose={() => setCancelFromDetail(null)}
        onConfirm={async (reason) => {
          const order = cancelFromDetail
          setCancelFromDetail(null)
          setDetailId('')
          if (order) await applyStatus(order, 'cancelled', reason)
        }}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Linha da fila
// ---------------------------------------------------------------------------

const OrderRow: React.FC<{
  order: Order
  busy: boolean
  unread?: boolean
  onOpenDetail: () => void
  onPrimary: (to: OrderStatus) => void
  onRefuse: () => void
}> = ({ order, busy, unread, onOpenDetail, onPrimary, onRefuse }) => {
  const tone = ORDER_STATUS_TONE[order.status]
  const fulfillment = order.fulfillment_type || 'delivery'
  const action = primaryAction(order.status, fulfillment)
  const canCancel = nextStatuses(order.status).includes('cancelled')
  const items = normalizeOrderItems(order.items)
  const itemCount = items.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0)

  return (
    <div
      className={`rounded-2xl border shadow-sm p-4 space-y-3 transition-colors ${
        unread
          ? 'border-[#E63239] bg-[#FFF5F5] ring-1 ring-[#E63239]/30'
          : 'bg-white border-slate-200'
      }`}
    >
      {unread && <p className="sr-only">Pedido não lido — toque para visualizar</p>}
      <div className="flex items-start justify-between gap-3">
        <button
          onClick={onOpenDetail}
          className="text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1754AE] rounded-lg"
        >
          <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            {unread && (
              <span
                className="inline-block w-2 h-2 rounded-full bg-[#E63239] motion-safe:animate-pulse"
                aria-hidden="true"
              />
            )}
            {order.order_number}
          </p>
          <p className="text-[11px] text-slate-500 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {formatOrderDate(order.created)}
          </p>
        </button>
        <Badge variant="outline" className={`text-[10px] ${tone?.badgeClass ?? ''}`}>
          {tone?.label ?? order.status}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
        <span className="font-semibold">{order.customer_name}</span>
        <span>{FULFILLMENT_LABEL[fulfillment]}</span>
        <span>{PAYMENT_METHOD_LABEL[order.payment_method] || order.payment_method}</span>
        <span>
          {itemCount} {itemCount === 1 ? 'item' : 'itens'}
        </span>
        <span className="font-bold text-slate-900">{formatBRL(order.total)}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button
          size="sm"
          className="bg-[#1754AE] hover:bg-[#12428C] text-white text-[11px] font-semibold"
          onClick={onOpenDetail}
        >
          Ver detalhes
        </Button>
        {action && (
          <Button
            size="sm"
            variant="outline"
            className="text-[11px] border-[#1754AE] text-[#1754AE] hover:bg-blue-50"
            disabled={busy}
            onClick={() => onPrimary(action.to)}
          >
            {order.status === 'preparing' || order.status === 'confirmed' ? (
              <ChefHat className="w-3.5 h-3.5 mr-1" />
            ) : order.status === 'ready_for_pickup' && fulfillment === 'delivery' ? (
              <Bike className="w-3.5 h-3.5 mr-1" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
            )}
            {action.label}
          </Button>
        )}
        {canCancel && (
          <Button
            size="sm"
            variant="ghost"
            className="text-[11px] text-red-600 hover:text-red-700 hover:bg-red-50"
            disabled={busy}
            onClick={onRefuse}
          >
            <XCircle className="w-3.5 h-3.5 mr-1" />
            {order.status === 'awaiting_confirmation' ? 'Recusar' : 'Cancelar'}
          </Button>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Detalhe do pedido (dialog): dados operacionais + histórico
// ---------------------------------------------------------------------------

const OrderDetailDialog: React.FC<{
  orderId: string
  open: boolean
  onClose: () => void
  onStatus: (to: OrderStatus, reason?: string) => void
  onRequestCancel: (order: Order) => void
}> = ({ orderId, open, onClose, onStatus, onRequestCancel }) => {
  const [order, setOrder] = useState<Order | null>(null)
  const [history, setHistory] = useState<Awaited<ReturnType<typeof getOrderStatusHistory>>>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open || !orderId) return
    let cancelled = false
    setLoading(true)
    setError('')
    Promise.all([getStoreOrdersSnapshot(orderId), getOrderStatusHistory(orderId)])
      .then(([o, h]) => {
        if (!cancelled) {
          setOrder(o)
          setHistory(h)
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Erro ao carregar pedido.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, orderId])

  if (!open) return null

  const tone = order ? ORDER_STATUS_TONE[order.status] : null
  const fulfillment = order?.fulfillment_type || 'delivery'
  const action = order ? primaryAction(order.status, fulfillment) : null
  const canCancel = order ? nextStatuses(order.status).includes('cancelled') : false
  const items = order ? normalizeOrderItems(order.items) : []
  const isDelivery = fulfillment !== 'pickup'

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[85dvh] overflow-y-auto">
        {loading ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : error ? (
          <div className="py-6 text-center text-xs text-red-700">{error}</div>
        ) : order ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center justify-between gap-2 text-base">
                <span>{order.order_number}</span>
                <Badge variant="outline" className={`text-[10px] ${tone?.badgeClass ?? ''}`}>
                  {tone?.label ?? order.status}
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs">
                {formatOrderDate(order.created)} · {FULFILLMENT_LABEL[fulfillment]}
              </DialogDescription>
            </DialogHeader>

            {/* Cliente (dados estritamente operacionais) */}
            <section className="space-y-1 text-xs">
              <h3 className="font-bold text-slate-700">Cliente</h3>
              <p className="text-slate-700">{order.customer_name}</p>
              {order.customer_phone && (
                <a
                  href={`tel:${order.customer_phone}`}
                  className="inline-flex items-center gap-1 text-[#1754AE] font-medium"
                >
                  <Phone className="w-3 h-3" />
                  {order.customer_phone}
                </a>
              )}
            </section>

            <Separator />

            {/* Endereço de entrega ou retirada */}
            <section className="space-y-1 text-xs">
              <h3 className="font-bold text-slate-700">
                {isDelivery ? 'Endereço de entrega' : 'Retirada no local'}
              </h3>
              {isDelivery ? (
                order.delivery_address ? (
                  <p className="text-slate-700">{formatOrderAddress(order.delivery_address)}</p>
                ) : (
                  <p className="text-slate-500">Endereço não informado.</p>
                )
              ) : (
                <p className="text-slate-700">
                  Cliente retira no estabelecimento
                  {order.pickup_name ? ` — ${order.pickup_name}` : ''}.
                </p>
              )}
              {isDelivery && order.pickup_notes && (
                <p className="text-[11px] text-slate-500">Obs. retirada: {order.pickup_notes}</p>
              )}
            </section>

            <Separator />

            {/* Itens */}
            <section className="space-y-2 text-xs">
              <h3 className="font-bold text-slate-700">Itens ({items.length})</h3>
              {items.length === 0 ? (
                <p className="text-slate-500">Sem itens registrados.</p>
              ) : (
                <ul className="space-y-2">
                  {items.map((it, idx) => (
                    <li
                      key={`${it.product_id}-${idx}`}
                      className="flex items-start justify-between gap-3 border border-slate-100 rounded-xl p-2.5"
                    >
                      <div className="space-y-0.5">
                        <p className="font-semibold text-slate-900">
                          {it.quantity} × {it.product_name || it.product_id}
                          {it.unit ? ` (${it.unit})` : ''}
                        </p>
                        {it.variation_name && (
                          <p className="text-[11px] text-slate-500">
                            Variação: {it.variation_name}
                          </p>
                        )}
                        {(it.complement_names?.length ?? 0) > 0 && (
                          <p className="text-[11px] text-slate-500">
                            + {it.complement_names!.join(', ')}
                          </p>
                        )}
                        {it.line_note && (
                          <p className="text-[11px] text-amber-700">Obs.: {it.line_note}</p>
                        )}
                      </div>
                      <span className="font-bold text-slate-900 whitespace-nowrap">
                        {formatBRL(it.total_price)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <Separator />

            {/* Pagamento + valores */}
            <section className="space-y-1.5 text-xs">
              <h3 className="font-bold text-slate-700">Pagamento</h3>
              <p className="text-slate-700">
                {PAYMENT_METHOD_LABEL[order.payment_method] || order.payment_method}
                {order.payment_method === 'cash' && (
                  <span className="ml-1 text-amber-700">
                    — conferir valor/troco diretamente com o cliente.
                  </span>
                )}
              </p>
              <div className="space-y-1 pt-1 text-slate-600">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatBRL(order.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Taxa de entrega</span>
                  <span>{formatBRL(order.delivery_fee)}</span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 text-sm pt-1 border-t border-slate-100">
                  <span>Total</span>
                  <span className="text-[#1754AE]">{formatBRL(order.total)}</span>
                </div>
              </div>
            </section>

            {/* Observações */}
            {(order.customer_note || order.notes) && (
              <>
                <Separator />
                <section className="space-y-1 text-xs">
                  <h3 className="font-bold text-slate-700">Observações</h3>
                  {order.customer_note && (
                    <p className="text-slate-700">Cliente: {order.customer_note}</p>
                  )}
                  {order.notes && <p className="text-slate-700">Interno: {order.notes}</p>}
                </section>
              </>
            )}

            {/* Motivo do cancelamento */}
            {order.status === 'cancelled' && order.cancel_reason && (
              <>
                <Separator />
                <section className="space-y-1 text-xs">
                  <h3 className="font-bold text-red-700">Motivo do cancelamento</h3>
                  <p className="text-slate-700">{order.cancel_reason}</p>
                </section>
              </>
            )}

            <Separator />

            {/* Histórico de status */}
            <section className="space-y-2 text-xs">
              <h3 className="font-bold text-slate-700 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                Histórico de status
              </h3>
              {history.length === 0 ? (
                <p className="text-slate-500">Sem histórico registrado.</p>
              ) : (
                <ol className="space-y-1.5">
                  {history.map((h) => (
                    <li key={h.id} className="flex items-start gap-2 text-[11px]">
                      <span
                        className={`mt-1 w-2 h-2 rounded-full shrink-0 ${ORDER_STATUS_TONE[h.to_status]?.dotClass ?? 'bg-slate-300'}`}
                      />
                      <span className="text-slate-700">
                        <strong>{ORDER_STATUS_TONE[h.to_status]?.label ?? h.to_status}</strong>
                        {' · '}
                        {formatOrderDate(h.created)}
                        {h.changed_by_role
                          ? ` · por ${h.changed_by_role === 'customer' ? 'cliente' : h.changed_by_role}`
                          : ''}
                        {h.reason ? ` — ${h.reason}` : ''}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {/* Ações operacionais */}
            {(action || canCancel) && (
              <>
                <Separator />
                <DialogFooter className="gap-2 sm:gap-2">
                  {canCancel && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                      onClick={() => onRequestCancel(order)}
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" />
                      {order.status === 'awaiting_confirmation' ? 'Recusar' : 'Cancelar'}
                    </Button>
                  )}
                  {action && (
                    <Button
                      size="sm"
                      className="bg-[#1754AE] hover:bg-[#12428C] text-white text-xs font-semibold"
                      onClick={() => onStatus(action.to)}
                    >
                      <PackageCheck className="w-3.5 h-3.5 mr-1" />
                      {action.label}
                    </Button>
                  )}
                </DialogFooter>
              </>
            )}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/** Busca o pedido isolado pelo id (regra view: loja dona). */
async function getStoreOrdersSnapshot(orderId: string): Promise<Order> {
  const { getOrderById } = await import('@/services/orders')
  return await getOrderById(orderId)
}

export default MerchantOrdersPage
