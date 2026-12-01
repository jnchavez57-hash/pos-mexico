import {
  asc,
  type Database,
  eq,
  memberships,
  organizations,
  type Tx,
  users,
  withOrgContext,
} from '@pos/db'
import type { AuthUser } from '../auth'

/** Registra al usuario la primera vez que llega con una sesión de Supabase; después actualiza su correo. */
export async function ensureUser(tx: Tx, auth: AuthUser) {
  const [user] = await tx
    .insert(users)
    .values({ id: auth.id, email: auth.email })
    .onConflictDoUpdate({ target: users.id, set: { email: auth.email } })
    .returning()
  if (!user) throw new Error('No se pudo registrar al usuario')
  return user
}

/** El usuario de la sesión y los negocios a los que pertenece, con su rol en cada uno. */
export function getMe(db: Database, auth: AuthUser) {
  return withOrgContext(db, { userId: auth.id }, async (tx) => {
    const user = await ensureUser(tx, auth)
    const orgs = await tx
      .select({ id: organizations.id, name: organizations.name, role: memberships.role })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.orgId))
      .where(eq(memberships.userId, auth.id))
      .orderBy(asc(organizations.name))
    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        isPlatformAdmin: user.isPlatformAdmin,
      },
      organizations: orgs,
    }
  })
}
