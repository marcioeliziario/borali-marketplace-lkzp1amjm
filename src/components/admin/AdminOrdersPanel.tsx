import React, { useEffect, useMemo, useState } from 'react'
import { ShoppingBag, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/common/EmptyState'
import { getAllOrdersAdmin } from '@/services/api'
import { Order, OrderStatus, ORDER_STATUS_LABEL } from '@/types'
import { ORDER_STATUS_TONE } from '@/lib/orderFormat'
import { useToast } from '@/hooks/use-toast'

const fmtBRL = (v: number) => `R$ ${(v || 0).toFixed(2).replace('.', ',')}`

/**
 * Módulo 4 — Pedidos da plataforma (leitura REAL da coleção orders via
 * getAllOrdersAdmin, o mesmo helper já usado pelo painel). Enquanto o banco
 * está vazio, mostra estado vazio elegante — nada é inventado.
 */
export const AdminOrdersPanel: React.FC = () => {
  const { toast } = useToast()
  const [orders, setOrders] = useState<Order[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<string>('all')

  useEffect(() => {
    let cancelled = false
    getAllOrdersAdmin()
      .then((rows) => {
        if (!cancelled) setOrders(rows)
      })
      .catch((err: any) => {
        toast({
          variant: 'destructive',
          title: 'Erro ao carregar pedidos',
          description: err?.message,
        })
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [toast])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return orders.filter((o) => {
      if (status !== 'all' && o.status !== status) return false
      if (!q) return true
      return (
        o.order_number?.toLowerCase().includes(q) ||
        o.customer_name?.toLowerCase().includes(q) ||
        o.expand?.store_id?.name?.toLowerCase().includes(q) ||
        String(o.total ?? '').includes(q)
      )
    })
  }, [orders, query, status])

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-bold text-slate-900 text-lg">Pedidos da Plataforma</h3>
        <p className="text-xs text-slate-500">
          Todos os pedidos de todos os estabelecimentos, em ordem cronológica decrescente.
        </p>
      </div>

      {!isLoading && orders.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
          <div className="space-y-1.5 flex-1">
            <Label htmlFor="orders-search">Buscar pedido</Label>
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <Input
                id="orders-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Número, cliente, loja ou valor…"
                className="pl-9 text-xs h-9"
              />
            </div>
          </div>
          <div className="space-y-1.5 sm:w-56">
            <Label htmlFor="orders-status">Situação</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="orders-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as situações</SelectItem>
                {(Object.keys(ORDER_STATUS_LABEL) as OrderStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {ORDER_STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="p-8 text-center text-slate-400 text-xs">Carregando pedidos…</div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="w-6 h-6" />}
          title="Nenhum pedido registrado até agora"
          description="A plataforma ainda não recebeu o primeiro pedido. Assim que os clientes começarem a comprar, todos os pedidos de todos os estabelecimentos aparecerão aqui, com busca por número, cliente ou loja."
          className="max-w-xl"
        />
      ) : (
        <div className="space-y-2">
          <p className="text-[11px] text-slate-400" aria-live="polite">
            {filtered.length} de {orders.length} pedidos
          </p>
          <ul className="space-y-2">
            {filtered.map((o) => (
              <li key={o.id}>
                <Card className="border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {o.order_number}
                      </span>
                      <Badge
                        className={`${
                          ORDER_STATUS_TONE[o.status]?.badgeClass ?? 'bg-slate-50 text-slate-700'
                        } border text-[10px]`}
                      >
                        {ORDER_STATUS_LABEL[o.status]}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 truncate">
                      {o.expand?.store_id?.name || 'Loja removida'} • {o.customer_name}
                      {o.created ? ` • ${new Date(o.created).toLocaleString('pt-BR')}` : ''}
                    </p>
                  </div>
                  <p className="text-sm font-bold text-slate-900">{fmtBRL(o.total)}</p>
                </Card>
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="p-6 text-center text-xs text-slate-400">
                Nenhum pedido corresponde à busca ou filtro atual.
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
