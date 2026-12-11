import React, { useEffect, useMemo, useState } from 'react'
import { ClipboardList, Inbox, Loader2 } from 'lucide-react'
import {
  APPLICATION_STATUS_META,
  listStoreApplications,
  subscribeStoreApplications,
  updateApplicationStatus,
  type StoreApplication,
  type StoreApplicationStatus,
} from '@/lib/storeApplicationsMock'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

const NEXT_ACTIONS: Record<
  StoreApplicationStatus,
  { to: StoreApplicationStatus; label: string }[]
> = {
  recebida: [
    { to: 'em_analise', label: 'Marcar em análise' },
    { to: 'aprovada', label: 'Aprovar' },
  ],
  em_analise: [
    { to: 'aprovada', label: 'Aprovar' },
    { to: 'rejeitada', label: 'Rejeitar' },
  ],
  aprovada: [{ to: 'aguardando_configuracao', label: 'Aguardando configuração' }],
  rejeitada: [{ to: 'em_analise', label: 'Reabrir em análise' }],
  aguardando_configuracao: [],
}

/** Aba admin "Solicitações de cadastro" — pipeline 100% em mock local (sem escrita no banco). */
export const StoreApplicationsAdminPanel: React.FC = () => {
  const { toast } = useToast()
  const [apps, setApps] = useState<StoreApplication[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rejectTarget, setRejectTarget] = useState<StoreApplication | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')

  useEffect(() => {
    setApps(listStoreApplications())
    return subscribeStoreApplications(() => setApps(listStoreApplications()))
  }, [])

  const pending = useMemo(
    () => apps.filter((a) => a.status === 'recebida' || a.status === 'em_analise'),
    [apps],
  )

  const transition = async (
    app: StoreApplication,
    to: StoreApplicationStatus,
    opts?: { rejection_reason?: string },
  ) => {
    setBusyId(app.id)
    try {
      const updated = await updateApplicationStatus(app.id, to, opts)
      toast({
        title: `Solicitação ${APPLICATION_STATUS_META[updated.status].label.toLowerCase()}`,
        description: `${app.trade_name} — protocolo de demonstração ${app.protocol}. Alteração apenas na memória local (sem escrita no banco).`,
      })
      setRejectTarget(null)
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Não foi possível atualizar',
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      setBusyId(null)
    }
  }

  const confirmReject = () => {
    if (!rejectTarget) return
    if (!rejectionReason.trim()) {
      toast({
        variant: 'destructive',
        title: 'Justificativa obrigatória',
        description: 'Descreva o motivo da rejeição antes de confirmar.',
      })
      return
    }
    void transition(rejectTarget, 'rejeitada', { rejection_reason: rejectionReason.trim() })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-slate-900 text-lg">Solicitações de Cadastro</h3>
          <p className="text-xs text-slate-500">
            Pipeline de novos estabelecimentos (recebida → em análise → aprovada/rejeitada →
            aguardando configuração). <strong className="text-amber-700">Modo demonstração</strong>:
            dados apenas na memória desta sessão, sem escrita no banco.
          </p>
        </div>
        <Badge
          variant="outline"
          className="text-[10px] bg-amber-50 text-amber-700 border-amber-300"
        >
          DEMO • {pending.length} pendente(s)
        </Badge>
      </div>

      {apps.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-2">
            <Inbox className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-700">Nenhuma solicitação nesta sessão.</p>
            <p className="text-xs text-slate-500">
              Envios feitos em /venda-no-borali/solicitar aparecem aqui (em memória).
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {apps.map((app) => {
            const meta = APPLICATION_STATUS_META[app.status]
            const busy = busyId === app.id
            return (
              <Card key={app.id} className="border-slate-200 bg-white">
                <CardContent className="p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-slate-900 text-sm">{app.trade_name}</h4>
                        <Badge
                          variant="outline"
                          className={cn('text-[10px] font-semibold', meta.tone)}
                        >
                          {meta.label}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Protocolo (demonstração) <span className="font-mono">{app.protocol}</span> •{' '}
                        {app.doc_type.toUpperCase()} {app.doc_number} • {app.responsible_name} •{' '}
                        {app.phone}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {app.city_name || 'Cidade não informada'} •{' '}
                        {app.category_name || 'Categoria não informada'} • entrega:{' '}
                        {app.delivery_enabled ? 'sim' : 'não'} / retirada:{' '}
                        {app.pickup_enabled ? 'sim' : 'não'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {NEXT_ACTIONS[app.status].map((action) => (
                        <Button
                          key={action.to}
                          size="sm"
                          variant={action.to === 'rejeitada' ? 'outline' : 'default'}
                          disabled={busy}
                          onClick={() => {
                            if (action.to === 'rejeitada') {
                              setRejectionReason('')
                              setRejectTarget(app)
                            } else {
                              void transition(app, action.to)
                            }
                          }}
                          className={
                            action.to === 'rejeitada'
                              ? 'text-xs text-red-700 border-red-300 hover:bg-red-50'
                              : 'bg-[#1754AE] hover:bg-[#12428C] text-white text-xs'
                          }
                        >
                          {busy && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
                          {action.label}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {app.rejection_reason && (
                    <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-[11px] text-red-700">
                      <strong>Justificativa da rejeição:</strong> {app.rejection_reason}
                    </div>
                  )}
                  {app.admin_note && (
                    <div className="rounded-md bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
                      <strong>Nota da administração:</strong> {app.admin_note}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 flex items-start gap-1.5">
        <ClipboardList className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
        <span>
          Pendência de homologação: gravar as solicitações na coleção{' '}
          <code>store_applications</code> com as regras de pipeline — por enquanto, tudo vive apenas
          na memória da sessão.
        </span>
      </div>

      {/* Diálogo de rejeição com justificativa obrigatória */}
      <Dialog
        open={!!rejectTarget}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rejeitar solicitação</DialogTitle>
            <DialogDescription>
              {rejectTarget?.trade_name} — protocolo {rejectTarget?.protocol}. A justificativa é
              obrigatória e fica registrada no pipeline (mock local).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="rejection-reason">Justificativa *</Label>
            <Textarea
              id="rejection-reason"
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Ex.: dados do CNPJ não conferem com a Receita."
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRejectTarget(null)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={confirmReject}
            >
              Confirmar rejeição
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
