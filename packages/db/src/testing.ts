import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import type { Database } from './context'
import * as schema from './schema'

const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url)

/**
 * Postgres real en memoria (PGlite) con las mismas migraciones que Supabase. No necesita Docker.
 * La conexión es de superusuario: sirve para preparar datos; las pruebas usan `withOrgContext`.
 */
export async function createTestDatabase(): Promise<{
  db: Database
  client: PGlite
  close: () => Promise<void>
}> {
  const client = new PGlite()
  const files = (await readdir(MIGRATIONS)).filter((f) => /^\d+_.+\.sql$/.test(f)).sort()
  for (const file of files) {
    await client.exec(await readFile(new URL(file, MIGRATIONS), 'utf8'))
  }
  return { db: drizzle(client, { schema }), client, close: () => client.close() }
}

/** Ids fijos para leer las pruebas con facilidad. */
export const ids = {
  admin: '10000000-0000-4000-8000-000000000001',
  userA: '10000000-0000-4000-8000-00000000000a',
  userB: '10000000-0000-4000-8000-00000000000b',
  cashierA: '10000000-0000-4000-8000-0000000000ca',
  orgA: '20000000-0000-4000-8000-00000000000a',
  orgB: '20000000-0000-4000-8000-00000000000b',
  locationA: '30000000-0000-4000-8000-00000000000a',
  locationB: '30000000-0000-4000-8000-00000000000b',
  productA: '40000000-0000-4000-8000-00000000000a',
  productB: '40000000-0000-4000-8000-00000000000b',
  variantA: '50000000-0000-4000-8000-00000000000a',
  variantB: '50000000-0000-4000-8000-00000000000b',
} as const

/** Dos negocios, cada uno con dueño, sucursal, caja y un producto. Se insertan sin RLS, como un seed. */
export async function seedTwoOrgs(db: Database): Promise<void> {
  await db.insert(schema.users).values([
    { id: ids.admin, email: 'plataforma@example.test', isPlatformAdmin: true },
    { id: ids.userA, email: 'duena-a@example.test', fullName: 'Dueña A' },
    { id: ids.userB, email: 'dueno-b@example.test', fullName: 'Dueño B' },
    { id: ids.cashierA, email: 'cajero-a@example.test', fullName: 'Cajero A' },
  ])
  await db.insert(schema.organizations).values([
    { id: ids.orgA, name: 'Tienda A' },
    { id: ids.orgB, name: 'Tienda B' },
  ])
  await db.insert(schema.memberships).values([
    { orgId: ids.orgA, userId: ids.userA, role: 'owner' },
    { orgId: ids.orgA, userId: ids.cashierA, role: 'cashier' },
    { orgId: ids.orgB, userId: ids.userB, role: 'owner' },
  ])
  await db.insert(schema.locations).values([
    { id: ids.locationA, orgId: ids.orgA, name: 'Matriz A' },
    { id: ids.locationB, orgId: ids.orgB, name: 'Matriz B' },
  ])
  await db.insert(schema.registers).values([
    { orgId: ids.orgA, locationId: ids.locationA, name: 'Caja 1', folioSeries: 'C01' },
    { orgId: ids.orgB, locationId: ids.locationB, name: 'Caja 1', folioSeries: 'C01' },
  ])
  await db.insert(schema.products).values([
    { id: ids.productA, orgId: ids.orgA, name: 'Playera A' },
    { id: ids.productB, orgId: ids.orgB, name: 'Playera B' },
  ])
  await db.insert(schema.variants).values([
    {
      id: ids.variantA,
      orgId: ids.orgA,
      productId: ids.productA,
      sku: 'PLY-M',
      priceCents: 19_900,
    },
    {
      id: ids.variantB,
      orgId: ids.orgB,
      productId: ids.productB,
      sku: 'PLY-M',
      priceCents: 24_900,
    },
  ])
}

/** Extrae el error original de Postgres (Drizzle lo envuelve en `cause`). */
export async function pgError(
  promise: Promise<unknown>,
): Promise<{ code?: string; message: string }> {
  try {
    await promise
  } catch (error) {
    const e = error as { code?: string; message: string; cause?: unknown }
    if (e.cause && typeof e.cause === 'object' && 'message' in e.cause) {
      return e.cause as { code?: string; message: string }
    }
    return e
  }
  throw new Error('Se esperaba un error de Postgres y la operación funcionó')
}
