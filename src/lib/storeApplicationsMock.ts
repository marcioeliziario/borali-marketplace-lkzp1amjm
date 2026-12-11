/**
 * MOCK de candidaturas de estabelecimento (store_applications) — MODO
 * DEMONSTRAÇÃO.
 *
 * REGRA (firme): NÃO escreve no banco, NÃO vai à rede e NÃO usa
 * localStorage/sessionStorage — todo o estado vive apenas na memória do
 * módulo (singleton + listeners) e é descartado ao recarregar a página. Os
 * protocolos usam prefixo "DEMO-" para deixar claro que não são registros
 * oficiais. A persistência real exige a nova coleção `store_applications` —
 * pendência de backend/homologação registrada no relatório.
 *
 * PENDÊNCIAS DE BACKEND FUTURAS (registradas, NÃO executar sem autorização):
 *  1. Criar a coleção `store_applications` com os campos deste tipo
 *     (protocol, status, rejection_reason, admin_note, linked_store_name e os
 *     dados do formulário) + pipeline de status.
 *  2. Liberar permissão de ESCRITA do lojista sobre seus próprios dados de
 *     `stores` (perfil, horários) e dos campos de operação de `store_settings`.
 *  3. Endpoint/hook "solicitar ativação" da loja (hoje: requestStoreActivation
 *     lança ActivationLockedError).
 *  4. Publicar o documento oficial de termos de utilização e vinculá-lo ao
 *     aceite do formulário (/venda-no-borali/solicitar).
 */

/** Id fixo da candidatura demo (liga o fluxo guiado do lojista ao mock). */
export const DEMO_APPLICATION_ID = 'mock_demo_app_1'

export type StoreApplicationStatus =
  | 'recebida'
  | 'em_analise'
  | 'aprovada'
  | 'rejeitada'
  | 'aguardando_configuracao'

export const APPLICATION_STATUS_META: Record<
  StoreApplicationStatus,
  { label: string; description: string; tone: string }
> = {
  recebida: {
    label: 'Solicitação recebida',
    description: 'Cadastro recebido e na fila de análise da administração.',
    tone: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  em_analise: {
    label: 'Em análise',
    description: 'A administração está conferindo os dados informados.',
    tone: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  aprovada: {
    label: 'Aprovada',
    description: 'Cadastro aprovado. O lojista pode iniciar a configuração.',
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  rejeitada: {
    label: 'Rejeitada',
    description: 'Cadastro rejeitado pela administração, com justificativa.',
    tone: 'bg-red-50 text-red-700 border-red-200',
  },
  aguardando_configuracao: {
    label: 'Aguardando configuração inicial',
    description: 'Lojista aprovado precisa completar o perfil e o catálogo.',
    tone: 'bg-amber-50 text-amber-700 border-amber-200',
  },
}

export interface StoreApplication {
  id: string
  protocol: string
  status: StoreApplicationStatus
  created_at: string
  /** Justificativa obrigatória quando status = rejeitada. */
  rejection_reason: string | null
  /** Última anotação da administração (opcional). */
  admin_note: string | null
  /** Nome da loja demo vinculada quando aprovada (mock). */
  linked_store_name: string | null
  trade_name: string
  legal_name: string | null
  doc_type: 'cpf' | 'cnpj'
  doc_number: string
  responsible_name: string
  phone: string
  whatsapp: string | null
  email: string
  city_id: string
  city_name: string | null
  address: string
  cep: string | null
  category_id: string
  category_name: string | null
  delivery_enabled: boolean
  pickup_enabled: boolean
  notes: string | null
}

export type StoreApplicationDraft = Omit<
  StoreApplication,
  | 'id'
  | 'protocol'
  | 'status'
  | 'created_at'
  | 'rejection_reason'
  | 'admin_note'
  | 'linked_store_name'
>

let seq = 0
const genId = () => `mock_${Date.now().toString(36)}_${(seq++).toString(36)}`

const genProtocol = () => {
  const d = new Date()
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate(),
  ).padStart(2, '0')}`
  // Prefixo DEMO-: deixa explícito que não é um protocolo de registro oficial.
  return `DEMO-${stamp}-${String(seq).padStart(4, '0')}`
}

/** Candidatura da loja demo, para o pipeline do admin e o fluxo guiado do lojista. */
const DEMO_APPLICATION: StoreApplication = {
  id: 'mock_demo_app_1',
  protocol: 'DEMO-0001',
  status: 'aprovada',
  created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString(),
  rejection_reason: null,
  admin_note: 'Loja demo de homologação — aprovada para testes do fluxo guiado.',
  linked_store_name: 'Loja Demo Borali',
  trade_name: 'Loja Demo Borali',
  legal_name: null,
  doc_type: 'cnpj',
  doc_number: '00000000000191',
  responsible_name: 'Responsável Demo',
  phone: '(93) 99999-0000',
  whatsapp: null,
  email: 'demo@borali.app',
  city_id: '',
  city_name: 'Óbidos',
  address: 'Rua da Demonstração, s/n',
  cep: null,
  category_id: '',
  category_name: null,
  delivery_enabled: true,
  pickup_enabled: true,
  notes: null,
}

let applications: StoreApplication[] = [DEMO_APPLICATION]
const listeners = new Set<() => void>()

const emit = () => listeners.forEach((l) => l())

export function listStoreApplications(): StoreApplication[] {
  return [...applications]
}

export function subscribeStoreApplications(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function findApplicationById(id: string): StoreApplication | undefined {
  return applications.find((a) => a.id === id)
}

/** MOCK de criação — apenas em memória (nada vai para localStorage ou rede). */
export async function submitStoreApplication(
  draft: StoreApplicationDraft,
): Promise<StoreApplication> {
  await new Promise((r) => setTimeout(r, 500))
  const created: StoreApplication = {
    ...draft,
    id: genId(),
    protocol: genProtocol(),
    status: 'recebida',
    created_at: new Date().toISOString(),
    rejection_reason: null,
    admin_note: null,
    linked_store_name: null,
  }
  applications = [created, ...applications]
  emit()
  return created
}

/** MOCK de transição de status pela administração. */
export async function updateApplicationStatus(
  id: string,
  status: StoreApplicationStatus,
  opts?: { rejection_reason?: string; admin_note?: string },
): Promise<StoreApplication> {
  await new Promise((r) => setTimeout(r, 300))
  if (status === 'rejeitada' && !opts?.rejection_reason?.trim()) {
    throw new Error('Justificativa é obrigatória para rejeitar a solicitação.')
  }
  applications = applications.map((a) =>
    a.id === id
      ? {
          ...a,
          status,
          rejection_reason:
            status === 'rejeitada' ? (opts?.rejection_reason?.trim() ?? null) : a.rejection_reason,
          admin_note: opts?.admin_note?.trim() ? opts.admin_note.trim() : a.admin_note,
        }
      : a,
  )
  emit()
  const updated = applications.find((a) => a.id === id)
  if (!updated) throw new Error('Candidatura não encontrada.')
  return updated
}

/** MOCK de "solicitar ativação" do fluxo guiado — BLOQUEADO por regra da rodada. */
export class ActivationLockedError extends Error {
  constructor() {
    super(
      'Solicitar a ativação da loja exige endpoint/permissão de escrita ainda não homologado. Disponível após homologação/liberação pela administração.',
    )
    this.name = 'ActivationLockedError'
  }
}

/** Nunca deve ser chamado pela UI enquanto a ativação estiver bloqueada. */
export async function requestStoreActivation(): Promise<never> {
  throw new ActivationLockedError()
}
