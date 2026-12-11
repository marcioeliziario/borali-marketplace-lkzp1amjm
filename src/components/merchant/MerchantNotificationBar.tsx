import { Link } from 'react-router-dom'
import { Bell, Inbox, Loader2, RefreshCw, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react'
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
 * Barra da Central de Notificações do Lojista (consumidor do store SINGLETON —
 * painel e fila compartilham a MESMA instância/estados):
 * - contador de pedidos NÃO LIDOS (estado de leitura, destaque vermelho);
 * - contador de pedidos AGUARDANDO CONFIRMAÇÃO (estado do pedido);
 * - botão de som (preferência persistida em localStorage);
 * - estado de conexão realtime, refletindo reconectando/conectado.
 */
export function MerchantNotificationBar({ storeId, hideQueueLink = false }: Props) {
  const { awaitingIds, unreadIds, connection, prefs, toggleSound, refresh, loading, markAllSeen } =
    useMerchantNotifications(storeId, true)

  const conn = CONNECTION_META[connection]
  const unreadPulse = unreadIds.length > 0

  return (
    <section
      aria-label="Central de notificações"
      className="mb-4 rounded-lg border bg-white p-3 shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        {/* Sino + contadores */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="relative inline-flex" aria-hidden="true">
            <Bell
              className={`w-5 h-5 ${unreadPulse ? 'text-[#E63239] motion-safe:animate-pulse' : 'text-slate-400'}`}
            />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 leading-tight">
              {unreadIds.length > 0
                ? `${unreadIds.length} pedido(s) não lido(s)`
                : 'Nenhum pedido não lido'}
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

        {/* Contador de aguardando confirmação (estado do pedido — distinto de não lido) */}
        <Badge
          variant="outline"
          className={`text-[10px] ${
            awaitingIds.length > 0 ? 'bg-amber-50 text-amber-800' : 'bg-slate-50 text-slate-500'
          }`}
        >
          <Inbox className="w-3 h-3 mr-1" aria-hidden="true" />
          {awaitingIds.length} aguardando confirmação
        </Badge>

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
              Ver fila{awaitingIds.length > 0 ? ` (${awaitingIds.length})` : ''}
            </Link>
          </Button>
        )}
      </div>

      {/* Lista compacta de não lidos (destaque visual) */}
      {unreadIds.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className="text-[10px] bg-red-50 text-[#E63239]">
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
