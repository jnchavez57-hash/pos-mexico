import { assertCents, type Cents, mulDivRound } from './money'

/** Códigos de impuesto por producto. El IEPS se agregará cuando un giro lo necesite. */
export const TAX_CODES = ['iva16', 'iva8', 'iva0', 'exento'] as const
export type TaxCode = (typeof TAX_CODES)[number]

/** Tasa en puntos base (1600 = 16 %). `null` significa exento: la operación no causa IVA. */
export const TAX_RATE_BP: Readonly<Record<TaxCode, number | null>> = {
  iva16: 1600,
  iva8: 800,
  iva0: 0,
  exento: null,
}

export interface TaxSplit {
  taxCode: TaxCode
  rateBp: number | null
  /** Lo que paga el cliente, con IVA incluido. */
  total: Cents
  base: Cents
  tax: Cents
}

/**
 * Desglosa un importe con IVA incluido: base = redondeo(total / (1 + tasa)) e impuesto = total - base.
 * Base más impuesto suman exactamente lo cobrado, y el impuesto queda dentro de la tolerancia que
 * valida el SAT (ver `cfdiTaxLimits`).
 */
export function splitTaxIncluded(total: Cents, taxCode: TaxCode): TaxSplit {
  assertCents(total, 'total')
  const rateBp = TAX_RATE_BP[taxCode]
  if (!rateBp) return { taxCode, rateBp, total, base: total, tax: 0 }
  const base = mulDivRound(total, 10_000, 10_000 + rateBp)
  return { taxCode, rateBp, total, base, tax: total - base }
}

/**
 * Límites que valida el SAT para el importe de un traslado por concepto (Anexo 20, CFDI 4.0), con base
 * e importe a 2 decimales:
 *   inferior = truncar((base - 0.005) * tasa)
 *   superior = redondear hacia arriba((base + 0.005 - 10^-12) * tasa)
 * Se calcula en centavos con aritmética entera; aplica a conceptos con base positiva.
 */
export function cfdiTaxLimits(base: Cents, rateBp: number): { min: Cents; max: Cents } {
  assertCents(base, 'base')
  if (base < 0) throw new RangeError('La base de un concepto CFDI no puede ser negativa')
  if (!Number.isSafeInteger(rateBp) || rateBp < 0) throw new RangeError(`Tasa inválida: ${rateBp}`)
  // (base ± medio centavo) * tasa, expresado en unidades de 1/20000 de centavo.
  const lower = (2 * base - 1) * rateBp
  const upper = (2 * base + 1) * rateBp
  const min = lower <= 0 ? 0 : (lower - (lower % 20_000)) / 20_000
  const max = (upper - (upper % 20_000)) / 20_000 + (upper % 20_000 === 0 ? 0 : 1)
  return { min, max }
}
