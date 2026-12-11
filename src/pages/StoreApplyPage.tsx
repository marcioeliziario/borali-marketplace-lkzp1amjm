import React, { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ClipboardList, Info, Loader2, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DemoModeBanner } from '@/components/public/DemoModeBanner'
import { getCities, getCategories } from '@/services/api'
import { applyMask, CEP_MASK, formatPhoneBR } from '@/lib/masks'
import type { City, Category } from '@/types'
import {
  submitStoreApplication,
  type StoreApplicationDraft,
  type StoreApplication,
} from '@/lib/storeApplicationsMock'
import { StoreApplyConfirmation } from '@/components/public/StoreApplyConfirmation'

/**
 * Formulário de solicitação de cadastro de estabelecimento.
 *
 * IMPORTANTE (regra da rodada): o envio NÃO escreve no banco — cria um
 * registro mock em memória (src/lib/storeApplicationsMock.ts). A nota de
 * pendência está visível no rodapé do formulário. Escrita real fica
 * pendente de homologação (coleção store_applications).
 */

type FormState = {
  trade_name: string
  legal_name: string
  doc_type: 'cpf' | 'cnpj'
  doc_number: string
  responsible_name: string
  phone: string
  whatsapp: string
  email: string
  city_id: string
  address: string
  cep: string
  category_id: string
  delivery_enabled: boolean
  pickup_enabled: boolean
  notes: string
  accept_terms: boolean
}

const EMPTY: FormState = {
  trade_name: '',
  legal_name: '',
  doc_type: 'cnpj',
  doc_number: '',
  responsible_name: '',
  phone: '',
  whatsapp: '',
  email: '',
  city_id: '',
  address: '',
  cep: '',
  category_id: '',
  delivery_enabled: true,
  pickup_enabled: false,
  notes: '',
  accept_terms: false,
}

const maskDoc = (type: 'cpf' | 'cnpj', v: string) => {
  const digits = v.replace(/\D/g, '').slice(0, type === 'cpf' ? 11 : 14)
  if (type === 'cpf') {
    return digits
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
  }
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2')
}

export const StoreApplyPage: React.FC = () => {
  const navigate = useNavigate()
  const [form, setForm] = useState<FormState>(EMPTY)
  const [cities, setCities] = useState<City[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loadingData, setLoadingData] = useState(true)
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({})
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState<StoreApplication | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([getCities(), getCategories()])
      .then(([c, cat]) => {
        if (cancelled) return
        setCities(c)
        setCategories(cat)
      })
      .catch(() => {
        // Dados públicos de apoio; o formulário segue utilizável (mock) sem eles.
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  const cityOptions = useMemo(() => cities, [cities])
  const categoryOptions = useMemo(() => categories, [categories])

  const validate = (): boolean => {
    const e: Partial<Record<keyof FormState, string>> = {}
    if (!form.trade_name.trim()) e.trade_name = 'Informe o nome comercial.'
    if (!form.doc_number.replace(/\D/g, '')) e.doc_number = 'Informe o CPF ou CNPJ.'
    else if (form.doc_type === 'cpf' && form.doc_number.replace(/\D/g, '').length !== 11)
      e.doc_number = 'CPF deve ter 11 dígitos.'
    else if (form.doc_type === 'cnpj' && form.doc_number.replace(/\D/g, '').length !== 14)
      e.doc_number = 'CNPJ deve ter 14 dígitos.'
    if (!form.responsible_name.trim()) e.responsible_name = 'Informe o nome do responsável.'
    if (!form.phone.replace(/\D/g, '')) e.phone = 'Informe o telefone.'
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))
      e.email = 'Informe um e-mail válido.'
    if (!form.city_id) e.city_id = 'Selecione a cidade.'
    if (!form.address.trim()) e.address = 'Informe o endereço do estabelecimento.'
    if (!form.category_id) e.category_id = 'Selecione a categoria do estabelecimento.'
    if (!form.delivery_enabled && !form.pickup_enabled)
      e.delivery_enabled = 'Marque ao menos uma modalidade (entrega ou retirada).'
    if (!form.accept_terms) e.accept_terms = 'É necessário aceitar os termos de utilização.'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault()
    if (!validate()) return
    setSubmitting(true)
    try {
      const draft: StoreApplicationDraft = {
        trade_name: form.trade_name.trim(),
        legal_name: form.legal_name.trim() || null,
        doc_type: form.doc_type,
        doc_number: form.doc_number.replace(/\D/g, ''),
        responsible_name: form.responsible_name.trim(),
        phone: form.phone.trim(),
        whatsapp: form.whatsapp.trim() || null,
        email: form.email.trim(),
        city_id: form.city_id,
        city_name: cities.find((c) => c.id === form.city_id)?.name ?? null,
        address: form.address.trim(),
        cep: form.cep.replace(/\D/g, '') || null,
        category_id: form.category_id,
        category_name: categories.find((c) => c.id === form.category_id)?.name ?? null,
        delivery_enabled: form.delivery_enabled,
        pickup_enabled: form.pickup_enabled,
        notes: form.notes.trim() || null,
      }
      // MOCK: grava apenas em memória (recarregar a página perde o registro).
      const created = await submitStoreApplication(draft)
      setSubmitted(created)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setSubmitting(false)
    }
  }

  if (submitted) {
    return <StoreApplyConfirmation application={submitted} />
  }

  // ===== FORMULÁRIO =====
  const err = (k: keyof FormState) =>
    errors[k] ? (
      <p className="text-[11px] text-red-600 mt-1" role="alert">
        {errors[k]}
      </p>
    ) : null

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#F5F7FA] py-8">
      <div className="max-w-2xl mx-auto px-4 space-y-4">
        <DemoModeBanner />
        <div>
          <Link to="/venda-no-borali" className="text-xs text-[#1754AE] hover:underline">
            ← Venda no Borali
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 mt-2 flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-[#1754AE]" aria-hidden="true" />
            Solicitação de cadastro
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Preencha os dados do estabelecimento. A administração analisa cada solicitação antes de
            aprovar.
          </p>
        </div>

        <Alert className="border-amber-200 bg-amber-50">
          <Info className="h-4 w-4 text-amber-600" />
          <AlertTitle className="text-xs font-semibold text-amber-800">
            Formulário de demonstração — use dados fictícios
          </AlertTitle>
          <AlertDescription className="text-[11px] text-amber-700">
            NÃO informe dados pessoais reais (CPF/CNPJ, telefone, e-mail, endereço): este formulário
            é uma demonstração e nada é enviado ou gravado — os valores ficam apenas na memória
            desta sessão e desaparecem ao recarregar a página. A versão real do formulário será
            publicada após homologação da coleção de candidaturas.
          </AlertDescription>
        </Alert>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Identificação */}
          <Card className="border-slate-200">
            <CardContent className="p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Identificação</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="trade_name">Nome comercial *</Label>
                  <Input
                    id="trade_name"
                    value={form.trade_name}
                    onChange={(e) => set('trade_name', e.target.value)}
                    autoComplete="organization"
                    aria-invalid={!!errors.trade_name}
                  />
                  {err('trade_name')}
                </div>
                <div>
                  <Label htmlFor="legal_name">Razão social (se aplicável)</Label>
                  <Input
                    id="legal_name"
                    value={form.legal_name}
                    onChange={(e) => set('legal_name', e.target.value)}
                    autoComplete="off"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-4">
                <div>
                  <Label htmlFor="doc_type">Tipo de documento *</Label>
                  <Select
                    value={form.doc_type}
                    onValueChange={(v) => set('doc_type', v as 'cpf' | 'cnpj')}
                  >
                    <SelectTrigger id="doc_type" className="w-[130px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cnpj">CNPJ</SelectItem>
                      <SelectItem value="cpf">CPF</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="doc_number">{form.doc_type === 'cpf' ? 'CPF *' : 'CNPJ *'}</Label>
                  <Input
                    id="doc_number"
                    value={form.doc_number}
                    onChange={(e) => set('doc_number', maskDoc(form.doc_type, e.target.value))}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={form.doc_type === 'cpf' ? '000.000.000-00' : '00.000.000/0000-00'}
                    aria-invalid={!!errors.doc_number}
                  />
                  {err('doc_number')}
                </div>
              </div>

              <div>
                <Label htmlFor="responsible_name">Nome do responsável *</Label>
                <Input
                  id="responsible_name"
                  value={form.responsible_name}
                  onChange={(e) => set('responsible_name', e.target.value)}
                  placeholder="Nome fictício (demonstração)"
                  autoComplete="name"
                  aria-invalid={!!errors.responsible_name}
                />
                {err('responsible_name')}
              </div>
            </CardContent>
          </Card>

          {/* Contatos */}
          <Card className="border-slate-200">
            <CardContent className="p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Contatos</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="phone">Telefone *</Label>
                  <Input
                    id="phone"
                    value={form.phone}
                    onChange={(e) => set('phone', formatPhoneBR(e.target.value))}
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="(00) 00000-0000"
                    aria-invalid={!!errors.phone}
                  />
                  {err('phone')}
                </div>
                <div>
                  <Label htmlFor="whatsapp">WhatsApp</Label>
                  <Input
                    id="whatsapp"
                    value={form.whatsapp}
                    onChange={(e) => set('whatsapp', formatPhoneBR(e.target.value))}
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="(00) 00000-0000"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="email">E-mail *</Label>
                <Input
                  id="email"
                  type="email"
                  value={form.email}
                  onChange={(e) => set('email', e.target.value)}
                  placeholder="exemplo@ficticio.com"
                  autoComplete="email"
                  aria-invalid={!!errors.email}
                />
                {err('email')}
              </div>
            </CardContent>
          </Card>

          {/* Localização */}
          <Card className="border-slate-200">
            <CardContent className="p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Localização e categoria</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="city">Cidade *</Label>
                  <Select
                    value={form.city_id}
                    onValueChange={(v) => set('city_id', v)}
                    disabled={loadingData}
                  >
                    <SelectTrigger id="city" aria-invalid={!!errors.city_id}>
                      <SelectValue placeholder={loadingData ? 'Carregando...' : 'Selecione'} />
                    </SelectTrigger>
                    <SelectContent>
                      {cityOptions.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name} - {c.state}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {err('city_id')}
                </div>
                <div>
                  <Label htmlFor="category">Categoria do estabelecimento *</Label>
                  <Select
                    value={form.category_id}
                    onValueChange={(v) => set('category_id', v)}
                    disabled={loadingData}
                  >
                    <SelectTrigger id="category" aria-invalid={!!errors.category_id}>
                      <SelectValue placeholder={loadingData ? 'Carregando...' : 'Selecione'} />
                    </SelectTrigger>
                    <SelectContent>
                      {categoryOptions.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {err('category_id')}
                </div>
              </div>
              <div>
                <Label htmlFor="address">Endereço *</Label>
                <Textarea
                  id="address"
                  value={form.address}
                  onChange={(e) => set('address', e.target.value)}
                  rows={2}
                  autoComplete="street-address"
                  aria-invalid={!!errors.address}
                />
                {err('address')}
              </div>
              <div>
                <Label htmlFor="cep">CEP</Label>
                <Input
                  id="cep"
                  value={form.cep}
                  onChange={(e) => set('cep', applyMask(e.target.value, CEP_MASK))}
                  inputMode="numeric"
                  autoComplete="postal-code"
                />
              </div>
            </CardContent>
          </Card>

          {/* Modalidades */}
          <Card className="border-slate-200">
            <CardContent className="p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Modalidades de venda</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  htmlFor="delivery_enabled"
                  className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 cursor-pointer hover:bg-slate-50"
                >
                  <Checkbox
                    id="delivery_enabled"
                    checked={form.delivery_enabled}
                    onCheckedChange={(v) => set('delivery_enabled', v === true)}
                  />
                  <span className="text-xs font-medium text-slate-800">Entrega a domicílio</span>
                </label>
                <label
                  htmlFor="pickup_enabled"
                  className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 cursor-pointer hover:bg-slate-50"
                >
                  <Checkbox
                    id="pickup_enabled"
                    checked={form.pickup_enabled}
                    onCheckedChange={(v) => set('pickup_enabled', v === true)}
                  />
                  <span className="text-xs font-medium text-slate-800">Retirada no local</span>
                </label>
              </div>
              {err('delivery_enabled')}
              <p className="text-[10px] text-slate-400">
                As regras finais de entrega/retirada (taxas e mínimos) são configuradas na
                integração inicial, na coleção store_settings.
              </p>
            </CardContent>
          </Card>

          {/* Termos + observações */}
          <Card className="border-slate-200">
            <CardContent className="p-5 space-y-4">
              <div>
                <Label htmlFor="notes">Observações (opcional)</Label>
                <Textarea
                  id="notes"
                  value={form.notes}
                  onChange={(e) => set('notes', e.target.value)}
                  rows={2}
                  placeholder="Horário de funcionamento previsto, detalhes da operação, etc."
                />
              </div>
              <div>
                <div className="flex items-start gap-2 rounded-lg border border-slate-200 p-3">
                  <Checkbox
                    id="accept_terms"
                    checked={form.accept_terms}
                    onCheckedChange={(v) => set('accept_terms', v === true)}
                    aria-invalid={!!errors.accept_terms}
                  />
                  <div>
                    <Label htmlFor="accept_terms" className="text-xs font-normal cursor-pointer">
                      Aceito os termos de utilização do Borali Marketplace *
                    </Label>
                    <p className="text-[10px] text-amber-700 mt-1">
                      O documento de termos ainda será publicado pela administração — aceite aqui
                      como compromisso; vínculo oficial pendente de configuração.
                    </p>
                  </div>
                </div>
                {err('accept_terms')}
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              type="submit"
              disabled={submitting}
              className="bg-[#1754AE] hover:bg-[#12428C] text-white"
            >
              {submitting ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
              Enviar solicitação
            </Button>
            <Button type="button" variant="outline" onClick={() => navigate('/venda-no-borali')}>
              Cancelar
            </Button>
          </div>
          <p className="text-[10px] text-slate-400 flex items-center gap-1 pb-6">
            <Lock className="w-3 h-3" aria-hidden="true" />
            <span>
              Demonstração: nenhum dado sai do navegador (sem banco, sem rede, sem armazenamento
              local). Escrita real disponível após homologação.
            </span>
            <Badge variant="outline" className="text-[9px] ml-1">
              demo
            </Badge>
          </p>
        </form>
      </div>
    </div>
  )
}

export default StoreApplyPage
