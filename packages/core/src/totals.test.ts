import { describe, expect, it } from 'vitest'
import { computeCart, prorate, qty, settle } from './totals'

describe('qty', () => {
  it('convierte a milésimas', () => {
    expect(qty(1)).toBe(1_000)
    expect(qty(0.75)).toBe(750)
    expect(qty(1.005)).toBe(1_005)
  })

  it('rechaza más de 3 decimales', () => {
    expect(() => qty(1.0005)).toThrow(RangeError)
  })
})

describe('computeCart', () => {
  it('calcula una venta sencilla con dos tasas', () => {
    const cart = computeCart([
      { id: 'a', unitPrice: 2_500, qtyMilli: qty(2), taxCode: 'iva16' },
      { id: 'b', unitPrice: 1_000, qtyMilli: qty(1), taxCode: 'iva0' },
    ])
    expect(cart.total).toBe(6_000)
    expect(cart.gross).toBe(6_000)
    expect(cart.discount).toBe(0)
    expect(cart.taxes).toEqual([
      { taxCode: 'iva16', base: 4_310, tax: 690 },
      { taxCode: 'iva0', base: 1_000, tax: 0 },
    ])
    expect(cart.subtotal + 690).toBe(cart.total)
  })

  it('vende a granel con cantidades de 3 decimales', () => {
    // 0.750 kg a $89.90 el kilo son $67.425, que se cobran como $67.43.
    const cart = computeCart([
      { id: 'queso', unitPrice: 8_990, qtyMilli: qty(0.75), taxCode: 'iva0' },
    ])
    expect(cart.total).toBe(6_743)
  })

  it('reparte el descuento general sin perder centavos', () => {
    const cart = computeCart(
      [
        { id: 'a', unitPrice: 1_000, qtyMilli: qty(1), taxCode: 'iva16' },
        { id: 'b', unitPrice: 1_000, qtyMilli: qty(1), taxCode: 'iva16' },
        { id: 'c', unitPrice: 1_000, qtyMilli: qty(1), taxCode: 'iva16' },
      ],
      100,
    )
    expect(cart.lines.map((l) => l.orderDiscount)).toEqual([34, 33, 33])
    expect(cart.total).toBe(2_900)
    expect(cart.discount).toBe(100)
  })

  it('aplica el descuento de línea antes del general', () => {
    const cart = computeCart(
      [{ id: 'a', unitPrice: 10_000, qtyMilli: qty(1), taxCode: 'iva16', discount: 1_000 }],
      500,
    )
    expect(cart.lines[0]).toMatchObject({
      gross: 10_000,
      lineDiscount: 1_000,
      orderDiscount: 500,
      total: 8_500,
    })
  })

  it('rechaza descuentos mayores al importe', () => {
    expect(() =>
      computeCart([{ id: 'a', unitPrice: 100, qtyMilli: qty(1), taxCode: 'iva16', discount: 101 }]),
    ).toThrow(RangeError)
    expect(() =>
      computeCart([{ id: 'a', unitPrice: 100, qtyMilli: qty(1), taxCode: 'iva16' }], 101),
    ).toThrow(RangeError)
  })
})

describe('prorate', () => {
  it('la suma de las partes es exacta', () => {
    const parts = prorate(1_001, [333, 333, 334])
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1_001)
  })

  it('sin monto o sin pesos no reparte nada', () => {
    expect(prorate(0, [1, 2])).toEqual([0, 0])
    expect(prorate(10, [0, 0])).toEqual([0, 0])
  })
})

describe('settle', () => {
  it('da cambio solo del efectivo', () => {
    expect(settle(8_550, [{ method: 'cash', amount: 10_000 }])).toEqual({
      paid: 10_000,
      due: 0,
      change: 1_450,
    })
  })

  it('acepta pagos mixtos', () => {
    expect(
      settle(10_000, [
        { method: 'card', amount: 6_000 },
        { method: 'cash', amount: 5_000 },
      ]),
    ).toEqual({ paid: 11_000, due: 0, change: 1_000 })
  })

  it('reporta lo que falta por pagar', () => {
    expect(settle(10_000, [{ method: 'transfer', amount: 4_000 }])).toEqual({
      paid: 4_000,
      due: 6_000,
      change: 0,
    })
  })

  it('no permite cobrar de más con tarjeta', () => {
    expect(() => settle(10_000, [{ method: 'card', amount: 10_001 }])).toThrow(RangeError)
  })
})
