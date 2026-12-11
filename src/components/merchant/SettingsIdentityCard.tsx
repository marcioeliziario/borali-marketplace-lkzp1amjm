import React from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import type { Store, StoreOpeningHours } from '@/types'
import { SettingsLockedNote } from './StoreSettingsCenter'

const fmtStatus: Record<Store['status'], string> = {
  pending: 'Pendente de aprovação',
  approved: 'Aprovada',
  rejected: 'Rejeitada',
  suspended: 'Suspensa',
}

/** Exibe um campo de exibição de um texto (sem input). */
export const SettingsField: React.FC<{
  label: string
  value?: string | null
  fallback?: string
}> = ({ label, value, fallback = '—' }) => (
  <div>
    <p className="text-[10px] text-slate-500 uppercase tracking-wide font-semibold">{label}</p>
    <p className="text-xs text-slate-900 break-words">{value?.trim() ? value : fallback}</p>
  </div>
)

/**
 * 1) DADOS DO ESTABELECIMENTO — fonte oficial: coleção `stores`.
 * (nome comercial/descrição, logo, banner, telefone, WhatsApp, endereço)
 */
export const SettingsIdentityCard: React.FC<{ store: Store | null }> = ({ store }) => {
  if (!store) return null
  return (
    <Card className="border-slate-200">
      <CardContent className="p-4 space-y-3" aria-label="Dados do estabelecimento">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-900">1. Dados do estabelecimento</h3>
          <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-500">
            Fonte: stores
          </Badge>
        </div>
        <SettingsLockedNote />

        <div className="flex items-center gap-3">
          {store.logo_url ? (
            <img
              src={store.logo_url}
              alt={`Logotipo da loja ${store.name}`}
              className="w-12 h-12 rounded-full object-cover border border-slate-200"
              width={48}
              height={48}
            />
          ) : (
            <div
              className="w-12 h-12 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 text-lg"
              aria-hidden="true"
            >
              🏪<span className="sr-only">Sem logotipo cadastrado</span>
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">{store.name}</p>
            {store.trade_name && store.trade_name !== store.name && (
              <p className="text-[11px] text-slate-500">{store.trade_name}</p>
            )}
            <p className="text-[10px] text-slate-400">
              Status: {fmtStatus[store.status]} · {store.is_active ? 'Ativa' : 'Inativa'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SettingsField label="Descrição" value={store.description} />
          <SettingsField label="Telefone" value={store.phone} />
          <SettingsField label="WhatsApp" value={store.whatsapp} />
          <SettingsField
            label="Endereço"
            value={[
              store.address_street,
              store.address_number,
              store.address_neighborhood,
              store.address_reference,
            ]
              .filter(Boolean)
              .join(', ')}
          />
        </div>

        {store.banner_url && (
          <div>
            <p className="text-[10px] text-slate-500 uppercase tracking-wide font-semibold mb-1">
              Foto de capa
            </p>
            <img
              src={store.banner_url}
              alt={`Foto de capa da loja ${store.name}`}
              className="w-full rounded-lg object-cover border border-slate-200"
              width={800}
              height={200}
              style={{ aspectRatio: '4 / 1' }}
            />
            <p className="text-[10px] text-slate-400 mt-1">
              Capa atual exibida na vitrine pública da loja.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default SettingsIdentityCard
