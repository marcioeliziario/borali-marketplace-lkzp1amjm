import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ChevronRight, MapPin, PackageSearch, ShoppingBag } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/contexts/AuthContext'
import { useCity } from '@/contexts/CityContext'
import { getMyOrders } from '@/services/orders'
import { Order } from '@/types'
import { formatBRL } from '@/lib/catalog'
import { normalizeOrderItems, formatOrderDate, ORDER_STATUS_TONE } from '@/lib/orderFormat'

const MyOrdersPage: React.FC = () => {
  const { citySlug } = useParams<{ citySlug: string }>()
  const navigate = useNavigate()
  const { user, isLoading } = useAuth()
  const { selectedCity } = useCity()

  const city = citySlug || selectedCity?.slug || 'obidos'
  const accountPath = `/${city}/conta`

  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Meus pedidos | Borali'
  }, [])

  useEffect(() => {
    if (isLoading) return
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/${city}/pedidos`)}`, { replace: true })
    }
  }, [isLoading, user, navigate, city])

  useEffect(() => {
    if (!user) return
    let cancelled = false
    setLoading(true)
    getMyOrders()
      .then((list) => {
        if (!cancelled) setOrders(list)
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
  }, [user])

  if (isLoading || !user) return null

  return (
    <div className="min-h-dvh bg-[#F5F7FA]">
      <div className="mx-auto max-w-3xl px-4 py-6 pb-24 md:pb-6">
        <Link
          to={accountPath}
          className="inline-flex items-center gap-1 text-sm text-[#1754AE] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para Minha Conta
        </Link>

        <div className="mt-4">
          <h1 className="text-2xl font-bold text-[#172033]">Meus pedidos</h1>
          <p className="mt-1 text-sm text-slate-500">
            Acompanhe o histórico e o status dos seus pedidos.
          </p>
        </div>

        <p role="status" className="sr-only">
          {loading
            ? ''
            : error
              ? `Falha ao carregar pedidos: ${error}`
              : `${orders.length} pedidos`}
        </p>

        {loading ? (
          <div className="mt-6 space-y-3" aria-hidden="true">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28 w-full rounded-2xl" />
            ))}
          </div>
        ) : error ? (
          <Card className="mt-6 border-red-200 bg-red-50">
            <CardContent className="pt-6">
              <p className="text-sm text-[#E63239]">
                Não foi possível carregar seus pedidos: {error}
              </p>
              <Button
                variant="outline"
                onClick={() => navigate(0)}
                className="mt-3 border-[#1754AE] text-[#1754AE] hover:bg-[#1754AE]/5"
              >
                Tentar novamente
              </Button>
            </CardContent>
          </Card>
        ) : orders.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <PackageSearch className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
            <p className="mt-3 font-medium text-slate-700">Você ainda não fez nenhum pedido</p>
            <p className="mt-1 text-sm text-slate-500">
              Quando você fizer seu primeiro pedido, ele aparecerá aqui para acompanhamento.
            </p>
            <Button asChild className="mt-4 bg-[#1754AE] hover:bg-[#13468f]">
              <Link to={`/${city}`}>
                <ShoppingBag className="h-4 w-4" />
                Ver lojas de {selectedCity?.name || 'sua cidade'}
              </Link>
            </Button>
          </div>
        ) : (
          <ul role="list" className="mt-6 space-y-3">
            {orders.map((order) => {
              const tone = ORDER_STATUS_TONE[order.status]
              const items = normalizeOrderItems(order.items)
              const storeName = order.expand?.store_id?.name || 'Loja'
              return (
                <li key={order.id}>
                  <Card className="relative overflow-hidden border-slate-200 transition-shadow hover:shadow-md">
                    <Link
                      to={`/${city}/pedidos/${order.id}`}
                      className="after:absolute after:inset-0"
                      aria-label={`Ver detalhes do pedido ${order.order_number}`}
                    >
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-mono text-slate-500">{order.order_number}</p>
                            <h2 className="mt-0.5 truncate font-semibold text-[#172033]">
                              {storeName}
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {formatOrderDate(order.created)}
                            </p>
                          </div>
                          <Badge variant="outline" className={tone.badgeClass}>
                            <span className={`mr-1 h-1.5 w-1.5 rounded-full ${tone.dotClass}`} />
                            {tone.label}
                          </Badge>
                        </div>
                        <p className="mt-3 truncate text-sm text-slate-600">
                          {items.length > 0
                            ? items
                                .slice(0, 3)
                                .map((it) => `${it.quantity}x ${it.product_name}`)
                                .join(', ') + (items.length > 3 ? ` +${items.length - 3} mais` : '')
                            : 'Itens do pedido'}
                        </p>
                        <div className="mt-2 flex items-center justify-between">
                          <span className="text-sm font-semibold text-[#172033]">
                            Total: {formatBRL(Number(order.total) || 0)}
                          </span>
                          <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                        </div>
                      </CardContent>
                    </Link>
                  </Card>
                </li>
              )
            })}
          </ul>
        )}

        <Link
          to={accountPath}
          className="mt-6 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"
        >
          <MapPin className="h-4 w-4" />
          Gerenciar meus endereços
        </Link>
      </div>
    </div>
  )
}

export default MyOrdersPage
