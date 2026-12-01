import { createRoute, type OpenAPIHono } from '@hono/zod-openapi'
import { type Database, withOrgContext } from '@pos/db'
import { toOrganizationDto } from '../dto'
import { ForbiddenError } from '../errors'
import type { AppEnv } from '../middleware'
import { errorResponse, OrganizationInputSchema, OrganizationSchema } from '../schemas'
import { createOrganization } from '../services/organizations'
import { ensureUser } from '../services/users'

const create = createRoute({
  method: 'post',
  path: '/v1/orgs',
  tags: ['Plataforma'],
  summary: 'Alta de un negocio (por ahora solo la plataforma)',
  security: [{ bearer: [] }],
  request: {
    body: { required: true, content: { 'application/json': { schema: OrganizationInputSchema } } },
  },
  responses: {
    201: {
      description: 'Negocio creado con su sucursal Matriz y su Caja 1',
      content: { 'application/json': { schema: OrganizationSchema } },
    },
    400: errorResponse('Datos inválidos'),
    401: errorResponse('Sin sesión'),
    403: errorResponse('Solo la plataforma puede dar de alta negocios'),
  },
})

export function registerOrgRoutes(app: OpenAPIHono<AppEnv>, db: Database): void {
  app.openapi(create, async (c) => {
    const auth = c.var.user
    const user = await withOrgContext(db, { userId: auth.id }, (tx) => ensureUser(tx, auth))
    if (!user.isPlatformAdmin) {
      throw new ForbiddenError('Solo la plataforma puede dar de alta negocios')
    }
    const org = await createOrganization(db, auth.id, c.req.valid('json'))
    return c.json(toOrganizationDto(org), 201)
  })
}
