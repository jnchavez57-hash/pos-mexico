import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'
import { type Database, type Tx, withOrgContext } from '@pos/db'
import { HTTPException } from 'hono/http-exception'
import { toProductDto } from '../dto'
import { NotFoundError } from '../errors'
import { type AppEnv, assertRole } from '../middleware'
import {
  errorResponse,
  IdParamSchema,
  OrgHeaderSchema,
  ProductInputSchema,
  ProductListQuerySchema,
  ProductPageSchema,
  ProductPatchSchema,
  ProductSchema,
} from '../schemas'
import {
  type ActorContext,
  archiveProduct,
  createProduct,
  getProduct,
  listProducts,
  type ProductCursor,
  updateProduct,
} from '../services/products'

const tags = ['Catálogo']
const security = [{ bearer: [] }]
const errors = {
  400: errorResponse('Datos o encabezados inválidos'),
  401: errorResponse('Sin sesión'),
  403: errorResponse('Sin acceso a este negocio o a esta acción'),
}
const productJson = { 'application/json': { schema: ProductSchema } }

const list = createRoute({
  method: 'get',
  path: '/v1/products',
  tags,
  security,
  summary: 'Productos del negocio, por páginas',
  request: { headers: OrgHeaderSchema, query: ProductListQuerySchema },
  responses: {
    200: {
      description: 'Una página de productos con sus variantes, ordenados por nombre',
      content: { 'application/json': { schema: ProductPageSchema } },
    },
    ...errors,
  },
})

/* El cursor viaja opaco: base64url de [nombre, id]. Uno alterado o de otra versión es un 400. */
function encodeCursor(cursor: ProductCursor): string {
  return Buffer.from(JSON.stringify([cursor.name, cursor.id])).toString('base64url')
}

function decodeCursor(raw: string): ProductCursor {
  const invalid = new HTTPException(400, { message: 'El cursor no es válido' })
  let value: unknown
  try {
    value = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
  } catch {
    throw invalid
  }
  const parsed = z.tuple([z.string().max(200), z.uuid()]).safeParse(value)
  if (!parsed.success) throw invalid
  return { name: parsed.data[0], id: parsed.data[1] }
}

const create = createRoute({
  method: 'post',
  path: '/v1/products',
  tags,
  security,
  request: {
    headers: OrgHeaderSchema,
    body: { required: true, content: { 'application/json': { schema: ProductInputSchema } } },
  },
  responses: {
    201: { description: 'Producto creado', content: productJson },
    409: errorResponse('SKU o código de barras repetido'),
    ...errors,
  },
})

const read = createRoute({
  method: 'get',
  path: '/v1/products/{id}',
  tags,
  security,
  request: { headers: OrgHeaderSchema, params: IdParamSchema },
  responses: {
    200: { description: 'Producto', content: productJson },
    404: errorResponse('No existe en este negocio'),
    ...errors,
  },
})

const patch = createRoute({
  method: 'patch',
  path: '/v1/products/{id}',
  tags,
  security,
  request: {
    headers: OrgHeaderSchema,
    params: IdParamSchema,
    body: { required: true, content: { 'application/json': { schema: ProductPatchSchema } } },
  },
  responses: {
    200: { description: 'Producto actualizado', content: productJson },
    404: errorResponse('No existe en este negocio'),
    409: errorResponse('SKU o código de barras repetido'),
    ...errors,
  },
})

const archive = createRoute({
  method: 'delete',
  path: '/v1/products/{id}',
  tags,
  security,
  summary: 'Archiva el producto y sus variantes',
  request: { headers: OrgHeaderSchema, params: IdParamSchema },
  responses: {
    204: { description: 'Archivado' },
    404: errorResponse('No existe en este negocio'),
    ...errors,
  },
})

const CATALOG_EDITORS = ['owner', 'manager'] as const

export function registerProductRoutes(app: OpenAPIHono<AppEnv>, db: Database): void {
  const inOrg = <T>(
    c: { var: AppEnv['Variables'] },
    fn: (tx: Tx, actor: ActorContext) => Promise<T>,
  ): Promise<T> => {
    const actor = { orgId: c.var.org.id, userId: c.var.user.id }
    return withOrgContext(db, actor, (tx) => fn(tx, actor))
  }

  app.openapi(list, async (c) => {
    const { limit, cursor } = c.req.valid('query')
    const after = cursor ? decodeCursor(cursor) : undefined
    const page = await inOrg(c, (tx) => listProducts(tx, { limit, after }))
    return c.json(
      {
        items: page.items.map(toProductDto),
        nextCursor: page.next ? encodeCursor(page.next) : null,
      },
      200,
    )
  })

  app.openapi(create, async (c) => {
    assertRole(c.var.org, [...CATALOG_EDITORS])
    const input = c.req.valid('json')
    const product = await inOrg(c, (tx, actor) => createProduct(tx, actor, input))
    return c.json(toProductDto(product), 201)
  })

  app.openapi(read, async (c) => {
    const { id } = c.req.valid('param')
    const product = await inOrg(c, (tx) => getProduct(tx, id))
    if (!product) throw new NotFoundError('Producto no encontrado')
    return c.json(toProductDto(product), 200)
  })

  app.openapi(patch, async (c) => {
    assertRole(c.var.org, [...CATALOG_EDITORS])
    const { id } = c.req.valid('param')
    const changes = c.req.valid('json')
    const product = await inOrg(c, (tx, actor) => updateProduct(tx, actor, id, changes))
    return c.json(toProductDto(product), 200)
  })

  app.openapi(archive, async (c) => {
    assertRole(c.var.org, [...CATALOG_EDITORS])
    const { id } = c.req.valid('param')
    await inOrg(c, (tx, actor) => archiveProduct(tx, actor, id))
    return c.body(null, 204)
  })
}
