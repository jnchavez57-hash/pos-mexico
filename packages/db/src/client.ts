import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import type { Database } from './context'
import * as schema from './schema'

/** Conexión real (Supabase local o en la nube). `prepare: false` es necesario con el pooler de Supabase. */
export function createDatabase(url: string): { db: Database; close: () => Promise<void> } {
  const client = postgres(url, { prepare: false })
  return { db: drizzle(client, { schema }), close: () => client.end() }
}
