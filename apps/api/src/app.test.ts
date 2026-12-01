import { auditLog, type Database, eq, locations, registers } from '@pos/db'
import { createTestDatabase, ids, seedTwoOrgs } from '@pos/db/testing'
import { SignJWT } from 'jose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from './app'
import { createTokenVerifier } from './auth'

const SECRET = 'secreto-de-prueba-con-al-menos-32-caracteres'

const people = {
  admin: { id: ids.admin, email: 'plataforma@example.test' },
  ownerA: { id: ids.userA, email: 'duena-a@example.test' },
  cashierA: { id: ids.cashierA, email: 'cajero-a@example.test' },
  ownerB: { id: ids.userB, email: 'dueno-b@example.test' },
  newcomer: { id: '10000000-0000-4000-8000-0000000000ff', email: 'nueva@example.test' },
}

type Person = (typeof people)[keyof typeof people]

let db: Database
let close: () => Promise<void>
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  ;({ db, close } = await createTestDatabase())
  await seedTwoOrgs(db)
  app = createApp({ db, verifyToken: createTokenVerifier({ secret: SECRET }) })
})

afterAll(() => close?.())

function tokenFor(person: Person, secret = SECRET) {
  return new SignJWT({ email: person.email, role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(person.id)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(secret))
}

async function call(
  path: string,
  options: { as?: Person; token?: string; org?: string; method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {}
  const token = options.token ?? (options.as ? await tokenFor(options.as) : undefined)
  if (token) headers.authorization = `Bearer ${token}`
  if (options.org) headers['x-org-id'] = options.org
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  const response = await app.request(path, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  })
  const text = await response.text()
  // biome-ignore lint/suspicious/noExplicitAny: las pruebas inspeccionan JSON libre.
  const body: any = text ? JSON.parse(text) : null
  return { status: response.status, body }
}

const newProduct = {
  name: 'Sudadera',
  taxCode: 'iva16',
  variants: [
    { sku: 'SUD-M', barcode: '7501234567890', priceCents: 59_900, options: { talla: 'M' } },
    { sku: 'SUD-G', priceCents: 59_900, options: { talla: 'G' } },
  ],
}

describe('rutas públicas', () => {
  it('responde /health', async () => {
    expect(await call('/health')).toEqual({ status: 200, body: { ok: true } })
  })

  it('publica la especificación OpenAPI', async () => {
    const { status, body } = await call('/v1/openapi.json')
    expect(status).toBe(200)
    expect(body.openapi).toBe('3.1.0')
    expect(Object.keys(body.paths)).toEqual(
      expect.arrayContaining(['/v1/me', '/v1/orgs', '/v1/products', '/v1/products/{id}']),
    )
  })
})

describe('sesión', () => {
  it('sin token responde 401', async () => {
    expect((await call('/v1/me')).status).toBe(401)
  })

  it('un token firmado con otro secreto responde 401', async () => {
    const token = await tokenFor(people.ownerA, 'otro-secreto-que-no-es-el-del-proyecto-123')
    expect((await call('/v1/me', { token })).status).toBe(401)
  })

  it('/v1/me devuelve los negocios del usuario con su rol', async () => {
    const { status, body } = await call('/v1/me', { as: people.ownerA })
    expect(status).toBe(200)
    expect(body.organizations).toEqual([{ id: ids.orgA, name: 'Tienda A', role: 'owner' }])
  })

  it('registra a un usuario nuevo en su primera visita, sin negocios', async () => {
    const { status, body } = await call('/v1/me', { as: people.newcomer })
    expect(status).toBe(200)
    expect(body.user).toMatchObject({ id: people.newcomer.id, isPlatformAdmin: false })
    expect(body.organizations).toEqual([])
  })
})

describe('aislamiento entre negocios', () => {
  it('sin X-Org-Id responde 400', async () => {
    expect((await call('/v1/products', { as: people.ownerA })).status).toBe(400)
  })

  it('un usuario de A que manda X-Org-Id de B recibe 403', async () => {
    expect((await call('/v1/products', { as: people.ownerA, org: ids.orgB })).status).toBe(403)
  })

  it('en su negocio solo ve sus productos', async () => {
    const { status, body } = await call('/v1/products', { as: people.ownerA, org: ids.orgA })
    expect(status).toBe(200)
    // biome-ignore lint/suspicious/noExplicitAny: JSON de respuesta.
    expect(body.items.map((p: any) => p.id)).toEqual([ids.productA])
    expect(body.nextCursor).toBeNull()
  })

  it('pedir por id un producto de B desde A responde 404', async () => {
    const res = await call(`/v1/products/${ids.productB}`, { as: people.ownerA, org: ids.orgA })
    expect(res.status).toBe(404)
  })
})

describe('catálogo', () => {
  let productId: string

  it('un cajero no puede crear productos', async () => {
    const res = await call('/v1/products', {
      as: people.cashierA,
      org: ids.orgA,
      method: 'POST',
      body: newProduct,
    })
    expect(res.status).toBe(403)
  })

  it('la dueña crea un producto con variantes', async () => {
    const { status, body } = await call('/v1/products', {
      as: people.ownerA,
      org: ids.orgA,
      method: 'POST',
      body: newProduct,
    })
    expect(status).toBe(201)
    expect(body).toMatchObject({ name: 'Sudadera', taxCode: 'iva16', isActive: true })
    // biome-ignore lint/suspicious/noExplicitAny: JSON de respuesta.
    expect(body.variants.map((v: any) => v.sku)).toEqual(['SUD-G', 'SUD-M'])
    productId = body.id
  })

  it('el otro negocio no lo ve', async () => {
    const { body } = await call('/v1/products', { as: people.ownerB, org: ids.orgB })
    // biome-ignore lint/suspicious/noExplicitAny: JSON de respuesta.
    expect(body.items.map((p: any) => p.id)).toEqual([ids.productB])
  })

  it('un SKU repetido responde 409', async () => {
    const res = await call('/v1/products', {
      as: people.ownerA,
      org: ids.orgA,
      method: 'POST',
      body: { ...newProduct, name: 'Otra', variants: [{ sku: 'SUD-M', priceCents: 100 }] },
    })
    expect(res.status).toBe(409)
  })

  it('datos inválidos responden 400', async () => {
    const res = await call('/v1/products', {
      as: people.ownerA,
      org: ids.orgA,
      method: 'POST',
      body: { name: '', variants: [] },
    })
    expect(res.status).toBe(400)
  })

  it('edita el nombre y agrega una variante', async () => {
    const { status, body } = await call(`/v1/products/${productId}`, {
      as: people.ownerA,
      org: ids.orgA,
      method: 'PATCH',
      body: { name: 'Sudadera con gorro', variants: [{ sku: 'SUD-CH', priceCents: 55_900 }] },
    })
    expect(status).toBe(200)
    expect(body.name).toBe('Sudadera con gorro')
    expect(body.variants).toHaveLength(3)
  })

  it('no permite editar una variante de otro negocio', async () => {
    const res = await call(`/v1/products/${productId}`, {
      as: people.ownerA,
      org: ids.orgA,
      method: 'PATCH',
      body: { variants: [{ id: ids.variantB, sku: 'X', priceCents: 1 }] },
    })
    expect(res.status).toBe(404)
  })

  it('archiva el producto y deja rastro en la bitácora', async () => {
    const res = await call(`/v1/products/${productId}`, {
      as: people.ownerA,
      org: ids.orgA,
      method: 'DELETE',
    })
    expect(res.status).toBe(204)
    const { body } = await call(`/v1/products/${productId}`, { as: people.ownerA, org: ids.orgA })
    expect(body.isActive).toBe(false)
    // biome-ignore lint/suspicious/noExplicitAny: JSON de respuesta.
    expect(body.variants.every((v: any) => v.isActive === false)).toBe(true)

    const actions = await db
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(eq(auditLog.entityId, productId))
    expect(actions.map((a) => a.action).sort()).toEqual([
      'product.archive',
      'product.create',
      'product.update',
    ])
  })
})

describe('paginación del catálogo', () => {
  const asB = { as: people.ownerB, org: ids.orgB }
  // Dos con el mismo nombre: el desempate por id no debe repetir ni saltarse ninguno.
  const names = ['Gorra', 'Bolsa', 'Igual', 'Igual', 'Cinturón']

  beforeAll(async () => {
    for (const [i, name] of names.entries()) {
      const res = await call('/v1/products', {
        ...asB,
        method: 'POST',
        body: { name, taxCode: 'iva16', variants: [{ sku: `PAG-${i}`, priceCents: 1_000 }] },
      })
      expect(res.status).toBe(201)
    }
  })

  it('recorre todas las páginas sin repetir ni saltarse productos', async () => {
    const seen: string[] = []
    let cursor: string | null = null
    let pages = 0
    do {
      const query: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
      const { status, body } = await call(`/v1/products?limit=2${query}`, asB)
      expect(status).toBe(200)
      expect(body.items.length).toBeLessThanOrEqual(2)
      // biome-ignore lint/suspicious/noExplicitAny: JSON de respuesta.
      seen.push(...body.items.map((p: any) => p.id))
      cursor = body.nextCursor
      pages++
    } while (cursor && pages < 10)
    // 5 nuevos + el producto B del seed.
    expect(seen).toHaveLength(6)
    expect(new Set(seen).size).toBe(6)
    expect(pages).toBe(3)
  })

  it('ordena por nombre', async () => {
    const { body } = await call('/v1/products?limit=200', asB)
    // biome-ignore lint/suspicious/noExplicitAny: JSON de respuesta.
    const got = body.items.map((p: any) => p.name)
    expect(got).toEqual([...got].sort((a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)))
  })

  it('rechaza un límite fuera de rango', async () => {
    expect((await call('/v1/products?limit=0', asB)).status).toBe(400)
    expect((await call('/v1/products?limit=201', asB)).status).toBe(400)
  })

  it('rechaza un cursor alterado', async () => {
    expect((await call('/v1/products?cursor=no-es-un-cursor', asB)).status).toBe(400)
    const forged = Buffer.from(JSON.stringify(['x', 'no-es-uuid'])).toString('base64url')
    expect((await call(`/v1/products?cursor=${forged}`, asB)).status).toBe(400)
  })

  it('un cursor no deja ver productos de otro negocio', async () => {
    const cursor = Buffer.from(
      JSON.stringify(['', '00000000-0000-4000-8000-000000000000']),
    ).toString('base64url')
    const { body } = await call(`/v1/products?limit=200&cursor=${cursor}`, {
      as: people.ownerA,
      org: ids.orgA,
    })
    // biome-ignore lint/suspicious/noExplicitAny: JSON de respuesta.
    expect(body.items.every((p: any) => p.id !== ids.productB)).toBe(true)
  })
})

describe('alta de negocios', () => {
  it('solo la plataforma puede dar de alta negocios', async () => {
    const res = await call('/v1/orgs', {
      as: people.ownerA,
      method: 'POST',
      body: { name: 'Tienda C' },
    })
    expect(res.status).toBe(403)
  })

  it('crea el negocio con su sucursal y su caja', async () => {
    const { status, body } = await call('/v1/orgs', {
      as: people.admin,
      method: 'POST',
      body: { name: 'Tienda C', rfc: 'tca010101ab1' },
    })
    expect(status).toBe(201)
    expect(body).toMatchObject({ name: 'Tienda C', rfc: 'TCA010101AB1', status: 'active' })

    const [location] = await db.select().from(locations).where(eq(locations.orgId, body.id))
    const [register] = await db.select().from(registers).where(eq(registers.orgId, body.id))
    expect(location?.name).toBe('Matriz')
    expect(register).toMatchObject({ name: 'Caja 1', folioSeries: 'C01', nextFolio: 1 })

    const me = await call('/v1/me', { as: people.admin })
    expect(me.body.organizations).toEqual([{ id: body.id, name: 'Tienda C', role: 'owner' }])
  })

  it('rechaza un RFC con formato inválido', async () => {
    const res = await call('/v1/orgs', {
      as: people.admin,
      method: 'POST',
      body: { name: 'Tienda D', rfc: '123' },
    })
    expect(res.status).toBe(400)
  })
})
