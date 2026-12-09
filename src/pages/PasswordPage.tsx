import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, KeyRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { updateOwnPassword, confirmPasswordReset } from '@/services/customer'

type Mode = 'change' | 'reset'

/**
 * Mode "change": usuário logado altera a própria senha (oldPassword).
 * Mode "reset": usuário chegou pelo link do e-mail (token do PocketBase na query ?token=).
 */
export const PasswordPage: React.FC<{ mode?: Mode }> = ({ mode = 'change' }) => {
  const { citySlug: routeCitySlug } = useParams<{ citySlug: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user, isLoading, login } = useAuth()
  const { toast } = useToast()

  const citySlug = routeCitySlug || 'obidos'
  const homePath = `/${citySlug}`
  const accountPath = `/${citySlug}/conta`

  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [resetEmail, setResetEmail] = useState('')

  const isReset = mode === 'reset'
  const resetToken = searchParams.get('token') || ''

  useEffect(() => {
    if (isReset) return
    if (!isLoading && !user) {
      navigate(`/login?next=${encodeURIComponent(accountPath + '/senha')}`, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, user, isReset])

  const handleChange = async () => {
    if (newPassword.length < 8) {
      toast({ title: 'A nova senha precisa ter ao menos 8 caracteres', variant: 'destructive' })
      return
    }
    if (newPassword !== confirmPassword) {
      toast({ title: 'As senhas não coincidem', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      if (user) {
        await updateOwnPassword(user.email, oldPassword, newPassword)
      }
      toast({ title: 'Senha alterada com sucesso' })
      setOldPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err: any) {
      toast({
        title: 'Falha ao alterar senha',
        description: err?.response?.message || err?.message || String(err),
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleReset = async () => {
    if (newPassword.length < 8) {
      toast({ title: 'A nova senha precisa ter ao menos 8 caracteres', variant: 'destructive' })
      return
    }
    if (newPassword !== confirmPassword) {
      toast({ title: 'As senhas não coincidem', variant: 'destructive' })
      return
    }
    if (!resetToken) {
      toast({ title: 'Link de redefinição inválido ou expirado', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      await confirmPasswordReset({ token: resetToken, newPassword })
      toast({ title: 'Senha redefinida! Faça login com a nova senha.' })
      navigate(`/login`, { replace: true })
    } catch (err: any) {
      toast({
        title: 'Falha ao redefinir senha',
        description: err?.response?.message || err?.message || String(err),
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-dvh bg-[#F5F7FA]">
      <div className="mx-auto max-w-md px-4 py-6 pb-24 md:pb-6">
        {!isReset && (
          <Link
            to={accountPath}
            className="inline-flex items-center gap-1 text-sm text-[#1754AE] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para Minha Conta
          </Link>
        )}

        <Card className="mt-4 border-slate-200">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-[#1754AE]" />
              {isReset ? 'Definir nova senha' : 'Alterar senha'}
            </CardTitle>
            <CardDescription>
              {isReset
                ? 'Escolha uma nova senha com ao menos 8 caracteres.'
                : 'Use ao menos 8 caracteres. Recomendamos misturar letras, números e símbolos.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!isReset && (
              <div>
                <Label htmlFor="pw-old">Senha atual</Label>
                <Input
                  id="pw-old"
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </div>
            )}
            <div>
              <Label htmlFor="pw-new">Nova senha</Label>
              <Input
                id="pw-new"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>
            <div>
              <Label htmlFor="pw-confirm">Confirmar nova senha</Label>
              <Input
                id="pw-confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>
            <Button
              onClick={isReset ? handleReset : handleChange}
              disabled={saving}
              className="w-full bg-[#1754AE] hover:bg-[#13468f]"
            >
              {saving ? 'Salvando…' : isReset ? 'Redefinir senha' : 'Alterar senha'}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default PasswordPage
