import React, { useMemo, useState } from 'react'
import { BarChart3, CalendarDays, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Pagination, exportCsv } from '@/components/admin/AdminShared'
import { isStoreDemo } from '@/components/admin/AdminReportsPanel'
import { DUES_STATUS_META, type DuesStatus, type MerchantDues } from '@/services/dues'
import type { Store } from '@/types'

/**
 * Visão financeira das mensalidades (somente LEITURA — sem cobrança real e
 * sem integração externa): agrupamento por competência (mensal/anual) com
 * receita recebida × a receber × vencidos usando apenas os status reais da
 * coleção merchant_dues, calendário simples de vencimentos do mês e CSV.
 * O registro de pagamento continua no painel operacional (DuesAdminPanel).
 */

const OPEN_IN_TIME: DuesStatus[] = ['a_pagar', 'carencia']
const OVERDUE: DuesStatus[] = ['vencida', 'bloqueada']

const PAGE_SIZE = 12

const MONTH_NAMES = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
]

const fmtBRL = (v: number) => `R$ ${(v || 0).toFixed(2).replace('.', ',')}`

/** "2026-03" → "mar/2026"; "2026" → "2026" */
function labelFor(key: string) {
  const [y, m] = key.split('-')
  if (!m) return y
  return `${MONTH_NAMES[Number(m) - 1] || m}/${y}`
}

interface FinanceRow {
  key: string
  label: string
  received: number
  toReceive: number
  overdue: number
  charged: number
  paidCount: number
  openCount: number
  overdueCount: number
  exemptCount: number
}

export const DuesFinancialView: React.FC<{ dues: MerchantDues[]; stores: Store[] }> = ({
  dues,
  stores,
}) => {
  const [mode, setMode] = useState<'mensal' | 'anual'>('mensal')
  const [page, setPage] = useState(1)

  const storeById = useMemo(() => new Map(stores.map((s) => [s.id, s])), [stores])

  /** Exclui lojas demonstrativas dos totais comerciais (mesmo critério dos relatórios). */
  const realDues = useMemo(
    () =>
      dues.filter((d) => {
        const store = storeById.get(d.store_id)
        return !store || !isStoreDemo(store)
      }),
    [dues, storeById],
  )

  const rows: FinanceRow[] = useMemo(() => {
    const map = new Map<string, FinanceRow>()
    for (const d of realDues) {
      const key =
        mode === 'anual'
          ? (d.reference_month || '?').slice(0, 4)
          : (d.reference_month || '?').slice(0, 7)
      let row = map.get(key)
      if (!row) {
        row = {
          key,
          label: labelFor(key),
          received: 0,
          toReceive: 0,
          overdue: 0,
          charged: 0,
          paidCount: 0,
          openCount: 0,
          overdueCount: 0,
          exemptCount: 0,
        }
        map.set(key, row)
      }
      const amount = d.amount || 0
      if (d.status === 'isenta') {
        row.exemptCount += 1
        continue
      }
      row.charged += amount
      if (d.status === 'paga') {
        row.received += amount
        row.paidCount += 1
      } else if (OVERDUE.includes(d.status)) {
        row.overdue += amount
        row.overdueCount += 1
      } else if (OPEN_IN_TIME.includes(d.status)) {
        row.toReceive += amount
        row.openCount += 1
      }
    }
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key))
  }, [realDues, mode])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const safePage = Math.min(page, pages)
  const visible = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const exportFinanceCsv = () => {
    exportCsv(
      mode === 'anual' ? 'financeiro-anual-borali' : 'financeiro-mensal-borali',
      [
        'Competência',
        'Recebido',
        'A receber (em dia)',
        'Vencido',
        'Total cobrado',
        'Pagas',
        'Em aberto',
        'Vencidas',
        'Isentas',
      ],
      rows.map((r) => [
        r.label,
        r.received.toFixed(2).replace('.', ','),
        r.toReceive.toFixed(2).replace('.', ','),
        r.overdue.toFixed(2).replace('.', ','),
        r.charged.toFixed(2).replace('.', ','),
        r.paidCount,
        r.openCount,
        r.overdueCount,
        r.exemptCount,
      ]),
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h3 className="font-bold text-slate-900 text-lg">Visão financeira</h3>
          <p className="text-xs text-slate-500">
            Receita recebida × a receber × vencida por competência, com base nos status reais das
            mensalidades. Somente leitura — pagamento é registrado no painel operacional abaixo.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="finance-mode">Agrupamento</Label>
            <div className="flex gap-1">
              <Button
                size="sm"
                variant={mode === 'mensal' ? 'default' : 'outline'}
                className="text-xs h-9"
                onClick={() => {
                  setMode('mensal')
                  setPage(1)
                }}
              >
                Mensal
              </Button>
              <Button
                size="sm"
                variant={mode === 'anual' ? 'default' : 'outline'}
                className="text-xs h-9"
                onClick={() => {
                  setMode('anual')
                  setPage(1)
                }}
              >
                Anual
              </Button>
            </div>
          </div>
          <Button variant="outline" size="sm" className="text-xs h-9" onClick={exportFinanceCsv}>
            <Download className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> CSV
          </Button>
        </div>
      </div>

      {rows.length === 0 ? (
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-6 text-center text-sm text-slate-400">
            Nenhuma mensalidade real registrada ainda.
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Tabela desktop */}
          <div className="hidden md:block rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 text-left">
                  <th className="p-3 font-semibold">Competência</th>
                  <th className="p-3 font-semibold text-right">Recebido</th>
                  <th className="p-3 font-semibold text-right">A receber (em dia)</th>
                  <th className="p-3 font-semibold text-right">Vencido</th>
                  <th className="p-3 font-semibold text-right">Cobrado</th>
                  <th className="p-3 font-semibold text-right">Mensalidades</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.key} className="border-t border-slate-100">
                    <td className="p-3 font-medium text-slate-900">{r.label}</td>
                    <td className="p-3 text-right font-semibold text-emerald-700">
                      {fmtBRL(r.received)}
                    </td>
                    <td className="p-3 text-right text-slate-700">{fmtBRL(r.toReceive)}</td>
                    <td className="p-3 text-right font-semibold text-amber-700">
                      {fmtBRL(r.overdue)}
                    </td>
                    <td className="p-3 text-right text-slate-500">{fmtBRL(r.charged)}</td>
                    <td className="p-3 text-right text-slate-500">
                      {r.paidCount} paga(s) • {r.openCount} em aberto • {r.overdueCount} vencida(s)
                      {r.exemptCount > 0 ? ` • ${r.exemptCount} isenta(s)` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cards mobile */}
          <div className="md:hidden space-y-2">
            {visible.map((r) => (
              <Card key={r.key} className="border-slate-200 bg-white">
                <CardContent className="p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-900">{r.label}</p>
                    <Badge variant="outline" className="text-[10px]">
                      <BarChart3 className="w-3 h-3 mr-1" aria-hidden="true" />
                      {fmtBRL(r.charged)} cobrado
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Recebido</span>
                    <span className="font-semibold text-emerald-700">{fmtBRL(r.received)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>A receber (em dia)</span>
                    <span className="font-semibold text-slate-900">{fmtBRL(r.toReceive)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Vencido</span>
                    <span className="font-semibold text-amber-700">{fmtBRL(r.overdue)}</span>
                  </div>
                  <p className="text-[10px] text-slate-400">
                    {r.paidCount} paga(s) • {r.openCount} em aberto • {r.overdueCount} vencida(s)
                    {r.exemptCount > 0 ? ` • ${r.exemptCount} isenta(s)` : ''}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Pagination page={safePage} pages={pages} total={rows.length} onChange={setPage} />
        </>
      )}

      <MonthDueCalendar dues={realDues} />
    </div>
  )
}

/** Calendário simples do mês corrente com os vencimentos reais (somente leitura). */
const MonthDueCalendar: React.FC<{ dues: MerchantDues[] }> = ({ dues }) => {
  const today = new Date()
  const year = today.getFullYear()
  const month = today.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const firstWeekday = new Date(year, month, 1).getDay()
  const todayIso = `${year}-${String(month + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

  const byDay = useMemo(() => {
    const map = new Map<string, MerchantDues[]>()
    for (const d of dues) {
      const day = (d.due_date || '').slice(0, 10)
      if (!day.startsWith(`${year}-${String(month + 1).padStart(2, '0')}-`)) continue
      const list = map.get(day) || []
      list.push(d)
      map.set(day, list)
    }
    return map
  }, [dues, year, month])

  const monthDues = Array.from(byDay.values()).flat()
  const totalMonth = monthDues.reduce((s, d) => s + (d.amount || 0), 0)

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <CalendarDays className="w-4 h-4 text-[#1754AE]" aria-hidden="true" />
          Vencimentos de {MONTH_NAMES[month]}/{year}
        </h4>
        <span className="text-[11px] text-slate-500">
          {monthDues.length} vencimento(s) • {fmtBRL(totalMonth)}
        </span>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-3">
        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-400 uppercase">
          {['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1 mt-1">
          {Array.from({ length: firstWeekday }).map((_, i) => (
            <span key={`empty-${i}`} />
          ))}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1
            const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
            const dayDues = byDay.get(iso) || []
            const isToday = iso === todayIso
            return (
              <div
                key={iso}
                className={`min-h-[3.25rem] rounded-md border p-1 text-left ${
                  isToday ? 'border-[#1754AE] bg-blue-50/50' : 'border-slate-100'
                }`}
              >
                <span
                  className={`text-[10px] font-semibold ${isToday ? 'text-[#1754AE]' : 'text-slate-400'}`}
                >
                  {day}
                </span>
                {dayDues.length > 0 && (
                  <div className="mt-0.5 space-y-0.5">
                    <span className="block text-[9px] font-bold text-amber-700 leading-tight">
                      {dayDues.length} venc.
                    </span>
                    <span className="block text-[9px] text-slate-500 leading-tight">
                      {fmtBRL(dayDues.reduce((s, d) => s + (d.amount || 0), 0))}
                    </span>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {monthDues.length > 0 && (
          <ul className="mt-3 space-y-1 border-t border-slate-100 pt-2">
            {monthDues
              .slice()
              .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
              .map((d) => {
                const meta = DUES_STATUS_META[d.status as DuesStatus] || DUES_STATUS_META.a_pagar
                return (
                  <li key={d.id} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-700">
                      <span className="font-mono">
                        {(d.due_date || '').slice(8, 10)}/{MONTH_NAMES[month]}
                      </span>{' '}
                      — {d.expand?.store_id?.name || d.store_id}
                    </span>
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{fmtBRL(d.amount)}</span>
                      <Badge className={`${meta.badge} border-0 text-[9px] font-bold`}>
                        {meta.label}
                      </Badge>
                    </span>
                  </li>
                )
              })}
          </ul>
        )}
      </div>
    </div>
  )
}
