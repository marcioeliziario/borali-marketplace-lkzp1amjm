import type { MerchantDues } from '@/services/dues'
import type { Store } from '@/types'

/** Store + mensalidades da própria loja (injetadas no painel do lojista). */
export type StoreWithDues = Store & { dues?: MerchantDues[] }
