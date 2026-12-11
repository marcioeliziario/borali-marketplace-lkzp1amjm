import { getAllDues, summarizeDues } from '@/services/dues'
import { updateStore } from '@/services/api'

/**
 * Camada fina que consolida as funções usadas pela central administrativa.
 * TODA a lógica continua em services/api.ts e services/dues.ts — aqui só
 * reexportamos e adicionamos as três ações de gestão que faltavam
 * (aprovar, suspender e resumo de mensalidades), sempre sobre dados reais.
 */

export {
  getCities,
  getAllCitiesAdmin,
  getCategories,
  getAllCategoriesAdmin,
  getAllStoresAdmin,
  getAllOrdersAdmin,
  getStoreById,
  updateStore,
  getAuditLogs,
  logAudit,
} from '@/services/api'

export type { City, Category, Store, Order, AuditLog } from '@/types'

/** Aprova o estabelecimento (status real da coleção stores). */
export async function approveStore(storeId: string) {
  return updateStore(storeId, { status: 'approved', is_active: true })
}

/** Suspende o estabelecimento (status real da coleção stores). */
export async function suspendStore(storeId: string) {
  return updateStore(storeId, { status: 'suspended' })
}

export interface DuesAuditSummary {
  total: number
  pending: number
  paid: number
  overdue: number
  cancelled: number
  postponed: number
}

/**
 * Resumo REAL das mensalidades (coleção merchant_dues), no formato esperado
 * pela Visão geral do AdminDashboard. "cancelled" não existe no ciclo atual
 * (nada é cancelado, apenas pago/pendendente/vencido/carencia/isento) → 0.
 */
export async function getAllDuesAuditInfo(): Promise<DuesAuditSummary> {
  const dues = await getAllDues()
  const s = summarizeDues(dues)
  return {
    total: s.total_charged,
    pending: s.by_status.a_pagar,
    paid: s.by_status.paga,
    overdue: s.by_status.vencida,
    cancelled: 0,
    postponed: s.by_status.carencia,
  }
}
