import { assertCents, type Cents, mulDivRound } from './money'
import { splitTaxIncluded, type TaxCode } from './tax'

/** Cantidad en milésimas: 1 pieza = 1000 y 0.750 kg = 750. Evita flotantes en la venta a granel. */
export type QtyMilli = number

export function qty(units: number): QtyMilli {
  const milli = Math.round(units * 1000)
  if (!Number.isSafeInteger(milli) || Math.abs(units * 1000 - milli) > 1e-6) {
    throw new RangeError(`La cantidad admite hasta 3 decimales; se recibió ${units}`)
  }
  return milli
}

export interface LineInput {
  id: string
  /** Precio unitario con IVA incluido. */
  unitPrice: Cents
  qtyMilli: QtyMilli
  taxCode: TaxCode
  /** Descuento en monto sobre la línea. */
  discount?: Cents
}

export interface LineResult {
  id: string
  taxCode: TaxCode
  /** Precio por cantidad, antes de descuentos. */
  gross: Cents
  lineDiscount: Cents
  /** Parte del descuento general que le toca a esta línea. */
  orderDiscount: Cents
  /** Lo que se cobra por la línea, con IVA incluido. */
  total: Cents
  base: Cents
  tax: Cents
}

export interface TaxSummary {
  taxCode: TaxCode
  base: Cents
  tax: Cents
}

export interface CartTotals {
  lines: LineResult[]
  gross: Cents
  /** Descuentos de línea más descuento general. */
  discount: Cents
  /** Suma de bases, sin impuestos. */
  subtotal: Cents
  taxes: TaxSummary[]
  total: Cents
}

/**
 * Calcula los totales de una venta. El descuento general se reparte entre las líneas en proporción a
 * su importe (método del residuo mayor), así cada línea sabe exactamente cuánto cobró y cuánto
 * impuesto lleva, que es lo que necesita el CFDI.
 */
export function computeCart(inputs: LineInput[], orderDiscount: Cents = 0): CartTotals {
  assertCents(orderDiscount, 'descuento general')
  if (orderDiscount < 0) throw new RangeError('El descuento general no puede ser negativo')

  const prepared = inputs.map((line) => {
    assertCents(line.unitPrice, `precio de ${line.id}`)
    if (line.unitPrice < 0) throw new RangeError(`El precio de ${line.id} no puede ser negativo`)
    if (!Number.isSafeInteger(line.qtyMilli) || line.qtyMilli <= 0) {
      throw new RangeError(`La cantidad de ${line.id} debe ser positiva`)
    }
    const gross = mulDivRound(line.unitPrice, line.qtyMilli, 1000)
    assertCents(gross, `importe de ${line.id}`)
    const lineDiscount = line.discount ?? 0
    assertCents(lineDiscount, `descuento de ${line.id}`)
    if (lineDiscount < 0 || lineDiscount > gross) {
      throw new RangeError(`El descuento de ${line.id} debe estar entre 0 y ${gross}`)
    }
    return { line, gross, lineDiscount, net: gross - lineDiscount }
  })

  const netSum = prepared.reduce((sum, p) => sum + p.net, 0)
  if (orderDiscount > netSum) {
    throw new RangeError(`El descuento general (${orderDiscount}) excede el importe (${netSum})`)
  }
  const shares = prorate(
    orderDiscount,
    prepared.map((p) => p.net),
  )

  const lines = prepared.map((p, i): LineResult => {
    const share = shares[i] ?? 0
    const split = splitTaxIncluded(p.net - share, p.line.taxCode)
    return {
      id: p.line.id,
      taxCode: p.line.taxCode,
      gross: p.gross,
      lineDiscount: p.lineDiscount,
      orderDiscount: share,
      total: split.total,
      base: split.base,
      tax: split.tax,
    }
  })

  const taxes = new Map<TaxCode, TaxSummary>()
  for (const line of lines) {
    const summary = taxes.get(line.taxCode) ?? { taxCode: line.taxCode, base: 0, tax: 0 }
    summary.base += line.base
    summary.tax += line.tax
    taxes.set(line.taxCode, summary)
  }

  return {
    lines,
    gross: sum(lines.map((l) => l.gross)),
    discount: sum(lines.map((l) => l.lineDiscount + l.orderDiscount)),
    subtotal: sum(lines.map((l) => l.base)),
    taxes: [...taxes.values()],
    total: sum(lines.map((l) => l.total)),
  }
}

/** Reparte `amount` en proporción a `weights`; la suma de las partes es exactamente `amount`. */
export function prorate(amount: Cents, weights: Cents[]): Cents[] {
  const total = weights.reduce((acc, w) => acc + w, 0)
  if (amount === 0 || total === 0) return weights.map(() => 0)
  const big = weights.map((w, index) => {
    const numerator = BigInt(amount) * BigInt(w)
    return {
      index,
      share: numerator / BigInt(total),
      remainder: numerator % BigInt(total),
    }
  })
  let leftover = BigInt(amount) - big.reduce((acc, b) => acc + b.share, 0n)
  const byRemainder = [...big].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  )
  for (const entry of byRemainder) {
    if (leftover === 0n) break
    entry.share += 1n
    leftover -= 1n
  }
  return big.map((b) => Number(b.share))
}

export const PAYMENT_METHODS = ['cash', 'card', 'transfer'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export interface PaymentInput {
  method: PaymentMethod
  amount: Cents
}

export interface Settlement {
  paid: Cents
  /** Lo que falta por pagar. */
  due: Cents
  /** Cambio a entregar; solo puede salir del efectivo. */
  change: Cents
}

/** Pagos mixtos: tarjeta y transferencia nunca exceden el total; el excedente solo puede ser efectivo. */
export function settle(total: Cents, payments: PaymentInput[]): Settlement {
  assertCents(total, 'total')
  for (const p of payments) {
    assertCents(p.amount, `pago en ${p.method}`)
    if (p.amount <= 0) throw new RangeError('Cada pago debe ser mayor a cero')
  }
  const nonCash = sum(payments.filter((p) => p.method !== 'cash').map((p) => p.amount))
  if (nonCash > total) {
    throw new RangeError('Los pagos con tarjeta o transferencia no pueden exceder el total')
  }
  const paid = sum(payments.map((p) => p.amount))
  return {
    paid,
    due: Math.max(0, total - paid),
    change: Math.max(0, paid - total),
  }
}

function sum(values: Cents[]): Cents {
  return values.reduce((acc, v) => acc + v, 0)
}
