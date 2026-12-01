import { and, asc, auditLog, eq, gt, or, products, type Tx, variants } from '@pos/db'
import { NotFoundError } from '../errors'
import type { ProductInput, ProductPatch } from '../schemas'

export interface ActorContext {
  orgId: string
  userId: string
}

/** Dónde quedó la página anterior: el último producto en el orden (nombre, id). */
export interface ProductCursor {
  name: string
  id: string
}

/**
 * Una página del catálogo, por cursor (keyset) sobre (nombre, id): estable aunque se agreguen
 * productos entre páginas y sin el costo de OFFSET. Pide uno de más para saber si hay otra página.
 */
export async function listProducts(
  tx: Tx,
  page: { limit: number; after?: ProductCursor | undefined },
) {
  const { limit, after } = page
  const rows = await tx.query.products.findMany({
    ...(after
      ? {
          where: or(
            gt(products.name, after.name),
            and(eq(products.name, after.name), gt(products.id, after.id)),
          ),
        }
      : {}),
    orderBy: [asc(products.name), asc(products.id)],
    limit: limit + 1,
    with: { variants: { orderBy: [asc(variants.sku)] } },
  })
  const items = rows.slice(0, limit)
  const last = items.at(-1)
  const next: ProductCursor | null =
    rows.length > limit && last ? { name: last.name, id: last.id } : null
  return { items, next }
}

export async function getProduct(tx: Tx, id: string) {
  const product = await tx.query.products.findFirst({
    where: eq(products.id, id),
    with: { variants: { orderBy: [asc(variants.sku)] } },
  })
  return product ?? null
}

async function requireProduct(tx: Tx, id: string) {
  const product = await getProduct(tx, id)
  if (!product) throw new NotFoundError('Producto no encontrado')
  return product
}

export async function createProduct(tx: Tx, actor: ActorContext, input: ProductInput) {
  const { variants: variantInputs, ...fields } = input
  const [product] = await tx
    .insert(products)
    .values({ ...fields, orgId: actor.orgId })
    .returning({ id: products.id })
  if (!product) throw new Error('No se creó el producto')
  await tx
    .insert(variants)
    .values(variantInputs.map((v) => ({ ...v, orgId: actor.orgId, productId: product.id })))
  const created = await requireProduct(tx, product.id)
  await audit(tx, actor, 'product.create', created.id, null, created)
  return created
}

/** Cambia los campos enviados. Las variantes con id se actualizan y las que no traen id se crean. */
export async function updateProduct(tx: Tx, actor: ActorContext, id: string, patch: ProductPatch) {
  const before = await requireProduct(tx, id)
  const { variants: variantPatches, ...fields } = patch
  if (Object.values(fields).some((value) => value !== undefined)) {
    await tx.update(products).set(fields).where(eq(products.id, id))
  }
  for (const { id: variantId, ...values } of variantPatches ?? []) {
    if (variantId) {
      const updated = await tx
        .update(variants)
        .set(values)
        .where(and(eq(variants.id, variantId), eq(variants.productId, id)))
        .returning({ id: variants.id })
      if (updated.length === 0) throw new NotFoundError('La variante no pertenece a este producto')
    } else {
      await tx.insert(variants).values({ ...values, orgId: actor.orgId, productId: id })
    }
  }
  const after = await requireProduct(tx, id)
  await audit(tx, actor, 'product.update', id, before, after)
  return after
}

/** Un producto con ventas no se puede borrar: se archiva junto con sus variantes. */
export async function archiveProduct(tx: Tx, actor: ActorContext, id: string) {
  const before = await requireProduct(tx, id)
  await tx.update(products).set({ isActive: false }).where(eq(products.id, id))
  await tx.update(variants).set({ isActive: false }).where(eq(variants.productId, id))
  await audit(tx, actor, 'product.archive', id, before, null)
}

async function audit(
  tx: Tx,
  actor: ActorContext,
  action: string,
  entityId: string,
  before: unknown,
  after: unknown,
) {
  await tx.insert(auditLog).values({
    orgId: actor.orgId,
    userId: actor.userId,
    action,
    entity: 'product',
    entityId,
    before,
    after,
  })
}
