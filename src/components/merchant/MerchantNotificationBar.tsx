import { Link } from 'react-router-dom'
import { Bell, Loader2, RefreshCw, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  useMerchantNotifications,
  type RealtimeConnectionState,
} from '@/hooks/useMerchantNotifications'

interface Props {
  storeId: string
  /** Oculta o link "ver fila" quando já estamos nela. */
  hideQueueLink?: boolean
}

const CONNECTION_META: Record<
  RealtimeConnectionState,
  { label: string; icon: React.ReactNode; tone: string }
> = {
  connected: {
    label: 'Tempo real conectado',
    icon: <Wifi className="w-3 h-3" />,
    tone: 'text-emerald-700',
  },
  connecting: {
    label: 'Conectando ao tempo real…',
    icon: <Loader2 className="w-3 h-3 animate-spin" />,
    tone: 'text-slate-500',
  },
  reconnecting: {
    label: 'Reconectando…',
    icon: <RefreshCw className="w-3 h-3 animate-spin" />,
    tone: 'text-amber-600',
  },
  disconnected: {
    label: 'Desconectado — tentando reconectar',
    icon: <WifiOff className="w-3 h-3" />,
    tone: 'text-[#E63239]',
  },
}

/**
 * Barra da Central de Notificações do Lojista:
 * contador de pedidos aguardando confirmação + sino + botão de som +
 * estado de conexão realtime. Mobile-first, usa o padrão visual do painel.
 */
export function MerchantNotificationBar({ storeId, hideQueueLink = false }: Props) {
  const {
    awaitingCount,
    unreadIds,
    connection,
    prefs,
    toggleSound,
    refresh,
    loading,
    markAllSeen,
  } = useMerchantNotifications(storeId, true)

  const conn = CONNECTION_META[connection]
  const pulse = unreadIds.length > 0

  return (
    <section
      aria-label="Central de notificações"
      className="mb-4 rounded-lg border bg-white p-3 shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        {/* Sino + contador */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="relative inline-flex" aria-hidden="true">
            <Bell
              className={`w-5 h-5 ${pulse ? 'text-[#E63239] motion-safe:animate-pulse' : 'text-slate-400'}`}
            />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 leading-tight">
              {awaitingCount > 0
                ? `${awaitingCount} pedido(s) aguardando confirmação`
                : 'Nenhum pedido aguardando'}
            </p>
            <p
              className={`text-[10px] leading-tight ${conn.tone}`}
              role="status"
              aria-live="polite"
            >
              {conn.icon} {conn.label}
            </p>
          </div>
        </div>

        <div className="flex-1" />

        {/* Botão de som (preferência persistida em localStorage) */}
        <Button
          variant="outline"
          size="sm"
          className="text-xs"
          aria-pressed={prefs.soundEnabled}
          aria-label={prefs.soundEnabled ? 'Desativar alerta sonoro' : 'Ativar alerta sonoro'}
          onClick={toggleSound}
        >
          {prefs.soundEnabled ? (
            <>
              <Volume2 className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Som ligado
            </>
          ) : (
            <>
              <VolumeX className="w-3.5 h-3.5 mr-1 text-slate-500" /> Som desligado
            </>
          )}
        </Button>

        {/* Atualizar fila manualmente */}
        <Button
          variant="ghost"
          size="sm"
          className="text-xs"
          aria-label="Atualizar fila de pedidos"
          onClick={() => void refresh()}
          disabled={loading}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span className="sr-only sm:not-sr-only sm:ml-1">Atualizar</span>
        </Button>

        {!hideQueueLink && (
          <Button asChild size="sm" className="bg-[#1754AE] hover:bg-[#12428C] text-white text-xs">
            <Link to="/painel-lojista/pedidos">
              Ver fila{awaitingCount > 0 ? ` (${awaitingCount})` : ''}
            </Link>
          </Button>
        )}
      </div>

      {/* Lista compacta de não lidos (destaque visual) */}
      {unreadIds.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-800">
            Não lidos: {unreadIds.length}
          </Badge>
          <Button variant="ghost" size="sm" className="h-6 text-[10px] px-2" onClick={markAllSeen}>
            Marcar todos como lidos
          </Button>
        </div>
      )}
    </section>
  )
}

export default MerchantNotificationBar
