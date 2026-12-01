import { createRemoteJWKSet, type JWTPayload, jwtVerify } from 'jose'

export interface AuthUser {
  id: string
  email: string
}

export type VerifyToken = (token: string) => Promise<AuthUser>

export interface VerifierOptions {
  /** Secreto HS256 del proyecto. */
  secret?: string | undefined
  /** URL del proyecto de Supabase; sin secreto se usan sus llaves públicas (JWKS). */
  supabaseUrl?: string | undefined
}

/** Valida los tokens de sesión que emite Supabase Auth y devuelve el usuario (claim `sub`). */
export function createTokenVerifier(options: VerifierOptions): VerifyToken {
  const issuer = options.supabaseUrl
    ? `${options.supabaseUrl.replace(/\/$/, '')}/auth/v1`
    : undefined
  const checks = { audience: 'authenticated', ...(issuer ? { issuer } : {}) }

  let verify: (token: string) => Promise<JWTPayload>
  if (options.secret) {
    const key = new TextEncoder().encode(options.secret)
    verify = async (token) =>
      (await jwtVerify(token, key, { ...checks, algorithms: ['HS256'] })).payload
  } else if (issuer) {
    const jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`))
    verify = async (token) => (await jwtVerify(token, jwks, checks)).payload
  } else {
    throw new Error('Se necesita el secreto JWT o la URL de Supabase para validar sesiones')
  }

  return async (token) => {
    const payload = await verify(token)
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
      throw new Error('El token no identifica a un usuario')
    }
    return { id: payload.sub, email: payload.email }
  }
}
