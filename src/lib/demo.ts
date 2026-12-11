/**
 * Critérios para diferenciar dados DEMONSTRATIVOS de registros comerciais.
 *
 * Fonte única de verdade para a vitrine. Registros demonstrativos são
 * identificados por (a) flag `is_demo` da loja ou (b) prefixo [DEMO] no
 * nome do produto. Importante: NENHUM registro é excluído do banco —
 * os filtros abaixo apenas ocultam da vitrine pública; os dados seguem
 * disponíveis para homologação/testes isolados.
 */

/** Loja marcada como demonstrativa. */
export const isDemoStore = (store: { is_demo?: boolean; name?: string }): boolean =>
  Boolean(store.is_demo) || /\[DEMO\]/i.test(store.name || '')

/** Produto demonstrativo (flag is_demo quando disponível, ou prefixo [DEMO] no nome). */
export const isDemoProduct = (product: { is_demo?: boolean; name?: string }): boolean =>
  Boolean(product.is_demo) || /\[DEMO\]/i.test(product.name || '')

/** Remove produtos demonstrativos de uma lista. */
export const hideDemoProducts = <T extends { name?: string }>(products: T[]): T[] =>
  products.filter((p) => !isDemoProduct(p))

/** Remove lojas demonstrativas de uma lista. */
export const hideDemoStores = <T extends { is_demo?: boolean; name?: string }>(stores: T[]): T[] =>
  stores.filter((s) => !isDemoStore(s))
