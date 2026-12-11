import React from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { LucideIcon } from 'lucide-react'

/**
 * Cartão de indicador REAL do painel administrativo.
 * Todo valor exibido vem de contagem do banco — nada fixo no código.
 */
interface AdminMetricCardProps {
  label: string
  value: number | string
  hint?: string
  icon: LucideIcon
  iconClass?: string
}

export const AdminMetricCard: React.FC<AdminMetricCardProps> = ({
  label,
  value,
  hint,
  icon: Icon,
  iconClass = 'bg-blue-50 text-[#1754AE]',
}) => (
  <Card className="border-slate-200 bg-white">
    <CardContent className="p-5 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs text-slate-500 font-medium">{label}</p>
        <p className="text-2xl font-bold text-slate-900 mt-1" aria-label={`${label}: ${value}`}>
          {value}
        </p>
        {hint && <p className="text-[10px] text-slate-400 mt-0.5 truncate">{hint}</p>}
      </div>
      <div
        className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${iconClass}`}
      >
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
    </CardContent>
  </Card>
)
