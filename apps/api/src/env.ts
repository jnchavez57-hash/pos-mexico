import { z } from 'zod'

const EnvSchema = z.object({
  DATABASE_URL: z.url(),
  PORT: z.coerce.number().int().positive().default(8787),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  /** URL del proyecto de Supabase: valida el emisor y, sin secreto, las llaves públicas (JWKS). */
  SUPABASE_URL: z.url().optional(),
  /** Secreto HS256 del proyecto (Supabase local y proyectos con llaves heredadas). */
  SUPABASE_JWT_SECRET: z.string().min(32).optional(),
})

export type Env = z.infer<typeof EnvSchema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source)
  if (!parsed.success) {
    throw new Error(`Variables de entorno inválidas:\n${z.prettifyError(parsed.error)}`)
  }
  if (!parsed.data.SUPABASE_JWT_SECRET && !parsed.data.SUPABASE_URL) {
    throw new Error('Define SUPABASE_JWT_SECRET o SUPABASE_URL para validar sesiones')
  }
  return parsed.data
}
