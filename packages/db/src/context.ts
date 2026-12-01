import { type ExtractTablesWithRelations, sql } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from 'drizzle-orm/pg-core'
import type * as schema from './schema'

export type Schema = typeof schema
export type Database = PgDatabase<PgQueryResultHKT, Schema>
export type Tx = PgTransaction<PgQueryResultHKT, Schema, ExtractTablesWithRelations<Schema>>

export interface RequestContext {
  /** Negocio activo. Sin él, las tablas del negocio no devuelven nada. */
  orgId?: string | null
  userId?: string | null
}

/**
 * Único camino de la API a los datos (D9): abre una transacción, baja al rol `app_api` (sin
 * BYPASSRLS) y fija negocio y usuario con `set_config(..., true)`, que solo vive en la transacción.
 * Las políticas RLS leen esos valores; si faltan, no hay filas.
 */
export function withOrgContext<T>(
  db: Database,
  context: RequestContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local role app_api`)
    await tx.execute(
      sql`select set_config('app.org_id', ${context.orgId ?? ''}, true), set_config('app.user_id', ${context.userId ?? ''}, true)`,
    )
    return fn(tx)
  })
}
