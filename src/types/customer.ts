/** Endereço de entrega do cliente (coleção customer_addresses). */
export interface CustomerAddress {
  id: string
  user_id: string
  label?: string
  street: string
  number?: string
  complement?: string
  neighborhood?: string
  city_name?: string
  state?: string
  cep?: string
  reference?: string
  recipient_name?: string
  recipient_phone?: string
  is_default?: boolean
  created?: string
  updated?: string
}
