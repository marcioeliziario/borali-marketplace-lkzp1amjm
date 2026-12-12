import AsaasSandbox from '@/components/AsaasSandbox'
import React, { useEffect, useState } from 'react'
import { ExternalLink, Landmark, ShieldAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import type { Store } from '@/types'
import {
  DUES_STATUS_META,
  MerchantDues,
  daysUntilDue,
  duesWarning,
  getMyStoreDues,
} from '@/services/dues'

const fmtBRL = (v: number) => `R$ ${(v || 0).toFixed(2).replace('.', ',')}`
const fmtDate = (v?: string) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '-')

/**
 * Seção "Mensalidade" do PAINEL DO LOJISTA — somente LEITURA: o lojista vê a
 * própria situação, o link Pix externo (se cadastrado) e o aviso de bloqueio.
 * NÃO permite alterar valor nem status (o backend também nega: updateRule
 * exige admin; listRule/viewRule limitam à própria loja).
 */
export const DuesMerchantPanel: React.FC<{ store: Store | null }> = ({ store }) => {
  const { toast } = useToast()
  const [dues, setDues] = useState<MerchantDues[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!store?.id) return
    let cancelled = false
    getMyStoreDues(store.id)
      .then((list) => {
        if (!cancelled) setDues(list)
      })
      .catch((err: any) => {
        if (!cancelled) {
          toast({
            variant: 'destructive',
            title: 'Erro ao carregar mensalidade',
            description: err?.message,
          })
        }
      })
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [store?.id, toast])

  if (!store?.id || !loaded) return null

  const latest = dues[0]
  if (!latest) return import.meta.env.VITE_ASAAS_SANDBOX === 'true' ? <AsaasSandbox key={store.id} /> : null

  const meta = DUES_STATUS_META[latest.status] || DUES_STATUS_META.a_pagar
  const isBlocked = latest.status === 'bloqueada'
  const warn = duesWarning(latest)
  const diff = daysUntilDue(latest.due_date)

  return (
    <div className="space-y-2 mb-6" aria-label="Mensalidade da loja">
      {import.meta.env.VITE_ASAAS_SANDBOX === 'true' && <AsaasSandbox key={store.id} />}
      {isBlocked && (
        <Alert className="border-red-200 bg-red-50" role="alert">
          <ShieldAlert className="h-4 w-4 text-red-600" />
          <AlertTitle className="text-xs font-semibold text-red-800">
            Loja bloqueada por inadimplência
          </AlertTitle>
          <AlertDescription className="text-[11px] text-red-700">
            Sua loja NÃO recebe novos pedidos enquanto a mensalidade estiver em atraso. Pedidos já
            finalizados continuam normais. Regularize o pagamento — o admin reativa imediatamente
            após registrar.
          </AlertDescription>
        </Alert>
      )}
      {!isBlocked && warn && (
        <Alert className="border-amber-200 bg-amber-50" role="status">
          <ShieldAlert className="h-4 w-4 text-amber-600" />
          <AlertTitle className="text-xs font-semibold text-amber-800">{warn}</AlertTitle>
          <AlertDescription className="text-[11px] text-amber-700">
            Vencimento em {fmtDate(latest.due_date)} — após 3 dias de atraso a loja é bloqueada para
            novos pedidos.
          </AlertDescription>
        </Alert>
      )}

      <Card className="border-slate-200">
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-[10px] text-slate-500 uppercase tracking-wide font-semibold">
              Mensalidade — {latest.reference_month}{' '}
              <Badge className={`${meta.badge} border-0 text-[10px] font-bold ml-1`}>
                {meta.label}
              </Badge>
            </p>
            <p className="text-lg font-bold text-slate-900">{fmtBRL(latest.amount)}</p>
            <p className="text-[11px] text-slate-500">
              Vencimento: {fmtDate(latest.due_date)}
              {latest.paid_at && (
                <span className="text-emerald-700"> • Pago em {fmtDate(latest.paid_at)}</span>
              )}
              {latest.status === 'a_pagar' && diff <= 5 && diff > 0 && (
                <span className="text-amber-700"> • faltam {diff} dia(s)</span>
              )}
            </p>
          </div>
          {latest.external_pix_url ? (
            <a
              href={latest.external_pix_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#1754AE] hover:bg-[#12428C] rounded-lg px-4 py-2"
            >
              <Landmark className="w-3.5 h-3.5" /> Pagar com Pix
              <ExternalLink className="w-3 h-3" />
            </a>
          ) : (
            <p className="text-[10px] text-slate-400 max-w-48">
              Sem link de pagamento cadastrado — combine com a administração da plataforma.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default DuesMerchantPanel
