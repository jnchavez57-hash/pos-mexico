import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import './index.css'
import { SessionProvider } from './lib/session'
import { supabase } from './lib/supabase'
import { Catalog } from './routes/Catalog'
import { Layout } from './routes/Layout'
import { Login } from './routes/Login'
import { ProductEditor } from './routes/ProductEditor'
import { SelectOrg } from './routes/SelectOrg'
import { Alert } from './ui'

const router = createBrowserRouter([
  { path: '/login', element: <Login /> },
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Navigate to="/catalogo" replace /> },
      { path: 'negocio', element: <SelectOrg /> },
      { path: 'catalogo', element: <Catalog /> },
      { path: 'catalogo/nuevo', element: <ProductEditor /> },
      { path: 'catalogo/:id', element: <ProductEditor /> },
    ],
  },
])

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
})

const root = document.getElementById('root')
if (!root) throw new Error('Falta el elemento #root')

createRoot(root).render(
  <StrictMode>
    {supabase ? (
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <RouterProvider router={router} />
        </SessionProvider>
      </QueryClientProvider>
    ) : (
      <main className="mx-auto max-w-md p-6">
        <Alert>
          Falta configurar Supabase: copia <code>apps/app/.env.example</code> como{' '}
          <code>.env.local</code> y llena sus valores.
        </Alert>
      </main>
    )}
  </StrictMode>,
)
