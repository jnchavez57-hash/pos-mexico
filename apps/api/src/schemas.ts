import { z } from '@hono/zod-openapi'
import { TAX_CODES } from '@pos/core'

export const ErrorSchema = z.object({ error: z.string() }).openapi('Error')

export const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: ErrorSchema } },
})

export const TaxCodeSchema = z
  .enum(TAX_CODES)
  .openapi({ description: 'iva16, iva8 (región fronteriza), iva0 o exento' })

export const RoleSchema = z.enum(['owner', 'manager', 'cashier'])

/** Tope por unidad: un millón de pesos. */
const MAX_PRICE = 100_000_000

export const VariantSchema = z
  .object({
    id: z.uuid(),
    sku: z.string(),
    barcode: z.string().nullable(),
    options: z.record(z.string(), z.string()),
    priceCents: z.number().int().openapi({ description: 'Precio con IVA incluido, en centavos' }),
    costCents: z.number().int().nullable(),
    isActive: z.boolean(),
  })
  .openapi('Variant')

export const ProductSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    description: z.string().nullable(),
    categoryId: z.uuid().nullable(),
    taxCode: TaxCodeSchema,
    isActive: z.boolean(),
    sellsOnline: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
    variants: z.array(VariantSchema),
  })
  .openapi('Product')

const variantFields = {
  sku: z.string().trim().min(1).max(64),
  barcode: z.string().trim().min(1).max(64).nullable().optional(),
  options: z.record(z.string(), z.string().max(64)).optional(),
  priceCents: z.number().int().min(0).max(MAX_PRICE),
  costCents: z.number().int().min(0).max(MAX_PRICE).nullable().optional(),
  isActive: z.boolean().optional(),
}

export const VariantInputSchema = z.object(variantFields).openapi('VariantInput')

export const VariantPatchSchema = z
  .object({ id: z.uuid().optional(), ...variantFields })
  .openapi('VariantPatch')

const productFields = {
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  categoryId: z.uuid().nullable().optional(),
  taxCode: TaxCodeSchema.optional(),
  sellsOnline: z.boolean().optional(),
}

export const ProductInputSchema = z
  .object({ ...productFields, variants: z.array(VariantInputSchema).min(1).max(100) })
  .openapi('ProductInput')

export const ProductPatchSchema = z
  .object({
    ...productFields,
    name: productFields.name.optional(),
    isActive: z.boolean().optional(),
    variants: z.array(VariantPatchSchema).max(100).optional(),
  })
  .openapi('ProductPatch')

export type ProductInput = z.infer<typeof ProductInputSchema>
export type ProductPatch = z.infer<typeof ProductPatchSchema>

export const OrganizationSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    rfc: z.string().nullable(),
    status: z.enum(['active', 'suspended']),
    createdAt: z.string(),
  })
  .openapi('Organization')

export const OrganizationInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    rfc: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/, 'RFC con formato inválido')
      .nullable()
      .optional(),
  })
  .openapi('OrganizationInput')

export const MeSchema = z
  .object({
    user: z.object({
      id: z.uuid(),
      email: z.string(),
      fullName: z.string().nullable(),
      isPlatformAdmin: z.boolean(),
    }),
    organizations: z.array(z.object({ id: z.uuid(), name: z.string(), role: RoleSchema })),
  })
  .openapi('Me')

export const IdParamSchema = z.object({
  id: z.uuid().openapi({ param: { name: 'id', in: 'path' } }),
})

export const OrgHeaderSchema = z.object({
  'x-org-id': z.uuid().openapi({ description: 'Negocio activo' }),
})

/** Tope de productos por página: una respuesta nunca crece sin límite. */
export const MAX_PAGE_SIZE = 200

export const ProductListQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .default(50)
    .openapi({ param: { name: 'limit', in: 'query' }, description: `De 1 a ${MAX_PAGE_SIZE}` }),
  cursor: z
    .string()
    .max(512)
    .optional()
    .openapi({
      param: { name: 'cursor', in: 'query' },
      description: 'El `nextCursor` de la página anterior',
    }),
})

export const ProductPageSchema = z
  .object({
    items: z.array(ProductSchema),
    nextCursor: z.string().nullable().openapi({ description: 'null cuando ya no hay más' }),
  })
  .openapi('ProductPage')
