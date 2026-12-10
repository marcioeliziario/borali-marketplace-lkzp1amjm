import pb from '@/lib/pocketbase/client'

// ---------------------------------------------------------------------------
// MENSALIDADES (coleção merchant_dues) — gestão MANUAL pelo admin, sem
// integração de pagamento. O lojista só lista/vê as da PRÓPRIA loja (regra da
// coleção no backend) e NUNCA altera valor/status (updateRule exige admin).
// ---------------------------------------------------------------------------

export type DuesStatus = 'a_pagar' | 'paga' | 'vencida' | 'carencia' | 'bloqueada' | 'isenta'

export interface MerchantDues {
  id: string
  store_id: string
  reference_month: string // "AAAA-MM"
  amount: number
  due_date: string
  paid_at?: string
  payment_method?: 'pix' | 'dinheiro' | 'transferencia' | 'outro' | ''
  payment_note?: string
  external_pix_url?: string
  status: DuesStatus
  is_exempt?: boolean
  postpone_reason?: string
  notes?: string
  created?: string
  updated?: string
  expand?: { store_id?: { id: string; name: string; slug: string } }
}

export interface DuesSummary {
  total_charged: number
  total_paid: number
  total_open: number
  by_status: Record<DuesStatus, number>
}

/** Rótulo e cor (Tailwind) de cada status para badges do painel. */
export const DUES_STATUS_META: Record<DuesStatus, { label: string; badge: string; dot: string }> = {
  paga: { label: 'Paga', badge: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  a_pagar: { label: 'A pagar', badge: 'bg-blue-50 text-[#1754AE]', dot: 'bg-blue-500' },
  vencida: { label: 'Vencida', badge: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
  carencia: { label: 'Em carência', badge: 'bg-orange-50 text-orange-700', dot: 'bg-orange-500' },
  bloqueada: { label: 'Bloqueada', badge: 'bg-red-50 text-red-700', dot: 'bg-red-500' },
  isenta: { label: 'Isenta', badge: 'bg-slate-100 text-slate-500', dot: 'bg-slate-400' },
}

const STORE_EXPAND = 'store_id'

/** Admin: lista todas as mensalidades (com loja expandida). */
export async function getAllDues(): Promise<MerchantDues[]> {
  return await pb.collection('merchant_dues').getFullList<MerchantDues>({
    sort: '-reference_month,store_id',
    expand: STORE_EXPAND,
  })
}

/** Admin: mensalidades de UMA loja (histórico/pagamentos). */
export async function getDuesByStore(storeId: string): Promise<MerchantDues[]> {
  return await pb.collection('merchant_dues').getFullList<MerchantDues>({
    filter: `store_id = "${storeId}"`,
    sort: '-reference_month',
    expand: STORE_EXPAND,
  })
}

/**
 * Lojista: as mensalidades da PRÓPRIA loja. O filtro é redundante com a
 * listRule do backend (owner-only), mas mantém a intenção explícita.
 */
export async function getMyStoreDues(storeId: string): Promise<MerchantDues[]> {
  return await pb.collection('merchant_dues').getFullList<MerchantDues>({
    filter: `store_id = "${storeId}"`,
    sort: '-reference_month',
  })
}

export interface CreateDuesInput {
  store_id: string
  reference_month: string
  amount: number
  due_date: string
  is_exempt?: boolean
  external_pix_url?: string
  notes?: string
}

/** Admin: cria a mensalidade do mês (status inicial 'a_pagar' ou 'isenta'). */
export async function createDues(input: CreateDuesInput): Promise<MerchantDues> {
  return await pb.collection('merchant_dues').create<MerchantDues>({
    ...input,
    status: input.is_exempt ? 'isenta' : 'a_pagar',
  })
}

export interface PaymentInput {
  paid_at: string // "AAAA-MM-DD"
  payment_method: 'pix' | 'dinheiro' | 'transferencia' | 'outro'
  payment_note?: string
}

/** Admin: registra pagamento manual — reativação IMEDIATA (hook no backend). */
export async function registerDuesPayment(id: string, input: PaymentInput): Promise<MerchantDues> {
  return await pb.collection('merchant_dues').update<MerchantDues>(id, input)
}

/** Admin: prorrogação excepcional do vencimento (motivo vai para auditoria). */
export async function postponeDues(
  id: string,
  due_date: string,
  postpone_reason: string,
): Promise<MerchantDues> {
  return await pb.collection('merchant_dues').update<MerchantDues>(id, {
    due_date,
    postpone_reason,
  })
}

/** Admin: marca/desmarca isenção administrativa. */
export async function setDuesExempt(id: string, is_exempt: boolean): Promise<MerchantDues> {
  return await pb.collection('merchant_dues').update<MerchantDues>(id, {
    is_exempt,
    status: is_exempt ? 'isenta' : 'a_pagar',
  })
}

/** Admin: cadastra/edita o link externo Pix por estabelecimento/mensalidade. */
export async function updateDuesPixLink(
  id: string,
  external_pix_url: string,
): Promise<MerchantDues> {
  return await pb.collection('merchant_dues').update<MerchantDues>(id, { external_pix_url })
}

/** Admin: exclui mensalidade criada por engano. */
export async function deleteDues(id: string): Promise<void> {
  await pb.collection('merchant_dues').delete(id)
}

/** Relatório financeiro simples da plataforma (por status). */
export function summarizeDues(dues: MerchantDues[]): DuesSummary {
  const by_status = {
    paga: 0,
    a_pagar: 0,
    vencida: 0,
    carencia: 0,
    bloqueada: 0,
    isenta: 0,
  } as Record<DuesStatus, number>
  let total_charged = 0
  let total_paid = 0
  for (const d of dues) {
    by_status[d.status] = (by_status[d.status] || 0) + 1
    if (d.status !== 'isenta') total_charged += d.amount || 0
    if (d.status === 'paga') total_paid += d.amount || 0
  }
  return { total_charged, total_paid, total_open: total_charged - total_paid, by_status }
}

/**
 * Dias até o vencimento em America/Santarem (UTC-3 fixo). Positivo = futuro.
 * Usado pelos avisos de 5 e 1 dias e pela marcação visual de urgência.
 */
export function daysUntilDue(dueDate: string): number {
  if (!dueDate) return 999
  const due = dueDate.slice(0, 10)
  const now = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10)
  const a = new Date(now + 'T00:00:00Z').getTime()
  const b = new Date(due + 'T00:00:00Z').getTime()
  return Math.round((b - a) / 86400000)
}

/**
 * Aviso do ciclo: 5 dias e 1 dia antes do vencimento.
 * Retorna o texto do aviso ou '' quando não há aviso.
 */
export function duesWarning(d: MerchantDues): string {
  if (d.status !== 'a_pagar') return ''
  const diff = daysUntilDue(d.due_date)
  if (diff === 5) return 'Vence em 5 dias — regularize para não bloquear a loja.'
  if (diff === 1) return 'Vence AMANHÃ — regularize para não bloquear a loja.'
  return ''
}
