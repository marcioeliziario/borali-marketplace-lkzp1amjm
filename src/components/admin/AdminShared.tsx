import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Store } from '@/types'

export const PAGE_SIZE = 10

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const map: Record<string, { label: string; cls: string }> = {
    active: { label: 'Ativo', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    pending: { label: 'Aguardando aprovação', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    suspended: { label: 'Suspenso', cls: 'bg-red-50 text-red-700 border-red-200' },
    rejected: { label: 'Recusado', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
  }
  const tone = map[status] ?? { label: status, cls: 'bg-slate-50 text-slate-600 border-slate-200' }
  return <Badge className={`${tone.cls} border text-[10px] font-bold`}>{tone.label}</Badge>
}

export const demoBadge = (store: Store) =>
  store.is_demo ? (
    <Badge variant="outline" className="text-[10px] border-slate-300 text-slate-500">
      Demonstrativo
    </Badge>
  ) : null

export function exportCsv(filename: string, header: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv =
    '\uFEFF' + [header.map(esc).join(';'), ...rows.map((r) => r.map(esc).join(';'))].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export const Pagination: React.FC<{
  page: number
  pages: number
  total: number
  onChange: (p: number) => void
}> = ({ page, pages, total, onChange }) => {
  if (pages <= 1) return <p className="text-[11px] text-slate-400">{total} registro(s)</p>
  return (
    <div className="flex items-center justify-between pt-1">
      <p className="text-[11px] text-slate-400">
        Página {page} de {pages} — {total} registro(s)
      </p>
      <div className="flex gap-1">
        <Button
          size="sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          aria-label="Página anterior"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
          aria-label="Próxima página"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  )
}
