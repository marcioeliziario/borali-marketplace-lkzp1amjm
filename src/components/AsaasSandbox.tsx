import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import type { Store } from '@/types'
import { Button } from '@/components/ui/button'

const endpoint = '/backend/v1/asaas/borali/'
type Report = {
  state: string
  entitlement?: string
  allowed?: boolean
  amountCents?: number
  periods?: { date: string; status: string; paid: boolean }[]
  invoice?: string
  subscriptionStatus?: string
}
const labels: Record<string, string> = {
  linked: 'Assinatura mensal vinculada',
  inactive: 'Recorrência interrompida',
  review: 'Divergência financeira. Solicite revisão administrativa.',
  price_pending: 'Valor mensal ainda não definido.',
  configuration_pending: 'Configuração do servidor pendente.',
  document_pending: 'A administração precisa configurar o documento fictício da loja.',
  unlinked: 'Sem assinatura vinculada',
  creating_customer: 'Cadastro em conciliação. Consulte o Asaas.',
  creating_subscription: 'Criação em conciliação. Consulte o Asaas.',
  customer_ready: 'Cliente cadastrado. Falta criar a assinatura.',
  reconcile: 'Consulte o Asaas para confirmar o resultado da última operação.',
  existing_subscription: 'Já existe outra assinatura para este cliente.',
  due_pending: 'Confira valor e vencimento da mensalidade em aberto deste mês.',
  next_due_pending: 'Cadastre o próximo vencimento sem fatura emitida para reativar.',
  forbidden: 'Confira as permissões e a aprovação da loja.',
  disabled: 'Integração desligada.',
  pending: 'Aguardando confirmação de pagamento',
  current: 'Próxima mensalidade a vencer',
  active: 'Pagamento confirmado',
  exempt: 'Isenção administrativa',
  manual: 'Mensalidade paga manualmente',
  overdue: 'Mensalidade em atraso após a carência',
  grace: 'Mensalidade em carência',
  PENDING: 'Em aberto',
  OVERDUE: 'Vencida',
  REVIEW: 'Em revisão',
}

export function AdminSubscriptions({ stores }: { stores: Store[] }) {
  const [id, setId] = useState('')
  return (
    <section className="space-y-3 mb-6">
      <label className="block font-semibold" htmlFor="billing-store">
        Assinaturas dos lojistas · Sandbox
      </label>
      <select
        id="billing-store"
        className="rounded-md border bg-background p-2 w-full max-w-lg"
        value={id}
        onChange={(e) => setId(e.target.value)}
      >
        <option value="">Selecione uma loja para consultar ou gerenciar</option>
        {stores.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name} · {s.id}
          </option>
        ))}
      </select>
      {id && <AsaasSandbox key={id} storeId={id} />}
    </section>
  )
}

export default function AsaasSandbox({ storeId }: { storeId?: string }) {
  const [report, setReport] = useState<Report>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(true)
  useEffect(() => {
    let live = true
    pb.send<Report>(endpoint + 'status', { method: 'POST', body: { storeId }, requestKey: null })
      .then((r) => {
        if (live) setReport(r)
      })
      .catch(() => {
        if (live) setNotice('Não foi possível consultar a assinatura.')
      })
      .finally(() => {
        if (live) setBusy(false)
      })
    return () => {
      live = false
    }
  }, [storeId])
  async function run(action: string) {
    if (
      action === 'cancel' &&
      !window.confirm(
        'Interromper a recorrência e o acesso comercial? Faturas emitidas continuam existentes.',
      )
    )
      return
    setBusy(true)
    setNotice('')
    try {
      setReport(
        await pb.send<Report>(endpoint + action, {
          method: 'POST',
          body: { storeId },
          requestKey: null,
        }),
      )
    } catch (error) {
      const state = (error as { response?: Report }).response?.state
      setNotice(labels[state || 'reconcile'] || labels.reconcile)
      if (!state || state === 'reconcile') setReport(undefined)
    } finally {
      setBusy(false)
    }
  }
  const href = report?.invoice
  return (
    <section className="rounded-xl border bg-card p-4 space-y-3 text-sm">
      <h3 className="font-semibold">Asaas · Assinatura mensal de teste</h3>
      <p>Somente dados e cartão de teste. Sem comissão sobre vendas.</p>
      <div aria-live="polite" className="space-y-1">
        {busy && <p>Consultando…</p>}
        {notice && <p role="alert">{notice}</p>}
        {report && (
          <>
            <p className="font-medium">{labels[report.state] || labels.reconcile}</p>
            <p>
              {report.amountCents
                ? (report.amountCents / 100).toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  }) + ' por mês'
                : labels.price_pending}
            </p>
            <p>
              {labels[report.entitlement || '']} ·{' '}
              {report.allowed ? 'Acesso comercial liberado' : 'Acesso comercial restrito'}
            </p>
            {report.periods
              ?.slice()
              .reverse()
              .map((p) => (
                <p key={p.date}>
                  {p.date.split('-').reverse().join('/')} ·{' '}
                  {p.paid ? 'Pago' : labels[p.status] || p.status}
                </p>
              ))}
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => run('sync')}>
          Consultar Asaas
        </Button>
        {!!report?.amountCents && ['unlinked', 'customer_ready'].includes(report.state) && (
          <Button type="button" disabled={busy} onClick={() => run('subscribe')}>
            Assinar no Sandbox
          </Button>
        )}
        {report?.subscriptionStatus === 'ACTIVE' && (
          <Button type="button" variant="outline" disabled={busy} onClick={() => run('cancel')}>
            Cancelar recorrência
          </Button>
        )}
        {report?.subscriptionStatus === 'INACTIVE' && (
          <Button type="button" disabled={busy} onClick={() => run('reactivate')}>
            Reativar assinatura
          </Button>
        )}
        {href && /^https:\/\/sandbox\.asaas\.com\/i\/[\w-]+$/.test(href) && (
          <a className="underline" href={href} target="_blank" rel="noreferrer">
            Abrir fatura de teste
          </a>
        )}
      </div>
    </section>
  )
}
