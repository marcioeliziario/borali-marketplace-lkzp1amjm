import { useEffect, useState } from 'react'
import { CloudOff } from 'lucide-react'

/**
 * Indicador discreto de ausência de conexão.
 * Aparece como uma faixa fina fixa no topo quando o dispositivo fica offline;
 * some automaticamente quando a conexão volta.
 */
export const OfflineBanner = () => {
  const [offline, setOffline] = useState(() => !navigator.onLine)

  useEffect(() => {
    const goOffline = () => setOffline(true)
    const goOnline = () => setOffline(false)
    window.addEventListener('offline', goOffline)
    window.addEventListener('online', goOnline)
    return () => {
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
    }
  }, [])

  if (!offline) return null

  return (
    <div
      className="fixed top-0 left-0 right-0 z-[60] bg-slate-800 text-white text-[11px] text-center py-1.5 px-3 flex items-center justify-center gap-1.5"
      role="status"
      aria-live="polite"
    >
      <CloudOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Você está offline — as informações podem estar desatualizadas</span>
    </div>
  )
}

export default OfflineBanner
