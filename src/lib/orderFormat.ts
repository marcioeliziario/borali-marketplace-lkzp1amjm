import { OrderItemSnapshot, OrderItemRecord, OrderStatus } from '@/types'

/**
 * Rótulos/cores de status de pedido — reutiliza os tipos do serviço (ordens.ts),
 * sem duplicar estados. Cores usam a identidade Borali (#1754AE / #E63239).
 */
export const ORDER_STATUS_TONE: Record<
  OrderStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  awaiting_confirmation: {
    label: 'Aguardando confirmação',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  confirmed: {
    label: 'Confirmado',
    badgeClass: 'bg-blue-100 text-[#1754AE] border-blue-200',
    dotClass: 'bg-[#1754AE]',
  },
  preparing: {
    label: 'Em preparo',
    badgeClass: 'bg-blue-100 text-[#1754AE] border-blue-200',
    dotClass: 'bg-[#1754AE]',
  },
  ready_for_pickup: {
    label: 'Pronto',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-600',
  },
  out_for_delivery: {
    label: 'Em entrega',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-600',
  },
  delivered: {
    label: 'Concluído',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-600',
  },
  cancelled: {
    label: 'Cancelado',
    badgeClass: 'bg-red-100 text-[#E63239] border-red-200',
    dotClass: 'bg-[#E63239]',
  },
}

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  pix: 'PIX',
  cash: 'Dinheiro',
  card_on_delivery: 'Cartão na entrega',
  card_online: 'Cartão online',
  wallet: 'Carteira Borali',
}

export const FULFILLMENT_LABEL: Record<string, string> = {
  delivery: 'Entrega',
  pickup: 'Retirada',
}

/** Data/hora local curta (ex.: 10/12/2026 às 14:32). */
export function formatOrderDate(iso?: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * Snapshot de itens do pedido: pode vir do campo JSON `items` do próprio pedido
 * (string JSON no PocketBase) ou da coleção order_items — normalizamos aqui.
 */
export function normalizeOrderItems(source: unknown): OrderItemSnapshot[] {
  if (!source) return []
  if (typeof source === 'string') {
    try {
      source = JSON.parse(source)
    } catch {
      return []
    }
  }
  if (!Array.isArray(source)) return []
  return (source as Array<OrderItemSnapshot | OrderItemRecord>).map((it) => ({
    ...it,
    quantity: Number(it.quantity) || 0,
    unit_price: Number(it.unit_price) || 0,
    total_price: Number(it.total_price) || 0,
  }))
}

/** Formata um endereço do pedido em linha única. */
export function formatOrderAddress(
  addr?: {
    street?: string
    number?: string
    complement?: string
    neighborhood?: string
    city_name?: string
    state?: string
  } | null,
): string {
  if (!addr) return ''
  return [
    [addr.street, addr.number].filter(Boolean).join(', '),
    addr.complement,
    addr.neighborhood,
    [addr.city_name, addr.state].filter(Boolean).join(' - '),
  ]
    .filter(Boolean)
    .join(' · ')
}
