/**
 * Montos de dinero en centavos, siempre enteros. Nunca se guardan pesos con decimales flotantes.
 */
export type Cents = number

/** Tope de seguridad por monto: mil millones de pesos. Mantiene exactas las operaciones intermedias. */
export const MAX_CENTS = 100_000_000_000

export function assertCents(value: number, label = 'monto'): asserts value is Cents {
  if (!Number.isSafeInteger(value) || Math.abs(value) > MAX_CENTS) {
    throw new RangeError(
      `${label} debe ser un entero de centavos dentro de rango; se recibió ${value}`,
    )
  }
}

/** round(a * b / c) con redondeo aritmético (las mitades se alejan de cero), exacto con BigInt. */
export function mulDivRound(a: number, b: number, c: number): number {
  if (c === 0) throw new RangeError('División entre cero')
  const n = BigInt(a) * BigInt(b)
  const d = BigInt(c)
  const negative = n < 0n !== d < 0n
  const absN = n < 0n ? -n : n
  const absD = d < 0n ? -d : d
  const q = (2n * absN + absD) / (2n * absD)
  return Number(negative ? -q : q)
}

/** Convierte lo que escribe una persona ("1,234.5", "$99") a centavos. */
export function parsePesos(input: string): Cents {
  const normalized = input.trim().replace(/[\s$,]/g, '')
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(normalized)
  if (!match) throw new RangeError(`Monto inválido: "${input}"`)
  const [, sign, whole, fraction = ''] = match
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  const value = sign && cents !== 0 ? -cents : cents
  assertCents(value)
  return value
}

const mxn = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

export function formatMXN(cents: Cents): string {
  assertCents(cents)
  return mxn.format(cents / 100)
}
