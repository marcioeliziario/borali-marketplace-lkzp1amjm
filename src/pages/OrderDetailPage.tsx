import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  CreditCard,
  MapPin,
  PackageSearch,
  Receipt,
  Store,
  Truck,
  XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/contexts/AuthContext'
import { getOrderById, getOrderItems, getOrderStatusHistory } from '@/services/orders'
import { Order, OrderItemSnapshot, OrderStatusHistoryRecord } from '@/types'
import { formatBRL } from '@/lib/catalog'
import {
  FULFILLMENT_LABEL,
  normalizeOrderItems,
  formatOrderAddress,
  formatOrderDate,
  ORDER_STATUS_TONE,
  PAYMENT_METHOD_LABEL,
} from '@/lib/orderFormat'

const PAYMENT_ICONS: Record<string, React.ElementType> = {
  pix: Receipt,
  cash: Receipt,
  card_on_delivery: CreditCard,
  card_online: CreditCard,
  wallet: Receipt,
}

const OrderDetailPage: React.FC = () => {
  const { citySlug, orderId } = useParams<{ citySlug: string; orderId: string }>()
  const navigate = useNavigate()
  const { user, isLoading } = useAuth()

  const city = citySlug || 'obidos'
  const backPath = `/${city}/pedidos`

  const [order, setOrder] = useState<Order | null>(null)
  const [history, setHistory] = useState<OrderStatusHistoryRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Detalhe do pedido | Borali'
  }, [])

  useEffect(() => {
    if (isLoading) return
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(backPath)}`, { replace: true })
    }
  }, [isLoading, user, navigate, backPath])

  useEffect(() => {
    if (!user || !orderId) return
    let cancelled = false
    setLoading(true)
    Promise.all([getOrderById(orderId), getOrderItems(orderId), getOrderStatusHistory(orderId)])
      .then(([o, items, hist]) => {
        if (cancelled) return
        // itens congelados: prefere a coleção order_items; cai para o snapshot do pedido
        const resolved: OrderItemSnapshot[] =
          items.length > 0
            ? items.map((it) => ({
                product_id: it.product_id,
                product_name: it.product_name,
                unit_price: Number(it.unit_price) || 0,
                quantity: Number(it.quantity) || 0,
                total_price: Number(it.total_price) || 0,
                unit: it.unit,
                variation_key: it.variation_key,
                variation_name: it.variation_name,
                complement_names: normalizeOrderItems(it.complement_names) as unknown as string[],
                complement_extra: it.complement_extra,
                line_note: it.line_note,
              }))
            : normalizeOrderItems((o as Order).items)
        setOrder({ ...o, items: resolved })
        setHistory(hist)
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || String(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [user, orderId])

  if (isLoading || !user) return null

  if (loading) {
    return (
      <div className="min-h-dvh bg-[#F5F7FA]">
        <div className="mx-auto max-w-3xl space-y-4 px-4 py-6">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      </div>
    )
  }

  if (error || !order) {
    return (
      <div className="min-h-dvh bg-[#F5F7FA]">
        <div className="mx-auto max-w-3xl px-4 py-6">
          <Link
            to={backPath}
            className="inline-flex items-center gap-1 text-sm text-[#1754AE] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para Meus pedidos
          </Link>
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <PackageSearch className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
            <p className="mt-3 font-medium text-slate-700">Pedido não encontrado</p>
            <p className="mt-1 text-sm text-slate-500">
              {error || 'Ele pode ter sido removido ou você não tem acesso a ele.'}
            </p>
          </div>
        </div>
      </div>
    )
  }

  const tone = ORDER_STATUS_TONE[order.status]
  const items = normalizeOrderItems(order.items)
  const storeName = order.expand?.store_id?.name ?? 'Loja'
  const isPickup = order.fulfillment_type === 'pickup'
  const paymentLabel = PAYMENT_METHOD_LABEL[order.payment_method] || order.payment_method
  const PaymentIcon = PAYMENT_ICONS[order.payment_method] || Receipt
  const address = order.delivery_address as
    | {
        street?: string
        number?: string
        complement?: string
        neighborhood?: string
        city_name?: string
        state?: string
      }
    | null
    | undefined

  return (
    <div className="min-h-dvh bg-[#F5F7FA]">
      <div className="mx-auto max-w-3xl px-4 py-6 pb-24 md:pb-6">
        <Link
          to={backPath}
          className="inline-flex items-center gap-1 text-sm text-[#1754AE] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para Meus pedidos
        </Link>

        {/* Cabeçalho do pedido */}
        <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#172033]">Pedido {order.order_number}</h1>
            <p className="mt-1 flex items-center gap-1 text-sm text-slate-500">
              <Store className="h-4 w-4" aria-hidden="true" />
              {storeName} · {formatOrderDate(order.created)}
            </p>
          </div>
          <Badge variant="outline" className={tone.badgeClass}>
            <span className={`mr-1 h-1.5 w-1.5 rounded-full ${tone.dotClass}`} />
            {tone.label}
          </Badge>
        </div>

        {order.status === 'cancelled' && order.cancel_reason && (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-[#E63239]">
            Motivo do cancelamento: {order.cancel_reason}
          </p>
        )}

        {/* Itens */}
        <Card className="mt-4 border-slate-200">
          <CardHeader>
            <CardTitle>
              <h2 className="text-base font-semibold">Itens do pedido</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {items.length === 0 ? (
              <p className="text-sm text-slate-500">Nenhum item registrado neste pedido.</p>
            ) : (
              <ul role="list" className="divide-y divide-slate-100">
                {items.map((item: OrderItemSnapshot, idx) => (
                  <li
                    key={idx}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#172033]">
                        {item.quantity}x {item.product_name}
                        {item.variation_name ? ` (${item.variation_name})` : ''}
                      </p>
                      {item.complement_names && item.complement_names.length > 0 && (
                        <p className="text-xs text-slate-500">
                          Adicionais: {item.complement_names.join(', ')}
                        </p>
                      )}
                      {item.line_note && (
                        <p className="text-xs italic text-slate-500">Obs.: {item.line_note}</p>
                      )}
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatBRL(item.unit_price)} / un.
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-[#172033]">
                      {formatBRL(item.total_price)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Separator className="my-4" />
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">Subtotal</dt>
                <dd className="font-medium text-[#172033]">
                  {formatBRL(Number(order.subtotal) || 0)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Taxa de entrega</dt>
                <dd className="font-medium text-[#172033]">
                  {Number(order.delivery_fee) > 0
                    ? formatBRL(Number(order.delivery_fee))
                    : 'Grátis'}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base">
                <dt className="font-semibold text-[#172033]">Total</dt>
                <dd className="font-bold text-[#172033]">{formatBRL(Number(order.total) || 0)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        {/* Entrega ou retirada + pagamento */}
        <Card className="mt-4 border-slate-200">
          <CardHeader>
            <CardTitle>
              <h2 className="text-base font-semibold">
                {isPickup ? 'Retirada na loja' : 'Entrega'}
              </h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {isPickup ? (
              <div className="flex items-start gap-2">
                <Store className="mt-0.5 h-4 w-4 shrink-0 text-[#1754AE]" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-[#172033]">{storeName}</p>
                  <p className="text-sm text-slate-600">
                    Retirada no local{order.pickup_name ? ` · Nome: ${order.pickup_name}` : ''}
                  </p>
                  {order.pickup_notes && (
                    <p className="mt-0.5 text-xs text-slate-500">{order.pickup_notes}</p>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#1754AE]" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-[#172033]">{FULFILLMENT_LABEL.delivery}</p>
                  <p className="text-sm text-slate-600">
                    {formatOrderAddress(address) || 'Endereço não informado'}
                  </p>
                </div>
              </div>
            )}
            <Separator />
            <div className="flex items-start gap-2">
              <PaymentIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#1754AE]" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium text-[#172033]">Forma de pagamento</p>
                <p className="text-sm text-slate-600">{paymentLabel}</p>
              </div>
            </div>
            {(order.customer_note || order.notes) && (
              <>
                <Separator />
                <div>
                  <p className="text-sm font-medium text-[#172033]">Observações</p>
                  <p className="text-sm text-slate-600">{order.customer_note || order.notes}</p>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Linha do tempo de status */}
        <Card className="mt-4 border-slate-200">
          <CardHeader>
            <CardTitle>
              <h2 className="text-base font-semibold">Histórico do pedido</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Truck className="h-4 w-4" aria-hidden="true" />
                Ainda sem atualizações de status registradas.
              </div>
            ) : (
              <ol role="list" className="space-y-4">
                {history.map((h) => {
                  const to = ORDER_STATUS_TONE[h.to_status]
                  const icon =
                    h.to_status === 'cancelled' ? (
                      <XCircle className="h-5 w-5 text-[#E63239]" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                    )
                  return (
                    <li key={h.id} className="flex items-start gap-3">
                      <div className="mt-0.5 shrink-0">
                        {h.from_status ? (
                          icon
                        ) : (
                          <Circle className="h-5 w-5 text-[#1754AE]" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#172033]">{to.label}</p>
                        <p className="text-xs text-slate-500">{formatOrderDate(h.created)}</p>
                        {h.reason && <p className="text-xs text-slate-500">Motivo: {h.reason}</p>}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default OrderDetailPage
