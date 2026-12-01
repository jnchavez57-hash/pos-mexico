import type { organizations, products, variants } from '@pos/db'

type ProductRow = typeof products.$inferSelect & { variants: (typeof variants.$inferSelect)[] }

export function toProductDto(product: ProductRow) {
  return {
    id: product.id,
    name: product.name,
    description: product.description,
    categoryId: product.categoryId,
    taxCode: product.taxCode,
    isActive: product.isActive,
    sellsOnline: product.sellsOnline,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
    variants: product.variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      barcode: variant.barcode,
      options: variant.options,
      priceCents: variant.priceCents,
      costCents: variant.costCents,
      isActive: variant.isActive,
    })),
  }
}

export function toOrganizationDto(org: typeof organizations.$inferSelect) {
  return {
    id: org.id,
    name: org.name,
    rfc: org.rfc,
    status: org.status,
    createdAt: org.createdAt.toISOString(),
  }
}
