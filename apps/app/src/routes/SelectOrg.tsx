import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { type Role, useApi } from '../lib/api'
import { setSelectedOrg } from '../lib/org'
import { Alert, Button, Card, inputClass } from '../ui'
import { useLayout } from './Layout'

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Dueño',
  manager: 'Gerente',
  cashier: 'Cajero',
}

export function SelectOrg() {
  const { me } = useLayout()
  const navigate = useNavigate()

  function choose(id: string) {
    setSelectedOrg(id)
    navigate('/catalogo')
  }

  return (
    <div className="mx-auto grid max-w-lg gap-6">
      <h1 className="text-xl font-semibold">¿En qué negocio vas a trabajar?</h1>
      {me.organizations.length === 0 ? (
        <Card>
          <p className="text-sm text-slate-600">
            Aún no perteneces a ningún negocio. Pide a la plataforma que te dé acceso.
          </p>
        </Card>
      ) : (
        <ul className="grid gap-2">
          {me.organizations.map((org) => (
            <li key={org.id}>
              <button
                type="button"
                onClick={() => choose(org.id)}
                className="flex min-h-14 w-full items-center justify-between rounded-xl bg-white px-4 text-left shadow-sm ring-1 ring-slate-200 hover:ring-teal-600"
              >
                <span className="font-medium">{org.name}</span>
                <span className="text-sm text-slate-500">{ROLE_LABELS[org.role]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {me.user.isPlatformAdmin ? <NewOrganization onCreated={choose} /> : null}
    </div>
  )
}

/** Solo la plataforma da de alta negocios mientras llega el registro self-service (Fase 3). */
function NewOrganization({ onCreated }: { onCreated: (id: string) => void }) {
  const api = useApi()
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [rfc, setRfc] = useState('')
  const create = useMutation({
    mutationFn: () =>
      api<{ id: string }>('/v1/orgs', {
        method: 'POST',
        body: { name, rfc: rfc.trim() || null },
      }),
    onSuccess: async (org) => {
      await queryClient.invalidateQueries({ queryKey: ['me'] })
      onCreated(org.id)
    },
  })

  return (
    <Card>
      <h2 className="mb-3 font-semibold">Dar de alta un negocio</h2>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          create.mutate()
        }}
      >
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Nombre</span>
          <input
            required
            className={inputClass}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">RFC (opcional)</span>
          <input
            className={inputClass}
            value={rfc}
            onChange={(event) => setRfc(event.target.value)}
            autoCapitalize="characters"
          />
        </label>
        {create.error ? <Alert>{create.error.message}</Alert> : null}
        <Button type="submit" disabled={create.isPending}>
          Crear negocio
        </Button>
      </form>
    </Card>
  )
}
