import type { TaxCode } from '@pos/core'
import { useCallback } from 'react'
import { config } from './config'
import { useSelectedOrg } from './org'
import { useSession } from './session'

// Tipos de la API escritos a mano por ahora; en la Fase 2 salen del SDK generado desde OpenAPI.
export type Role = 'owner' | 'manager' | 'cashier'

export interface Organization {
  id: string
  name: string
  role: Role
}

export interface Me {
  user: { id: string; email: string; fullName: string | null; isPlatformAdmin: boolean }
  organizations: Organization[]
}

export interface Variant {
  id: string
  sku: string
  barcode: string | null
  options: Record<string, string>
  priceCents: number
  costCents: number | null
  isActive: boolean
}

export interface Product {
  id: string
  name: string
  description: string | null
  categoryId: string | null
  taxCode: TaxCode
  isActive: boolean
  sellsOnline: boolean
  createdAt: string
  updatedAt: string
  variants: Variant[]
}

/** Una página de `GET /v1/products`. */
export interface ProductPage {
  items: Product[]
  nextCursor: string | null
}

export interface VariantInput {
  id?: string
  sku: string
  barcode: string | null
  options: Record<string, string>
  priceCents: number
  costCents: number | null
  isActive: boolean
}

export interface ProductInput {
  name: string
  description: string | null
  taxCode: TaxCode
  sellsOnline: boolean
  variants: VariantInput[]
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
}

export async function request<T>(
  token: string,
  orgId: string | null,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = { authorization: `Bearer ${token}` }
  if (orgId) headers['x-org-id'] = orgId
  if (options.body !== undefined) headers['content-type'] = 'application/json'

  const response = await fetch(`${config.apiUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  })
  if (response.status === 204) return undefined as T
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `La API respondió ${response.status}`
    throw new ApiError(response.status, message)
  }
  return data as T
}

/** Llama a la API con la sesión y el negocio activo ya puestos. */
export function useApi() {
  const { session } = useSession()
  const orgId = useSelectedOrg()
  return useCallback(
    <T>(path: string, options?: RequestOptions): Promise<T> => {
      if (!session) return Promise.reject(new ApiError(401, 'Tu sesión terminó'))
      return request<T>(session.access_token, orgId, path, options)
    },
    [session, orgId],
  )
}
