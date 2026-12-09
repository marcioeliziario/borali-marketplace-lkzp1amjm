import pb from '@/lib/pocketbase/client'
import { CustomerAddress } from '@/types/customer'

// ---------------------------------------------------------------------------
// PERFIL (próprio — regras da coleção users garantem id = @request.auth.id)
// ---------------------------------------------------------------------------

export interface ProfilePatch {
  name?: string
  phone?: string
}

/** Atualiza os dados do próprio usuário (nunca role/store_id — bloqueado no backend). */
export async function updateOwnProfile(patch: ProfilePatch): Promise<void> {
  const user = pb.authStore.model
  if (!user) throw new Error('Sessão expirada. Faça login novamente.')
  await pb.collection('users').update(user.id, patch)
}

/** Altera a própria senha estando logado (valida a senha atual no backend). */
export async function updateOwnPassword(
  email: string,
  oldPassword: string,
  newPassword: string,
): Promise<void> {
  await pb.collection('users').update(pb.authStore.model!.id, {
    oldPassword,
    password: newPassword,
    passwordConfirm: newPassword,
  })
}

/** Solicita o e-mail de redefinição de senha (mecanismo nativo do PocketBase). */
export async function requestPasswordReset(email: string): Promise<void> {
  await pb.collection('users').requestPasswordReset(email)
}

/**
 * Confirma a redefinição de senha com o token recebido por e-mail.
 * (Chamada pela página de redefinição quando a URL contém o token do PB.)
 */
export async function confirmPasswordReset(args: {
  token: string
  newPassword: string
}): Promise<void> {
  await pb.collection('users').confirmPasswordReset(args.token, args.newPassword, args.newPassword)
}

// ---------------------------------------------------------------------------
// ENDEREÇOS (coleção customer_addresses — RLS owner-only no backend)
// ---------------------------------------------------------------------------

const sortField = '-is_default,-updated'

export async function getMyAddresses(): Promise<CustomerAddress[]> {
  const user = pb.authStore.model
  if (!user) throw new Error('Sessão expirada. Faça login novamente.')
  // O filtro é redundante com a regra listRule (owner-only no PocketBase),
  // mas mantém a intenção explícita no frontend também.
  return await pb.collection('customer_addresses').getFullList<CustomerAddress>({
    filter: `user_id = "${user.id}"`,
    sort: sortField,
  })
}

export async function createAddress(
  data: Omit<CustomerAddress, 'id' | 'user_id' | 'created' | 'updated'>,
): Promise<CustomerAddress> {
  const user = pb.authStore.model
  if (!user) throw new Error('Sessão expirada. Faça login novamente.')
  return await pb.collection('customer_addresses').create<CustomerAddress>({
    ...data,
    user_id: user.id,
  })
}

export async function updateAddress(
  id: string,
  data: Partial<CustomerAddress>,
): Promise<CustomerAddress> {
  return await pb.collection('customer_addresses').update<CustomerAddress>(id, data)
}

export async function deleteAddress(id: string): Promise<void> {
  await pb.collection('customer_addresses').delete(id)
}

/**
 * Define um endereço como PRINCIPAL e desmarca os demais em duas etapas
 * (não há transação multi-requisição no SDK público; a falha intermediária
 * apenas deixa mais de um marcado, sem risco de perder o flag principal).
 */
export async function setDefaultAddress(id: string): Promise<void> {
  const all = await getMyAddresses()
  await pb.collection('customer_addresses').update(id, { is_default: true })
  const others = all.filter((a) => a.id !== id && a.is_default)
  await Promise.all(
    others.map((a) => pb.collection('customer_addresses').update(a.id, { is_default: false })),
  )
}
