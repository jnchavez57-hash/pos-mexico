import { describe, expect, it } from 'vitest'
import { cfdiTaxLimits, splitTaxIncluded } from './tax'

describe('splitTaxIncluded', () => {
  it('desglosa $100.00 al 16 %', () => {
    expect(splitTaxIncluded(10_000, 'iva16')).toMatchObject({ base: 8_621, tax: 1_379 })
  })

  it('desglosa $100.00 al 8 % (región fronteriza)', () => {
    expect(splitTaxIncluded(10_000, 'iva8')).toMatchObject({ base: 9_259, tax: 741 })
  })

  it('tasa 0 y exento no llevan impuesto', () => {
    expect(splitTaxIncluded(10_000, 'iva0')).toMatchObject({ base: 10_000, tax: 0, rateBp: 0 })
    expect(splitTaxIncluded(10_000, 'exento')).toMatchObject({
      base: 10_000,
      tax: 0,
      rateBp: null,
    })
  })

  it('es simétrico para devoluciones', () => {
    expect(splitTaxIncluded(-10_000, 'iva16')).toMatchObject({ base: -8_621, tax: -1_379 })
  })
})

describe('tolerancia del CFDI', () => {
  it('calcula los límites del SAT', () => {
    // Base $86.21 al 16 %: 13.7936, el importe válido va de $13.79 a $13.80.
    expect(cfdiTaxLimits(8_621, 1_600)).toEqual({ min: 1_379, max: 1_380 })
    expect(cfdiTaxLimits(0, 1_600)).toEqual({ min: 0, max: 1 })
  })

  it.each([
    ['iva16', 1_600],
    ['iva8', 800],
  ] as const)(
    'todo total de $0.01 a $10,000.00 queda dentro de la tolerancia (%s)',
    (taxCode, rateBp) => {
      const failures: string[] = []
      for (let total = 1; total <= 1_000_000 && failures.length < 5; total++) {
        const { base, tax } = splitTaxIncluded(total, taxCode)
        const { min, max } = cfdiTaxLimits(base, rateBp)
        if (base + tax !== total || tax < min || tax > max) {
          failures.push(`total=${total} base=${base} impuesto=${tax} límites=[${min}, ${max}]`)
        }
      }
      expect(failures).toEqual([])
    },
    30_000,
  )
})
