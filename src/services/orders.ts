import pb from '@/lib/pocketbase/client'
import {
  ORDER_STATUS_FLOW,
  CreateOrderInput,
  CreateOrderResponse,
  Order,
  OrderItemRecord,
  OrderStatus,
  OrderStatusHistoryRecord,
  StoreSettings,
} from '@/types'

// ---------------------------------------------------------------------------
// PEDIDOS (Onda 2A) — serviço SEM UI, base para a Rodada 2B.
//
// A CRIAÇÃO vai pela rota do hook server-side:
//   POST /backend/v1/borali/orders
//   (recálculo de preços, estoque transacional, idempotência e bloqueio 403
//   acontecem TODOS no servidor — nunca confie em valores do cliente).
//
// TRANSIÇÕES de status: PATCH /api/collections/orders/{id} (regra da coleção
// exige admin ou loja dona e somente o campo status/cancel_reason; o hook
// grava order_status_history e rejeita transições inválidas).
// ---------------------------------------------------------------------------

const ORDERS_EXPAND = 'store_id'

/** Lista os pedidos do PRÓPRIO cliente (regra da coleção reforça owner-only). */
export async function getMyOrders(): Promise<Order[]> {
  const user = pb.authStore.model
  if (!user) throw new Error('Sessão expirada. Faça login novamente.')
  return await pb.collection('orders').getFullList<Order>({
    filter: `customer_id = "${user.id}"`,
    sort: '-created',
    expand: ORDERS_EXPAND,
  })
}

/** Lista os pedidos de UMA loja (lojista/admin — regra da coleção reforça). */
export async function getStoreOrders(storeId: string): Promise<Order[]> {
  return await pb.collection('orders').getFullList<Order>({
    filter: `store_id = "${storeId}"`,
    sort: '-created',
    expand: ORDERS_EXPAND,
  })
}

/** Admin: todos os pedidos (regra da coleção permite só para admin). */
export async function getAllOrdersAdmin(): Promise<Order[]> {
  return await pb.collection('orders').getFullList<Order>({
    sort: '-created',
    expand: ORDERS_EXPAND,
  })
}

/** Busca um pedido por id (regra view: dono, loja dona ou admin). */
export async function getOrderById(id: string): Promise<Order> {
  return await pb.collection('orders').getOne<Order>(id, { expand: ORDERS_EXPAND })
}

/** Busca um pedido pelo número (BOR-AAAAAMMDD-NNNN) dentro de uma loja. */
export async function findOrderByNumber(
  storeId: string,
  orderNumber: string,
): Promise<Order | null> {
  const list = await pb.collection('orders').getList<Order>(1, 1, {
    filter: `store_id = "${storeId}" && order_number = "${orderNumber}"`,
    expand: ORDERS_EXPAND,
  })
  return list.items[0] ?? null
}

/**
 * CRIA o pedido pela rota server-side (Onda 2A).
 * Sempre gere uma nova idempotency_key por tentativa de compra NO CARRINHO
 * (ex.: crypto.randomUUID()); a mesma chave em reenvio devolve o pedido
 * existente em vez de duplicar.
 */
export async function createOrder(input: CreateOrderInput): Promise<CreateOrderResponse> {
  if (!input.idempotency_key) {
    throw new Error('idempotency_key é obrigatória (gere uma por tentativa de compra).')
  }
  const res = await pb.send<CreateOrderResponse>('/backend/v1/borali/orders', {
    method: 'POST',
    body: input,
  })
  return res
}

export interface StatusChangeInput {
  to_status: OrderStatus
  cancel_reason?: string
}

/**
 * TRANSIÇÃO de status (loja dona ou admin). O hook server-side valida a
 * máquina de estados, grava order_status_history e restaura o estoque no
 * cancelamento.
 */
export async function changeOrderStatus(id: string, input: StatusChangeInput): Promise<Order> {
  const patch: Record<string, unknown> = { status: input.to_status }
  if (input.cancel_reason !== undefined) patch.cancel_reason = input.cancel_reason
  return await pb.collection('orders').update<Order>(id, patch)
}

/** Cancelamento pelo CLIENTE (só enquanto aguardando confirmação). */
export async function cancelMyOrder(id: string, reason: string): Promise<Order> {
  return await changeOrderStatus(id, { to_status: 'cancelled', cancel_reason: reason })
}

/** Itens congelados de um pedido (coleção order_items — leitura isolada). */
export async function getOrderItems(orderId: string): Promise<OrderItemRecord[]> {
  return await pb.collection('order_items').getFullList<OrderItemRecord>({
    filter: `order_id = "${orderId}"`,
    sort: 'created',
  })
}

/** Histórico de status de um pedido (coleção order_status_history). */
export async function getOrderStatusHistory(orderId: string): Promise<OrderStatusHistoryRecord[]> {
  return await pb.collection('order_status_history').getFullList<OrderStatusHistoryRecord>({
    filter: `order_id = "${orderId}"`,
    sort: 'created',
  })
}

/** Configurações da loja usadas no recálculo (store_settings). */
export async function getStoreSettings(storeId: string): Promise<StoreSettings | null> {
  const list = await pb.collection('store_settings').getList<StoreSettings>(1, 1, {
    filter: `store_id = "${storeId}"`,
  })
  return list.items[0] ?? null
}

// ---------------------------------------------------------------------------
// Utilidades puras (sem chamada de rede) — usadas pela UI na Rodada 2B.
// ---------------------------------------------------------------------------

/** Próximos status válidos a partir do status atual (máquina de estados). */
export function nextStatuses(status: OrderStatus): OrderStatus[] {
  return ORDER_STATUS_FLOW[status] ?? []
}

/** Verifica se uma transição é válida (espelho da validação server-side). */
export function isTransitionValid(from: OrderStatus, to: OrderStatus): boolean {
  return nextStatuses(from).includes(to)
}

/** Cliente pode cancelar? (só enquanto aguardando confirmação). */
export function customerCanCancel(status: OrderStatus): boolean {
  return status === 'awaiting_confirmation'
}

/** Gera uma chave de idempotência nova (uma por tentativa de compra). */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'idem-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10)
}
