import React from 'react'
import { Activity, Database, HeartPulse } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/common/EmptyState'

/**
 * Módulo 14 — Saúde Operacional.
 * Apenas dados REAIS: ping direto na API PocketBase usada pela aplicação
 * (coleção cities com limite 1) e status da última execução do cron de
 * mensalidades lido do audit_log. Nada inventado.
 */

interface AdminHealthPanelProps {
  /** Resultado do ping do backend: true = ok, false = falhou, null = testando */
  backendOnline: boolean | null
  /** Latência do ping em ms (quando ok) */
  backendLatencyMs: number | null
  onRecheck: () => void
  /** Último registro de auditoria do ciclo de mensalidades (pode ser null) */
  lastDuesCronLog: {
    created?: string
    action: string
    details?: any
    user_email?: string
  } | null
}

function parseCronDetails(raw?: any): { aviso?: number; carencia?: number; bloqueados?: number } {
  if (!raw) return {}
  try {
    const d = typeof raw === 'string' ? JSON.parse(raw) : raw
    return {
      aviso: Number(d.aviso ?? d.notified ?? 0) || 0,
      carencia: Number(d.carencia ?? d.grace ?? 0) || 0,
      bloqueados: Number(d.bloqueados ?? d.bloqueada ?? d.blocked ?? 0) || 0,
    }
  } catch {
    return {}
  }
}

export const AdminHealthPanel: React.FC<AdminHealthPanelProps> = ({
  backendOnline,
  backendLatencyMs,
  onRecheck,
  lastDuesCronLog,
}) => {
  const cronDetails = parseCronDetails(lastDuesCronLog?.details)

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-bold text-slate-900 text-lg">Saúde Operacional</h3>
        <p className="text-xs text-slate-500">
          Verificação direta com a infraestrutura real da plataforma — sem indicadores simulados.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Backend PocketBase */}
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-[#1754AE]" aria-hidden="true" />
                <h4 className="font-bold text-sm text-slate-900">Backend da plataforma</h4>
              </div>
              {backendOnline === null ? (
                <Badge variant="outline" className="text-[10px]">
                  Verificando…
                </Badge>
              ) : backendOnline ? (
                <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                  Online
                </Badge>
              ) : (
                <Badge className="bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold">
                  Inacessível
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {backendOnline
                ? `Respondeu em ${backendLatencyMs} ms à consulta de leitura usada pela própria aplicação.`
                : 'A consulta de verificação não obteve resposta agora. Tente novamente em instantes.'}
            </p>
            <Button size="sm" variant="outline" className="text-xs" onClick={onRecheck}>
              <HeartPulse className="w-3.5 h-3.5 mr-1" /> Verificar novamente
            </Button>
          </CardContent>
        </Card>

        {/* Cron de mensalidades */}
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-[#1754AE]" aria-hidden="true" />
              <h4 className="font-bold text-sm text-slate-900">Ciclo diário de mensalidades</h4>
            </div>
            {lastDuesCronLog ? (
              <div className="text-xs text-slate-500 space-y-1">
                <p>
                  Última execução registrada:{' '}
                  <strong className="text-slate-700">
                    {lastDuesCronLog.created
                      ? new Date(lastDuesCronLog.created).toLocaleString('pt-BR')
                      : '—'}
                  </strong>
                </p>
                <p>
                  Ação registrada:{' '}
                  <code className="font-mono text-[11px]">{lastDuesCronLog.action}</code>
                </p>
                <p>
                  Avisos: {cronDetails.aviso ?? 0} • Carência: {cronDetails.carencia ?? 0} •
                  Bloqueios: {cronDetails.bloqueados ?? 0}
                </p>
                <p className="text-[10px] text-slate-400">
                  Fonte: trilha de auditoria (audit_log) — o ciclo roda automaticamente no fuso de
                  Santarém.
                </p>
              </div>
            ) : (
              <EmptyState
                icon={<Activity className="w-5 h-5" />}
                title="Nenhuma execução registrada na auditoria"
                description="O ciclo diário de mensalidades ainda não gravou nenhum registro. Ele roda uma vez por dia e registra o resultado na trilha de auditoria."
                className="max-w-sm my-0"
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
