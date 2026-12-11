import { Sparkles } from 'lucide-react'

/**
 * Estado vazio elegante e padronizado para contextos da vitrine sem conteúdo
 * visível (categoria sem estabelecimentos, loja sem produtos etc.).
 *
 * Mensagem simpática e curta, sem jargão técnico: sugere que novos
 * estabelecimentos estão chegando e oferece um caminho de volta ("limpar
 * filtros") quando o contexto permite.
 */
interface EmptyStateProps {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = '',
}) => (
  <div
    className={`bg-white p-8 rounded-2xl border border-slate-200 text-center max-w-md mx-auto my-6 space-y-3 ${className}`}
    role="status"
  >
    <div className="w-12 h-12 rounded-2xl bg-[#1754AE]/10 text-[#1754AE] flex items-center justify-center mx-auto">
      {icon ?? <Sparkles className="w-6 h-6" aria-hidden="true" />}
    </div>
    <p className="text-sm font-semibold text-slate-800">{title}</p>
    {description && <p className="text-xs text-slate-500 leading-relaxed -mt-1">{description}</p>}
    {action}
  </div>
)

export default EmptyState
