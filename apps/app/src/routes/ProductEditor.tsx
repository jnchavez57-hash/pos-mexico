import { parsePesos, TAX_CODES, type TaxCode } from '@pos/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { type Product, type ProductInput, useApi, type VariantInput } from '../lib/api'
import { centsToInput, formatOptions, parseOptions, TAX_LABELS } from '../lib/format'
import { Alert, Button, Card, inputClass, Loading } from '../ui'
import { useCurrentOrg } from './Layout'

interface VariantDraft {
  key: string
  id?: string
  sku: string
  barcode: string
  options: string
  price: string
  cost: string
  isActive: boolean
}

interface Draft {
  name: string
  description: string
  taxCode: TaxCode
  sellsOnline: boolean
  isActive: boolean
  variants: VariantDraft[]
}

const emptyVariant = (): VariantDraft => ({
  key: crypto.randomUUID(),
  sku: '',
  barcode: '',
  options: '',
  price: '',
  cost: '',
  isActive: true,
})

function toDraft(product: Product | undefined): Draft {
  if (!product) {
    return {
      name: '',
      description: '',
      taxCode: 'iva16',
      sellsOnline: false,
      isActive: true,
      variants: [emptyVariant()],
    }
  }
  return {
    name: product.name,
    description: product.description ?? '',
    taxCode: product.taxCode,
    sellsOnline: product.sellsOnline,
    isActive: product.isActive,
    variants: product.variants.map((variant) => ({
      key: variant.id,
      id: variant.id,
      sku: variant.sku,
      barcode: variant.barcode ?? '',
      options: formatOptions(variant.options),
      price: centsToInput(variant.priceCents),
      cost: centsToInput(variant.costCents),
      isActive: variant.isActive,
    })),
  }
}

/** Convierte el formulario a lo que espera la API; lanza un error legible si algo no cuadra. */
function toInput(draft: Draft): ProductInput {
  const variants = draft.variants.map((variant, index): VariantInput => {
    const label = variant.sku.trim() || `la variante ${index + 1}`
    const read = (text: string, what: string) => {
      try {
        return parsePesos(text)
      } catch {
        throw new RangeError(`El ${what} de ${label} no es un monto válido`)
      }
    }
    return {
      ...(variant.id ? { id: variant.id } : {}),
      sku: variant.sku.trim(),
      barcode: variant.barcode.trim() || null,
      options: parseOptions(variant.options),
      priceCents: read(variant.price, 'precio'),
      costCents: variant.cost.trim() ? read(variant.cost, 'costo') : null,
      isActive: variant.isActive,
    }
  })
  return {
    name: draft.name.trim(),
    description: draft.description.trim() || null,
    taxCode: draft.taxCode,
    sellsOnline: draft.sellsOnline,
    variants,
  }
}

export function ProductEditor() {
  const { id } = useParams()
  const org = useCurrentOrg()
  const api = useApi()
  const product = useQuery({
    queryKey: ['product', org.id, id],
    queryFn: () => api<Product>(`/v1/products/${id}`),
    enabled: Boolean(id),
  })

  if (id && product.isPending) return <Loading />
  if (id && product.isError) {
    return <Alert>No pude cargar el producto: {product.error.message}</Alert>
  }
  return (
    <ProductForm
      key={product.data?.updatedAt ?? 'nuevo'}
      product={product.data}
      canEdit={org.role !== 'cashier'}
    />
  )
}

function ProductForm({ product, canEdit }: { product: Product | undefined; canEdit: boolean }) {
  const org = useCurrentOrg()
  const api = useApi()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState(() => toDraft(product))
  const [formError, setFormError] = useState<string | null>(null)

  const afterChange = async () => {
    await queryClient.invalidateQueries({ queryKey: ['products', org.id] })
    await queryClient.invalidateQueries({ queryKey: ['product', org.id] })
    navigate('/catalogo')
  }

  const save = useMutation({
    mutationFn: (input: ProductInput) =>
      product
        ? api<Product>(`/v1/products/${product.id}`, {
            method: 'PATCH',
            body: { ...input, isActive: draft.isActive },
          })
        : api<Product>('/v1/products', { method: 'POST', body: input }),
    onSuccess: afterChange,
  })

  const archive = useMutation({
    mutationFn: (productId: string) => api<void>(`/v1/products/${productId}`, { method: 'DELETE' }),
    onSuccess: afterChange,
  })

  const update = (changes: Partial<Draft>) => setDraft((current) => ({ ...current, ...changes }))
  const updateVariant = (key: string, changes: Partial<VariantDraft>) =>
    setDraft((current) => ({
      ...current,
      variants: current.variants.map((v) => (v.key === key ? { ...v, ...changes } : v)),
    }))

  function submit() {
    setFormError(null)
    try {
      save.mutate(toInput(draft))
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error))
    }
  }

  const error = formError ?? save.error?.message ?? archive.error?.message

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/catalogo" className="text-sm text-teal-800 hover:underline">
          Catálogo
        </Link>
        <h1 className="text-xl font-semibold">
          {product ? product.name : 'Nuevo producto'}
          {product && !product.isActive ? (
            <span className="ml-2 text-sm font-normal text-slate-500">(archivado)</span>
          ) : null}
        </h1>
      </div>

      <fieldset disabled={!canEdit} className="grid gap-4">
        <Card className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm sm:col-span-2">
            <span className="font-medium">Nombre</span>
            <input
              required
              className={inputClass}
              value={draft.name}
              onChange={(event) => update({ name: event.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm sm:col-span-2">
            <span className="font-medium">Descripción (opcional)</span>
            <textarea
              rows={2}
              className={`${inputClass} py-2`}
              value={draft.description}
              onChange={(event) => update({ description: event.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Impuesto</span>
            <select
              className={inputClass}
              value={draft.taxCode}
              onChange={(event) => update({ taxCode: event.target.value as TaxCode })}
            >
              {TAX_CODES.map((code) => (
                <option key={code} value={code}>
                  {TAX_LABELS[code]}
                </option>
              ))}
            </select>
          </label>
          <div className="grid content-end gap-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-5 accent-teal-700"
                checked={draft.sellsOnline}
                onChange={(event) => update({ sellsOnline: event.target.checked })}
              />
              Se vende en la tienda en línea
            </label>
            {product ? (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5 accent-teal-700"
                  checked={draft.isActive}
                  onChange={(event) => update({ isActive: event.target.checked })}
                />
                Activo
              </label>
            ) : null}
          </div>
        </Card>

        <div className="grid gap-3">
          <h2 className="font-semibold">Variantes</h2>
          <p className="text-sm text-slate-500">
            Precio al público con IVA incluido. Opciones como{' '}
            <code className="rounded bg-slate-100 px-1">talla: M, color: rojo</code>.
          </p>
          {draft.variants.map((variant) => (
            <Card key={variant.key} className="grid gap-3 sm:grid-cols-6">
              <label className="grid gap-1 text-sm sm:col-span-2">
                <span className="font-medium">SKU</span>
                <input
                  required
                  className={inputClass}
                  value={variant.sku}
                  onChange={(event) => updateVariant(variant.key, { sku: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm sm:col-span-2">
                <span className="font-medium">Código de barras</span>
                <input
                  inputMode="numeric"
                  className={inputClass}
                  value={variant.barcode}
                  onChange={(event) => updateVariant(variant.key, { barcode: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm sm:col-span-2">
                <span className="font-medium">Opciones</span>
                <input
                  className={inputClass}
                  value={variant.options}
                  onChange={(event) => updateVariant(variant.key, { options: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm sm:col-span-2">
                <span className="font-medium">Precio</span>
                <input
                  required
                  inputMode="decimal"
                  placeholder="0.00"
                  className={`${inputClass} tabular-nums`}
                  value={variant.price}
                  onChange={(event) => updateVariant(variant.key, { price: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm sm:col-span-2">
                <span className="font-medium">Costo (opcional)</span>
                <input
                  inputMode="decimal"
                  placeholder="0.00"
                  className={`${inputClass} tabular-nums`}
                  value={variant.cost}
                  onChange={(event) => updateVariant(variant.key, { cost: event.target.value })}
                />
              </label>
              <div className="flex items-end justify-between gap-2 sm:col-span-2">
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-5 accent-teal-700"
                    checked={variant.isActive}
                    onChange={(event) =>
                      updateVariant(variant.key, { isActive: event.target.checked })
                    }
                  />
                  Activa
                </label>
                {!variant.id && draft.variants.length > 1 ? (
                  <Button
                    variant="secondary"
                    onClick={() =>
                      update({ variants: draft.variants.filter((v) => v.key !== variant.key) })
                    }
                  >
                    Quitar
                  </Button>
                ) : null}
              </div>
            </Card>
          ))}
          <div>
            <Button
              variant="secondary"
              onClick={() => update({ variants: [...draft.variants, emptyVariant()] })}
            >
              Agregar variante
            </Button>
          </div>
        </div>
      </fieldset>

      {error ? <Alert>{error}</Alert> : null}

      {canEdit ? (
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? 'Guardando…' : 'Guardar'}
          </Button>
          {product?.isActive ? (
            <Button
              variant="danger"
              disabled={archive.isPending}
              onClick={() => {
                if (window.confirm(`¿Archivar "${product.name}"? Dejará de venderse.`)) {
                  archive.mutate(product.id)
                }
              }}
            >
              Archivar
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-slate-500">Tu rol puede consultar el catálogo, no editarlo.</p>
      )}
    </form>
  )
}
