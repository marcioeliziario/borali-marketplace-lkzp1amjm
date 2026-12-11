import pb from '@/lib/pocketbase/client'
import { listStoreApplications } from '@/lib/storeApplicationsMock'
import type { City, Category, Store, Order } from '@/types'
import type { MerchantDues as DuesRecord } from '@/services/dues'

/**
 * Busca global administrativa — consulta SOMENTE as coleções já autorizadas e
 * carregadas na área admin (stores, orders, cities, categories, merchant_dues
 * e as solicitações em memória usadas pelo painel Solicitações). NÃO consulta
 * usuários: a migração 0010 impede listar outros usuários pela API.
 */

export type AdminSearchType = 'store' | 'order' | 'city' | 'category' | 'application' | 'dues'

export interface AdminSearchResult {
  type: AdminSearchType
  id: string
  title: string
  subtitle: string
  /** Rota do módulo administrativo que exibe o registro. */
  route: string
  /** Trecho opcional exibido como destaque (ex.: status da loja). */
  badge?: string
}

export const ADMIN_SEARCH_TYPE_META: Record<AdminSearchType, { label: string; icon: string }> = {
  store: { label: 'Estabelecimentos', icon: 'store' },
  order: { label: 'Pedidos', icon: 'order' },
  city: { label: 'Cidades', icon: 'city' },
  category: { label: 'Categorias', icon: 'category' },
  application: { label: 'Solicitações', icon: 'application' },
  dues: { label: 'Mensalidades', icon: 'dues' },
}

/** Ordem fixa de exibição dos grupos. */
const GROUP_ORDER: AdminSearchType[] = ['store', 'order', 'application', 'dues', 'city', 'category']

const PER_TYPE_LIMIT = 5

function escapeFilter(value: string): string {
  return value.replace(/["\\]/g, '')
}

/** Executa uma consulta por tipo; falha de UM tipo não derruba os demais. */
async function safeList<T>(run: () => Promise<T[]>): Promise<T[]> {
  try {
    return await run()
  } catch {
    return []
  }
}

export async function adminGlobalSearch(term: string): Promise<AdminSearchResult[]> {
  const q = escapeFilter(term.trim())
  if (q.length < 2) return []

  const [stores, orders, cities, categories, dues] = await Promise.all([
    safeList(() =>
      pb
        .collection('stores')
        .getList<Store>(1, PER_TYPE_LIMIT, {
          filter: `name ~ "${q}" || trade_name ~ "${q}" || slug ~ "${q}"`,
          expand: 'city_id',
          sort: 'name',
        })
        .then((r) => r.items),
    ),
    safeList(() =>
      pb
        .collection('orders')
        .getList<Order>(1, PER_TYPE_LIMIT, {
          filter: `order_number ~ "${q}" || id ~ "${q}"`,
          expand: 'store_id',
          sort: '-created',
        })
        .then((r) => r.items),
    ),
    safeList(() =>
      pb
        .collection('cities')
        .getList<City>(1, PER_TYPE_LIMIT, {
          filter: `name ~ "${q}" || slug ~ "${q}"`,
          sort: 'name',
        })
        .then((r) => r.items),
    ),
    safeList(() =>
      pb
        .collection('categories')
        .getList<Category>(1, PER_TYPE_LIMIT, {
          filter: `name ~ "${q}" || slug ~ "${q}"`,
          sort: 'name',
        })
        .then((r) => r.items),
    ),
    safeList(() =>
      pb
        .collection('merchant_dues')
        .getList<DuesRecord>(1, PER_TYPE_LIMIT, {
          filter: `store_id.name ~ "${q}" || reference_month ~ "${q}"`,
          expand: 'store_id',
          sort: '-reference_month',
        })
        .then((r) => r.items),
    ),
  ])

  // Solicitações de lojistas: fonte em memória já usada pelo painel dedicado.
  const lower = q.toLowerCase()
  const applications = listStoreApplications()
    .filter(
      (a) =>
        a.trade_name?.toLowerCase().includes(lower) ||
        a.protocol?.toLowerCase().includes(lower) ||
        a.email?.toLowerCase().includes(lower),
    )
    .slice(0, PER_TYPE_LIMIT)

  const results: AdminSearchResult[] = []

  for (const s of stores) {
    results.push({
      type: 'store',
      id: s.id,
      title: s.trade_name || s.name,
      subtitle: s.expand?.city_id ? `${s.name} · ${s.expand.city_id.name}` : s.name,
      route: '/admin/estabelecimentos',
      badge: s.status,
    })
  }
  for (const o of orders) {
    results.push({
      type: 'order',
      id: o.id,
      title: `Pedido ${o.order_number}`,
      subtitle: o.expand?.store_id ? o.expand.store_id.name : '',
      route: '/admin/pedidos',
    })
  }
  for (const a of applications) {
    results.push({
      type: 'application',
      id: a.id,
      title: a.trade_name,
      subtitle: `Protocolo ${a.protocol}`,
      route: '/admin/solicitacoes',
    })
  }
  for (const d of dues) {
    results.push({
      type: 'dues',
      id: d.id,
      title: d.expand?.store_id ? d.expand.store_id.name : 'Mensalidade',
      subtitle: `Competência ${d.reference_month}`,
      route: '/admin/mensalidades',
      badge: d.status,
    })
  }
  for (const c of cities) {
    results.push({
      type: 'city',
      id: c.id,
      title: c.name,
      subtitle: c.state,
      route: '/admin/cidades',
    })
  }
  for (const c of categories) {
    results.push({
      type: 'category',
      id: c.id,
      title: c.name,
      subtitle: c.slug,
      route: '/admin/categorias',
    })
  }

  return results
}

/** Agrupa resultados por tipo na ordem fixa de exibição. */
export function groupAdminResults(
  results: AdminSearchResult[],
): Array<{ type: AdminSearchType; items: AdminSearchResult[] }> {
  const groups: AdminSearchResult[][] = []
  for (const type of GROUP_ORDER) {
    groups.push(results.filter((r) => r.type === type))
  }
  return GROUP_ORDER.map((type, i) => ({ type, items: groups[i] })).filter(
    (g) => g.items.length > 0,
  )
}
