import React, { useState } from 'react'
import { Loader2, MapPinPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CEP_MASK, applyMask } from '@/lib/masks'
import type { CustomerAddress } from '@/types/customer'

interface InlineAddressFormProps {
  saving: boolean
  onSave: (payload: Omit<CustomerAddress, 'id' | 'created' | 'updated' | 'user_id'>) => void
}

const emptyForm = {
  cep: '',
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city_name: '',
  state: '',
  reference: '',
}

type FormState = typeof emptyForm

/**
 * Formulário inline para cadastrar um novo endereço dentro do checkout.
 * Cria o registro via createAddress (coleção customer_addresses, dono-only).
 */
export const InlineAddressForm: React.FC<InlineAddressFormProps> = ({ saving, onSave }) => {
  const [form, setForm] = useState<FormState>(emptyForm)

  const set = (patch: Partial<FormState>) => setForm((prev) => ({ ...prev, ...patch }))

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave({ ...form, is_default: false })
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="rounded-xl border border-dashed border-[#1754AE]/40 bg-[#1754AE]/[0.03] p-4"
    >
      <p className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-[#1754AE]">
        <MapPinPlus className="h-4 w-4" aria-hidden="true" />
        Cadastrar novo endereço
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ck-cep">CEP</Label>
          <Input
            id="ck-cep"
            name="cep"
            inputMode="numeric"
            autoComplete="postal-code"
            placeholder="00000-000"
            className="max-w-[13ch]"
            value={form.cep}
            onChange={(e) => set({ cep: applyMask(e.target.value, CEP_MASK) })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ck-neighborhood">Bairro</Label>
          <Input
            id="ck-neighborhood"
            name="neighborhood"
            autoComplete="off"
            value={form.neighborhood}
            onChange={(e) => set({ neighborhood: e.target.value })}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="ck-street">
            Rua <span className="text-[#E63239]">*</span>
          </Label>
          <Input
            id="ck-street"
            name="street"
            required
            autoComplete="address-line1"
            value={form.street}
            onChange={(e) => set({ street: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ck-number">Número</Label>
          <Input
            id="ck-number"
            name="number"
            autoComplete="off"
            value={form.number}
            onChange={(e) => set({ number: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ck-complement">Complemento</Label>
          <Input
            id="ck-complement"
            name="complement"
            autoComplete="address-line2"
            value={form.complement}
            onChange={(e) => set({ complement: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ck-city">Cidade</Label>
          <Input
            id="ck-city"
            name="city_name"
            autoComplete="address-level2"
            defaultValue="Óbidos"
            value={form.city_name}
            onChange={(e) => set({ city_name: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ck-state">UF</Label>
          <Input
            id="ck-state"
            name="state"
            autoComplete="address-level1"
            autoCapitalize="characters"
            maxLength={2}
            className="max-w-[10ch]"
            value={form.state}
            onChange={(e) => set({ state: e.target.value.toUpperCase() })}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="ck-reference">Ponto de referência (opcional)</Label>
          <Input
            id="ck-reference"
            name="reference"
            autoComplete="off"
            value={form.reference}
            onChange={(e) => set({ reference: e.target.value })}
          />
        </div>
      </div>

      <Button type="submit" disabled={saving} className="mt-4 bg-[#1754AE] hover:bg-[#13468f]">
        {saving ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Salvando…
          </>
        ) : (
          'Salvar endereço'
        )}
      </Button>
    </form>
  )
}

export default InlineAddressForm
