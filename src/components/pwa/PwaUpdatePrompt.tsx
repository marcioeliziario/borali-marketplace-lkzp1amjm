import { useEffect, useState } from 'react'
import { RefreshCw, X, Rocket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isInSensitiveFlow, applyPendingUpdate } from '@/lib/pwa'
import { subscribeUpdate, isUpdateAvailable, clearUpdateAvailable } from '@/lib/pwaState'

/**
 * Aviso discreto de nova versão disponível (pequeno banner no rodapé).
 *
 * Regra: NUNCA recarrega sozinho. Se o usuário estiver num fluxo sensível
 * (checkout, formulário de candidatura, fila de pedidos), o banner só aparece
 * depois que ele sair do fluxo — a atualização fica à espera. O botão
 * "Atualizar" aplica a versão nova (skipWaiting + reload) com clique explícito.
 */
export const PwaUpdatePrompt = () => {
  const [available, setAvailable] = useState(() => isUpdateAvailable())
  const [dismissed, setDismissed] = useState(false)
  const [inFlow, setInFlow] = useState(() => isInSensitiveFlow())

  useEffect(() => {
    const unsubUpdate = subscribeUpdate(() => setAvailable(isUpdateAvailable()))
    const checkFlow = () => setInFlow(isInSensitiveFlow())
    // Reavalia o fluxo a cada mudança de rota (popstate/pushState via intervalo leve).
    window.addEventListener('popstate', checkFlow)
    const interval = window.setInterval(checkFlow, 2000)
    return () => {
      unsubUpdate()
      window.removeEventListener('popstate', checkFlow)
      window.clearInterval(interval)
    }
  }, [])

  if (!available || dismissed) return null

  // Em fluxo sensível: não mostra nada (a atualização espera).
  if (inFlow) return null

  const handleUpdate = () => {
    clearUpdateAvailable()
    applyPendingUpdate()
  }

  return (
    <div
      className="fixed bottom-20 md:bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-auto z-50 flex items-center gap-2.5 rounded-full border border-slate-200 bg-white shadow-lg pl-3.5 pr-1.5 py-1.5"
      role="status"
      aria-live="polite"
    >
      <Rocket className="w-4 h-4 text-[#1754AE] shrink-0" aria-hidden="true" />
      <span className="text-[11px] text-slate-700 whitespace-nowrap">Nova versão disponível</span>
      <Button
        size="sm"
        className="h-7 text-[11px] bg-[#1754AE] hover:bg-[#12428C] text-white rounded-full"
        onClick={handleUpdate}
      >
        <RefreshCw className="w-3 h-3 mr-1" aria-hidden="true" />
        Atualizar
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="h-7 w-7 shrink-0"
        aria-label="Dispensar aviso de atualização"
        onClick={() => setDismissed(true)}
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </Button>
    </div>
  )
}

export default PwaUpdatePrompt
