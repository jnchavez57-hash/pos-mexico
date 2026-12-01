import { and, type Database, eq, memberships, organizations, withOrgContext } from '@pos/db'
import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'
import type { AuthUser, VerifyToken } from './auth'
import { ForbiddenError } from './errors'

export type Role = 'owner' | 'manager' | 'cashier'

export interface OrgContext {
  id: string
  role: Role
}

export type AppEnv = { Variables: { user: AuthUser; org: OrgContext } }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function requireAuth(verifyToken: VerifyToken) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const token = c.req.header('authorization')?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) throw new HTTPException(401, { message: 'Falta la sesión' })
    try {
      c.set('user', await verifyToken(token))
    } catch {
      throw new HTTPException(401, { message: 'La sesión no es válida o ya venció' })
    }
    await next()
  })
}

/**
 * Exige `X-Org-Id` de un negocio activo al que pertenezca el usuario y guarda su rol. Solo después
 * de esta validación la API fija ese negocio como contexto de la base de datos (D9).
 */
export function requireOrg(db: Database) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const orgId = c.req.header('x-org-id')
    if (!orgId || !UUID.test(orgId)) {
      throw new HTTPException(400, { message: 'Falta el encabezado X-Org-Id o no es válido' })
    }
    const user = c.get('user')
    const [membership] = await withOrgContext(db, { userId: user.id }, (tx) =>
      tx
        .select({ role: memberships.role, status: organizations.status })
        .from(memberships)
        .innerJoin(organizations, eq(organizations.id, memberships.orgId))
        .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, user.id))),
    )
    if (!membership) throw new HTTPException(403, { message: 'No perteneces a este negocio' })
    if (membership.status !== 'active') {
      throw new HTTPException(403, { message: 'Este negocio está suspendido' })
    }
    c.set('org', { id: orgId, role: membership.role })
    await next()
  })
}

export function assertRole(org: OrgContext, allowed: Role[]): void {
  if (!allowed.includes(org.role)) throw new ForbiddenError('Tu rol no permite esta acción')
}
