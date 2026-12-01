import { describe, expect, it } from 'vitest'
import { centsToInput, formatOptions, parseOptions, priceRange } from './format'

describe('opciones de variante', () => {
  it('lee pares clave: valor', () => {
    expect(parseOptions('Talla: M, color: Rojo vino')).toEqual({ talla: 'M', color: 'Rojo vino' })
    expect(parseOptions('  ')).toEqual({})
  })

  it('rechaza texto sin formato', () => {
    expect(() => parseOptions('mediana')).toThrow(RangeError)
    expect(() => parseOptions('talla:')).toThrow(RangeError)
  })

  it('ida y vuelta sin perder datos', () => {
    const options = { talla: 'G', color: 'azul' }
    expect(parseOptions(formatOptions(options))).toEqual(options)
  })
})

describe('precios en formularios', () => {
  it('convierte centavos a texto editable', () => {
    expect(centsToInput(19_900)).toBe('199.00')
    expect(centsToInput(5)).toBe('0.05')
    expect(centsToInput(null)).toBe('')
  })

  it('muestra un rango de precios', () => {
    expect(priceRange([19_900, 24_900])).toBe('$199.00 a $249.00')
    expect(priceRange([19_900])).toBe('$199.00')
    expect(priceRange([])).toBe('Sin precio')
  })
})
