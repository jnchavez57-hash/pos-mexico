import { formatMXN, type TaxCode } from '@pos/core'

export const TAX_LABELS: Record<TaxCode, string> = {
  iva16: 'IVA 16 %',
  iva8: 'IVA 8 % (frontera)',
  iva0: 'Tasa 0 %',
  exento: 'Exento',
}

/** "talla: M, color: rojo" se guarda como { talla: 'M', color: 'rojo' }. */
export function parseOptions(text: string): Record<string, string> {
  const options: Record<string, string> = {}
  for (const part of text.split(',')) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const separator = trimmed.indexOf(':')
    const key = separator > 0 ? trimmed.slice(0, separator).trim().toLowerCase() : ''
    const value = separator > 0 ? trimmed.slice(separator + 1).trim() : ''
    if (!key || !value) {
      throw new RangeError(`La opción "${trimmed}" no se entiende; usa el formato talla: M`)
    }
    options[key] = value
  }
  return options
}

export function formatOptions(options: Record<string, string>): string {
  return Object.entries(options)
    .map(([key, value]) => `${key}: ${value}`)
    .join(', ')
}

/** Centavos a texto editable, sin símbolo ni separadores: 19900 da "199.00". */
export function centsToInput(cents: number | null): string {
  if (cents === null) return ''
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

export function priceRange(prices: number[]): string {
  if (prices.length === 0) return 'Sin precio'
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  return min === max ? formatMXN(min) : `${formatMXN(min)} a ${formatMXN(max)}`
}
