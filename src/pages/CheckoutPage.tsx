import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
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
import { getStoreSettings } from '@/services/orders'
import type { CustomerAddress } from '@/types/customer'
import { getStoreBySlug } from '@/services/api'
import type { Store, StoreSettings } from '@/types'
import { formatBRL } from '@/lib/catalog'
import { InlineAddressForm } from '@/components/checkout/InlineAddressForm'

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

const PAYMENT_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  money: { label: 'Dinheiro', icon: Banknote },
  pix: { label: 'Pix (direto ao estabelecimento)', icon: QrCode },
  card_on_delivery: { label: 'Cartão na entrega', icon: CreditCard },
}

/** Formas aceitas configuradas pelo lojista (campo accepts_payment_methods de store_settings). */
function parseAcceptedMethods(raw: unknown): string[] {
  if (!raw) return []
  if (Array.isArray(raw)) return raw.map(String)
  try {
    const parsed = JSON.parse(String(raw))
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return String(raw)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  }
}

const emptyAddressForm = {
  label: '',
  street: '',
  number: '',
  complement: '',
  district: '',
  reference: '',
  cep: '',
}

const CheckoutPage: React.FC = () => {
  const { citySlug } = useParams<{ citySlug: string }>()
  const navigate = useNavigate()
  const { toast } = useToast()
  const { user, isLoading: authLoading } = useAuth()
  const { selectedCity } = useCity()
  const { items, updateQuantity, removeItem, clearCart } = useCart()

  const city = citySlug || selectedCity?.slug || 'obidos'

  const [store, setStore] = useState<Store | null>(null)
  const [settings, setSettings] = useState<StoreSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [addresses, setAddresses] = useState<CustomerAddress[]>([])
  const [addressesLoaded, setAddressesLoaded] = useState(false)
  const [selectedAddressId, setSelectedAddressId] = useState('')
  const [showNewAddress, setShowNewAddress] = useState(false)
  const [addressForm, setAddressForm] = useState(emptyAddressForm)
  const [savingAddress, setSavingAddress] = useState(false)

  const [fulfillment, setFulfillment] = useState<FulfillmentValue>('delivery')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [changeFor, setChangeFor] = useState('')
  const [customerNote, setCustomerNote] = useState('')
  const [submitAttempted, setSubmitAttempted) = useState(false)
  const [homologNotice, setHomologNotice] = useState(false)
  const [debugPayload, setDebugPayload] = useState<Record<string, unknown> | null>(null)

  const storeId = items[0]?.store.id || ''
  const firstStoreSlug = items[0]?.store.slug || ''

  // A loja vem do carrinho (um estabelecimento por carrinho) — resolve por slug.
  useEffect(() => {
    if (!firstStoreSlug) return
    let cancelled = false
    const load = async () => {
      setLoading(true)
      setLoadError(null)
      try {
        const data = await getStoreBySlug(city || 'obidos', firstStoreSlug)
        if (cancelled) return
        setStore(data)
        if (data) {
          const s = await getStoreSettings(data.id)
          if (!cancelled) setSettings(s)
        }
      } catch (err: any) {
        if (!cancelled) setLoadError(err?.message || String(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [firstStoreSlug, city])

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
        if (!cancelled) {
          setAddresses(list)
          setAddressesLoaded(true)
        }
      })
      .catch(() => {
        if (!cancelled) setAddressesLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [user])

  const deliveryFee = fulfillment === 'delivery' ? Number(settings?.delivery_fee) || 0 : 0
  const subtotal = useMemo(
    () => items.reduce((acc, item) => acc + lineUnitPrice(item) * item.quantity, 0),
    [items],
  )
  const total = subtotal + deliveryFee

  // Previsão de entrega/retirada: só se o lojista cadastrou (estimated_time em store_settings).
  const estimatedTime = (settings?.estimated_time || '').trim()

  // Formas de pagamento: apenas as configuradas pelo lojista em store_settings.
  const acceptedMethods = useMemo(
    () => parseAcceptedMethods(settings?.accepts_payment_methods),
    [settings],
  )

  useEffect(() => {
    if (paymentMethod && acceptedMethods.length > 0 && !acceptedMethods.includes(paymentMethod)) {
      setPaymentMethod('')
      setChangeFor('')
    }
  }, [acceptedMethods, paymentMethod])

  // Obrigatórios: entrega exige endereço; retirada dispensa; pagamento sempre obrigatório.
  const needsAddress = fulfillment === 'delivery'
  const addressError = submitAttempted && needsAddress && !selectedAddressId
  const paymentError = submitAttempted && !paymentMethod
  const changeValue = changeFor.trim() ? Number(changeFor.replace(',', '.')) : null
  const changeInvalid =
    paymentMethod === 'money' &&
    changeValue !== null &&
    !Number.isNaN(changeValue) &&
    changeValue < total
  const canFinish =
    items.length > 0 &&
    !loading &&
    (!needsAddress || !!selectedAddressId) &&
    !!paymentMethod &&
    !changeInvalid

  const selectedAddress = addresses.find((a) => a.id === selectedAddressId) || null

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
            <a href={`/login?next=${encodeURIComponent(`/${city}/checkout`)}`}>Entrar</a>
          </Button>
          <Button asChild variant="outline" className="mt-3 w-full border-[#1754AE] text-[#1754AE]">
            <Link to={`/${city}`}>Continuar comprando</Link>
          </Button>
          <Button asChild variant="ghost" className="mt-2 w-full text-slate-500">
            <Link to={`/${city}`}>Voltar ao início</Link>
          </Button>
  )
}

export default CheckoutPage
