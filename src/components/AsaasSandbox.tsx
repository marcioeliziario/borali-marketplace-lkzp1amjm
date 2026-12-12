import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import type { Store } from '@/types'
import { Button } from '@/components/ui/button'

const endpoint = '/backend/v1/asaas/borali/'
const plans: Record<string, string> = {
  MONTHLY: 'Mensal',
  QUARTERLY: 'Trimestral',
  SEMIANNUALLY: 'Semestral',
  YEARLY: 'Anual',
}
const money = (n: number) =>
  (n / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
type Metrics = { prices: Record<string, number>; mrr: number; arr: number }
type Report = {
  prices: Metrics['prices']
  cycle: string
  paidUntil: string
  state: string
  entitlement?: string
  allowed?: boolean
  amountCents?: number
  periods?: { cents: number; cycle: string; date: string; status: string; paid: boolean }[]
  invoice?: string
  subscriptionStatus?: string
}
const labels: Record<string, string> = {
  issued: 'A próxima competência já foi emitida. Confira a fatura antes de alterar.',
  change_pending: 'É preciso um período pago vigente e preço atualizado para trocar de plano.',
  linked: 'Assinatura vinculada',
  inactive: 'Recorrência interrompida',
  review: 'Divergência financeira. Solicite revisão administrativa.',
  price_pending: 'Preço atualizado. Consulte novamente antes de assinar.',
  configuration_pending: 'Configuração do servidor pendente.',
  document_pending: 'A administração precisa configurar o documento fictício da loja.',
  unlinked: 'Sem assinatura vinculada',
  creating_customer: 'Cadastro em conciliação. Consulte o Asaas.',
  creating_subscription: 'Criação em conciliação. Consulte o Asaas.',
  customer_ready: 'Cliente cadastrado. Falta criar a assinatura.',
  reconcile: 'Consulte o Asaas para confirmar o resultado da última operação.',
  existing_subscription: 'Já existe outra assinatura para este cliente.',
  due_pending: 'Confira valor e vencimento da mensalidade em aberto deste mês.',
  next_due_pending: 'Há uma fatura emitida. Confira antes de reativar.',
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
  const [metrics, setMetrics] = useState<Metrics>()
  const [feedback, setFeedback] = useState('')
  async function load(prices?: Metrics['prices']) {
    try {
      const result = await pb.send<Metrics>(endpoint + (prices ? 'prices' : 'metrics'), {
        method: 'POST',
        body: { prices },
        requestKey: null,
      })
      setMetrics(result)
      setFeedback(prices ? 'Preços salvos. Contratos existentes preservados.' : '')
      if (prices) setId('')
    } catch {
      setFeedback('Não foi possível atualizar os valores.')
    }
  }
  useEffect(() => {
    void load()
  }, [])
  return (
    <section className="space-y-3 mb-6">
      {metrics && (
        <div className="rounded-xl border bg-card p-4 space-y-3">
          <h3 className="font-semibold">Receita recorrente estimada · Sandbox</h3>
          <p>
            Mensal (MRR) {money(metrics.mrr)} · Anual (ARR) {money(metrics.arr)}
          </p>
          <button type="button" className="underline text-sm" onClick={() => load()}>
            Atualizar indicadores
          </button>
          <details>
            <summary className="cursor-pointer font-medium">Preços para novas contratações</summary>
            <form
              key={JSON.stringify(metrics.prices)}
              onSubmit={(e) => {
                e.preventDefault()
                const fields = new FormData(e.currentTarget)
                const prices = Object.fromEntries(
                  Object.keys(plans).map((c) => [c, Math.round(Number(fields.get(c)) * 100)]),
                )
                if (window.confirm('Salvar os preços para novas contratações e trocas de plano?'))
                  void load(prices)
              }}
            >
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 my-3">
                {Object.entries(plans).map(([c, label]) => (
                  <label key={c} className="text-sm">
                    {label} (R$)
                    <input
                      className="block border rounded-md p-2 w-full"
                      name={c}
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      defaultValue={(metrics.prices[c] / 100).toFixed(2)}
                    />
                  </label>
                ))}
              </div>
              <Button type="submit">Salvar preços</Button>
            </form>
          </details>
        </div>
      )}
      <p role="status">{feedback}</p>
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
  const [choice, setChoice] = useState('')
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
  const cycle = choice || report?.cycle || 'MONTHLY'
  async function run(action: string) {
    if (
      action === 'change' &&
      !window.confirm(
        'Alterar a próxima renovação para ' +
          plans[cycle] +
          ' por ' +
          money(report.prices[cycle]) +
          '?',
      )
    )
      return
    if (
      action === 'cancel' &&
      !window.confirm(
        'Cancelar a renovação e manter o acesso pelo período pago? Faturas emitidas continuam existentes.',
      )
    )
      return
    setBusy(true)
    setNotice('')
    try {
      setReport(
        await pb.send<Report>(endpoint + action, {
          method: 'POST',
          body: { storeId, cycle, expectedCents: report?.prices[cycle] },
          requestKey: null,
        }),
      )
      setChoice('')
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
      <h3 className="font-semibold">Asaas · Assinatura de teste</h3>
      <p>Somente dados e cartão de teste. Sem comissão sobre vendas.</p>
      <div aria-live="polite" className="space-y-1">
        {busy && <p>Consultando…</p>}
        {notice && <p role="alert">{notice}</p>}
        {report && (
          <>
            <p className="font-medium">{labels[report.state] || labels.reconcile}</p>
            {report.state !== 'unlinked' && (
              <p>
                Recorrência contratada · {plans[report.cycle]} · {money(report.amountCents)}
              </p>
            )}
            {report.paidUntil && (
              <p>
                Fim do período pago em {report.paidUntil.split('-').reverse().join('/')} (data
                exclusiva).
              </p>
            )}
            {(report.state === 'unlinked' || report.state === 'linked') && (
              <fieldset disabled={busy}>
                <legend className="font-medium pt-2">
                  {report.state === 'linked'
                    ? 'Plano para a próxima renovação'
                    : 'Escolha a periodicidade'}
                </legend>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 my-2">
                  {Object.entries(plans).map(([c, label]) => (
                    <label
                      key={c}
                      className={
                        'rounded-lg border p-3 cursor-pointer ' +
                        (cycle === c ? 'border-primary bg-primary/5' : '')
                      }
                    >
                      <input
                        type="radio"
                        name="cycle"
                        value={c}
                        checked={cycle === c}
                        onChange={() => setChoice(c)}
                      />{' '}
                      {label}
                      <strong className="block mt-1">{money(report.prices[c])}</strong>
                    </label>
                  ))}
                </div>
                <p>Pagamento integral antecipado e renovação automática. Sem período gratuito.</p>
                {report.state === 'linked' && cycle !== report.cycle && (
                  <Button type="button" onClick={() => run('change')}>
                    Alterar na renovação
                  </Button>
                )}
              </fieldset>
            )}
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
                  {p.paid ? 'Pago' : labels[p.status] || p.status} · {plans[p.cycle || 'MONTHLY']} ·{' '}
                  {money(p.cents || report.amountCents)}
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
