import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { type Product, type ProductPage, useApi } from '../lib/api'
import { priceRange, TAX_LABELS } from '../lib/format'
import { Alert, Card, inputClass, Loading } from '../ui'
import { useCurrentOrg } from './Layout'

/** El máximo que acepta la API por página. */
const PAGE_SIZE = 200

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** Busca por nombre, SKU o código de barras; un lector de códigos escribe directo aquí. */
function matches(product: Product, query: string): boolean {
  const q = normalize(query.trim())
  if (!q) return true
  return (
    normalize(product.name).includes(q) ||
    product.variants.some(
      (variant) => normalize(variant.sku).includes(q) || variant.barcode?.includes(q),
    )
  )
}

/** Precios de las variantes activas; si el producto está archivado, los que tenía. */
function listedPrices(product: Product): number[] {
  const active = product.variants.filter((variant) => variant.isActive)
  return (active.length > 0 ? active : product.variants).map((variant) => variant.priceCents)
}

export function Catalog() {
  const org = useCurrentOrg()
  const api = useApi()
  const [query, setQuery] = useState('')
  const products = useQuery({
    queryKey: ['products', org.id],
    // La API entrega el catálogo por páginas; la búsqueda de aquí abajo es local, así que se
    // juntan todas. Cada petición trae a lo más PAGE_SIZE productos.
    queryFn: async () => {
      const all: Product[] = []
      let cursor: string | null = null
      do {
        const after: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
        const page: ProductPage = await api<ProductPage>(`/v1/products?limit=${PAGE_SIZE}${after}`)
        all.push(...page.items)
        cursor = page.nextCursor
      } while (cursor)
      return all
    },
  })
  const canEdit = org.role !== 'cashier'
  const visible = (products.data ?? []).filter((product) => matches(product, query))

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Catálogo</h1>
        <input
          type="search"
          aria-label="Buscar en el catálogo"
          placeholder="Nombre, SKU o código de barras"
          className={`${inputClass} max-w-xs`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {canEdit ? (
          <Link
            to="/catalogo/nuevo"
            className="ml-auto inline-flex min-h-11 items-center rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800"
          >
            Nuevo producto
          </Link>
        ) : null}
      </div>

      {products.isPending ? (
        <Loading />
      ) : products.isError ? (
        <Alert>No pude cargar el catálogo: {products.error.message}</Alert>
      ) : visible.length === 0 ? (
        <Card>
          <p className="text-sm text-slate-600">
            {query ? 'Ningún producto coincide con la búsqueda.' : 'Todavía no hay productos.'}
          </p>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Producto</th>
                <th className="px-4 py-3 font-medium">Variantes</th>
                <th className="px-4 py-3 font-medium">Precio</th>
                <th className="px-4 py-3 font-medium">Impuesto</th>
                <th className="px-4 py-3 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((product) => (
                <tr key={product.id} className="border-t border-slate-100">
                  <td className="px-4 py-3">
                    <Link
                      to={`/catalogo/${product.id}`}
                      className="font-medium text-teal-800 hover:underline"
                    >
                      {product.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{product.variants.length}</td>
                  <td className="px-4 py-3 tabular-nums">{priceRange(listedPrices(product))}</td>
                  <td className="px-4 py-3">{TAX_LABELS[product.taxCode]}</td>
                  <td className="px-4 py-3">
                    {product.isActive ? (
                      'Activo'
                    ) : (
                      <span className="text-slate-500">Archivado</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
