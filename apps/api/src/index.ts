import { serve } from '@hono/node-server'
import { createDatabase } from '@pos/db'
import { createApp } from './app'
import { createTokenVerifier } from './auth'
import { loadEnv } from './env'

try {
  process.loadEnvFile()
} catch {
  // Sin archivo .env se usan las variables del sistema.
}

const env = loadEnv()
const { db } = createDatabase(env.DATABASE_URL)
const app = createApp({
  db,
  verifyToken: createTokenVerifier({
    secret: env.SUPABASE_JWT_SECRET,
    supabaseUrl: env.SUPABASE_URL,
  }),
  corsOrigin: env.CORS_ORIGIN,
})

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`API lista en http://localhost:${info.port}`)
})
