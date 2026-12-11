import React from 'react'
import { AlertTriangle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import type { Store, StoreSettings } from '@/types'
import { SettingsField } from './SettingsIdentityCard'
import { SettingsLockedNote } from './StoreSettingsCenter'

/** Aviso de divergência entre a fonte oficial (store_settings) e o espelho em stores. */
const DivergenceNote: React.FC = () => (
  <p className="text-[10px] text-orange-700 bg-orange-50 border border-orange-200 rounded-lg p-2 flex items-start gap-1.5">
    <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" aria-hidden="true" />
    <span>
      <strong>Atenção:</strong> o método oficial (store_settings) difere do espelhado em stores — a
      administração será acionada para alinhar. O valor oficial é o exibido.
    </span>
  </p>
)

/**
 * 4) PAGAMENTOS — fonte oficial: `store_settings`
 * (accepts_pix, accepts_cash, accepts_card_on_delivery + payment_info).
 * Divergência com o espelho público em stores (accepts_*) é sinalizada.
 */
export const SettingsPaymentsCard: React.FC<{
  store: Store | null
  settings: StoreSettings | null
  settingsLoaded: boolean
}> = ({ store, settings, settingsLoaded }) => {
  if (!store) return null

  const pix = settings ? settings.accepts_pix : store.accepts_pix
  const cash = settings ? settings.accepts_cash : store.accepts_cash
  // stores só tem o espelho accepts_card_on_delivery (accepts_card_online existe apenas em store_settings)
  const card = settings ? settings.accepts_card_on_delivery : store.accepts_card_on_delivery
  const pixDiverges = settings !== null && settings.accepts_pix !== store.accepts_pix
  const cashDiverges = settings !== null && settings.accepts_cash !== store.accepts_cash
  const cardDiverges =
    settings !== null && settings.accepts_card_on_delivery !== store.accepts_card_on_delivery
  const anyDivergence = pixDiverges || cashDiverges || cardDiverges

  return (
    <Card className="border-slate-200">
      <CardContent className="p-4 space-y-3" aria-label="Pagamentos">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-900">4. Pagamentos</h3>
          <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-500">
            Fonte: store_settings
          </Badge>
        </div>
        <SettingsLockedNote />

        {settingsLoaded && !settings && (
          <p className="text-[11px] text-slate-400">
            Nenhuma configuração comercial registrada ainda — os valores abaixo vêm do espelho em
            stores.
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <SettingsField
            label="Pix direto ao estabelecimento"
            value={pix ? 'Aceito' : 'Não aceito'}
          />
          <SettingsField label="Dinheiro" value={cash ? 'Aceito' : 'Não aceito'} />
          <SettingsField label="Cartão na entrega" value={card ? 'Aceito' : 'Não aceito'} />
        </div>

        {anyDivergence && <DivergenceNote />}

        <SettingsField
          label="Informações necessárias para pagamento"
          value="Não disponível no backend ainda (sem campo dedicado em store_settings)"
        />
      </CardContent>
    </Card>
  )
}

export default SettingsPaymentsCard
