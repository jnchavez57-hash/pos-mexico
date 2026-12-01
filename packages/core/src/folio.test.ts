import { describe, expect, it } from 'vitest'
import { formatFolio, parseFolio } from './folio'

describe('folio', () => {
  it('formatea con al menos 6 dígitos', () => {
    expect(formatFolio('C01', 123)).toBe('C01-000123')
    expect(formatFolio('A', 1_234_567)).toBe('A-1234567')
  })

  it('lee un folio', () => {
    expect(parseFolio('C01-000123')).toEqual({ series: 'C01', number: 123 })
  })

  it.each([
    ['c01', 1],
    ['C-1', 1],
    ['C01', 0],
    ['C01', 1.5],
  ])('rechaza la serie "%s" con número %s', (series, number) => {
    expect(() => formatFolio(series, number)).toThrow(RangeError)
  })

  it('rechaza folios mal formados', () => {
    expect(() => parseFolio('C01-12')).toThrow(RangeError)
    expect(() => parseFolio('C01-000000')).toThrow(RangeError)
  })
})
