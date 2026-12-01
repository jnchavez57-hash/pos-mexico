/** Serie de folio por caja: letras mayúsculas y dígitos, por ejemplo `C01`. */
const SERIES = /^[A-Z0-9]{1,10}$/
const FOLIO = /^([A-Z0-9]{1,10})-(\d{6,})$/

export function isValidSeries(series: string): boolean {
  return SERIES.test(series)
}

/** `C01` y 123 dan `C01-000123`. Cada caja lleva su propia serie para poder vender sin internet. */
export function formatFolio(series: string, number: number): string {
  if (!isValidSeries(series)) throw new RangeError(`Serie de folio inválida: "${series}"`)
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new RangeError(`Número de folio inválido: ${number}`)
  }
  return `${series}-${String(number).padStart(6, '0')}`
}

export function parseFolio(folio: string): { series: string; number: number } {
  const match = FOLIO.exec(folio)
  if (!match?.[1] || !match[2]) throw new RangeError(`Folio inválido: "${folio}"`)
  const number = Number(match[2])
  if (!Number.isSafeInteger(number) || number < 1)
    throw new RangeError(`Folio inválido: "${folio}"`)
  return { series: match[1], number }
}
