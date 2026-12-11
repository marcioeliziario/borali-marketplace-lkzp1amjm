import React, { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Circle,
  Clock,
  CreditCard,
  FolderTree,
  Info,
  Lock,
  Package,
  Rocket,
  Store as StoreIcon,
  Truck,
  Wallet,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import type { Product, Store, StoreCategory } from '@/types'
import { getStoreSettings } from '@/services/orders'
import { getMyStoreDues, type MerchantDues } from '@/services/dues'
import { formatBRL } from '@/lib/catalog'
import { findApplicationById, DEMO_APPLICATION_ID } from '@/lib/storeApplicationsMock'

/**
 * Fluxo guiado de integração inicial do lojista (8 passos).
 *
 * REGRAS DESTA RODADA:
 *  - Passos com escrita já permitida pelas regras atuais (categorias internas,
 *    produtos) reutilizam os editores do painel (CategoryManagerModal /
 *    ProductFormModal) via callbacks do MerchantDashboard.
 *  - Passos sem permissão de escrita do lojista (dados de `stores`, horários,
 *    taxas/pagamentos de `store_settings`) mostram os dados REAIS em leitura +
 *    nota "bloqueado — disponível após homologação".
 *  - Mensalidade: apenas consulta dos dados reais de merchant_dues; se não
 *    houver registro, "consulte a administração" — nunca valor fictício.
 *  - "Solicitar a ativação da loja": BLOQUEADO (pendente de backend).
 */

export type OnboardingStepId =
  | 'perfil'
  | 'horarios'
  | 'pagamentos'
  | 'entregas'
  | 'categorias'
  | 'produtos'
  | 'mensalidade'
  | 'ativacao'

interface Props {
  store: Store
  products: Product[]
  categories: StoreCategory[]
  onOpenProductForm: () => void
  onOpenCategoryManager: () => void
}

/** Nota padrão de passo bloqueado (pendência registrada). */
const LockedNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
    <Lock className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" aria-hidden="true" />
    <p className="text-[11px] text-amber-800">
      <strong>Bloqueado nesta fase:</strong> {children}{' '}
      <span className="text-amber-700">— disponível após homologação/liberação.</span>
    </p>
  </div>
)

const StepCard: React.FC<{
  icon: React.ElementType
  n: number
  title: string
  state: 'done' | 'pending' | 'locked'
  children: React.ReactNode
}> = ({ icon: Icon, n, title, state, children }) => (
  <Card className="border-slate-200">
    <CardContent className="p-5 space-y-3">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#1754AE] flex items-center justify-center shrink-0">
          <Icon className="w-4.5 h-4.5" aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wide">
            Passo {n} de 8
          </p>
          <h3 className="text-sm font-bold text-slate-900 truncate">{title}</h3>
        </div>
        {state === 'done' ? (
          <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
            <CheckCircle2 className="w-3 h-3 mr-1" aria-hidden="true" /> Concluído
          </Badge>
        ) : state === 'locked' ? (
          <Badge className="bg-amber-50 text-amber-700 border border-amber-200 text-[10px]">
            <Lock className="w-3 h-3 mr-1" aria-hidden="true" /> Bloqueado
          </Badge>
        ) : (
          <Badge className="bg-slate-100 text-slate-600 border border-slate-200 text-[10px]">
            <Circle className="w-3 h-3 mr-1" aria-hidden="true" /> Pendente
          </Badge>
        )}
      </div>
      {children}
    </CardContent>
  </Card>
)

const ReadRow: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="flex justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0">
    <span className="text-[11px] text-slate-500 shrink-0">{label}</span>
    <span className="text-[11px] font-medium text-slate-800 text-right break-words">
      {value || <span className="text-slate-400">—</span>}
    </span>
  </div>
)

export const MerchantOnboarding: React.FC<Props> = ({
  store,
  products,
  categories,
  onOpenProductForm,
  onOpenCategoryManager,
}) => {
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof getStoreSettings>>>(null)
  const [dues, setDues] = useState<MerchantDues[] | null>(null)

  useEffect(() => {
    let cancelled = false
    getStoreSettings(store.id)
      .then((s) => {
        if (!cancelled) setSettings(s)
      })
      .catch(() => {
        if (!cancelled) setSettings(null)
      })
    getMyStoreDues(store.id)
      .then((d) => {
        if (!cancelled) setDues(d)
      })
      .catch(() => {
        if (!cancelled) setDues(null)
      })
    return () => {
      cancelled = true
    }
  }, [store.id])

  // Candidatura vinculada à loja demo do mock (busca por id — o mock não expõe
  // busca por nome; o id do app demo é o ponto de ligação desta rodada).
  const demoApp = findApplicationById(DEMO_APPLICATION_ID)
  const activeProducts = products.filter((p) => p.status === 'active')
  const hours =
    typeof store.opening_hours === 'string'
      ? store.opening_hours
      : store.opening_hours
        ? Object.entries(store.opening_hours)
            .map(([d, h]) => `${d}: ${h}`)
            .join(' · ')
        : ''
  const lastDue = dues && dues.length > 0 ? dues[0] : null

  return (
    <div className="space-y-4" aria-labelledby="onboarding-title">
      <Alert className="border-blue-200 bg-blue-50">
        <Rocket className="h-4 w-4 text-[#1754AE]" />
        <AlertTitle id="onboarding-title" className="text-sm font-bold text-[#1754AE]">
          Integração inicial — {store.name}
        </AlertTitle>
        <AlertDescription className="text-xs text-blue-800">
          Complete os passos abaixo para deixar sua loja pronta. Passos com escrita permitida estão
          ativos; os que dependem de novas permissões aparecem como leitura + bloqueio,{' '}
          <strong>disponível após homologação</strong>.
        </AlertDescription>
      </Alert>

      {demoApp && (
        <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5" aria-hidden="true" />
          <span>
            Status da sua candidatura:{' '}
            <strong className="text-slate-700">{demoApp.protocol}</strong> (protocolo de
            demonstração) — aprovada pela administração no modo demonstração, sem registro oficial.
          </span>
        </p>
      )}

      {/* 1. Perfil comercial */}
      <StepCard
        icon={StoreIcon}
        n={1}
        title="Completar o perfil comercial"
        state={store.description ? 'done' : 'pending'}
      >
        <div className="rounded-lg border border-slate-200 px-3 py-1">
          <ReadRow label="Nome" value={store.name} />
          <ReadRow label="Nome fantasia" value={store.trade_name} />
          <ReadRow label="Descrição" value={store.description} />
          <ReadRow label="Telefone" value={store.phone} />
          <ReadRow label="WhatsApp" value={store.whatsapp} />
          <ReadRow
            label="Endereço"
            value={[store.address_street, store.address_number, store.address_neighborhood]
              .filter(Boolean)
              .join(', ')}
          />
        </div>
        <LockedNote>
          a edição dos dados de identidade da loja (coleção <code>stores</code>) exige permissão de
          escrita do lojista ainda não liberada.
        </LockedNote>
      </StepCard>

      {/* 2. Horários */}
      <StepCard
        icon={Clock}
        n={2}
        title="Configurar horários"
        state={hours ? 'pending' : 'pending'}
      >
        <div className="rounded-lg border border-slate-200 px-3 py-1">
          <ReadRow label="Horário cadastrado" value={hours} />
        </div>
        <LockedNote>
          a gravação de horários em <code>stores.opening_hours</code> é feita hoje pela
          administração.
        </LockedNote>
      </StepCard>

      {/* 3. Pagamentos */}
      <StepCard icon={CreditCard} n={3} title="Configurar pagamentos" state="pending">
        <div className="rounded-lg border border-slate-200 px-3 py-1">
          <ReadRow
            label="PIX"
            value={
              settings?.accepts_pix === undefined
                ? null
                : settings.accepts_pix
                  ? 'Aceito'
                  : 'Não aceito'
            }
          />
          <ReadRow
            label="Dinheiro"
            value={
              settings?.accepts_cash === undefined
                ? null
                : settings.accepts_cash
                  ? 'Aceito'
                  : 'Não aceito'
            }
          />
          <ReadRow
            label="Cartão na entrega"
            value={
              settings?.accepts_card_on_delivery === undefined
                ? null
                : settings.accepts_card_on_delivery
                  ? 'Aceito'
                  : 'Não aceito'
            }
          />
          <ReadRow
            label="Cartão online"
            value={
              settings?.accepts_card_online === undefined
                ? null
                : settings.accepts_card_online
                  ? 'Aceito'
                  : 'Não aceito'
            }
          />
          {!settings && (
            <p className="text-[11px] text-slate-400 py-2">
              Nenhuma configuração de pagamentos encontrada para esta loja (store_settings vazio).
            </p>
          )}
        </div>
        <LockedNote>
          os campos de pagamento de <code>store_settings</code> são gravados hoje apenas pela
          administração.
        </LockedNote>
      </StepCard>

      {/* 4. Entregas e retiradas */}
      <StepCard icon={Truck} n={4} title="Configurar entregas e retiradas" state="pending">
        <div className="rounded-lg border border-slate-200 px-3 py-1">
          <ReadRow
            label="Entrega"
            value={
              settings?.delivery_enabled === undefined
                ? null
                : settings.delivery_enabled
                  ? 'Atendida'
                  : 'Não atendida'
            }
          />
          <ReadRow
            label="Taxa de entrega"
            value={settings?.delivery_fee !== undefined ? formatBRL(settings.delivery_fee) : null}
          />
          <ReadRow
            label="Pedido mínimo"
            value={
              settings?.min_order_value !== undefined ? formatBRL(settings.min_order_value) : null
            }
          />
          <ReadRow
            label="Retirada"
            value={
              settings?.pickup_enabled === undefined
                ? null
                : settings.pickup_enabled
                  ? 'Disponível'
                  : 'Indisponível'
            }
          />
          {!settings && (
            <p className="text-[11px] text-slate-400 py-2">
              Nenhuma configuração de operação encontrada para esta loja (store_settings vazio).
            </p>
          )}
        </div>
        <LockedNote>
          taxas, mínimos e modalidades de <code>store_settings</code> são gravados hoje apenas pela
          administração.
        </LockedNote>
      </StepCard>

      {/* 5. Categorias internas */}
      <StepCard
        icon={FolderTree}
        n={5}
        title="Cadastrar categorias internas"
        state={categories.length > 0 ? 'done' : 'pending'}
      >
        <p className="text-xs text-slate-500">
          {categories.length > 0
            ? `${categories.length} categoria(s) já cadastrada(s): ${categories
                .slice(0, 5)
                .map((c) => c.name)
                .join(', ')}${categories.length > 5 ? '…' : ''}`
            : 'Nenhuma categoria interna ainda — crie a primeira para organizar seu catálogo.'}
        </p>
        <Button size="sm" variant="outline" onClick={onOpenCategoryManager} className="text-xs">
          <FolderTree className="w-3.5 h-3.5 mr-1" />
          Gerenciar categorias
        </Button>
      </StepCard>

      {/* 6. Primeiros produtos */}
      <StepCard
        icon={Package}
        n={6}
        title="Cadastrar os primeiros produtos"
        state={activeProducts.length > 0 ? 'done' : 'pending'}
      >
        <p className="text-xs text-slate-500">
          {activeProducts.length > 0
            ? `${activeProducts.length} produto(s) ativo(s) no catálogo.`
            : 'Nenhum produto ativo ainda — cadastre ao menos um para a loja abrir.'}
        </p>
        <Button
          size="sm"
          onClick={onOpenProductForm}
          className="bg-[#1754AE] hover:bg-[#12428C] text-white text-xs"
        >
          <Package className="w-3.5 h-3.5 mr-1" /> Cadastrar produto
        </Button>
      </StepCard>

      {/* 7. Mensalidade */}
      <StepCard icon={Wallet} n={7} title="Consultar a mensalidade" state="done">
        {lastDue ? (
          <div className="rounded-lg border border-slate-200 px-3 py-1">
            <ReadRow label="Mês de referência" value={lastDue.reference_month} />
            <ReadRow label="Valor" value={formatBRL(lastDue.amount)} />
            <ReadRow label="Vencimento" value={lastDue.due_date} />
            <ReadRow label="Status" value={lastDue.status} />
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2.5">
            <Info className="w-3.5 h-3.5 text-[#1754AE] mt-0.5 shrink-0" aria-hidden="true" />
            <p className="text-[11px] text-blue-800">
              Nenhuma cobrança registrada para sua loja ainda. O valor da mensalidade e as condições
              de pagamento: <strong>consulte a administração</strong> — os valores ainda não foram
              configurados.
            </p>
          </div>
        )}
      </StepCard>

      {/* 8. Ativação — BLOQUEADO */}
      <StepCard icon={Rocket} n={8} title="Solicitar a ativação da loja" state="locked">
        <p className="text-xs text-slate-500">
          Após concluir a configuração, a ativação no marketplace é feita pela administração Borali.
        </p>
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
          <XCircle className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" aria-hidden="true" />
          <p className="text-[11px] text-amber-800">
            <strong>Passo bloqueado:</strong> solicitar a ativação exige endpoint/coleção de
            ativação e permissão de escrita ainda não homologados —{' '}
            <strong>disponível após homologação/liberação</strong>. Pendência registrada: criar
            rota/coleção "solicitar ativação" (ex.: campo em <code>store_applications</code> ou
            coleção dedicada) e regra de escrita do lojista.
          </p>
        </div>
        <Button size="sm" disabled className="text-xs" aria-describedby="ativacao-bloqueada">
          <Lock className="w-3.5 h-3.5 mr-1" /> Solicitar ativação
        </Button>
        <span id="ativacao-bloqueada" className="sr-only">
          Bloqueado: disponível após homologação.
        </span>
      </StepCard>
    </div>
  )
}

export default MerchantOnboarding
