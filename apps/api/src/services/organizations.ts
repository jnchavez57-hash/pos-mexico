import { randomUUID } from 'node:crypto'
import {
  auditLog,
  type Database,
  locations,
  memberships,
  organizations,
  registers,
  withOrgContext,
} from '@pos/db'

export interface NewOrganization {
  name: string
  rfc?: string | null | undefined
}

/**
 * Da de alta un negocio con su dueño, la sucursal "Matriz" y la "Caja 1" (serie C01). Vive en un
 * servicio propio para que una futura API de plataforma lo reutilice.
 */
export function createOrganization(db: Database, ownerId: string, input: NewOrganization) {
  const orgId = randomUUID()
  return withOrgContext(db, { orgId, userId: ownerId }, async (tx) => {
    const [org] = await tx
      .insert(organizations)
      .values({ id: orgId, name: input.name, rfc: input.rfc ?? null })
      .returning()
    if (!org) throw new Error('No se creó el negocio')
    await tx.insert(memberships).values({ orgId, userId: ownerId, role: 'owner' })
    const [location] = await tx
      .insert(locations)
      .values({ orgId, name: 'Matriz' })
      .returning({ id: locations.id })
    if (!location) throw new Error('No se creó la sucursal')
    await tx
      .insert(registers)
      .values({ orgId, locationId: location.id, name: 'Caja 1', folioSeries: 'C01' })
    await tx.insert(auditLog).values({
      orgId,
      userId: ownerId,
      action: 'organization.create',
      entity: 'organization',
      entityId: orgId,
      after: org,
    })
    return org
  })
}
