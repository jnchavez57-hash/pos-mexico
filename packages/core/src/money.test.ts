import { describe, expect, it } from 'vitest'
import { formatMXN, mulDivRound, parsePesos } from './money'

describe('parsePesos', () => {
  it.each([
    ['0', 0],
    ['1', 100],
    ['1.5', 150],
    ['1.05', 105],
    ['1,234.56', 123_456],
    ['$ 99', 9_900],
    ['-12.30', -1_230],
    ['-0', 0],
  ])('"%s" son %i centavos', (input, cents) => {
    expect(parsePesos(input)).toBe(cents)
  })

  it.each(['', 'abc', '1.234', '1..2', '.5'])('rechaza "%s"', (input) => {
    expect(() => parsePesos(input)).toThrow(RangeError)
  })
})

describe('formatMXN', () => {
  it('formatea en pesos mexicanos', () => {
    expect(formatMXN(123_456)).toBe('$1,234.56')
    expect(formatMXN(0)).toBe('$0.00')
  })

  it('rechaza montos que no son centavos enteros', () => {
    expect(() => formatMXN(1.5)).toThrow(RangeError)
  })
})

describe('mulDivRound', () => {
  it('redondea las mitades alejándose de cero', () => {
    expect(mulDivRound(1, 1, 2)).toBe(1)
    expect(mulDivRound(-1, 1, 2)).toBe(-1)
    expect(mulDivRound(10_000, 10_000, 11_600)).toBe(8_621)
  })
})
