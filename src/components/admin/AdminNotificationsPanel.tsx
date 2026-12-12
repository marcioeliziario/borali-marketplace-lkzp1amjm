import { useNavigate } from 'react-router-dom'
import { ArrowRight, RefreshCw, Bell } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/common/EmptyState'
import { cn } from '@/lib/utils'
import type { AdminNotificationGroup } from './useAdminNotifications'

/**
 * Painel de pendências administrativas (sino da Central Borali).
 * Mostra contadores reais agrupados e navega direto ao módulo correspondente.
 */

interface AdminNotificationsPanelProps {
  open: boolean
  onOpenChange: (v: boolean) => void
  groups: AdminNotificationGroup[]
  loading: boolean
  onRefresh: () => void
}

export const AdminNotificationsPanel: React.FC<AdminNotificationsPanelProps> = ({
  open,
  onOpenChange,
  groups,
  loading,
  onRefresh,
}) => {
  const navigate = useNavigate()

  const go = (section: string) => {
    onOpenChange(false)
    navigate(section === 'overview' ? '/admin' : `/admin/${section}`)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 sm:max-w-lg" aria-describedby={undefined}>
        <DialogHeader className="border-b border-slate-100 px-4 py-3">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Bell className="w-4 h-4" aria-hidden="true" />
            Pendências administrativas
          </DialogTitle>
          <DialogDescription>
            Contadores calculados sobre os registros reais do painel.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-between px-4 pt-2">
          <p className="text-xs text-slate-500">Resumo atual</p>
          <Button variant="ghost" size="sm" onClick={onRefresh} aria-label="Atualizar pendências">
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Atualizar
          </Button>
        </div>
        <div className="max-h-[55vh] space-y-1.5 overflow-y-auto px-4 pb-4">
          {loading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}

          {!loading && !groups.length && (
            <EmptyState
              icon={<Bell className="w-6 h-6" aria-hidden="true" />}
              title="Nenhuma pendência"
              description="Tudo em dia: sem solicitações na fila, mensalidades em atraso, lojas suspensas ou pedidos parados."
            />
          )}

          {!loading &&
            groups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => go(g.section)}
                className={cn(
                  'flex w-full items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 text-left',
                  'transition-colors hover:border-[#1754AE]/40 hover:bg-blue-50/40',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1754AE]',
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">
                      {g.count}
                    </span>
                    <span className="truncate text-sm font-semibold text-slate-900">{g.label}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">{g.description}</p>
                  {g.items.length > 0 && (
                    <ul className="mt-1.5 space-y-0.5">
                      {g.items.map((it) => (
                        <li key={it.id} className="truncate text-xs text-slate-600">
                          • {it.title}
                          {it.detail && <span className="text-slate-400"> — {it.detail}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <ArrowRight className="mt-1 w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />
              </button>
            ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
