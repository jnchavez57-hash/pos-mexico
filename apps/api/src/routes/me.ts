import { createRoute, type OpenAPIHono } from '@hono/zod-openapi'
import type { Database } from '@pos/db'
import type { AppEnv } from '../middleware'
import { errorResponse, MeSchema } from '../schemas'
import { getMe } from '../services/users'

const me = createRoute({
  method: 'get',
  path: '/v1/me',
  tags: ['Sesión'],
  security: [{ bearer: [] }],
  responses: {
    200: {
      description: 'Usuario de la sesión y los negocios a los que pertenece',
      content: { 'application/json': { schema: MeSchema } },
    },
    401: errorResponse('Sin sesión'),
  },
})

export function registerMeRoutes(app: OpenAPIHono<AppEnv>, db: Database): void {
  app.openapi(me, async (c) => c.json(await getMe(db, c.var.user), 200))
}
