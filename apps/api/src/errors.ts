import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'

export class NotFoundError extends Error {}
export class ForbiddenError extends Error {}

/** Código SQLSTATE de un error de Postgres, aunque venga envuelto por Drizzle. */
export function pgErrorCode(error: unknown): string | undefined {
  let current: unknown = error
  for (let depth = 0; depth < 3 && current && typeof current === 'object'; depth++) {
    const code = (current as { code?: unknown }).code
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code
    current = (current as { cause?: unknown }).cause
  }
  return undefined
}

export function handleError(error: Error, c: Context): Response {
  if (error instanceof HTTPException) {
    return c.json({ error: error.message || 'Solicitud inválida' }, error.status)
  }
  if (error instanceof NotFoundError)
    return c.json({ error: error.message || 'No encontrado' }, 404)
  if (error instanceof ForbiddenError) return c.json({ error: error.message }, 403)
  switch (pgErrorCode(error)) {
    case '23505':
      return c.json(
        { error: 'Ya existe un registro con esos datos (por ejemplo, un SKU o código repetido)' },
        409,
      )
    case '23503':
      return c.json({ error: 'Hace referencia a un registro que no existe en este negocio' }, 400)
    case '23514':
      return c.json({ error: 'Los datos no cumplen las reglas del negocio' }, 400)
    case '42501':
      return c.json({ error: 'Operación no permitida' }, 403)
  }
  console.error(error)
  return c.json({ error: 'Error interno' }, 500)
}
