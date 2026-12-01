import type { PGlite } from '@electric-sql/pglite'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Database, type Tx, withOrgContext } from './context'
import {
  auditLog,
  locations,
  memberships,
  organizations,
  products,
  registers,
  users,
  variants,
} from './schema'
import { createTestDatabase, ids, pgError, seedTwoOrgs } from './testing'

let db: Database
let client: PGlite
let close: () => Promise<void>

beforeAll(async () => {
  ;({ db, client, close } = await createTestDatabase())
  await seedTwoOrgs(db)
})

afterAll(() => close?.())

const asOwnerA = <T>(fn: (tx: Tx) => Promise<T>) =>
  withOrgContext(db, { orgId: ids.orgA, userId: ids.userA }, fn)

describe('RLS: cobertura', () => {
  it('toda tabla del esquema pos tiene RLS habilitado y forzado', async () => {
    const { rows } = await client.query(`
      select c.relname
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'pos' and c.relkind = 'r'
        and not (c.relrowsecurity and c.relforcerowsecurity)`)
    expect(rows).toEqual([])
  })

  it('el rol de la API no puede saltarse RLS', async () => {
    const { rows } = await client.query<{ rolbypassrls: boolean; rolsuper: boolean }>(
      `select rolbypassrls, rolsuper from pg_roles where rolname = 'app_api'`,
    )
    expect(rows).toEqual([{ rolbypassrls: false, rolsuper: false }])
  })
})

describe('RLS: lectura', () => {
  it('en el contexto de A solo se ven filas de A', async () => {
    const seen = await asOwnerA(async (tx) => ({
      products: await tx.select().from(products),
      variants: await tx.select().from(variants),
      locations: await tx.select().from(locations),
      registers: await tx.select().from(registers),
      memberships: await tx.select().from(memberships),
    }))
    for (const [table, rows] of Object.entries(seen)) {
      expect(rows.length, table).toBeGreaterThan(0)
      expect(
        rows.every((row) => row.orgId === ids.orgA),
        table,
      ).toBe(true)
    }
  })

  it('sin contexto no se ve nada', async () => {
    const seen = await withOrgContext(db, {}, async (tx) => ({
      organizations: await tx.select().from(organizations),
      users: await tx.select().from(users),
      memberships: await tx.select().from(memberships),
      locations: await tx.select().from(locations),
      registers: await tx.select().from(registers),
      products: await tx.select().from(products),
      variants: await tx.select().from(variants),
      auditLog: await tx.select().from(auditLog),
    }))
    for (const [table, rows] of Object.entries(seen)) {
      expect(rows, table).toEqual([])
    }
  })

  it('con solo el usuario ve sus negocios y membresías, pero ningún dato de tienda', async () => {
    const seen = await withOrgContext(db, { userId: ids.userA }, async (tx) => ({
      organizations: await tx.select().from(organizations),
      memberships: await tx.select().from(memberships),
      products: await tx.select().from(products),
    }))
    expect(seen.organizations.map((o) => o.id)).toEqual([ids.orgA])
    expect(seen.memberships.map((m) => m.userId)).toEqual([ids.userA])
    expect(seen.products).toEqual([])
  })
})

describe('RLS: escritura', () => {
  it('insertar con org_id de B desde el contexto de A falla', async () => {
    const error = await pgError(
      asOwnerA((tx) => tx.insert(products).values({ orgId: ids.orgB, name: 'Intruso' })),
    )
    expect(error.code).toBe('42501')
  })

  it('actualizar o borrar filas de B desde A afecta 0 filas', async () => {
    const result = await asOwnerA(async (tx) => ({
      updated: await tx
        .update(products)
        .set({ name: 'Cambiado' })
        .where(eq(products.id, ids.productB))
        .returning(),
      deleted: await tx.delete(variants).where(eq(variants.id, ids.variantB)).returning(),
    }))
    expect(result.updated).toEqual([])
    expect(result.deleted).toEqual([])

    const [productB] = await db.select().from(products).where(eq(products.id, ids.productB))
    expect(productB?.name).toBe('Playera B')
    expect(await db.select().from(variants).where(eq(variants.id, ids.variantB))).toHaveLength(1)
  })

  it('una variante de A no puede apuntar a un producto de B', async () => {
    const error = await pgError(
      asOwnerA((tx) =>
        tx
          .insert(variants)
          .values({ orgId: ids.orgA, productId: ids.productB, sku: 'X-1', priceCents: 100 }),
      ),
    )
    expect(error.code).toBe('23503')
  })

  it('un usuario no puede darse permisos de plataforma', async () => {
    const error = await pgError(
      withOrgContext(db, { userId: ids.userA }, (tx) =>
        tx.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, ids.userA)),
      ),
    )
    expect(error.code).toBe('42501')
  })

  it('la bitácora se puede escribir y leer, pero no modificar', async () => {
    await asOwnerA((tx) =>
      tx.insert(auditLog).values({
        orgId: ids.orgA,
        userId: ids.userA,
        action: 'prueba',
        entity: 'product',
      }),
    )
    expect(await asOwnerA((tx) => tx.select().from(auditLog))).toHaveLength(1)
    const error = await pgError(asOwnerA((tx) => tx.update(auditLog).set({ action: 'otra' })))
    expect(error.code).toBe('42501')
  })

  it('un cajero no puede agregar miembros ni darse el rol de dueño', async () => {
    const asCashierA = <T>(fn: (tx: Tx) => Promise<T>) =>
      withOrgContext(db, { orgId: ids.orgA, userId: ids.cashierA }, fn)

    const added = await pgError(
      asCashierA((tx) =>
        tx.insert(memberships).values({ orgId: ids.orgA, userId: ids.userB, role: 'owner' }),
      ),
    )
    expect(added.code).toBe('42501')

    const promoted = await asCashierA((tx) =>
      tx
        .update(memberships)
        .set({ role: 'owner' })
        .where(eq(memberships.userId, ids.cashierA))
        .returning(),
    )
    expect(promoted).toEqual([])

    const removed = await asCashierA((tx) =>
      tx.delete(memberships).where(eq(memberships.userId, ids.userA)).returning(),
    )
    expect(removed).toEqual([])

    const team = await db.select().from(memberships).where(eq(memberships.orgId, ids.orgA))
    expect(team.map((m) => `${m.userId}:${m.role}`).sort()).toEqual(
      [`${ids.userA}:owner`, `${ids.cashierA}:cashier`].sort(),
    )
  })

  it('la dueña sí administra su equipo, pero no el de otro negocio', async () => {
    const [added] = await asOwnerA((tx) =>
      tx
        .insert(memberships)
        .values({ orgId: ids.orgA, userId: ids.userB, role: 'manager' })
        .returning(),
    )
    expect(added).toMatchObject({ orgId: ids.orgA, userId: ids.userB, role: 'manager' })

    const changed = await asOwnerA((tx) =>
      tx
        .update(memberships)
        .set({ role: 'cashier' })
        .where(eq(memberships.userId, ids.userB))
        .returning(),
    )
    expect(changed.map((m) => m.role)).toEqual(['cashier'])

    const removed = await asOwnerA((tx) =>
      tx.delete(memberships).where(eq(memberships.userId, ids.userB)).returning(),
    )
    expect(removed).toHaveLength(1)

    const intrusion = await pgError(
      asOwnerA((tx) =>
        tx.insert(memberships).values({ orgId: ids.orgB, userId: ids.userA, role: 'owner' }),
      ),
    )
    expect(intrusion.code).toBe('42501')
  })

  it('en un negocio sin miembros solo el usuario de la sesión puede entrar, y como dueño', async () => {
    const emptyOrg = '20000000-0000-4000-8000-0000000000dd'
    await db.insert(organizations).values({ id: emptyOrg, name: 'Vacía' })
    const ctx = { orgId: emptyOrg, userId: ids.admin }

    const otherUser = await pgError(
      withOrgContext(db, ctx, (tx) =>
        tx.insert(memberships).values({ orgId: emptyOrg, userId: ids.userB, role: 'owner' }),
      ),
    )
    expect(otherUser.code).toBe('42501')

    const asCashier = await pgError(
      withOrgContext(db, ctx, (tx) =>
        tx.insert(memberships).values({ orgId: emptyOrg, userId: ids.admin, role: 'cashier' }),
      ),
    )
    expect(asCashier.code).toBe('42501')

    const [owner] = await withOrgContext(db, ctx, (tx) =>
      tx
        .insert(memberships)
        .values({ orgId: emptyOrg, userId: ids.admin, role: 'owner' })
        .returning(),
    )
    expect(owner).toMatchObject({ userId: ids.admin, role: 'owner' })
  })

  it('el rol que revisa membresías no puede iniciar sesión ni saltarse RLS', async () => {
    const { rows } = await client.query<{ rolcanlogin: boolean; rolbypassrls: boolean }>(
      `select rolcanlogin, rolbypassrls from pg_roles where rolname = 'pos_membership_reader'`,
    )
    expect(rows).toEqual([{ rolcanlogin: false, rolbypassrls: false }])
  })

  it('un negocio nuevo solo se crea con su propio id como contexto', async () => {
    const newOrg = '20000000-0000-4000-8000-0000000000cc'
    const error = await pgError(
      withOrgContext(db, { userId: ids.admin }, (tx) =>
        tx.insert(organizations).values({ id: newOrg, name: 'Nueva' }),
      ),
    )
    expect(error.code).toBe('42501')

    const created = await withOrgContext(db, { orgId: newOrg, userId: ids.admin }, (tx) =>
      tx.insert(organizations).values({ id: newOrg, name: 'Nueva' }).returning(),
    )
    expect(created.map((o) => o.id)).toEqual([newOrg])
  })
})
