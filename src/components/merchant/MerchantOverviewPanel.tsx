import React, { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useNavigate } from 'react-router-dom'
import {
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  Landmark,
  Package,
  Settings,
  ShieldAlert,
  TriangleAlert,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { Order, Product, Store } from '@/types'
import type { StoreWithDues } from '@/types/merchantOverview'
import { formatBRL } from '@/lib/catalog'
import { DUES_STATUS_META } from '@/services/dues'

/** Pedidos que ainda exigem ação do lojista (situação real de orders.status). */
const PENDING_ORDER_STATUSES: Order['status'][] = [
  'awaiting_confirmation',
  'confirmed',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
]

const fmtDate = (v?: string) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—')

/**
 * Resumo operacional do topo do painel do lojista — apenas dados que o backend
 * já entrega ao lojista logado (pedidos da própria loja, produtos da própria
 * loja, mensalidades da própria loja via getMyStoreDues). Nada simulado.
 */
export const MerchantOverviewPanel: React.FC<{
  store: Store | null
  products: Product[]
  orders: Order[]
}> = ({ store: storeBase, products, orders }) => {
  const store = storeBase as StoreWithDues | null
  const navigate = useNavigate()
  const pendingOrders = useMemo(
    () => orders.filter((o) => PENDING_ORDER_STATUSES.includes(o.status)),
    [orders],
  )
  const activeProducts = useMemo(() => products.filter((p) => p.status === 'active'), [products])
  const unavailableProducts = useMemo(
    () =>
      products.filter(
        (p) => p.status !== 'archived' && (p.status === 'inactive' || p.is_available === false),
      ),
    [products],
  )
  const lowStockProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.track_stock !== false && (p.min_stock ?? 0) > 0 && (p.stock ?? 0) <= (p.min_stock ?? 0),
      ),
    [products],
  )

  // Pendências cadastrais reais da própria loja
  const registrationIssues = useMemo(() => {
    const issues: string[] = []
    if (store) {
      if (!store.phone) issues.push('Telefone não informado')
      if (!store.address_street || !store.address_number || !store.address_neighborhood)
        issues.push('Endereço incompleto (rua, número e bairro)')
      if (!store.opening_hours) issues.push('Horário de funcionamento não configurado')
    }
    return issues
  }, [store])

  const latestDues = store?.dues?.[0]
  const duesMeta = latestDues ? DUES_STATUS_META[latestDues.status] : undefined

  return (
    <section className="mb-6 space-y-3" aria-label="Resumo operacional da loja">
      {/* Indicadores */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Link to="/painel-lojista/pedidos" className="block" aria-label="Abrir fila de pedidos">
          <Card className="h-full hover:border-[#1754AE] transition-colors">
            <CardContent className="p-3">
              <p className="text-[10px] text-slate-500 uppercase tracking-wide flex items-center gap-1">
                <ClipboardList className="w-3 h-3" /> Pedidos em aberto
              </p>
              <p
                className={`text-lg font-bold ${pendingOrders.length > 0 ? 'text-amber-600' : 'text-slate-900'}`}
              >
                {pendingOrders.length}
              </p>
              <p className="text-[10px] text-slate-400">Aguardando sua ação</p>
            </CardContent>
          </Card>
        </Link>
        <Card className="h-full">
          <CardContent className="p-3">
            <p className="text-[10px] text-slate-500 uppercase tracking-wide flex items-center gap-1">
              <Package className="w-3 h-3" /> Produtos ativos
            </p>
            <p className="text-lg font-bold text-emerald-700">{activeProducts.length}</p>
            <p className="text-[10px] text-slate-400">
              {unavailableProducts.length} indisponível(is)
            </p>
          </CardContent>
        </Card>
        <Card className="h-full">
          <CardContent className="p-3">
            <p className="text-[10px] text-slate-500 uppercase tracking-wide flex items-center gap-1">
              <TriangleAlert className="w-3 h-3" /> Estoque baixo
            </p>
            <p
              className={`text-lg font-bold ${lowStockProducts.length > 0 ? 'text-amber-600' : 'text-slate-900'}`}
            >
              {lowStockProducts.length}
            </p>
            <p className="text-[10px] text-slate-400">No limite mínimo</p>
          </CardContent>
        </Card>
        <Card className="h-full">
          <CardContent className="p-3">
            <p className="text-[10px] text-slate-500 uppercase tracking-wide flex items-center gap-1">
              <Landmark className="w-3 h-3" /> Mensalidade
            </p>
            {latestDues && duesMeta ? (
              <>
                <p className="text-lg font-bold text-slate-900">
                  {formatBRL(latestDues.amount || 0)}
                </p>
                <Badge
                  className={`${duesMeta.badge} border-0 text-[10px] font-bold`}
                  aria-label={`Mensalidade ${duesMeta.label}`}
                >
                  {duesMeta.label}
                </Badge>
                <p className="text-[10px] text-slate-400">
                  Vence em {fmtDate(latestDues.due_date)}
                </p>
              </>
            ) : (
              <>
                <p className="text-lg font-bold text-slate-400">—</p>
                <p className="text-[10px] text-slate-400">Nenhuma mensalidade registrada</p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Ações rápidas */}
      <Card>
        <CardContent className="p-3 flex flex-wrap items-center gap-2">
          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide mr-1">
            Ações rápidas
          </p>
          <Button asChild size="sm" variant="outline" className="text-xs">
            <Link to="/painel-lojista/pedidos">
              <ClipboardList className="w-3.5 h-3.5 mr-1 text-[#1754AE]" /> Ver pedidos
            </Link>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-xs"
            onClick={() => navigate('/painel-lojista', { state: { view: 'configuracoes' } })}
          >
            <Settings className="w-3.5 h-3.5 mr-1 text-[#1754AE]" /> Configurações
          </Button>
          <Button asChild size="sm" variant="outline" className="text-xs">
            <Link to="/painel-lojista">
              <BarChart3 className="w-3.5 h-3.5 mr-1 text-[#1754AE]" /> Gerenciar catálogo
            </Link>
          </Button>
          {lowStockProducts.length > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
              <TriangleAlert className="w-3 h-3" />
              {lowStockProducts.length} produto(s) com estoque baixo — reponha para não perder
              vendas
            </span>
          )}
        </CardContent>
      </Card>

      {/* Pendências cadastrais */}
      {registrationIssues.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/50">
          <CardContent className="p-3 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-amber-800">Pendências cadastrais</p>
              <ul className="text-[11px] text-amber-700 list-disc list-inside">
                {registrationIssues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Status do cadastro da loja */}
      {store?.status === 'pending' && (
        <Card className="border-blue-200 bg-blue-50/50">
          <CardContent className="p-3 flex items-start gap-2">
            <Clock className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
            <p className="text-[11px] text-blue-800">
              Sua loja está aguardando análise da administração para ser publicada no marketplace.
            </p>
          </CardContent>
        </Card>
      )}
      {store?.status === 'approved' && (
        <Card className="border-emerald-200 bg-emerald-50/50">
          <CardContent className="p-3 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
            <p className="text-[11px] text-emerald-800">
              Loja aprovada e publicada no marketplace.
            </p>
          </CardContent>
        </Card>
      )}
      {store?.status === 'suspended' && (
        <Card className="border-red-200 bg-red-50/50">
          <CardContent className="p-3 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
            <p className="text-[11px] text-red-800">
              Loja suspensa — fale com a administração da plataforma.
            </p>
          </CardContent>
        </Card>
      )}
    </section>
  )
}

export default MerchantOverviewPanel
