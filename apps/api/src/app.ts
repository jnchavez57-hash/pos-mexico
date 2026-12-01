import { OpenAPIHono } from '@hono/zod-openapi'
import type { Database } from '@pos/db'
import { cors } from 'hono/cors'
import type { VerifyToken } from './auth'
import { handleError } from './errors'
import { type AppEnv, requireAuth, requireOrg } from './middleware'
import { registerMeRoutes } from './routes/me'
import { registerOrgRoutes } from './routes/orgs'
import { registerProductRoutes } from './routes/products'

export interface AppDeps {
  db: Database
  verifyToken: VerifyToken
  corsOrigin?: string
}

export function createApp({ db, verifyToken, corsOrigin }: AppDeps) {
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(
          {
            error: 'Datos inválidos',
            issues: result.error.issues.map((issue) => ({
              path: issue.path.join('.'),
              message: issue.message,
            })),
          },
          400,
        )
      }
    },
  })

  app.openAPIRegistry.registerComponent('securitySchemes', 'bearer', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  })

  app.use(
    '*',
    cors({
      origin: corsOrigin ?? 'http://localhost:5173',
      allowHeaders: ['Authorization', 'Content-Type', 'X-Org-Id'],
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    }),
  )

  app.get('/health', (c) => c.json({ ok: true }))

  // La especificación es pública (de ella sale el SDK), así que va antes de exigir sesión.
  app.doc31('/v1/openapi.json', {
    openapi: '3.1.0',
    info: { title: 'Punto de Venta API', version: '0.1.0' },
  })

  app.use('/v1/*', requireAuth(verifyToken))
  app.use('/v1/products', requireOrg(db))
  app.use('/v1/products/*', requireOrg(db))

  registerMeRoutes(app, db)
  registerOrgRoutes(app, db)
  registerProductRoutes(app, db)

  app.notFound((c) => c.json({ error: 'Ruta no encontrada' }, 404))
  app.onError(handleError)
  return app
}
