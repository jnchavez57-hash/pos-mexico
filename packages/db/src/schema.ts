import { relations, sql } from 'drizzle-orm'
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'

/**
 * Todo vive en el esquema `pos`, fuera de lo que Supabase expone por su API REST: la única puerta a
 * estos datos es nuestra API (D9). Las políticas RLS están en la migración `rls` de supabase/migrations.
 */
export const pos = pgSchema('pos')

export const membershipRole = pos.enum('membership_role', ['owner', 'manager', 'cashier'])
export const orgStatus = pos.enum('org_status', ['active', 'suspended'])
export const taxCode = pos.enum('tax_code', ['iva16', 'iva8', 'iva0', 'exento'])

const id = () => uuid('id').primaryKey().defaultRandom()
const orgId = () =>
  uuid('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' })
const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}

/** Usuarios de la plataforma. El id es el mismo que entrega Supabase Auth (claim `sub`). */
export const users = pos.table('users', {
  id: uuid('id').primaryKey(),
  email: text('email').notNull().unique(),
  fullName: text('full_name'),
  isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
  ...timestamps,
})

/** Cada negocio (tenant). */
export const organizations = pos.table('organizations', {
  id: id(),
  name: text('name').notNull(),
  rfc: text('rfc'),
  status: orgStatus('status').notNull().default('active'),
  ...timestamps,
})

export const memberships = pos.table(
  'memberships',
  {
    id: id(),
    orgId: orgId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: membershipRole('role').notNull(),
    /** PIN corto del cajero, solo como hash. */
    pinHash: text('pin_hash'),
    ...timestamps,
  },
  (t) => [
    unique('memberships_org_user_key').on(t.orgId, t.userId),
    index('memberships_user_idx').on(t.userId),
  ],
)

/** Sucursales y almacenes. */
export const locations = pos.table(
  'locations',
  {
    id: id(),
    orgId: orgId(),
    name: text('name').notNull(),
    address: text('address'),
    sellsOnline: boolean('sells_online').notNull().default(false),
    ...timestamps,
  },
  (t) => [unique('locations_org_id_key').on(t.orgId, t.id)],
)

/** Cajas. Cada una lleva su serie de folios para poder vender sin internet. */
export const registers = pos.table(
  'registers',
  {
    id: id(),
    orgId: orgId(),
    locationId: uuid('location_id').notNull(),
    name: text('name').notNull(),
    folioSeries: text('folio_series').notNull(),
    nextFolio: integer('next_folio').notNull().default(1),
    ...timestamps,
  },
  (t) => [
    // Las llaves compuestas con org_id impiden apuntar a filas de otro negocio aunque se conozca su id.
    foreignKey({
      name: 'registers_location_fk',
      columns: [t.orgId, t.locationId],
      foreignColumns: [locations.orgId, locations.id],
    }).onDelete('cascade'),
    unique('registers_org_series_key').on(t.orgId, t.folioSeries),
    check('registers_series_format', sql`${t.folioSeries} ~ '^[A-Z0-9]{1,10}$'`),
    check('registers_next_folio_positive', sql`${t.nextFolio} >= 1`),
  ],
)

export const categories = pos.table(
  'categories',
  {
    id: id(),
    orgId: orgId(),
    name: text('name').notNull(),
    ...timestamps,
  },
  (t) => [
    unique('categories_org_id_key').on(t.orgId, t.id),
    unique('categories_org_name_key').on(t.orgId, t.name),
  ],
)

export const products = pos.table(
  'products',
  {
    id: id(),
    orgId: orgId(),
    categoryId: uuid('category_id'),
    name: text('name').notNull(),
    description: text('description'),
    taxCode: taxCode('tax_code').notNull().default('iva16'),
    isActive: boolean('is_active').notNull().default(true),
    sellsOnline: boolean('sells_online').notNull().default(false),
    ...timestamps,
  },
  (t) => [
    unique('products_org_id_key').on(t.orgId, t.id),
    foreignKey({
      name: 'products_category_fk',
      columns: [t.orgId, t.categoryId],
      foreignColumns: [categories.orgId, categories.id],
    }),
    index('products_org_name_idx').on(t.orgId, t.name),
  ],
)

/** Lo que realmente se vende: talla, color o presentación. El precio vive aquí. */
export const variants = pos.table(
  'variants',
  {
    id: id(),
    orgId: orgId(),
    productId: uuid('product_id').notNull(),
    sku: text('sku').notNull(),
    barcode: text('barcode'),
    options: jsonb('options').$type<Record<string, string>>().notNull().default({}),
    /** Precio al público con IVA incluido, en centavos. */
    priceCents: integer('price_cents').notNull(),
    costCents: integer('cost_cents'),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: 'variants_product_fk',
      columns: [t.orgId, t.productId],
      foreignColumns: [products.orgId, products.id],
    }).onDelete('cascade'),
    unique('variants_org_sku_key').on(t.orgId, t.sku),
    unique('variants_org_barcode_key').on(t.orgId, t.barcode),
    index('variants_product_idx').on(t.orgId, t.productId),
    check('variants_price_nonnegative', sql`${t.priceCents} >= 0`),
    check('variants_cost_nonnegative', sql`${t.costCents} is null or ${t.costCents} >= 0`),
  ],
)

/** Bitácora de acciones sensibles. La API solo puede insertar y leer, nunca modificar. */
export const auditLog = pos.table(
  'audit_log',
  {
    id: id(),
    orgId: orgId(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: uuid('entity_id'),
    before: jsonb('before'),
    after: jsonb('after'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('audit_log_org_created_idx').on(t.orgId, t.createdAt)],
)

export const organizationsRelations = relations(organizations, ({ many }) => ({
  memberships: many(memberships),
}))

export const membershipsRelations = relations(memberships, ({ one }) => ({
  organization: one(organizations, {
    fields: [memberships.orgId],
    references: [organizations.id],
  }),
  user: one(users, { fields: [memberships.userId], references: [users.id] }),
}))

export const productsRelations = relations(products, ({ many, one }) => ({
  variants: many(variants),
  category: one(categories, { fields: [products.categoryId], references: [categories.id] }),
}))

export const variantsRelations = relations(variants, ({ one }) => ({
  product: one(products, { fields: [variants.productId], references: [products.id] }),
}))
