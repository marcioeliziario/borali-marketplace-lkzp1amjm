import React, { useEffect, useState } from 'react'
import {
  ExternalLink,
  Info,
  Landmark,
  Loader2,
  ShieldAlert,
  Store as StoreIcon,
} from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import type { Store } from '@/types'
import { getStoreSettings } from '@/services/orders'
import type { StoreSettings } from '@/types'
import {
  DUES_STATUS_META,
  type DuesStatus,
  type MerchantDues,
  daysUntilDue,
  duesWarning,
  getMyStoreDues,
} from '@/services/dues'
import { SettingsIdentityCard } from './SettingsIdentityCard'
import { SettingsHoursCard } from './SettingsHoursCard'
import { SettingsFulfillmentCard } from './SettingsFulfillmentCard'
import { SettingsPaymentsCard } from './SettingsPaymentsCard'

const fmtBRL = (v: number) => `R$ ${(v || 0).toFixed(2).replace('.', ',')}`
const fmtDate = (v?: string) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '-')

/** Nota exibida em cada card de configuração (nenhuma escrita nesta rodada). */
export const SettingsLockedNote: React.FC = () => (
  <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2 flex items-start gap-1.5">
    <Info className="w-3 h-3 mt-0.5 shrink-0" aria-hidden="true" />
    <span>
      Edição bloqueada nesta rodada — os campos abaixo são <strong>somente leitura</strong>.
      Disponível após homologação.
    </span>
  </p>
)

/**
 * Central de Configurações do Estabelecimento (painel do lojista).
 *
 * FONTE OFICIAL DE CADA DADO (sem duplicar campos):
 *  - stores            → identidade (nome/description, logo, banner, contatos,
 *                        endereço, opening_hours de exibição, status/is_active)
 *  - store_settings    → operação comercial (delivery_enabled/pickup_enabled,
 *                        delivery_fee, min_order_value, free_delivery_min,
 *                        estimated_time, accepts_pix/cash/card_on_delivery)
 *
 * MODO DE ESCRITA: APENAS LEITURA. Nenhuma mutação é enviada; botões de
 * edição ficam visíveis mas desabilitados, com nota "Disponível após
 * homologação". Nenhuma chamada de escrita toca o backend nesta rodada.
 */
export const StoreSettingsCenter: React.FC<{ store: Store | null }> = ({ store }) => {
  const { toast } = useToast()
  const [settings, setSettings] = useState<StoreSettings | null>(null)
  const [settingsLoaded, setSettingsLoaded] = useState(false)

  useEffect(() => {
    if (!store?.id) return
    let cancelled = false
    getStoreSettings(store.id)
      .then((s) => {
        if (!cancelled) setSettings(s)
      })
      .catch((err: any) => {
        if (!cancelled) {
          toast({
            variant: 'destructive',
            title: 'Erro ao carregar configurações comerciais',
            description: err?.message,
          })
        }
      })
      .finally(() => {
        if (!cancelled) setSettingsLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [store?.id, toast])

  if (!store) return null

  return (
    <section className="space-y-4" aria-label="Central de Configurações do Estabelecimento">
      <div>
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <StoreIcon className="w-4 h-4 text-[#1754AE]" /> Central de Configurações
        </h2>
        <p className="text-[11px] text-slate-500">
          Dados, funcionamento, entregas, pagamentos e mensalidade da sua loja — somente leitura
          nesta rodada.
        </p>
      </div>

      {/* 1) DADOS DO ESTABELECIMENTO — fonte: stores */}
      <SettingsIdentityCard store={store} />
      {/* 2) FUNCIONAMENTO — fonte: stores (opening_hours) + status */}
      <SettingsHoursCard store={store} />
      {/* 3) ENTREGAS E RETIRADAS — fonte: store_settings (com divergência vs stores) */}
      <SettingsFulfillmentCard store={store} settings={settings} settingsLoaded={settingsLoaded} />
      {/* 4) PAGAMENTOS — fonte: store_settings (com divergência vs stores) */}
      <SettingsPaymentsCard store={store} settings={settings} settingsLoaded={settingsLoaded} />
      {/* 5) MENSALIDADE BORALI — fonte: merchant_dues (regra da coleção = própria loja) */}
      <SettingsDuesCard store={store} />
    </section>
  )
}

/**
 * 5) MENSALIDADE BORALI — plano (referência do mês), valor, vencimento,
 * situação atual, histórico de pagamentos e bloqueios/carência, da loja
 * logada (coleção merchant_dues — mesma fonte do DuesMerchantPanel).
 * Reutiliza a lógica de leitura já existente (getMyStoreDues + metadados).
 */
export const SettingsDuesCard: React.FC<{ store: Store | null }> = ({ store }) => {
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
  const meta = latest ? DUES_STATUS_META[latest.status] || DUES_STATUS_META.a_pagar : null
  const isBlocked = latest?.status === 'bloqueada'
  const warn = latest ? duesWarning(latest) : ''
  const diff = latest ? daysUntilDue(latest.due_date) : 999
  const history = dues.filter((d) => d.status === 'paga')
  const carencia = dues.find((d) => d.status === 'carencia')
  const bloqueio = dues.find((d) => d.status === 'bloqueada' || d.status === 'vencida')

  return (
    <Card className="border-slate-200">
      <CardContent className="p-4 space-y-3" aria-label="Mensalidade Borali">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-900">5. Mensalidade Borali</h3>
          <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-500">
            Fonte: mensalidades da loja (merchant_dues)
          </Badge>
        </div>
        <SettingsLockedNote />

        {isBlocked && (
          <Alert className="border-red-200 bg-red-50" role="alert">
            <ShieldAlert className="h-4 w-4 text-red-600" />
            <AlertTitle className="text-xs font-semibold text-red-800">
              Loja bloqueada por inadimplência
            </AlertTitle>
            <AlertDescription className="text-[11px] text-red-700">
              Sua loja NÃO recebe novos pedidos enquanto a mensalidade estiver em atraso — a loja
              volta a receber assim que a administração registrar o pagamento.
            </AlertDescription>
          </Alert>
        )}
        {!isBlocked && warn && (
          <Alert className="border-amber-200 bg-amber-50" role="status">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            <AlertTitle className="text-xs font-semibold text-amber-800">{warn}</AlertTitle>
            <AlertDescription className="text-[11px] text-amber-700">
              Vencimento em {fmtDate(latest.due_date)} — após 3 dias de atraso a loja é bloqueada
              para novos pedidos.
            </AlertDescription>
          </Alert>
        )}

        {latest ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-lg border border-slate-200 p-2">
                <p className="text-[10px] text-slate-500 uppercase tracking-wide">Plano (mês)</p>
                <p className="text-xs font-semibold text-slate-900">{latest.reference_month}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2">
                <p className="text-[10px] text-slate-500 uppercase tracking-wide">Valor mensal</p>
                <p className="text-xs font-semibold text-slate-900">{fmtBRL(latest.amount)}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2">
                <p className="text-[10px] text-slate-500 uppercase tracking-wide">Vencimento</p>
                <p className="text-xs font-semibold text-slate-900">{fmtDate(latest.due_date)}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2">
                <p className="text-[10px] text-slate-500 uppercase tracking-wide">Situação</p>
                <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <span
                    className={`inline-block w-2 h-2 rounded-full ${meta?.dot ?? 'bg-slate-400'}`}
                    aria-hidden="true"
                  />
                  {meta?.label ?? '—'}
                </p>
              </div>
            </div>

            {latest.external_pix_url && (
              <a
                href={latest.external_pix_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#1754AE] hover:bg-[#12428C] rounded-lg px-3 py-1.5"
              >
                <Landmark className="w-3.5 h-3.5" /> Pagar com Pix
                <ExternalLink className="w-3 h-3" />
              </a>
            )}

            {carencia && (
              <p className="text-[11px] text-orange-700 bg-orange-50 border border-orange-200 rounded-lg p-2">
                <strong>Carência:</strong> {carencia.reference_month} em carência —{' '}
                {carencia.postpone_reason || carencia.notes || 'sem detalhe registrado.'}
              </p>
            )}
            {bloqueio && !isBlocked && (
              <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">
                <strong>Bloqueio/cobrança:</strong> {bloqueio.reference_month} —{' '}
                {bloqueio.status === 'vencida'
                  ? `vencida desde ${fmtDate(bloqueio.due_date)}; bloqueio automático após 3 dias.`
                  : 'loja bloqueada para novos pedidos.'}
              </p>
            )}

            {history.length > 0 ? (
              <div>
                <p className="text-[10px] text-slate-500 uppercase tracking-wide font-semibold mb-1.5">
                  Histórico de pagamentos
                </p>
                <ul className="space-y-1" aria-label="Histórico de pagamentos">
                  {history.map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center justify-between text-[11px] text-slate-600 border-b border-slate-100 pb-1"
                    >
                      <span>{d.reference_month}</span>
                      <span>
                        {fmtDate(d.paid_at)} · {fmtBRL(d.amount)}
                        {d.payment_method ? ` · ${d.payment_method}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">Nenhum pagamento registrado ainda.</p>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-slate-400">
            Nenhuma mensalidade registrada para esta loja — fale com a administração da plataforma.
          </p>
        )}

        {/* Contexto extra de carência (status carencia em qualquer registro) */}
        {latest &&
          typeof diff === 'number' &&
          latest.status === 'a_pagar' &&
          diff > 0 &&
          diff <= 5 && (
            <p className="text-[11px] text-amber-700">
              Faltam {diff} dia(s) para o vencimento — a loja é bloqueada após 3 dias de atraso.
            </p>
          )}
      </CardContent>
    </Card>
  )
}

export default StoreSettingsCenter
