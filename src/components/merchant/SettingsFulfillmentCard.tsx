import React from 'react'
import { AlertTriangle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import type { Store, StoreSettings } from '@/types'
import { SettingsField } from './SettingsIdentityCard'
import { SettingsLockedNote } from './StoreSettingsCenter'

const fmtBRL = (v?: number | null) =>
  typeof v === 'number' ? `R$ ${v.toFixed(2).replace('.', ',')}` : '—'

/** Aviso de divergência entre a fonte oficial (store_settings) e o espelho em stores. */
export const DivergenceNote: React.FC = () => (
  <p className="text-[10px] text-orange-700 bg-orange-50 border border-orange-200 rounded-lg p-2 flex items-start gap-1.5">
    <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" aria-hidden="true" />
    <span>
      <strong>Atenção:</strong> o valor oficial (store_settings) difere do valor espelhado em stores
      — a administração será acionada para alinhar. O valor oficial é o exibido.
    </span>
  </p>
)

/**
 * 3) ENTREGAS E RETIRADAS — fonte oficial: `store_settings`.
 * Mostra delivery_enabled, pickup_enabled, delivery_fee, min_order_value,
 * free_delivery_min, estimated_time e instruções de retirada (fallback:
 * espelho em stores quando store_settings não tem o campo).
 */
export const SettingsFulfillmentCard: React.FC<{
  store: Store | null
  settings: StoreSettings | null
  settingsLoaded: boolean
}> = ({ store, settings, settingsLoaded }) => {
  if (!store) return null

  const feeStore = typeof store.delivery_fee === 'number' ? store.delivery_fee : null
  const minStore = typeof store.min_order_value === 'number' ? store.min_order_value : null
  const feeOfficial = settings ? settings.delivery_fee : null
  const minOfficial = settings ? settings.min_order_value : null
  const feeDiverges =
    feeOfficial !== null && feeStore !== null && Math.abs(feeOfficial - feeStore) > 0.004
  const minDiverges =
    minOfficial !== null && minStore !== null && Math.abs(minOfficial - minStore) > 0.004

  return (
    <Card className="border-slate-200">
      <CardContent className="p-4 space-y-3" aria-label="Entregas e retiradas">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-900">3. Entregas e retiradas</h3>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SettingsField
            label="Entrega habilitada"
            value={settings ? (settings.delivery_enabled ? 'Sim' : 'Não') : '—'}
          />
          <SettingsField
            label="Retirada habilitada"
            value={settings ? (settings.pickup_enabled ? 'Sim' : 'Não') : '—'}
          />
          <div>
            <SettingsField
              label="Taxa de entrega (oficial)"
              value={fmtBRL(feeOfficial ?? feeStore)}
            />
            {feeDiverges && <DivergenceNote />}
          </div>
          <div>
            <SettingsField
              label="Pedido mínimo (oficial)"
              value={fmtBRL(minOfficial ?? minStore)}
            />
            {minDiverges && <DivergenceNote />}
          </div>
          <SettingsField
            label="Frete grátis a partir de"
            value={fmtBRL(settings?.free_delivery_min ?? null)}
          />
          <SettingsField
            label="Previsão de entrega"
            value="Não disponível no backend ainda (sem campo dedicado em store_settings)"
          />
          <SettingsField
            label="Instruções de retirada"
            value="Não disponível no backend ainda (sem campo dedicado em store_settings)"
          />
        </div>
      </CardContent>
    </Card>
  )
}

export default SettingsFulfillmentCard
