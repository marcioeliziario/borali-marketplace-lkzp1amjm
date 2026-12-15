import React, { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Bike,
  CreditCard,
  Loader2,
  MapPin,
  Minus,
  Plus,
  QrCode,
  ShoppingBag,
  Store as StoreIcon,
  Trash2,
  User,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { useCity } from '@/contexts/CityContext'
import { useCart, lineUnitPrice } from '@/contexts/CartContext'
import { getMyAddresses, createAddress } from '@/services/customer'
import { createOrder, newIdempotencyKey } from '@/services/orders'
import type { CustomerAddress } from '@/types/customer'
import type { Store } from '@/types'
import { formatBRL } from '@/lib/catalog'
import { InlineAddressForm } from '@/components/checkout/InlineAddressForm'
import { getStoreBySlug } from '@/services/api'

const FULFILLMENT = [
  {
    value: 'delivery',
    label: 'Entrega',
    hint: 'Receba no endereço selecionado',
  },
  {
    value: 'pickup',
    label: 'Retirada no estabelecimento',
    hint: 'Você busca o pedido na loja',
  },
] as const

type FulfillmentValue = (typeof FULFILLMENT)[number]['value']

type PaymentMethodValue = 'pix' | 'cash' | 'card_on_delivery'

const PAYMENT_META: Record<
  PaymentMethodValue,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  cash: { label: 'Dinheiro', icon: Banknote },
  pix: { label: 'Pix (direto ao estabelecimento)', icon: QrCode },
  card_on_delivery: { label: 'Cartão na entrega', icon: CreditCard },
}

const emptyAddressForm = {
  label: '',
  cep: '',
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city_name: '',
  state: '',
  reference: '',
}

type AddressFormState = typeof emptyAddressForm

const CheckoutPage: React.FC = () => {
  const { citySlug } = useParams<{ citySlug: string }>()
  const navigate = useNavigate()
  const { toast } = useToast()
  const { user, isLoading: authLoading } = useAuth()
  const { selectedCity } = useCity()
  const { cartStore, items, updateQuantity, removeItem } = useCart()

  const city = citySlug || selectedCity?.slug || 'obidos'

  const [store, setStore] = useState<Store | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [addresses, setAddresses] = useState<CustomerAddress[]>([])
  const [addressesLoaded, setAddressesLoaded] = useState(false)
  const [selectedAddressId, setSelectedAddressId] = useState('')
  const [showNewAddress, setShowNewAddress] = useState(false)
  const [savingAddress, setSavingAddress] = useState(false)

  const [fulfillment, setFulfillment] = useState<FulfillmentValue>('delivery')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodValue | ''>('')
  const [changeFor, setChangeFor] = useState('')
  const [customerNote, setCustomerNote] = useState('')
  const [submitAttempted, setSubmitAttempted] = useState(false)
  const [showPayload, setShowPayload] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const storeId = cartStore?.id || ''
  const storeFromCart = cartStore

  // A loja vem do carrinho (um estabelecimento por carrinho) — resolve por slug.
  useEffect(() => {
    if (!storeFromCart?.slug) {
      setStore(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    getStoreBySlug(city, storeFromCart.slug)
      .then((data) => {
        if (cancelled) return
        setStore(data)
        setLoading(false)
      })
      .catch((err: any) => {
        if (cancelled) return
        setLoadError(err?.message || String(err))
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [storeFromCart?.slug, city])

  // Endereços do usuário autenticado (dono-only).
  useEffect(() => {
    if (!user) {
      setAddresses([])
      setAddressesLoaded(true)
      return
    }
    let cancelled = false
    getMyAddresses()
      .then((list) => {
        if (cancelled) return
        setAddresses(list)
        setAddressesLoaded(true)
        const preferred = list.find((a) => a.is_default) || list[0]
        if (preferred) setSelectedAddressId((prev) => prev || preferred.id)
      })
      .catch(() => {
        if (!cancelled) setAddressesLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [user])

  const deliveryFee = fulfillment === 'delivery' ? Number(store?.delivery_fee) || 0 : 0
  const subtotal = useMemo(
    () => items.reduce((acc, item) => acc + lineUnitPrice(item) * item.quantity, 0),
    [items],
  )
  const total = subtotal + deliveryFee

  // Previsão: só quando o lojista preencheu o texto público estimated_time.
  const estimatedTime = (store?.estimated_time || '').trim()

  // Formas de pagamento: apenas as que a loja aceita (flags públicas de stores).
  const acceptedMethods = useMemo<PaymentMethodValue[]>(() => {
    const list: PaymentMethodValue[] = []
    if (store?.accepts_pix) list.push('pix')
    if (store?.accepts_cash) list.push('cash')
    if (store?.accepts_card_on_delivery) list.push('card_on_delivery')
    return list
  }, [store?.accepts_pix, store?.accepts_cash, store?.accepts_card_on_delivery])

  // Limpa a seleção se a loja não aceita mais o método escolhido.
  useEffect(() => {
    if (paymentMethod && acceptedMethods.length > 0 && !acceptedMethods.includes(paymentMethod)) {
      setPaymentMethod('')
      setChangeFor('')
    }
  }, [acceptedMethods, paymentMethod])

  // Obrigatórios: entrega exige endereço; retirada dispensa; pagamento sempre.
  const needsAddress = fulfillment === 'delivery'
  const selectedAddress = addresses.find((a) => a.id === selectedAddressId) || null
  const addressError = submitAttempted && needsAddress && !selectedAddress
  const paymentError = submitAttempted && !paymentMethod
  const profileIncomplete = !user?.name?.trim() || !user?.phone?.trim()
  const showProfileWarning = submitAttempted && profileIncomplete

  const changeValue = changeFor.trim() ? Number(changeFor.replace(',', '.')) : null
  const changeInvalid =
    paymentMethod === 'cash' &&
    changeValue !== null &&
    !Number.isNaN(changeValue) &&
    changeValue < total

  const minOrderValue = Number(store?.min_order_value) || 0
  const belowMinimum = minOrderValue > 0 && subtotal < minOrderValue

  const canFinish =
    items.length > 0 &&
    !loading &&
    !loadError &&
    (!needsAddress || !!selectedAddress) &&
    !!paymentMethod &&
    !changeInvalid

  // Payload usado somente para o pedido fictício do ambiente restrito de homologação.
  const orderPayload = useMemo(() => ({
    store_id: storeId,
    idempotency_key: newIdempotencyKey(),
    items: items.map((item) => ({
      product_id: item.product.id,
      quantity: item.quantity,
      variation_key: item.selection?.variationKey || undefined,
      complement_ids: item.selection?.complementOptions || undefined,
    })),
    fulfillment_type: fulfillment,
    payment_method: paymentMethod || undefined,
    delivery_address:
      needsAddress && selectedAddress
        ? {
            street: selectedAddress.street,
            number: selectedAddress.number || '',
            neighborhood: selectedAddress.neighborhood || '',
            complement: selectedAddress.complement || '',
            reference: selectedAddress.reference || '',
            cep: selectedAddress.cep || '',
            city_name: selectedAddress.city_name || '',
            state: selectedAddress.state || '',
          }
        : undefined,
    pickup_name: fulfillment === 'pickup' ? user?.name || '' : undefined,
    customer_note: customerNote || undefined,
  }), [storeId, items, fulfillment, paymentMethod, needsAddress, selectedAddress, customerNote, user?.name])

  // Payload montado SÓ para conferência em DEV — nunca é enviado.
  const debugPayload = useMemo(() => {
    if (!import.meta.env.DEV) return null
    return {
      store_id: storeId,
      idempotency_key: '(gerada por tentativa, ex.: crypto.randomUUID())',
      items: items.map((item) => ({
        product_id: item.product.id,
        quantity: item.quantity,
        variation_key: item.selection?.variationKey || undefined,
        complement_ids: item.selection?.complementOptions || undefined,
        line_note: undefined,
      })),
      fulfillment_type: fulfillment,
      payment_method: paymentMethod || undefined,
      delivery_address:
        needsAddress && selectedAddress
          ? {
              street: selectedAddress.street,
              number: selectedAddress.number || '',
              neighborhood: selectedAddress.neighborhood || '',
              complement: selectedAddress.complement || '',
              reference: selectedAddress.reference || '',
              cep: selectedAddress.cep || '',
              city_name: selectedAddress.city_name || '',
              state: selectedAddress.state || '',
            }
          : undefined,
      pickup_name: fulfillment === 'pickup' ? user?.name || '' : undefined,
      pickup_notes: undefined,
      customer_note: customerNote || undefined,
    }
  }, [
    storeId,
    items,
    fulfillment,
    paymentMethod,
    needsAddress,
    selectedAddress,
    customerNote,
    user?.name,
  ])

  if (!authLoading && !user) {
    return (
      <div className="min-h-dvh bg-[#F5F7FA]">
        <div className="mx-auto max-w-md px-4 py-16 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-bold text-[#172033]">Entre para finalizar o pedido</h1>
          <p className="mt-2 text-sm text-slate-500">
            O checkout usa seus endereços cadastrados — entre na sua conta para continuar. Seu
            carrinho é preservado durante o login.
          </p>
          <Button asChild className="mt-6 bg-[#1754AE] hover:bg-[#13468f]">
            <Link to={`/login?next=${encodeURIComponent(`/${city}/checkout`)}`}>Entrar</Link>
          </Button>
          <Button asChild variant="outline" className="mt-3 w-full border-[#1754AE] text-[#1754AE]">
            <Link to={`/${city}`}>Continuar comprando</Link>
          </Button>
          <Button asChild variant="ghost" className="mt-2 w-full text-slate-500">
            <Link to={`/${city}`}>Voltar ao início</Link>
          </Button>
        </div>
      </div>
    )
  }

  if (loading || (authLoading && !user)) {
    return (
      <div className="min-h-dvh bg-[#F5F7FA] py-8 px-4">
        <div className="mx-auto max-w-3xl space-y-4">
          <Skeleton className="h-16 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      </div>
    )
  }

  if (loadError || !store || items.length === 0 || !cartStore) {
    return (
      <div className="min-h-dvh bg-[#F5F7FA]">
        <div className="mx-auto max-w-md px-4 py-16 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-bold text-[#172033]">
            {items.length === 0
              ? 'Seu carrinho está vazio'
              : 'Não foi possível carregar o checkout'}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            {items.length === 0
              ? 'Adicione produtos de uma loja para montar seu pedido.'
              : 'Tente recarregar a página. Seu carrinho continua salvo.'}
          </p>
          <Button asChild className="mt-6 bg-[#1754AE] hover:bg-[#13468f]">
            <Link to={`/${city}`}>Voltar ao início</Link>
          </Button>
        </div>
      </div>
    )
  }

  const handleSaveAddress = async (
    payload: Omit<CustomerAddress, 'id' | 'user_id' | 'created' | 'updated'>,
  ) => {
    setSavingAddress(true)
    try {
      const created = await createAddress(payload)
      setAddresses((prev) => [...prev, created])
      setSelectedAddressId(created.id)
      setShowNewAddress(false)
      toast({ title: 'Endereço salvo', description: 'Endereço cadastrado com sucesso.' })
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar endereço',
        description: err?.message || 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSavingAddress(false)
    }
  }

  const handleConfirm = async () => {
    setSubmitAttempted(true)
    if (!canFinish || submitting) return
    setSubmitting(true)
    try {
      const response = await createOrder(orderPayload)
      toast({ title: 'Pedido fictício confirmado', description: `Pedido ${response.order.order_number} criado na homologação.` })
      navigate(`/${city}/pedidos/${response.order.id}`)
    } catch (err: any) {
      toast({ title: 'Não foi possível confirmar', description: err?.message || 'Tente novamente.', variant: 'destructive' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-dvh bg-[#F5F7FA] py-8 px-4 pb-24">
      <div className="mx-auto max-w-6xl">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar
        </button>

        <h1 className="mt-2 text-lg font-bold text-slate-900">Finalizar pedido</h1>
        <p className="text-xs text-slate-500">
          Confira os itens e informe como você quer receber (ou retirar) seu pedido.
        </p>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-5">
          {/* COLUNA ESQUERDA (formulários) */}
          <div className="lg:col-span-3 space-y-6">
            {/* 1 + 2: Revisão do carrinho + identificação do estabelecimento */}
            <Card className="rounded-2xl border-slate-200 shadow-sm">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1754AE] flex items-center justify-center font-bold">
                      <StoreIcon className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Pedido para:</p>
                      <h3 className="font-bold text-sm text-slate-900">{store.name}</h3>
                    </div>
                  </div>
                  <Link to={`/${city}/${store.slug}`}>
                    <Button variant="outline" size="sm" className="text-xs">
                      Ver Catálogo
                    </Button>
                  </Link>
                </div>

                <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
                  {items.map((item) => {
                    const unitPrice = lineUnitPrice(item)
                    return (
                      <div
                        key={item.lineId}
                        className="py-3 flex items-start justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-xs text-slate-900">
                              {item.product.name}
                            </h4>
                            {item.product.is_demo && (
                              <Badge
                                variant="outline"
                                className="text-[9px] bg-red-50 text-red-700 border-red-200"
                              >
                                DEMO
                              </Badge>
                            )}
                          </div>
                          {item.selection?.variationName && (
                            <p className="text-[11px] text-slate-500">
                              {item.selection.variationName}
                            </p>
                          )}
                          {(item.selection?.complementNames?.length ?? 0) > 0 && (
                            <p className="text-[11px] text-slate-400">
                              + {item.selection!.complementNames!.join(', ')}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-400">
                            {formatBRL(unitPrice)} por {item.product.unit || 'un'}
                          </p>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1.5 bg-slate-100 rounded-lg p-1">
                            <button
                              type="button"
                              aria-label={`Diminuir quantidade de ${item.product.name}`}
                              onClick={() => updateQuantity(item.lineId, item.quantity - 1)}
                              className="w-6 h-6 rounded bg-white text-slate-700 flex items-center justify-center hover:bg-slate-200"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="text-xs font-bold w-6 text-center">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Aumentar quantidade de ${item.product.name}`}
                              onClick={() => updateQuantity(item.lineId, item.quantity + 1)}
                              className="w-6 h-6 rounded bg-[#1754AE] text-white flex items-center justify-center hover:bg-[#12428C]"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="font-bold text-xs text-slate-900 w-16 text-right">
                            {formatBRL(unitPrice * item.quantity)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remover ${item.product.name} do carrinho`}
                            onClick={() => removeItem(item.lineId)}
                            className="w-7 h-7 rounded text-red-500 hover:bg-red-50 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </CardContent>
            </Card>

            {/* 3 + 4: Entrega vs retirada + endereço */}
            <Card className="rounded-2xl border-slate-200 shadow-sm">
              <CardContent className="p-4 space-y-4">
                <h3 className="font-bold text-sm text-slate-900">Como você quer receber?</h3>
                <RadioGroup
                  value={fulfillment}
                  onValueChange={(v) => setFulfillment(v as FulfillmentValue)}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  {FULFILLMENT.map((option) => (
                    <Label
                      key={option.value}
                      htmlFor={`fulfillment-${option.value}`}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                        fulfillment === option.value
                          ? 'border-[#1754AE] bg-[#1754AE]/[0.04]'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <RadioGroupItem
                        value={option.value}
                        id={`fulfillment-${option.value}`}
                        className="mt-0.5"
                      />
                      <span className="space-y-0.5">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                          {option.value === 'delivery' ? (
                            <Bike className="h-3.5 w-3.5 text-[#1754AE]" />
                          ) : (
                            <ShoppingBag className="h-3.5 w-3.5 text-[#1754AE]" />
                          )}
                          {option.label}
                        </span>
                        <span className="block text-[11px] text-slate-500">{option.hint}</span>
                      </span>
                    </Label>
                  ))}
                </RadioGroup>

                {needsAddress && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-semibold text-xs text-slate-700">Endereço de entrega</h4>
                      <button
                        type="button"
                        onClick={() => setShowNewAddress((v) => !v)}
                        className="text-xs font-semibold text-[#1754AE] hover:underline"
                      >
                        {showNewAddress ? 'Cancelar' : '+ Novo endereço'}
                      </button>
                    </div>

                    {addressesLoaded && addresses.length === 0 && !showNewAddress && (
                      <p className="text-xs text-slate-500">
                        Você ainda não tem endereços cadastrados. Use “+ Novo endereço”.
                      </p>
                    )}

                    {addresses.length > 0 && !showNewAddress && (
                      <RadioGroup
                        value={selectedAddressId}
                        onValueChange={setSelectedAddressId}
                        className="space-y-2"
                      >
                        {addresses.map((address) => {
                          const active = address.id === selectedAddressId
                          return (
                            <Label
                              key={address.id}
                              htmlFor={`addr-${address.id}`}
                              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                                active
                                  ? 'border-[#1754AE] bg-[#1754AE]/[0.04]'
                                  : 'border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <RadioGroupItem
                                value={address.id}
                                id={`addr-${address.id}`}
                                className="mt-0.5"
                              />
                              <span className="text-xs text-slate-700">
                                <span className="block font-semibold text-slate-900">
                                  {address.label || 'Endereço'}
                                  {address.is_default && (
                                    <Badge
                                      variant="outline"
                                      className="ml-2 text-[9px] bg-blue-50 text-[#1754AE] border-blue-200"
                                    >
                                      Principal
                                    </Badge>
                                  )}
                                </span>
                                <span className="block text-[11px] text-slate-500">
                                  {address.street}
                                  {address.number ? `, ${address.number}` : ''}
                                  {address.neighborhood ? ` — ${address.neighborhood}` : ''}
                                </span>
                                {address.complement && (
                                  <span className="block text-[11px] text-slate-400">
                                    Compl.: {address.complement}
                                  </span>
                                )}
                              </span>
                            </Label>
                          )
                        })}
                      </RadioGroup>
                    )}

                    {(showNewAddress || addresses.length === 0) && (
                      <InlineAddressForm saving={savingAddress} onSave={handleSaveAddress} />
                    )}

                    {addressError && (
                      <p className="text-xs text-[#E63239] flex items-center gap-1" role="alert">
                        <AlertCircle className="h-3.5 w-3.5" />
                        Selecione ou cadastre um endereço de entrega.
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* 7 + 8: Pagamento + troco */}
            <Card className="rounded-2xl border-slate-200 shadow-sm">
              <CardContent className="p-4 space-y-4">
                <h3 className="font-bold text-sm text-slate-900">Forma de pagamento</h3>
                {acceptedMethods.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Esta loja ainda não configurou formas de pagamento — fale com o estabelecimento.
                  </p>
                ) : (
                  <RadioGroup
                    value={paymentMethod}
                    onValueChange={(v) => setPaymentMethod(v as PaymentMethodValue)}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-3"
                  >
                    {acceptedMethods.map((method) => {
                      const meta = PAYMENT_META[method]
                      const active = paymentMethod === method
                      return (
                        <Label
                          key={method}
                          htmlFor={`pay-${method}`}
                          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                            active
                              ? 'border-[#1754AE] bg-[#1754AE]/[0.04]'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <RadioGroupItem value={method} id={`pay-${method}`} className="mt-0.5" />
                          <span className="space-y-0.5">
                            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                              <meta.icon className="h-3.5 w-3.5 text-[#1754AE]" />
                              {meta.label}
                            </span>
                          </span>
                        </Label>
                      )
                    })}
                  </RadioGroup>
                )}

                {paymentMethod === 'cash' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="change-for">Troco para quanto? (opcional)</Label>
                    <Input
                      id="change-for"
                      inputMode="decimal"
                      placeholder={`Ex.: ${Math.ceil(total / 5) * 5}`}
                      value={changeFor}
                      onChange={(e) => setChangeFor(e.target.value)}
                      className="max-w-[18ch]"
                      aria-invalid={changeInvalid}
                    />
                    {changeInvalid && (
                      <p className="text-xs text-[#E63239] flex items-center gap-1" role="alert">
                        <AlertCircle className="h-3.5 w-3.5" />
                        O valor do troco deve ser maior ou igual ao total ({formatBRL(total)}).
                      </p>
                    )}
                  </div>
                )}

                {paymentError && (
                  <p className="text-xs text-[#E63239] flex items-center gap-1" role="alert">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Escolha uma forma de pagamento.
                  </p>
                )}
              </CardContent>
            </Card>

            {/* 9: Observações do cliente */}
            <Card className="rounded-2xl border-slate-200 shadow-sm">
              <CardContent className="p-4 space-y-2">
                <Label htmlFor="customer-note">Observações do pedido (opcional)</Label>
                <Textarea
                  id="customer-note"
                  placeholder="Ex.: entregar na portaria, casa com portão azul…"
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  rows={3}
                />
              </CardContent>
            </Card>
          </div>

          {/* COLUNA DIREITA (resumo) */}
          <div className="lg:col-span-2">
            <div className="lg:sticky lg:top-6 space-y-4">
              {/* 10: Resumo financeiro */}
              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardContent className="p-4 space-y-3 text-xs">
                  <h3 className="font-bold text-sm text-slate-900">Resumo do pedido</h3>
                  <div className="flex justify-between text-slate-500">
                    <span>Subtotal dos produtos</span>
                    <span>{formatBRL(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Taxa de entrega</span>
                    <span>{fulfillment === 'delivery' ? formatBRL(deliveryFee) : '—'}</span>
                  </div>
                  {fulfillment === 'pickup' && (
                    <p className="text-[11px] text-slate-400">
                      Retirada no estabelecimento — sem taxa de entrega.
                    </p>
                  )}
                  {estimatedTime && (
                    <p className="text-[11px] text-slate-400">Previsão: {estimatedTime}</p>
                  )}
                  {belowMinimum && (
                    <p className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-[11px] flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
                      <span>
                        O pedido mínimo desta loja é {formatBRL(minOrderValue)} — adicione mais
                        itens para finalizar.
                      </span>
                    </p>
                  )}
                  <div className="flex justify-between font-bold text-slate-900 text-base pt-2 border-t border-slate-100">
                    <span>Total</span>
                    <span className="text-[#1754AE]">{formatBRL(total)}</span>
                  </div>
                </CardContent>
              </Card>

              {/* 11: validação / perfil */}
              {showProfileWarning && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <span>
                    Complete seu <strong>nome</strong> e <strong>telefone</strong> no perfil — o
                    restaurante precisa desses dados para confirmar o pedido.{' '}
                    <Link to={`/${city}/conta`} className="font-semibold underline">
                      Completar perfil
                    </Link>
                  </span>
                </div>
              )}

              {/* Confirmação fictícia habilitada somente nesta implantação restrita de homologação */}
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-blue-900 text-xs flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-blue-600 flex-shrink-0 mt-0.5" />
                <span>Este botão cria somente um pedido fictício na homologação. Não há cobrança financeira real.</span>
              </div>

              <Button
                onClick={handleConfirm}
                disabled={!canFinish || belowMinimum}
                className="w-full bg-[#1754AE] hover:bg-[#12428C] text-white text-xs font-bold py-2.5"
              >
                {submitting ? 'Confirmando pedido fictício…' : canFinish && !belowMinimum ? 'Confirmar pedido fictício' : 'Preencha os obrigatórios'}
              </Button>

              {/* 12 (DEV only): pré-visualização do payload */}
              {import.meta.env.DEV && showPayload && debugPayload && (
                <Card className="rounded-2xl border-slate-200 shadow-sm">
                  <CardContent className="p-4 space-y-2">
                    <p className="text-xs font-bold text-slate-900">
                      Payload que seria enviado (pré-visualização DEV — NÃO enviado):
                    </p>
                    <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 text-[10px] leading-relaxed text-slate-100">
                      {JSON.stringify(debugPayload, null, 2)}
                    </pre>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default CheckoutPage
