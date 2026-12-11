import React, { createContext, useContext, useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { UserProfile, UserRole } from '@/types'
import { resetNotifications } from '@/hooks/merchantNotificationsStore'

interface AuthContextType {
  user: UserProfile | null
  token: string | null
  isLoading: boolean
  login: (email: string, pass: string) => Promise<{ success: boolean; error?: string }>
  logout: () => void
  register: (
    name: string,
    email: string,
    password: string,
    phone?: string,
  ) => Promise<{ success: boolean; error?: string }>
  /** Revalida a sessão salva (tokenKey) contra o backend — chamado ao montar o app. */
  refreshSession: () => Promise<void>
  /** Reflete localmente uma mudança feita no próprio perfil (ex.: tela Minha Conta). */
  patchLocalUser: (patch: Partial<UserProfile>) => void
  isAdmin: boolean
  isMerchant: boolean
  isCustomer: boolean
  isDelivery: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

const toProfile = (model: any): UserProfile => ({
  id: model.id,
  email: model.email,
  name: model.name || model.email.split('@')[0],
  phone: model.phone || '',
  role: (model.role as UserRole) || 'customer',
  store_id: model.store_id || '',
  avatar: model.avatar || '',
})

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(true)

  const syncAuth = () => {
    if (pb.authStore.isValid && pb.authStore.model) {
      setUser(toProfile(pb.authStore.model))
      setToken(pb.authStore.token)
    } else {
      setUser(null)
      setToken(null)
    }
  }

  useEffect(() => {
    // O SDK do PocketBase persiste o token (localStorage por padrão) — o authStore
    // sobrevive ao recarregamento. Revalidamos contra o backend para derrubar
    // sessões revogadas/expiradas (authRefresh).
    const revalidate = async () => {
      if (pb.authStore.isValid) {
        try {
          await pb.collection('users').authRefresh()
        } catch {
          pb.authStore.clear()
        }
      }
      syncAuth()
      setIsLoading(false)
    }
    revalidate()

    const unsubscribe = pb.authStore.onChange(() => {
      syncAuth()
    })

    return () => {
      unsubscribe()
    }
  }, [])

  const login = async (email: string, pass: string) => {
    try {
      const authData = await pb.collection('users').authWithPassword(email, pass)
      setUser(toProfile(authData.record))
      setToken(authData.token)
      return { success: true }
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Falha ao autenticar. Verifique email e senha.',
      }
    }
  }

  const register = async (name: string, email: string, password: string, phone?: string) => {
    try {
      // Criação de cliente comum: o backend NÃO aceita role/store_id no corpo
      // (regra de update; no create o default do campo role é 'customer').
      await pb.collection('users').create({
        email,
        password,
        passwordConfirm: password,
        name,
        phone: phone || '',
        role: 'customer',
      })
      return { success: true }
    } catch (err: any) {
      return { success: false, error: err?.message || 'Falha ao criar conta. Verifique os dados.' }
    }
  }

  const logout = () => {
    // Central de Notificações: encerra a instância da sessão ANTES de limpar o
    // authStore (unsubscribe realtime + fila + dedupe + sons não vazam para o
    // próximo login, mesmo que seja de outra loja).
    resetNotifications()
    pb.authStore.clear()
    setUser(null)
    setToken(null)
  }

  const patchLocalUser = (patch: Partial<UserProfile>) => {
    setUser((prev) => (prev ? { ...prev, ...patch } : prev))
  }

  const refreshSession = async () => {
    if (!pb.authStore.isValid) return
    try {
      await pb.collection('users').authRefresh()
      syncAuth()
    } catch {
      pb.authStore.clear()
      setUser(null)
      setToken(null)
    }
  }

  const role = user?.role

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        login,
        logout,
        register,
        refreshSession,
        patchLocalUser,
        isAdmin: role === 'admin',
        isMerchant: role === 'merchant',
        isCustomer: role === 'customer' || !role,
        isDelivery: role === 'delivery',
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
