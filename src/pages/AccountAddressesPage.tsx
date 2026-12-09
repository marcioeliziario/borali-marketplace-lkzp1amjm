import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  MapPin,
  Pencil,
  Plus,
  Star,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { CustomerAddress } from '@/types/customer'
import {
  createAddress,
  deleteAddress,
  getMyAddresses,
  setDefaultAddress,
  updateAddress,
} from '@/services/customer'
import { formatCEP, formatPhoneBR } from '@/lib/masks'
import { cn } from '@/lib/utils'

type AddressFormState = {
  label: string
  street: string
  number: string
  complement: string
  neighborhood: string
  city_name: string
  state: string
  cep: string
  reference: string
  recipient_name: string
  recipient_phone: string
  is_default: boolean
}

const emptyForm: AddressFormState = {
  label: '',
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city_name: 'Óbidos',
  state: 'PA',
  cep: '',
  reference: '',
  recipient_name: '',
  recipient_phone: '',
  is_default: false,
}

interface AddressFormProps {
  value: AddressFormState
  onChange: (next: AddressFormState) => void
}

const AddressFields: React.FC<AddressFormProps> = ({ value, onChange }) => {
  const set = (patch: Partial<AddressFormState>) => onChange({ ...value, ...patch })

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Label htmlFor="addr-street">Rua / Avenida *</Label>
        <Input
          id="addr-street"
          value={value.street}
          onChange={(e) => set({ street: e.target.value })}
          placeholder="Ex.: Rua Manoel Florêncio"
          autoComplete="street-address"
        />
      </div>
      <div>
        <Label htmlFor="addr-number">Número</Label>
        <Input
          id="addr-number"
          value={value.number}
          onChange={(e) => set({ number: e.target.value })}
          inputMode="numeric"
          placeholder="123"
        />
      </div>
      <div>
        <Label htmlFor="addr-complement">Complemento</Label>
        <Input
          id="addr-complement"
          value={value.complement}
          onChange={(e) => set({ complement: e.target.value })}
          placeholder="Apto / Bloco / Sala"
        />
      </div>
      <div>
        <Label htmlFor="addr-neighborhood">Bairro</Label>
        <Input
          id="addr-neighborhood"
          value={value.neighborhood}
          onChange={(e) => set({ neighborhood: e.target.value })}
          placeholder="Ex.: Centro"
        />
      </div>
      <div>
        <Label htmlFor="addr-cep">CEP</Label>
        <Input
          id="addr-cep"
          value={value.cep}
          onChange={(e) => set({ cep: formatCEP(e.target.value) })}
          inputMode="numeric"
          autoComplete="postal-code"
          placeholder="00000-000"
        />
      </div>
      <div>
        <Label htmlFor="addr-city">Cidade</Label>
        <Input
          id="addr-city"
          value={value.city_name}
          onChange={(e) => set({ city_name: e.target.value })}
        />
      </div>
      <div>
        <Label htmlFor="addr-state">UF</Label>
        <Input
          id="addr-state"
          value={value.state}
          onChange={(e) => set({ state: e.target.value.toUpperCase().slice(0, 2) })}
          maxLength={2}
        />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="addr-reference">Ponto de referência</Label>
        <Input
          id="addr-reference"
          value={value.reference}
          onChange={(e) => set({ reference: e.target.value })}
          placeholder="Ex.: ao lado da farmácia"
        />
      </div>
      <div>
        <Label htmlFor="addr-recipient">Quem recebe</Label>
        <Input
          id="addr-recipient"
          value={value.recipient_name}
          onChange={(e) => set({ recipient_name: e.target.value })}
          autoComplete="off"
        />
      </div>
      <div>
        <Label htmlFor="addr-recipient-phone">Telefone de contato</Label>
        <Input
          id="addr-recipient-phone"
          value={value.recipient_phone}
          onChange={(e) => set({ recipient_phone: formatPhoneBR(e.target.value) })}
          inputMode="tel"
          autoComplete="off"
          placeholder="(00) 00000-0000"
        />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="addr-label">Apelido do endereço</Label>
        <Input
          id="addr-label"
          value={value.label}
          onChange={(e) => set({ label: e.target.value })}
          placeholder="Ex.: Casa, Trabalho"
        />
      </div>
      <label className="sm:col-span-2 flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={value.is_default}
          onChange={(e) => set({ is_default: e.target.checked })}
          className="h-4 w-4 accent-[#1754AE]"
        />
        <span className="text-sm">Definir como endereço principal</span>
      </label>
    </div>
  )
}

export const AccountAddressesPage: React.FC = () => {
  const { citySlug: routeCitySlug } = useParams<{ citySlug: string }>()
  const navigate = useNavigate()
  const { user, isLoading } = useAuth()
  const { toast } = useToast()

  const citySlug = routeCitySlug || 'obidos'
  const homePath = `/${citySlug}`
  const accountPath = `/${citySlug}/conta`

  const [addresses, setAddresses] = useState<CustomerAddress[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<CustomerAddress | null>(null)
  const [form, setForm] = useState<AddressFormState>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<CustomerAddress | null>(null)
  const [showHelp, setShowHelp] = useState(false)

  useEffect(() => {
    if (isLoading) return
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(accountPath)}`, { replace: true })
    }
  }, [isLoading, user, navigate, accountPath])

  const loadAddresses = useCallback(async () => {
    if (!user) return
    setLoadingList(true)
    try {
      const list = await getMyAddresses()
      setAddresses(list)
    } catch (err) {
      toast({
        title: 'Falha ao carregar endereços',
        description: String(err),
        variant: 'destructive',
      })
    } finally {
      setLoadingList(false)
    }
  }, [user, toast])

  useEffect(() => {
    loadAddresses()
  }, [loadAddresses])

  const openCreate = () => {
    setEditing(null)
    setForm({ ...emptyForm, recipient_name: user?.name || '', recipient_phone: user?.phone || '' })
    setDialogOpen(true)
  }

  const openEdit = (addr: CustomerAddress) => {
    setEditing(addr)
    setForm({
      label: addr.label || '',
      street: addr.street,
      number: addr.number || '',
      complement: addr.complement || '',
      neighborhood: addr.neighborhood || '',
      city_name: addr.city_name || 'Óbidos',
      state: addr.state || 'PA',
      cep: addr.cep || '',
      reference: addr.reference || '',
      recipient_name: addr.recipient_name || '',
      recipient_phone: addr.recipient_phone || '',
      is_default: !!addr.is_default,
    })
    setDialogOpen(true)
  }

  const handleSave = async () => {
    if (!form.street.trim()) {
      toast({ title: 'Informe a rua do endereço', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      if (editing) {
        await updateAddress(editing.id, { ...form })
        toast({ title: 'Endereço atualizado' })
      } else {
        await createAddress({ ...form })
        toast({ title: 'Endereço cadastrado' })
      }
      setDialogOpen(false)
      await loadAddresses()
    } catch (err: any) {
      toast({
        title: 'Falha ao salvar endereço',
        description: err?.message || String(err),
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    setSaving(true)
    try {
      await deleteAddress(confirmDelete.id)
      toast({ title: 'Endereço excluído' })
      setConfirmDelete(null)
      await loadAddresses()
    } catch (err: any) {
      toast({
        title: 'Falha ao excluir',
        description: err?.message || String(err),
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleSetDefault = async (addr: CustomerAddress) => {
    try {
      await setDefaultAddress(addr.id)
      toast({ title: 'Endereço principal atualizado' })
      await loadAddresses()
    } catch (err: any) {
      toast({
        title: 'Falha ao definir principal',
        description: err?.message || String(err),
        variant: 'destructive',
      })
    }
  }

  const sorted = useMemo(
    () => [...addresses].sort((a, b) => Number(b.is_default) - Number(a.is_default)),
    [addresses],
  )

  if (isLoading || !user) return null

  return (
    <div className="min-h-dvh bg-[#F5F7FA]">
      <div className="mx-auto max-w-3xl px-4 py-6 pb-24 md:pb-6">
        <Link
          to={accountPath}
          className="inline-flex items-center gap-1 text-sm text-[#1754AE] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para Minha Conta
        </Link>

        <div className="mt-4 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#172033]">Meus endereços</h1>
            <p className="mt-1 text-sm text-slate-500">
              Cadastre onde você costuma receber seus pedidos.
            </p>
          </div>
          <Button onClick={openCreate} className="bg-[#1754AE] hover:bg-[#13468f] shrink-0">
            <Plus className="h-4 w-4" />
            Novo endereço
          </Button>
        </div>

        {loadingList ? (
          <div className="mt-6 space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-28 rounded-xl bg-slate-200/60 animate-pulse" />
            ))}
          </div>
        ) : sorted.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <MapPin className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 font-medium text-slate-700">Nenhum endereço cadastrado</p>
            <p className="mt-1 text-sm text-slate-500">
              Cadastre um endereço para agilizar seus pedidos.
            </p>
            <Button
              onClick={openCreate}
              variant="outline"
              className="mt-4 border-[#1754AE] text-[#1754AE] hover:bg-[#1754AE]/5"
            >
              <Plus className="h-4 w-4" />
              Cadastrar endereço
            </Button>
          </div>
        ) : (
          <ul className="mt-6 space-y-3">
            {sorted.map((addr) => (
              <li
                key={addr.id}
                className={cn(
                  'rounded-2xl border bg-white p-4 shadow-sm',
                  addr.is_default
                    ? 'border-[#1754AE] ring-1 ring-[#1754AE]/20'
                    : 'border-slate-200',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-[#172033]">
                        {addr.label || 'Endereço'}
                      </span>
                      {addr.is_default && (
                        <Badge className="bg-[#1754AE] text-white hover:bg-[#1754AE]">
                          <Star className="h-3 w-3" />
                          Principal
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-slate-600 break-words">
                      {addr.street}
                      {addr.number ? `, ${addr.number}` : ''}
                      {addr.complement ? ` — ${addr.complement}` : ''}
                    </p>
                    <p className="text-sm text-slate-600">
                      {[addr.neighborhood, addr.city_name, addr.state].filter(Boolean).join(' · ')}
                      {addr.cep ? ` · CEP ${addr.cep}` : ''}
                    </p>
                    {addr.reference && (
                      <p className="mt-0.5 text-xs text-slate-500">Ref.: {addr.reference}</p>
                    )}
                    {addr.recipient_name && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        Recebe: {addr.recipient_name}
                        {addr.recipient_phone ? ` · ${addr.recipient_phone}` : ''}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {!addr.is_default && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleSetDefault(addr)}
                      className="border-[#1754AE] text-[#1754AE] hover:bg-[#1754AE]/5"
                    >
                      <Check className="h-4 w-4" />
                      Tornar principal
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openEdit(addr)}
                    className="border-slate-300 text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil className="h-4 w-4" />
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmDelete(addr)}
                    className="border-[#E63239]/40 text-[#E63239] hover:bg-[#E63239]/5"
                  >
                    <Trash2 className="h-4 w-4" />
                    Excluir
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <button
          type="button"
          onClick={() => setShowHelp((v) => !v)}
          className="mt-6 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"
        >
          {showHelp ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          O que é endereço principal?
        </button>
        {showHelp && (
          <p className="mt-2 rounded-xl bg-white border border-slate-200 p-3 text-sm text-slate-600">
            O endereço principal é sugerido automaticamente no checkout das próximas atualizações.
            Você pode alterar quando quiser.
          </p>
        )}
      </div>

      {/* Modal criar/editar */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar endereço' : 'Novo endereço'}</DialogTitle>
            <DialogDescription>
              Campos com * são obrigatórios. Os demais ajudam o entregador a chegar até você.
            </DialogDescription>
          </DialogHeader>
          <AddressFields value={form} onChange={setForm} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button
              onClick={handleSave}
              disabled={saving}
              className="bg-[#1754AE] hover:bg-[#13468f]"
            >
              {saving ? 'Salvando…' : 'Salvar endereço'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal excluir */}
      <Dialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Excluir endereço</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir "{confirmDelete?.label || confirmDelete?.street}"? Essa
              ação não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)} disabled={saving}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={saving}>
              {saving ? 'Excluindo…' : 'Excluir'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default AccountAddressesPage
