import { useMemo } from 'react'
import { BarChart3, Download, TrendingUp, Users, PackageCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { exportCsv } from '@/components/admin/AdminShared'
import { isStoreDemo } from '@/components/admin/AdminReportsPanel'
import { formatBRL } from '@/lib/catalog'
import type { DuesStatus, MerchantDues } from '@/services/dues'
import { ORDER_STATUS_TONE } from '@/lib/orderFormat'
import type { Category, City, Order, OrderStatus, Store } from '@/types'

/**
 * Relatórios analíticos (fase 2) da Central Borali — tudo calculado no cliente
 * a partir das coleções reais já carregadas no painel (stores, orders, dues,
 * categorias), SEM registros demonstrativos (is_demo ou prefixo [DEMO]).
 */

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const OPEN_DUES: DuesStatus[] = ['a_pagar', 'vencida', 'carencia', 'bloqueada']
const OVERDUE_DUES: DuesStatus[] = ['vencida', 'bloqueada']

interface MonthlyRow {
  key: string
  label: string
  charged: number
  received: number
  toReceive: number
  overdue: number
}

interface RegistrationRow {
  month: string
  total: number
  approved: number
  pending: number
  rejected: number
  suspended: number
}

interface DelinquencyRow {
  store: string
  city: string
  openCount: number
  openAmount: number
  overdueCount: number
  overdueAmount: number
  paidCount: number
  paidAmount: number
}

interface CategoryRow {
  category: string
  stores: number
}

interface OrderStatusRow {
  status: string
  count: number
  total: number
}

interface OrderPeriodRow {
  period: string
  count: number
  delivered: number
  cancelled: number
  total: number
}

interface Props {
  orders: Order[]
  stores: Store[]
  cities: City[]
  categories: Category[]
  dues: MerchantDues[]
}

function monthKeyOf(iso: string | undefined): string {
  return (iso || '').slice(0, 7)
}

function monthLabel(key: string): string {
  const [y, m] = key.split('-')
  if (!m) return key
  return `${MONTHS[Number(m) - 1] || m}/${y}`
}

export const AdminReportsExtended: React.FC<Props> = ({
  orders,
  stores,
  cities,
  categories,
  dues,
}) => {
  const storeById = useMemo(() => new Map(stores.map((s) => [s.id, s])), [stores])
  const cityById = useMemo(() => new Map(cities.map((c) => [c.id, c])), [cities])

  /** Estabelecimentos reais (sem demo) — base de todos os indicadores comerciais. */
  const realStores = useMemo(() => stores.filter((s) => !isStoreDemo(s)), [stores])
  const realStoreIds = useMemo(() => new Set(realStores.map((s) => s.id)), [realStores])

  const realDues = useMemo(
    () => dues.filter((d) => realStoreIds.has(d.store_id)),
    [dues, realStoreIds],
  )

  const realOrders = useMemo(
    () => orders.filter((o) => realStoreIds.has(o.store_id)),
    [orders, realStoreIds],
  )

  // ---------------------------------------------------------------------
  // 1. Evolução mensal das mensalidades (receita recebida vs a receber)
  // ---------------------------------------------------------------------
  const monthly = useMemo<MonthlyRow[]>(() => {
    const map = new Map<string, MonthlyRow>()
    for (const d of realDues) {
      const key = monthKeyOf(d.reference_month || d.due_date || d.created)
      if (!key || key === '?') continue
      let row = map.get(key)
      if (!row) {
        row = { key, label: monthLabel(key), charged: 0, received: 0, toReceive: 0, overdue: 0 }
        map.set(key, row)
      }
      const amount = d.amount || 0
      if (d.status === 'isenta') continue
      row.charged += amount
      if (d.status === 'paga') row.received += amount
      else if (OVERDUE_DUES.includes(d.status)) row.overdue += amount
      else row.toReceive += amount
    }
    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key))
  }, [realDues])

  // ---------------------------------------------------------------------
  // 2. Inadimplência por estabelecimento e por cidade
  // ---------------------------------------------------------------------
  const delinquencyByStore = useMemo<DelinquencyRow[]>(() => {
    const map = new Map<string, DelinquencyRow>()
    for (const d of realDues) {
      if (!OPEN_DUES.includes(d.status)) continue
      const store = storeById.get(d.store_id)
      const key = d.store_id
      let row = map.get(key)
      if (!row) {
        row = {
          store: store?.name || d.store_id,
          city: store ? (cityById.get(store.city_id)?.name ?? '—') : '—',
          openCount: 0,
          openAmount: 0,
          overdueCount: 0,
          overdueAmount: 0,
          paidCount: 0,
          paidAmount: 0,
        }
        map.set(key, row)
      }
      const amount = d.amount || 0
      if (OVERDUE_DUES.includes(d.status)) {
        row.overdueCount += 1
        row.overdueAmount += amount
      } else {
        row.openCount += 1
        row.openAmount += amount
      }
    }
    return Array.from(map.values())
      .filter((r) => r.overdueCount > 0 || r.openCount > 0)
      .sort((a, b) => b.overdueAmount - a.overdueAmount)
  }, [realDues, storeById, cityById])

  const delinquencyByCity = useMemo(() => {
    const map = new Map<string, { overdue: number; open: number }>()
    for (const r of delinquencyByStore) {
      const key = r.city
      const cur = map.get(key) || { overdue: 0, open: 0 }
      cur.overdue += r.overdueAmount
      cur.open += r.openAmount
      map.set(key, cur)
    }
    return Array.from(map.entries()).sort((a, b) => b[1].overdue - a[1].overdue)
  }, [delinquencyByStore])

  // ---------------------------------------------------------------------
  // 3. Evolução dos cadastros de estabelecimentos
  // ---------------------------------------------------------------------
  const registrations = useMemo<RegistrationRow[]>(() => {
    const map = new Map<string, RegistrationRow>()
    for (const s of realStores) {
      const key = monthKeyOf(s.created)
      if (!key) continue
      let row = map.get(key)
      if (!row) {
        row = { month: key, total: 0, approved: 0, pending: 0, rejected: 0, suspended: 0 }
        map.set(key, row)
      }
      row.total += 1
      if (s.status === 'approved') row.approved += 1
      else if (s.status === 'pending') row.pending += 1
      else if (s.status === 'rejected') row.rejected += 1
      else if (s.status === 'suspended') row.suspended += 1
    }
    return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month))
  }, [realStores])

  // ---------------------------------------------------------------------
  // 4. Distribuição por categoria (estabelecimentos reais)
  // ---------------------------------------------------------------------
  const categoryDistribution = useMemo<CategoryRow[]>(() => {
    const map = new Map<string, number>()
    for (const s of realStores) {
      const catId = (s as unknown as { category_id?: string }).category_id
      const catName = catId
        ? (categories.find((c) => c.id === catId)?.name ?? '—')
        : 'Sem categoria'
      map.set(catName, (map.get(catName) || 0) + 1)
    }
    return Array.from(map.entries())
      .map(([category, count]) => ({ category, stores: count }))
      .sort((a, b) => b.stores - a.stores)
  }, [realStores, categories])

  // ---------------------------------------------------------------------
  // 5. Pedidos por situação e por período
  // ---------------------------------------------------------------------
  const ordersByStatus = useMemo<OrderStatusRow[]>(() => {
    const map = new Map<OrderStatus, { count: number; total: number }>()
    for (const o of realOrders) {
      const cur = map.get(o.status) || { count: 0, total: 0 }
      cur.count += 1
      cur.total += o.total || 0
      map.set(o.status, cur)
    }
    return Array.from(map.entries())
      .map(([status, v]) => ({ status, count: v.count, total: v.total }))
      .sort((a, b) => b.count - a.count)
  }, [realOrders])

  const ordersByPeriod = useMemo<OrderPeriodRow[]>(() => {
    const map = new Map<string, OrderPeriodRow>()
    for (const o of realOrders) {
      const key = monthKeyOf(o.created)
      if (!key) continue
      let row = map.get(key)
      if (!row) {
        row = { period: monthLabel(key), count: 0, delivered: 0, cancelled: 0, total: 0 }
        map.set(key, row)
      }
      row.count += 1
      if (o.status === 'delivered') {
        row.delivered += 1
        row.total += o.total || 0
      }
      if (o.status === 'cancelled') row.cancelled += 1
    }
    return Array.from(map.values()).sort((a, b) => b.period.localeCompare(a.period))
  }, [realOrders])

  const maxMonthlyCharged = Math.max(1, ...monthly.map((m) => m.charged))

  const exportAll = () => {
    const blocks: Array<{ title: string; rows: Array<Array<string | number>> }> = []
    blocks.push({
      title: 'Evolução mensal das mensalidades',
      rows: monthly.map((r) => [
        r.label,
        r.charged.toFixed(2),
        r.received.toFixed(2),
        r.toReceive.toFixed(2),
        r.overdue.toFixed(2),
      ]),
    })
    blocks.push({
      title: 'Inadimplência por estabelecimento',
      rows: delinquencyByStore.map((r) => [
        r.store,
        r.city,
        r.openCount,
        r.openAmount.toFixed(2),
        r.overdueCount,
        r.overdueAmount.toFixed(2),
      ]),
    })
    blocks.push({
      title: 'Inadimplência por cidade',
      rows: delinquencyByCity.map(([city, v]) => [city, v.open.toFixed(2), v.overdue.toFixed(2)]),
    })
    blocks.push({
      title: 'Evolução dos cadastros',
      rows: registrations.map((r) => [
        r.month,
        r.total,
        r.approved,
        r.pending,
        r.rejected,
        r.suspended,
      ]),
    })
    blocks.push({
      title: 'Distribuição por categoria',
      rows: categoryDistribution.map((r) => [r.category, r.stores]),
    })
    blocks.push({
      title: 'Pedidos por situação',
      rows: ordersByStatus.map((r) => [r.status, r.count, r.total.toFixed(2)]),
    })
    blocks.push({
      title: 'Pedidos por período',
      rows: ordersByPeriod.map((r) => [
        r.period,
        r.count,
        r.delivered,
        r.cancelled,
        r.total.toFixed(2),
      ]),
    })

    // CSV multi-seção (uma linha vazia + título de seção entre blocos)
    const lines: string[][] = []
    for (const b of blocks) {
      if (!b.rows.length) continue
      lines.push([b.title])
      lines.push(...b.rows.map((r) => r.map(String)))
      lines.push([])
    }
    exportCsv('relatorios-analiticos-borali', ['Seção', ...Array(6).fill('')], lines)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#1754AE]" aria-hidden="true" />
            Relatórios analíticos
          </h3>
          <p className="text-xs text-slate-500">
            Evolução, inadimplência, cadastros, categorias e pedidos — sempre sem registros
            demonstrativos.
          </p>
        </div>
        <Button variant="outline" size="sm" className="text-xs h-9" onClick={exportAll}>
          <Download className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> CSV completo
        </Button>
      </div>

      {/* Evolução mensal das mensalidades */}
      <section className="space-y-2">
        <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <TrendingUp className="w-4 h-4 text-[#1754AE]" aria-hidden="true" />
          Evolução mensal das mensalidades
        </h4>
        {monthly.length === 0 ? (
          <p className="text-xs text-slate-400">Sem mensalidades reais registradas.</p>
        ) : (
          <div className="space-y-1.5">
            {monthly.map((r) => (
              <div key={r.key} className="rounded-lg border border-slate-200 bg-white p-2.5">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                  <span>{r.label}</span>
                  <span className="text-slate-500">{formatBRL(r.charged)} cobrado</span>
                </div>
                <div
                  className="mt-1 h-2 rounded-full bg-slate-100 overflow-hidden"
                  role="img"
                  aria-label={`${r.label}: ${formatBRL(r.received)} recebido de ${formatBRL(r.charged)} cobrado`}
                >
                  <div
                    className="h-full bg-emerald-500 rounded-full"
                    style={{ width: `${Math.min(100, (r.received / maxMonthlyCharged) * 100)}%` }}
                  />
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px]">
                  <span className="text-emerald-700 font-semibold">
                    Recebido {formatBRL(r.received)}
                  </span>
                  <span className="text-slate-600">A receber {formatBRL(r.toReceive)}</span>
                  <span className="text-amber-700">Vencido {formatBRL(r.overdue)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Inadimplência */}
      <section className="grid md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <h4 className="text-sm font-bold text-slate-900">Inadimplência por estabelecimento</h4>
          {delinquencyByStore.length === 0 ? (
            <p className="text-xs text-slate-400">Nenhuma pendência em aberto.</p>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 text-left">
                    <th className="p-2 font-semibold">Estabelecimento</th>
                    <th className="p-2 font-semibold text-right">Em aberto</th>
                    <th className="p-2 font-semibold text-right">Vencido</th>
                  </tr>
                </thead>
                <tbody>
                  {delinquencyByStore.slice(0, 10).map((r) => (
                    <tr key={r.store} className="border-t border-slate-100">
                      <td className="p-2">
                        <span className="font-medium text-slate-900">{r.store}</span>
                        <span className="block text-[10px] text-slate-400">{r.city}</span>
                      </td>
                      <td className="p-2 text-right text-slate-700">
                        {r.openCount} • {formatBRL(r.openAmount)}
                      </td>
                      <td className="p-2 text-right font-semibold text-amber-700">
                        {r.overdueCount} • {formatBRL(r.overdueAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="space-y-2">
          <h4 className="text-sm font-bold text-slate-900">Inadimplência por cidade</h4>
          {delinquencyByCity.length === 0 ? (
            <p className="text-xs text-slate-400">Nenhuma pendência em aberto.</p>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 text-left">
                    <th className="p-2 font-semibold">Cidade</th>
                    <th className="p-2 font-semibold text-right">Em aberto</th>
                    <th className="p-2 font-semibold text-right">Vencido</th>
                  </tr>
                </thead>
                <tbody>
                  {delinquencyByCity.map(([city, v]) => (
                    <tr key={city} className="border-t border-slate-100">
                      <td className="p-2 font-medium text-slate-900">{city}</td>
                      <td className="p-2 text-right text-slate-700">{formatBRL(v.open)}</td>
                      <td className="p-2 text-right font-semibold text-amber-700">
                        {formatBRL(v.overdue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Cadastros */}
      <section className="space-y-2">
        <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <Users className="w-4 h-4 text-[#1754AE]" aria-hidden="true" />
          Evolução dos cadastros de estabelecimentos
        </h4>
        {registrations.length === 0 ? (
          <p className="text-xs text-slate-400">Nenhum cadastro real ainda.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {registrations.map((r) => (
              <Card key={r.month} className="border-slate-200 bg-white">
                <CardContent className="p-3 space-y-0.5">
                  <p className="text-xs font-bold text-slate-900">{monthLabel(r.month)}</p>
                  <p className="text-lg font-bold text-[#1754AE] leading-none">{r.total}</p>
                  <p className="text-[10px] text-slate-500">
                    {r.approved} aprovado(s) • {r.pending} pendente(s) • {r.suspended} suspenso(s)
                    {r.rejected > 0 ? ` • ${r.rejected} recusado(s)` : ''}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Categorias */}
      <section className="space-y-2">
        <h4 className="text-sm font-bold text-slate-900">Distribuição por categoria</h4>
        {categoryDistribution.length === 0 ? (
          <p className="text-xs text-slate-400">Nenhum estabelecimento real categorizado.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {categoryDistribution.map((r) => (
              <Badge
                key={r.category}
                variant="outline"
                className="text-xs border-slate-200 text-slate-700"
              >
                {r.category}: <span className="font-bold ml-1">{r.stores}</span>
              </Badge>
            ))}
          </div>
        )}
      </section>

      {/* Pedidos por situação */}
      <section className="grid md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <PackageCheck className="w-4 h-4 text-[#1754AE]" aria-hidden="true" />
            Pedidos por situação
          </h4>
          {ordersByStatus.length === 0 ? (
            <p className="text-xs text-slate-400">Nenhum pedido real ainda.</p>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 text-left">
                    <th className="p-2 font-semibold">Situação</th>
                    <th className="p-2 font-semibold text-right">Pedidos</th>
                    <th className="p-2 font-semibold text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {ordersByStatus.map((r) => (
                    <tr key={r.status} className="border-t border-slate-100">
                      <td className="p-2">
                        <Badge
                          className={`${ORDER_STATUS_TONE[r.status] || 'bg-slate-100 text-slate-600'} border-0 text-[10px] font-semibold`}
                        >
                          {r.status}
                        </Badge>
                      </td>
                      <td className="p-2 text-right font-semibold text-slate-900">{r.count}</td>
                      <td className="p-2 text-right text-slate-500">{formatBRL(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="space-y-2">
          <h4 className="text-sm font-bold text-slate-900">Pedidos por período (mês)</h4>
          {ordersByPeriod.length === 0 ? (
            <p className="text-xs text-slate-400">Nenhum pedido real ainda.</p>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 text-left">
                    <th className="p-2 font-semibold">Mês</th>
                    <th className="p-2 font-semibold text-right">Total</th>
                    <th className="p-2 font-semibold text-right">Concluídos</th>
                    <th className="p-2 font-semibold text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {ordersByPeriod.map((r) => (
                    <tr key={r.period} className="border-t border-slate-100">
                      <td className="p-2 font-medium text-slate-900">{r.period}</td>
                      <td className="p-2 text-right text-slate-700">{r.count}</td>
                      <td className="p-2 text-right text-emerald-700">{r.delivered}</td>
                      <td className="p-2 text-right font-semibold text-slate-900">
                        {formatBRL(r.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
