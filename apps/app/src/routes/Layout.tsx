import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, NavLink, Outlet, useLocation, useOutletContext } from 'react-router'
import { type Me, type Organization, useApi } from '../lib/api'
import { setSelectedOrg, useSelectedOrg } from '../lib/org'
import { useSession } from '../lib/session'
import { supabase } from '../lib/supabase'
import { Alert, Button, Loading } from '../ui'

export interface LayoutContext {
  me: Me
  org: Organization | undefined
}

export function useLayout(): LayoutContext {
  return useOutletContext<LayoutContext>()
}

/** Negocio activo. El Layout solo muestra estas rutas cuando ya hay uno elegido. */
export function useCurrentOrg(): Organization {
  const { org } = useLayout()
  if (!org) throw new Error('No hay un negocio activo')
  return org
}

export function Layout() {
  const { session, loading } = useSession()
  const api = useApi()
  const orgId = useSelectedOrg()
  const location = useLocation()
  const queryClient = useQueryClient()
  const me = useQuery({
    queryKey: ['me', session?.user.id],
    queryFn: () => api<Me>('/v1/me'),
    enabled: Boolean(session),
  })

  if (loading) return <Loading />
  if (!session) return <Navigate to="/login" replace />
  if (me.isPending) return <Loading label="Cargando tu cuenta…" />
  if (me.isError) {
    return (
      <main className="mx-auto max-w-md p-6">
        <Alert>No pude cargar tu cuenta: {me.error.message}</Alert>
      </main>
    )
  }

  const org = me.data.organizations.find((candidate) => candidate.id === orgId)
  if (!org && location.pathname !== '/negocio') return <Navigate to="/negocio" replace />

  async function signOut() {
    setSelectedOrg(null)
    queryClient.clear()
    await supabase?.auth.signOut()
  }

  const context: LayoutContext = { me: me.data, org }

  return (
    <div className="min-h-dvh">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
          <Link to="/" className="font-semibold text-teal-800">
            Punto de Venta
          </Link>
          {org ? (
            <Link
              to="/negocio"
              className="rounded-md bg-slate-100 px-2 py-1 text-sm text-slate-700 hover:bg-slate-200"
              title="Cambiar de negocio"
            >
              {org.name}
            </Link>
          ) : null}
          {org ? (
            <nav className="flex gap-4 text-sm">
              <NavLink
                to="/catalogo"
                className={({ isActive }) =>
                  isActive ? 'font-medium text-teal-800' : 'text-slate-600 hover:text-slate-900'
                }
              >
                Catálogo
              </NavLink>
            </nav>
          ) : null}
          <div className="ml-auto flex items-center gap-3 text-sm text-slate-600">
            <span className="hidden sm:inline">{me.data.user.email}</span>
            <Button variant="secondary" onClick={() => void signOut()}>
              Salir
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet context={context} />
      </main>
    </div>
  )
}
