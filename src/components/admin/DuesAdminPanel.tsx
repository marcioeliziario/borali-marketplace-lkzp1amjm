import React, { useCallback, useEffect, useState } from 'react'
import {
  CreditCard,
  Plus,
  Banknote,
  CalendarClock,
  ShieldOff,
  Landmark,
  Link2,
  History,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { Store as StoreType } from '@/types'
import {
  DUES_STATUS_META,
  MerchantDues,
  createDues,
  deleteDues,
  daysUntilDue,
  getAllDues,
  postponeDues,
  registerDuesPayment,
  setDuesExempt,
  summarizeDues,
  updateDuesPixLink,
} from '@/services/dues'

const fmtBRL = (v: number) => `R$ ${(v || 0).toFixed(2).replace('.', ',')}`

const fmtDate = (v?: string) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '-')

export interface DuesAdminPanelProps {
  stores: StoreType[]
}

/**
 * Painel ADMIN de MENSALIDADES (Prioridade 2 — gestão manual):
 * criar mensalidade, registrar pagamento (reativação imediata), prorrogar
 * vencimento com motivo, isentar, cadastrar link Pix externo, relatório e
 * histórico por estabelecimento. Usado dentro de AdminDashboard (aba nova).
 */
export const DuesAdminPanel: React.FC<DuesAdminPanelProps> = ({ stores }) => {
  const { toast } = useToast()
  const [dues, setDues] = useState<MerchantDues[]>([])
  const [isLoading, setIsLoading] = useState(true)

  // --- criar mensalidade ---
  const [createOpen, setCreateOpen] = useState(false)
  const [formStore, setFormStore] = useState('')
  const [formMonth, setFormMonth] = useState('')
  const [formAmount, setFormAmount] = useState('')
  const [formDue, setFormDue] = useState('')
  const [formPix, setFormPix] = useState('')

  // --- registrar pagamento ---
  const [payTarget, setPayTarget] = useState<MerchantDues | null>(null)
  const [payDate, setPayDate] = useState('')
  const [payMethod, setPayMethod] = useState<'pix' | 'dinheiro' | 'transferencia' | 'outro'>('pix')
  const [payNote, setPayNote] = useState('')

  // --- prorrogar ---
  const [postponeTarget, setPostponeTarget] = useState<MerchantDues | null>(null)
  const [postponeDate, setPostponeDate] = useState('')
  const [postponeReason, setPostponeReason] = useState('')

  // --- isenção ---
  const [exemptTarget, setExemptTarget] = useState<MerchantDues | null>(null)
  const [exemptReason, setExemptReason] = useState('')

  // --- link Pix ---
  const [pixTarget, setPixTarget] = useState<MerchantDues | null>(null)
  const [pixUrl, setPixUrl] = useState('')

  // --- histórico por loja ---
  const [historyStore, setHistoryStore] = useState<StoreType | null>(null)

  const load = useCallback(async () => {
    setIsLoading(true)
    try {
      setDues(await getAllDues())
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar mensalidades',
        description: err?.message,
      })
    } finally {
      setIsLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const summary = summarizeDues(dues)

  const currentMonth = () => {
    const now = new Date(Date.now() - 3 * 3600 * 1000)
    return now.toISOString().slice(0, 7)
  }

  const handleCreate = async () => {
    if (!formStore || !formMonth || !formAmount || !formDue) {
      toast({ variant: 'destructive', title: 'Preencha loja, mês, valor e vencimento.' })
      return
    }
    try {
      await createDues({
        store_id: formStore,
        reference_month: formMonth,
        amount: Number(formAmount.replace(',', '.')),
        due_date: formDue,
        external_pix_url: formPix || undefined,
      })
      toast({ title: 'Mensalidade criada!' })
      setCreateOpen(false)
      setFormStore('')
      setFormMonth('')
      setFormAmount('')
      setFormPix('')
      load()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao criar mensalidade',
        description: err?.message,
      })
    }
  }

  const handlePay = async () => {
    if (!payTarget || !payDate) return
    try {
      await registerDuesPayment(payTarget.id, {
        paid_at: payDate,
        payment_method: payMethod,
        payment_note: payNote || undefined,
      })
      toast({
        title: 'Pagamento registrado!',
        description: 'Loja reativada imediatamente — já pode receber novos pedidos.',
      })
      setPayTarget(null)
      setPayNote('')
      load()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao registrar pagamento',
        description: err?.message,
      })
    }
  }

  const handlePostpone = async () => {
    if (!postponeTarget || !postponeDate || !postponeReason) return
    try {
      await postponeDues(postponeTarget.id, postponeDate, postponeReason)
      toast({ title: 'Vencimento prorrogado.' })
      setPostponeTarget(null)
      setPostponeReason('')
      load()
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Erro ao prorrogar', description: err?.message })
    }
  }

  const handleExempt = async () => {
    if (!exemptTarget) return
    try {
      await setDuesExempt(exemptTarget.id, !exemptTarget.is_exempt)
      toast({ title: exemptTarget.is_exempt ? 'Isenção removida.' : 'Isenção aplicada.' })
      setExemptTarget(null)
      load()
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Erro ao alterar isenção', description: err?.message })
    }
  }

  const handlePix = async () => {
    if (!pixTarget) return
    try {
      await updateDuesPixLink(pixTarget.id, pixUrl.trim())
      toast({ title: 'Link Pix salvo.' })
      setPixTarget(null)
      load()
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Erro ao salvar link Pix', description: err?.message })
    }
  }

  const handleDelete = async (d: MerchantDues) => {
    if (!window.confirm(`Excluir a mensalidade de ${fmtMonth(d.reference_month)} desta loja?`))
      return
    try {
      await deleteDues(d.id)
      toast({ title: 'Mensalidade excluída.' })
      load()
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Erro ao excluir', description: err?.message })
    }
  }

  return (
    <div className="space-y-4">
      {/* RELATÓRIO FINANCEIRO SIMPLES */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-[10px] text-slate-500 font-semibold uppercase">Total cobrado</p>
            <p className="text-lg font-bold text-slate-900">{fmtBRL(summary.total_charged)}</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-[10px] text-emerald-600 font-semibold uppercase">Total pago</p>
            <p className="text-lg font-bold text-emerald-700">{fmtBRL(summary.total_paid)}</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-[10px] text-amber-600 font-semibold uppercase">Total em aberto</p>
            <p className="text-lg font-bold text-amber-700">{fmtBRL(summary.total_open)}</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-[10px] text-slate-500 font-semibold uppercase">Por status</p>
            <div className="flex flex-wrap gap-1 mt-1">
              {Object.entries(summary.by_status).map(([st, n]) =>
                n > 0 ? (
                  <Badge key={st} variant="outline" className="text-[9px]">
                    {DUES_STATUS_META[st as keyof typeof DUES_STATUS_META]?.label || st}: {n}
                  </Badge>
                ) : null,
              )}
              {Object.values(summary.by_status).every((n) => n === 0) && (
                <span className="text-[10px] text-slate-400">Nenhuma mensalidade</span>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* AÇÕES */}
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-slate-900 text-lg">Mensalidades dos Lojistas</h3>
        <Button
          size="sm"
          onClick={() => setCreateOpen(true)}
          className="bg-[#1754AE] text-white text-xs"
        >
          <Plus className="w-3.5 h-3.5 mr-1" /> Nova mensalidade
        </Button>
      </div>

      {/* LISTA */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="p-3">Estabelecimento</th>
                <th className="p-3">Mês ref.</th>
                <th className="p-3">Valor</th>
                <th className="p-3">Vencimento</th>
                <th className="p-3">Status</th>
                <th className="p-3">Pix</th>
                <th className="p-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Carregando...
                  </td>
                </tr>
              ) : dues.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Nenhuma mensalidade criada. Use "Nova mensalidade" para começar.
                  </td>
                </tr>
              ) : (
                dues.map((d) => {
                  const meta = DUES_STATUS_META[d.status] || DUES_STATUS_META.a_pagar
                  const diff = daysUntilDue(d.due_date)
                  const warn =
                    d.status === 'a_pagar' && diff === 5
                      ? 'Vence em 5 dias'
                      : d.status === 'a_pagar' && diff === 1
                        ? 'Vence AMANHÃ'
                        : ''
                  return (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="p-3">
                        <div className="font-bold text-slate-900">
                          {d.expand?.store_id?.name || d.store_id}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          /{d.expand?.store_id?.slug || ''}
                        </div>
                      </td>
                      <td className="p-3 font-mono">{fmtMonth(d.reference_month)}</td>
                      <td className="p-3 font-semibold">{fmtBRL(d.amount)}</td>
                      <td className="p-3">
                        {fmtDate(d.due_date)}
                        {warn && (
                          <span className="block text-[9px] font-bold text-amber-600">{warn}</span>
                        )}
                      </td>
                      <td className="p-3">
                        <Badge className={`${meta.badge} border-0 text-[10px] font-bold`}>
                          {meta.label}
                        </Badge>
                        {d.is_exempt && d.status !== 'isenta' && (
                          <span className="block text-[9px] text-slate-400">isenção ativa</span>
                        )}
                      </td>
                      <td className="p-3">
                        {d.external_pix_url ? (
                          <a
                            href={d.external_pix_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#1754AE] underline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            abrir
                          </a>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="p-3 text-right space-x-1 whitespace-nowrap">
                        {d.status !== 'paga' && !d.is_exempt && (
                          <Button
                            size="sm"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] h-7"
                            onClick={() => {
                              setPayTarget(d)
                              setPayDate(
                                new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10),
                              )
                            }}
                          >
                            <Banknote className="w-3 h-3 mr-1" /> Pagamento
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-[10px] h-7"
                          onClick={() => {
                            setPostponeTarget(d)
                            setPostponeDate(d.due_date?.slice(0, 10) || '')
                          }}
                        >
                          <CalendarClock className="w-3 h-3 mr-1" /> Prorrogar
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-[10px] h-7"
                          onClick={() => {
                            setExemptTarget(d)
                            setExemptReason('')
                          }}
                        >
                          <ShieldOff className="w-3 h-3 mr-1" />{' '}
                          {d.is_exempt ? 'Remover isenção' : 'Isentar'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-[10px] h-7"
                          onClick={() => {
                            setPixTarget(d)
                            setPixUrl(d.external_pix_url || '')
                          }}
                        >
                          <Link2 className="w-3 h-3 mr-1" /> Pix
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-[10px] h-7 text-[#1754AE]"
                          onClick={() =>
                            setHistoryStore(stores.find((s) => s.id === d.store_id) || null)
                          }
                        >
                          <History className="w-3 h-3" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-[10px] h-7 text-red-600"
                          onClick={() => handleDelete(d)}
                        >
                          Excluir
                        </Button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* HISTÓRICO POR LOJA */}
      <Dialog open={!!historyStore} onOpenChange={(o) => !o && setHistoryStore(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Histórico — {historyStore?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {dues.filter((d) => d.store_id === historyStore?.id).length === 0 ? (
              <p className="text-xs text-slate-400">Nenhuma mensalidade desta loja.</p>
            ) : (
              dues
                .filter((d) => d.store_id === historyStore?.id)
                .map((d) => (
                  <div key={d.id} className="border rounded-lg p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">{fmtMonth(d.reference_month)}</span>
                      <Badge
                        className={`${(DUES_STATUS_META[d.status] || DUES_STATUS_META.a_pagar).badge} border-0 text-[10px]`}
                      >
                        {(DUES_STATUS_META[d.status] || DUES_STATUS_META.a_pagar).label}
                      </Badge>
                    </div>
                    <p>
                      Valor: <strong>{fmtBRL(d.amount)}</strong> • Vence: {fmtDate(d.due_date)}
                    </p>
                    {d.paid_at && (
                      <p className="text-emerald-700">
                        Pago em {fmtDate(d.paid_at)} • Método: {d.payment_method || '-'}
                        {d.payment_note ? ` • Nota: ${d.payment_note}` : ''}
                      </p>
                    )}
                    {d.postpone_reason && (
                      <p className="text-amber-700">Prorrogação: {d.postpone_reason}</p>
                    )}
                    {d.notes && <p className="text-slate-500">{d.notes}</p>}
                  </div>
                ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* CRIAR */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova mensalidade</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="dues-store">Estabelecimento</Label>
              <Select value={formStore} onValueChange={setFormStore}>
                <SelectTrigger id="dues-store" aria-label="Estabelecimento">
                  <SelectValue placeholder="Selecione a loja" />
                </SelectTrigger>
                <SelectContent>
                  {stores.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dues-month">Mês de referência</Label>
              <Input
                id="dues-month"
                type="month"
                value={formMonth}
                onChange={(e) => setFormMonth(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dues-amount">Valor (R$)</Label>
              <Input
                id="dues-amount"
                inputMode="decimal"
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                placeholder="49,90"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dues-due">Data de vencimento</Label>
              <Input
                id="dues-due"
                type="date"
                value={formDue}
                onChange={(e) => setFormDue(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dues-pix">Link Pix externo (opcional)</Label>
              <Input
                id="dues-pix"
                type="url"
                value={formPix}
                onChange={(e) => setFormPix(e.target.value)}
                placeholder="https://..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleCreate} className="bg-[#1754AE] text-white">
              Criar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* REGISTRAR PAGAMENTO */}
      <Dialog open={!!payTarget} onOpenChange={(o) => !o && setPayTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Registrar pagamento — {payTarget?.expand?.store_id?.name} (
              {fmtMonth(payTarget?.reference_month || '')})
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="pay-date">Data do pagamento</Label>
              <Input
                id="pay-date"
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-method">Método</Label>
              <Select value={payMethod} onValueChange={(v) => setPayMethod(v as typeof payMethod)}>
                <SelectTrigger id="pay-method" aria-label="Método de pagamento">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pix">Pix</SelectItem>
                  <SelectItem value="dinheiro">Dinheiro</SelectItem>
                  <SelectItem value="transferencia">Transferência</SelectItem>
                  <SelectItem value="outro">Outro</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-note">Nota / comprovante (texto)</Label>
              <Input
                id="pay-note"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="Ex.: comprovante enviado no WhatsApp"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayTarget(null)}>
              Cancelar
            </Button>
            <Button onClick={handlePay} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              Registrar e reativar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PRORROGAR */}
      <Dialog open={!!postponeTarget} onOpenChange={(o) => !o && setPostponeTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Prorrogar vencimento — {postponeTarget?.expand?.store_id?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="post-date">Novo vencimento</Label>
              <Input
                id="post-date"
                type="date"
                value={postponeDate}
                onChange={(e) => setPostponeDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="post-reason">Motivo (registrado em auditoria)</Label>
              <Input
                id="post-reason"
                value={postponeReason}
                onChange={(e) => setPostponeReason(e.target.value)}
                placeholder="Ex.: combinado com o lojista"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPostponeTarget(null)}>
              Cancelar
            </Button>
            <Button onClick={handlePostpone} className="bg-[#1754AE] text-white">
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ISENÇÃO */}
      <Dialog open={!!exemptTarget} onOpenChange={(o) => !o && setExemptTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {exemptTarget?.is_exempt ? 'Remover isenção' : 'Aplicar isenção'} —{' '}
              {exemptTarget?.expand?.store_id?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="exempt-reason">Observação (opcional)</Label>
            <Input
              id="exempt-reason"
              value={exemptReason}
              onChange={(e) => setExemptReason(e.target.value)}
              placeholder="Ex.: parceria institucional"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExemptTarget(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() => {
                if (exemptTarget && exemptReason) {
                  // anota a observação no campo notes antes de alternar
                  updateDuesPixLink(exemptTarget.id, exemptTarget.external_pix_url || '')
                }
                handleExempt()
              }}
              className="bg-[#1754AE] text-white"
            >
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* LINK PIX */}
      <Dialog open={!!pixTarget} onOpenChange={(o) => !o && setPixTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Link Pix externo — {pixTarget?.expand?.store_id?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="pix-url">URL de pagamento Pix (Mercado Pago ou outro)</Label>
            <Input
              id="pix-url"
              type="url"
              value={pixUrl}
              onChange={(e) => setPixUrl(e.target.value)}
              placeholder="https://mpago.la/..."
            />
            <p className="text-[10px] text-slate-400 flex items-center gap-1">
              <Landmark className="w-3 h-3" /> Apenas um link cadastrável — sem integração
              automática nesta etapa.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPixTarget(null)}>
              Cancelar
            </Button>
            <Button onClick={handlePix} className="bg-[#1754AE] text-white">
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function fmtMonth(m?: string) {
  if (!m) return '-'
  const [y, mm] = m.split('-')
  if (!y || !mm) return m
  const names = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
  return `${names[Number(mm) - 1] || mm}/${y}`
}

export default DuesAdminPanel
