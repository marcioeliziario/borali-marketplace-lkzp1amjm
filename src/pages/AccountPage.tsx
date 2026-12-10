import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, KeyRound, LogOut, MapPin, Save, ShoppingBag, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { updateOwnProfile } from '@/services/customer'
import { formatPhoneBR } from '@/lib/masks'

const accountPath = (citySlug: string) => `/${citySlug}/conta`

const roleLabels: Record<string, string> = {
  customer: 'Cliente',
  merchant: 'Lojista',
  admin: 'Administrador',
  delivery: 'Entregador',
}

export const AccountPage: React.FC = () => {
  const { citySlug: routeCitySlug } = useParams<{ citySlug: string }>()
  const navigate = useNavigate()
  const { user, isLoading, logout, patchLocalUser } = useAuth()
  const { toast } = useToast()

  const citySlug = routeCitySlug || 'obidos'
  const homePath = `/${citySlug}`
  const addressesPath = `/${citySlug}/enderecos`
  const ordersPath = `/${citySlug}/pedidos`

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (isLoading) return
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(accountPath(citySlug))}`, { replace: true })
      return
    }
    setName(user.name || '')
    setPhone(user.phone || '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, user, citySlug])

  const handleSave = async () => {
    if (!name.trim()) {
      toast({ title: 'Informe seu nome', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      await updateOwnProfile({ name: name.trim(), phone: phone.trim() })
      patchLocalUser({ name: name.trim(), phone: phone.trim() })
      toast({ title: 'Dados atualizados' })
    } catch (err: any) {
      toast({
        title: 'Falha ao salvar',
        description: err?.response?.message || err?.message || String(err),
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleLogout = () => {
    logout()
    navigate(homePath, { replace: true })
    toast({ title: 'Você saiu da sua conta' })
  }

  if (isLoading || !user) return null

  const accountPathStr = accountPath(citySlug)

  return (
    <div className="min-h-dvh bg-[#F5F7FA]">
      <div className="mx-auto max-w-3xl px-4 py-6 pb-24 md:pb-6">
        <Link
          to={homePath}
          className="inline-flex items-center gap-1 text-sm text-[#1754AE] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para a loja
        </Link>

        <div className="mt-4 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1754AE] text-white">
            <UserRound className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold text-[#172033]">{user.name}</h1>
            <p className="text-sm text-slate-500">
              {user.email} · {roleLabels[user.role] || user.role}
            </p>
          </div>
        </div>

        <Card className="mt-6 border-slate-200">
          <CardHeader>
            <CardTitle>Meus dados</CardTitle>
            <CardDescription>Nome e telefone de contato da sua conta.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="profile-name">Nome completo</Label>
              <Input
                id="profile-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
              />
            </div>
            <div>
              <Label htmlFor="profile-phone">Telefone</Label>
              <Input
                id="profile-phone"
                value={phone}
                onChange={(e) => setPhone(formatPhoneBR(e.target.value))}
                inputMode="tel"
                autoComplete="tel"
                placeholder="(00) 00000-0000"
              />
            </div>
            <div>
              <Label htmlFor="profile-email">E-mail (não editável)</Label>
              <Input id="profile-email" value={user.email} disabled readOnly />
            </div>
            <Button
              onClick={handleSave}
              disabled={saving}
              className="bg-[#1754AE] hover:bg-[#13468f]"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Salvando…' : 'Salvar alterações'}
            </Button>
          </CardContent>
        </Card>

        <Card className="mt-4 border-slate-200">
          <CardHeader>
            <CardTitle>Segurança</CardTitle>
            <CardDescription>Gerencie o acesso da sua conta.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to={`${accountPathStr}/senha`}>
                <KeyRound className="h-4 w-4" />
                Alterar senha
              </Link>
            </Button>
            <Button
              variant="outline"
              onClick={handleLogout}
              className="border-[#E63239]/40 text-[#E63239] hover:bg-[#E63239]/5"
            >
              <LogOut className="h-4 w-4" />
              Sair da conta
            </Button>
          </CardContent>
        </Card>

        <Card className="mt-4 border-slate-200">
          <CardHeader>
            <CardTitle>Endereços</CardTitle>
            <CardDescription>Onde você recebe seus pedidos.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" asChild>
              <Link to={addressesPath}>
                <MapPin className="h-4 w-4" />
                Gerenciar endereços
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="mt-4 border-slate-200">
          <CardHeader>
            <CardTitle>Pedidos</CardTitle>
            <CardDescription>Acompanhe o status e o histórico dos seus pedidos.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" asChild>
              <Link to={ordersPath}>
                <ShoppingBag className="h-4 w-4" />
                Meus pedidos
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default AccountPage
