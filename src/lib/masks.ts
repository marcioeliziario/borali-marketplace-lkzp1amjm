// Máscaras brasileiras — só reformatam, para não quebrar colar/autofill.

export function formatPhoneBR(value: string): string {
  const digits = value.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  if (digits.length > 10) return applyMask(digits, '(00) 00000-0000')
  return applyMask(digits, '(00) 0000-0000')
}

export const CEP_MASK = '00000-000'

export function formatCEP(value: string): string {
  return applyMask(value, CEP_MASK)
}

/** '0' = um caractere permitido; demais = literais. */
export function applyMask(value: string, mask: string, keep: RegExp = /\d/g): string {
  const chars = value.match(keep) ?? []
  let i = 0
  let out = ''
  for (const m of mask) {
    if (i >= chars.length) break
    out += m === '0' ? chars[i++] : m
  }
  return out
}
