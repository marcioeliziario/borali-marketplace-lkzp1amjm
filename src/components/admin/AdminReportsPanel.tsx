import { useMemo, useState } from 'react'
import { Download, FileBarChart2, Store as StoreIcon, Wallet, PackageCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Pagination, exportCsv } from '@/components/admin/AdminShared'
import { EmptyState } from '@/components/common/EmptyState'
import { formatBRL } from '@/lib/catalog'
import type { DuesStatus, MerchantDues } from '@/services/dues'
import type { City, Order, Store } from '@/types'

/**
 * Relatórios da Central Borali — números computados no cliente a partir das
 * coleções reais (pedidos, estabelecimentos e mensalidades), sempre EXCLUINDO
 * registros demonstrativos dos totais comerciais.
 */

const PAGE_SIZE = 12

type PeriodKey = 'today' | '7d' | '30d' | 'all'

const PERIOD_OPTIONS: Array<{ value: PeriodKey; label: string }> = [
  { value: 'today', label: 'Hoje' },
  { value: '7d', label: 'Últimos 7 dias' },
  { value: '30d', label: 'Últimos 30 dias' },
  { value: 'all', label: 'Todo o período' },
]

function periodStart(period: PeriodKey): Date | null {
  const now = new Date()
  if (period === 'today') {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    return d
  }
  if (period === '7d') return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  if (period === '30d') return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  return null
}

export function isStoreDemo(store: Store): boolean {
  return Boolean(store.is_demo) || /^\[DEMO\]/i.test(store.name || '')
}

export interface ReportsProps {
  orders: Order[]
  stores: Store[]
  cities: City[]
  dues: MerchantDues[]
}

interface ReportRow {
  label: string
  city: string
  metric: string
  value: string
}

export const AdminReportsPanel: React.FC<ReportsProps> = ({ orders, stores, cities, dues }) => {
  const [cityId, setCityId] = useState('all')
  const [period, setPeriod] = useState<PeriodKey>('all')
  const [page, setPage] = useState(1)

  const start = useMemo(() => periodStart(period), [period])

  const realStores = useMemo(() => stores.filter((s) => !isStoreDemo(s)), [stores])
  const storeById = useMemo(() => new Map(stores.map((s) => [s.id, s])), [stores])

  const realOrders = useMemo(
    () =>
      orders.filter((o) => {
        const store = o.expand?.store_id || storeById.get(o.store_id)
        if (store && isStoreDemo(store)) return false
        if (cityId !== 'all') {
          const st = o.expand?.store_id || storeById.get(o.store_id)
          if (!st || st.city_id !== cityId) return false
        }
        if (start && o.created) {
          const d = new Date(o.created)
          if (Number.isNaN(d.getTime()) || d < start) return false
        }
        return true
      }),
    [orders, storeById, cityId, start],
  )

  const cityStores = useMemo(
    () => realStores.filter((s) => cityId === 'all' || s.city_id === cityId),
    [realStores, cityId],
  )

  const realDues = useMemo(
    () =>
      dues.filter((d) => {
        const store = storeById.get(d.store_id)
        if (store && isStoreDemo(store as Store)) return false
        if (cityId !== 'all' && store?.city_id !== cityId) return false
        return true
      }),
    [dues, storeById, cityId],
  )

  // `delivered`/`cancelled` are the current backend values. Keep the legacy
  // spellings readable for old records returned by an already populated API.
  const completed = realOrders.filter((o) => ['delivered', 'completed'].includes(String(o.status)))
  const canceled = realOrders.filter((o) => ['cancelled', 'canceled'].includes(String(o.status)))
  const open = realOrders.filter(
    (o) => !['delivered', 'completed', 'cancelled', 'canceled'].includes(String(o.status)),
  )
  const gmv = completed.reduce((sum, o) => sum + (o.total || 0), 0)
  // Status reais de DuesStatus — em aberto: a_pagar | vencida | carencia | bloqueada
  const DUES_OPEN: DuesStatus[] = ['a_pagar', 'vencida', 'carencia', 'bloqueada']
  const pendingDues = realDues.filter((d) => DUES_OPEN.includes(d.status))
  const overdueDues = realDues.filter((d) => d.status === 'vencida')
  const paidDues = realDues.filter((d) => d.status === 'paga')

  const summaryCards = [
    {
      icon: <PackageCheck className="w-4 h-4 text-[#1754AE]" aria-hidden="true" />,
      label: 'Pedidos no período',
      value: String(realOrders.length),
      hint: `${open.length} em andamento • ${canceled.length} cancelado(s)`,
    },
    {
      icon: <StoreIcon className="w-4 h-4 text-[#1754AE]" aria-hidden="true" />,
      label: 'Estabelecimentos reais',
      value: String(cityStores.length),
      hint: 'Demonstrativos não entram nesta contagem',
    },
    {
      icon: <FileBarChart2 className="w-4 h-4 text-[#1754AE]" aria-hidden="true" />,
      label: 'Vendas concluídas',
      value: formatBRL(gmv),
      hint: `${completed.length} pedido(s) finalizado(s)`,
    },
    {
      icon: <Wallet className="w-4 h-4 text-[#1754AE]" aria-hidden="true" />,
      label: 'Mensalidades',
      value: `${paidDues.length} paga(s) • ${pendingDues.length} em aberto`,
      hint: overdueDues.length
        ? `${overdueDues.length} vencida(s) • ${formatBRL(
            pendingDues.reduce((s, d) => s + (d.amount || 0), 0),
          )} a receber`
        : `${formatBRL(pendingDues.reduce((s, d) => s + (d.amount || 0), 0))} a receber`,
    },
  ]

  const perCity = useMemo(() => {
    const map = new Map<string, { name: string; stores: number; orders: number; total: number }>()
    for (const c of cities) {
      map.set(c.id, { name: `${c.name} — ${c.state}`, stores: 0, orders: 0, total: 0 })
    }
    for (const s of cityStores) {
      const row = map.get(s.city_id)
      if (row) row.stores += 1
    }
    for (const o of realOrders) {
      const st = o.expand?.store_id || storeById.get(o.store_id)
      const row = st ? map.get(st.city_id) : undefined
      if (row && ['delivered', 'completed'].includes(String(o.status))) {
        row.orders += 1
        row.total += o.total || 0
      }
    }
    return Array.from(map.entries())
      .filter(([, v]) => v.stores > 0 || v.orders > 0)
      .sort((a, b) => b[1].orders - a[1].orders)
  }, [cities, cityStores, realOrders, storeById])

  const rows: ReportRow[] = useMemo(() => {
    const out: ReportRow[] = []
    for (const [id, v] of perCity) {
      out.push({
        label: v.name,
        city: cities.find((c) => c.id === id)?.name || '—',
        metric: 'Estabelecimentos reais',
        value: String(v.stores),
      })
      out.push({
        label: v.name,
        city: cities.find((c) => c.id === id)?.name || '—',
        metric: 'Pedidos concluídos',
        value: String(v.orders),
      })
      out.push({
        label: v.name,
        city: cities.find((c) => c.id === id)?.name || '—',
        metric: 'Vendas concluídas',
        value: formatBRL(v.total),
      })
    }
    return out
  }, [perCity, cities])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const safePage = Math.min(page, pages)
  const visible = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const exportReport = () => {
    exportCsv(
      'relatorios-borali',
      ['Cidade', 'Indicador', 'Valor'],
      rows.map((r) => [r.city, r.metric, r.value]),
    )
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-bold text-slate-900 text-lg">Relatórios</h3>
        <p className="text-xs text-slate-500">
          Indicadores consolidados de pedidos, estabelecimentos e mensalidades — registros
          demonstrativos ficam de fora dos totais comerciais.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {summaryCards.map((c) => (
          <Card key={c.label} className="border-slate-200 bg-white">
            <CardContent className="p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                {c.icon}
                {c.label}
              </div>
              <p className="text-sm font-bold text-slate-900 break-words">{c.value}</p>
              <p className="text-[10px] text-slate-400">{c.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
        <div className="space-y-1.5 sm:w-56">
          <Label htmlFor="reports-city">Cidade</Label>
          <Select
            value={cityId}
            onValueChange={(v) => {
              setCityId(v)
              setPage(1)
            }}
          >
            <SelectTrigger id="reports-city">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as cidades</SelectItem>
              {cities.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name} — {c.state}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5 sm:w-48">
          <Label htmlFor="reports-period">Período</Label>
          <Select
            value={period}
            onValueChange={(v) => {
              setPeriod(v as PeriodKey)
              setPage(1)
            }}
          >
            <SelectTrigger id="reports-period">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIOD_OPTIONS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" size="sm" className="text-xs h-9" onClick={exportReport}>
          <Download className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> Exportar CSV
        </Button>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<FileBarChart2 className="w-6 h-6" />}
          title="Nada a relatar neste recorte"
          description="Não há pedidos ou estabelecimentos reais no período e cidade selecionados."
        />
      ) : (
        <>
          <div className="hidden md:block rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 text-left">
                  <th className="p-3 font-semibold">Cidade</th>
                  <th className="p-3 font-semibold">Indicador</th>
                  <th className="p-3 font-semibold text-right">Valor</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r, i) => (
                  <tr key={`${r.city}-${r.metric}-${i}`} className="border-t border-slate-100">
                    <td className="p-3 font-medium text-slate-900">{r.label}</td>
                    <td className="p-3 text-slate-500">{r.metric}</td>
                    <td className="p-3 text-right font-semibold text-slate-900">{r.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden space-y-2">
            {visible.map((r, i) => (
              <Card key={`${r.city}-${r.metric}-${i}`} className="border-slate-200 bg-white">
                <CardContent className="p-4">
                  <p className="text-sm font-semibold text-slate-900">{r.label}</p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{r.metric}</span>
                    <span className="font-semibold text-slate-900">{r.value}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Pagination page={safePage} pages={pages} total={rows.length} onChange={setPage} />
        </>
      )}
    </div>
  )
}
