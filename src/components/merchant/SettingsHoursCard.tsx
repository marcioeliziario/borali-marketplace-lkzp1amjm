import React from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import type { Store, StoreOpeningHours } from '@/types'
import { SettingsField } from './SettingsIdentityCard'
import { SettingsLockedNote } from './StoreSettingsCenter'

const DAY_ORDER = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'] as const
const DAY_LABEL: Record<(typeof DAY_ORDER)[number], string> = {
  seg: 'Segunda',
  ter: 'Terça',
  qua: 'Quarta',
  qui: 'Quinta',
  sex: 'Sexta',
  sab: 'Sábado',
  dom: 'Domingo',
}

/** Normaliza opening_hours (JSON ou string) em um objeto legível. */
export function parseOpeningHours(raw: Store['opening_hours']): StoreOpeningHours {
  if (!raw) return {}
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as StoreOpeningHours
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }
  return raw
}

/**
 * 2) FUNCIONAMENTO — fonte oficial: `stores` (opening_hours de exibição
 * + status aberto/fechado via is_active). Fechamento temporário é um
 * conceito do backend (campo dedicado ainda não existe) — mostrado como
 * pendência, não como campo editável.
 */
export const SettingsHoursCard: React.FC<{ store: Store | null }> = ({ store }) => {
  if (!store) return null
  const hours = parseOpeningHours(store.opening_hours)
  const hasAny = DAY_ORDER.some((d) => hours[d])

  return (
    <Card className="border-slate-200">
      <CardContent className="p-4 space-y-3" aria-label="Funcionamento">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-900">2. Funcionamento</h3>
          <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-500">
            Fonte: stores
          </Badge>
        </div>
        <SettingsLockedNote />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SettingsField label="Status da loja" value={store.is_active ? 'Aberta' : 'Fechada'} />
          <SettingsField
            label="Fechamento temporário"
            value={
              store.status === 'suspended'
                ? 'Suspenso (suspensão aplicada pela administração)'
                : 'Nenhum fechamento temporário registrado'
            }
          />
        </div>

        {hasAny ? (
          <div>
            <p className="text-[10px] text-slate-500 uppercase tracking-wide font-semibold mb-1.5">
              Horários por dia da semana
            </p>
            <ul className="divide-y divide-slate-100" aria-label="Horários por dia">
              {DAY_ORDER.map((d) => {
                const v = hours[d]
                return (
                  <li key={d} className="flex items-center justify-between py-1 text-[11px]">
                    <span className="text-slate-600">{DAY_LABEL[d]}</span>
                    <span className={v ? 'font-medium text-slate-900' : 'text-slate-400'}>
                      {v || 'Fechado'}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        ) : (
          <p className="text-[11px] text-slate-400">
            Nenhum horário cadastrado — a loja aparece sem grade de funcionamento na vitrine.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

export default SettingsHoursCard
